import { NextFunction, Request, Response } from 'express';
import { hasPermission, Permission, UserRole } from '@clientsphere/shared';
import { verifyAccessToken } from '../lib/jwt';
import { prisma } from '../lib/prisma';
import { AppError } from './error';

export interface AuthContext {
  userId: string;
  email: string;
  fullName: string;
  phone?: string | null;
  orgId: string;
  orgName: string;
  role: UserRole;
  isSuperAdmin: boolean;
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const cookieToken = req.cookies?.cs_access_token as string | undefined;
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : undefined;
    const token = cookieToken || bearerToken;

    if (!token) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const payload = verifyAccessToken(token);

    const session = await prisma.userSession.findUnique({
      where: { id: payload.sessionId },
      select: { id: true, revokedAt: true, expiresAt: true },
    });

    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      throw new AppError(401, 'SESSION_REVOKED', 'Session expired or revoked');
    }

    if (payload.isSuperAdmin) {
      const user = await prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, email: true, fullName: true, phone: true, isActive: true, isSuperAdmin: true },
      });
      if (!user || !user.isActive || !user.isSuperAdmin) {
        throw new AppError(403, 'ACCOUNT_DISABLED', 'Platform administrator account is inactive');
      }
      req.auth = {
        userId: user.id,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        orgId: 'PLATFORM',
        orgName: 'ClientSphere Platform',
        role: UserRole.CRM_ADMIN,
        isSuperAdmin: true,
        sessionId: session.id,
      };
      return next();
    }

    const membership = await prisma.organizationMembership.findUnique({
      where: {
        organizationId_userId: {
          organizationId: payload.orgId,
          userId: payload.sub,
        },
      },
      include: {
        user: { select: { id: true, email: true, fullName: true, phone: true, isActive: true } },
        organization: { select: { id: true, name: true, status: true } },
      },
    });

    if (!membership || !membership.isActive || !membership.user.isActive) {
      throw new AppError(403, 'ACCOUNT_DISABLED', 'Your account or organization membership is inactive');
    }

    if (membership.organization.status === 'SUSPENDED') {
      throw new AppError(403, 'ORG_SUSPENDED', 'Your organization is currently suspended. Please contact platform support.');
    }

    if (!Object.values(UserRole).includes(membership.role as UserRole)) {
      throw new AppError(403, 'INVALID_ROLE', 'Account role is invalid or unrecognized.');
    }

    req.auth = {
      userId: membership.user.id,
      email: membership.user.email,
      fullName: membership.user.fullName,
      phone: membership.user.phone,
      orgId: membership.organizationId,
      orgName: membership.organization.name,
      role: membership.role as UserRole,
      isSuperAdmin: false,
      sessionId: session.id,
    };

    next();
  } catch (err) {
    if (err instanceof AppError) return next(err);
    return next(new AppError(401, 'INVALID_TOKEN', 'Invalid or expired session. Please sign in again.'));
  }
}

export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
    }
    if (req.auth.isSuperAdmin) {
      return next(new AppError(403, 'FORBIDDEN', 'Platform administrators cannot access customer CRM records directly'));
    }
    if (!hasPermission(req.auth.role, permission)) {
      return next(new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action.'));
    }
    next();
  };
}

export function requireSuperAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
  }
  if (!req.auth.isSuperAdmin) {
    return next(new AppError(403, 'FORBIDDEN', 'Platform Super Administrator access required'));
  }
  next();
}

export function csrfProtect(req: Request, _res: Response, next: NextFunction) {
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  if (safeMethods.includes(req.method)) return next();

  const usesCookie = Boolean(req.cookies?.cs_access_token);
  if (!usesCookie) return next();

  const csrfCookie = req.cookies?.cs_csrf_token;
  const csrfHeader = req.headers['x-csrf-token'];
  if (!csrfCookie || !csrfHeader || csrfCookie !== csrfHeader) {
    return next(new AppError(403, 'CSRF_MISMATCH', 'Security validation failed. Please refresh the page and try again.'));
  }
  next();
}
