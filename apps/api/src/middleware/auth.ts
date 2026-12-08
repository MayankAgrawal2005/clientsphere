import { NextFunction, Request, Response } from 'express';
import { hasPermission, Permission, UserRole } from '@clientsphere/shared';
import { verifyAccessToken } from '../lib/jwt';
import { prisma } from '../lib/prisma';
import { AppError } from './error';

export interface AuthContext {
  userId: string;
  email: string;
  fullName: string;
  orgId: string;
  orgName: string;
  role: UserRole;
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

    // Verify session is not revoked & user + membership are active
    const [session, membership] = await Promise.all([
      prisma.userSession.findUnique({
        where: { id: payload.sessionId },
        select: { id: true, revokedAt: true, expiresAt: true },
      }),
      prisma.organizationMembership.findUnique({
        where: {
          organizationId_userId: {
            organizationId: payload.orgId,
            userId: payload.sub,
          },
        },
        include: {
          user: { select: { id: true, email: true, fullName: true, isActive: true } },
          organization: { select: { id: true, name: true } },
        },
      }),
    ]);

    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      throw new AppError(401, 'SESSION_REVOKED', 'Session expired or revoked');
    }

    if (!membership || !membership.isActive || !membership.user.isActive) {
      throw new AppError(403, 'ACCOUNT_DISABLED', 'Account or organization membership is inactive');
    }

    // Derive tenant and role strictly from verified DB membership
    req.auth = {
      userId: membership.user.id,
      email: membership.user.email,
      fullName: membership.user.fullName,
      orgId: membership.organizationId,
      orgName: membership.organization.name,
      role: membership.role as UserRole,
      sessionId: session.id,
    };

    next();
  } catch (err) {
    if (err instanceof AppError) return next(err);
    return next(new AppError(401, 'INVALID_TOKEN', 'Invalid or expired access token'));
  }
}

export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
    }
    if (!hasPermission(req.auth.role, permission)) {
      return next(
        new AppError(403, 'FORBIDDEN', `Role ${req.auth.role} lacks permission ${permission}`)
      );
    }
    next();
  };
}

export function csrfProtect(req: Request, _res: Response, next: NextFunction) {
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  if (safeMethods.includes(req.method)) return next();

  // Only enforce double-submit CSRF when authenticated via cookie (not pure Bearer API clients or webhooks)
  const usesCookie = Boolean(req.cookies?.cs_access_token);
  if (!usesCookie) return next();

  const csrfCookie = req.cookies?.cs_csrf_token;
  const csrfHeader = req.headers['x-csrf-token'];
  if (!csrfCookie || !csrfHeader || csrfCookie !== csrfHeader) {
    return next(new AppError(403, 'CSRF_MISMATCH', 'Invalid or missing CSRF token'));
  }
  next();
}
