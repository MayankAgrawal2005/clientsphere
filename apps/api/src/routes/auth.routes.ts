import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import {
  activateInvitationSchema,
  loginSchema,
  UserRole,
} from '@clientsphere/shared';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { generateOpaqueToken, hashToken, signAccessToken } from '../lib/jwt';
import { authenticate } from '../middleware/auth';
import { AppError } from '../middleware/error';
import { env } from '../config/env';
import { recordAuditLog } from '../services/audit.service';
import { buildBrandedEmailHtml, sendTransactionalEmail } from '../services/brevo.service';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many login attempts. Try again later.' } },
});

function setAuthCookies(res: any, accessToken: string, refreshToken: string, csrfToken: string) {
  const isProd = env.NODE_ENV === 'production';
  res.cookie('cs_access_token', accessToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    maxAge: 15 * 60 * 1000,
    path: '/',
  });
  res.cookie('cs_refresh_token', refreshToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/api/v1/auth',
  });
  res.cookie('cs_csrf_token', csrfToken, {
    httpOnly: false,
    secure: isProd,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

authRouter.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid email or password format', parsed.error.flatten());
    }

    const email = parsed.data.email.trim().toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        memberships: {
          where: { isActive: true },
          include: { organization: { select: { id: true, name: true, slug: true } } },
        },
      },
    });

    if (!user || !user.isActive) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const primaryMembership = user.memberships[0];
    if (!primaryMembership) {
      throw new AppError(403, 'NO_MEMBERSHIP', 'User does not belong to any active organization');
    }

    const refreshToken = generateOpaqueToken(32);
    const session = await prisma.userSession.create({
      data: {
        userId: user.id,
        organizationId: primaryMembership.organizationId,
        refreshTokenHash: hashToken(refreshToken),
        userAgent: req.headers['user-agent']?.slice(0, 255) || null,
        ipAddress: req.ip || null,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    const accessToken = signAccessToken({
      sub: user.id,
      email: user.email,
      orgId: primaryMembership.organizationId,
      role: primaryMembership.role as UserRole,
      sessionId: session.id,
    });

    const csrfToken = generateOpaqueToken(16);
    setAuthCookies(res, accessToken, refreshToken, csrfToken);

    await recordAuditLog({
      organizationId: primaryMembership.organizationId,
      actorId: user.id,
      action: 'AUTH_LOGIN',
      entityType: 'UserSession',
      entityId: session.id,
      requestId: req.requestId,
    });

    res.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: primaryMembership.role,
        organizationId: primaryMembership.organizationId,
        organizationName: primaryMembership.organization.name,
      },
      organizations: user.memberships.map((m) => ({
        id: m.organization.id,
        name: m.organization.name,
        slug: m.organization.slug,
        role: m.role,
      })),
      accessToken,
      csrfToken,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/refresh', async (req, res, next) => {
  try {
    const refreshToken = (req.cookies?.cs_refresh_token as string) || req.body?.refreshToken;
    if (!refreshToken) {
      throw new AppError(401, 'MISSING_REFRESH_TOKEN', 'Refresh token required');
    }

    const tokenHash = hashToken(refreshToken);
    const existing = await prisma.userSession.findUnique({
      where: { refreshTokenHash: tokenHash },
      include: { user: true },
    });

    if (!existing || existing.revokedAt || existing.expiresAt < new Date() || !existing.user.isActive) {
      if (existing && existing.revokedAt) {
        // Refresh token reuse detected — revoke all sessions for this user in this org
        await prisma.userSession.updateMany({
          where: { userId: existing.userId, organizationId: existing.organizationId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token expired or revoked');
    }

    const membership = await prisma.organizationMembership.findUnique({
      where: {
        organizationId_userId: {
          organizationId: existing.organizationId,
          userId: existing.userId,
        },
      },
    });

    if (!membership || !membership.isActive) {
      throw new AppError(403, 'MEMBERSHIP_INACTIVE', 'Organization membership inactive');
    }

    const newRefreshToken = generateOpaqueToken(32);
    const newSession = await prisma.$transaction(async (tx) => {
      const created = await tx.userSession.create({
        data: {
          userId: existing.userId,
          organizationId: existing.organizationId,
          refreshTokenHash: hashToken(newRefreshToken),
          userAgent: req.headers['user-agent']?.slice(0, 255) || null,
          ipAddress: req.ip || null,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      });
      await tx.userSession.update({
        where: { id: existing.id },
        data: { revokedAt: new Date(), replacedById: created.id },
      });
      return created;
    });

    const accessToken = signAccessToken({
      sub: existing.user.id,
      email: existing.user.email,
      orgId: existing.organizationId,
      role: membership.role as UserRole,
      sessionId: newSession.id,
    });
    const csrfToken = generateOpaqueToken(16);
    setAuthCookies(res, accessToken, newRefreshToken, csrfToken);

    res.json({ accessToken, csrfToken });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', authenticate, async (req, res, next) => {
  try {
    await prisma.userSession.updateMany({
      where: { id: req.auth!.sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    res.clearCookie('cs_access_token', { path: '/' });
    res.clearCookie('cs_refresh_token', { path: '/api/v1/auth' });
    res.clearCookie('cs_csrf_token', { path: '/' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', authenticate, async (req, res, next) => {
  try {
    const memberships = await prisma.organizationMembership.findMany({
      where: { userId: req.auth!.userId, isActive: true },
      include: { organization: { select: { id: true, name: true, slug: true, aiEnabled: true } } },
    });
    res.json({
      user: {
        id: req.auth!.userId,
        email: req.auth!.email,
        fullName: req.auth!.fullName,
        role: req.auth!.role,
        organizationId: req.auth!.orgId,
        organizationName: req.auth!.orgName,
      },
      organizations: memberships.map((m) => ({
        id: m.organization.id,
        name: m.organization.name,
        slug: m.organization.slug,
        role: m.role,
        aiEnabled: m.organization.aiEnabled,
      })),
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/switch-org', authenticate, async (req, res, next) => {
  try {
    const schema = z.object({ organizationId: z.string().uuid() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Valid organizationId required');

    const membership = await prisma.organizationMembership.findUnique({
      where: {
        organizationId_userId: {
          organizationId: parsed.data.organizationId,
          userId: req.auth!.userId,
        },
      },
      include: { organization: true },
    });
    if (!membership || !membership.isActive) {
      throw new AppError(403, 'FORBIDDEN', 'No active membership in target organization');
    }

    const refreshToken = generateOpaqueToken(32);
    const session = await prisma.userSession.create({
      data: {
        userId: req.auth!.userId,
        organizationId: membership.organizationId,
        refreshTokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });
    const accessToken = signAccessToken({
      sub: req.auth!.userId,
      email: req.auth!.email,
      orgId: membership.organizationId,
      role: membership.role as UserRole,
      sessionId: session.id,
    });
    const csrfToken = generateOpaqueToken(16);
    setAuthCookies(res, accessToken, refreshToken, csrfToken);

    res.json({
      organizationId: membership.organizationId,
      organizationName: membership.organization.name,
      role: membership.role,
      accessToken,
      csrfToken,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/forgot-password', async (req, res, next) => {
  try {
    const schema = z.object({ email: z.string().email() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Valid email required');

    const user = await prisma.user.findUnique({
      where: { email: parsed.data.email.trim().toLowerCase() },
      include: { memberships: { take: 1 } },
    });

    if (user && user.isActive && user.memberships[0]) {
      const rawToken = generateOpaqueToken(24);
      await prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(rawToken),
          expiresAt: new Date(Date.now() + env.PASSWORD_RESET_TTL_MINUTES * 60 * 1000),
        },
      });
      const resetLink = `${env.FRONTEND_URL}/reset-password?token=${rawToken}`;
      await sendTransactionalEmail({
        organizationId: user.memberships[0].organizationId,
        to: user.email,
        subject: 'Reset your ClientSphere password',
        htmlContent: buildBrandedEmailHtml(
          'Password Reset Request',
          `<p>Click below to reset your password (expires in ${env.PASSWORD_RESET_TTL_MINUTES} minutes):</p>
           <p><a href="${resetLink}" style="color:#10b981;">Reset Password</a></p>`
        ),
        templateName: 'password_reset',
      });
    }

    // Always return generic success to prevent user enumeration
    res.json({ ok: true, message: 'If an account exists, a password reset link has been queued.' });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/reset-password', async (req, res, next) => {
  try {
    const schema = z.object({
      token: z.string().min(16),
      newPassword: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid reset payload');

    const tokenRecord = await prisma.passwordResetToken.findUnique({
      where: { tokenHash: hashToken(parsed.data.token) },
    });

    if (!tokenRecord || tokenRecord.usedAt || tokenRecord.expiresAt < new Date()) {
      throw new AppError(400, 'INVALID_TOKEN', 'Reset token is invalid or expired');
    }

    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
    await prisma.$transaction([
      prisma.user.update({ where: { id: tokenRecord.userId }, data: { passwordHash } }),
      prisma.passwordResetToken.update({ where: { id: tokenRecord.id }, data: { usedAt: new Date() } }),
      prisma.userSession.updateMany({ where: { userId: tokenRecord.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);

    res.json({ ok: true, message: 'Password updated and existing sessions revoked.' });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/activate-invitation', async (req, res, next) => {
  try {
    const parsed = activateInvitationSchema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid activation payload');

    const inv = await prisma.staffInvitation.findUnique({
      where: { tokenHash: hashToken(parsed.data.token) },
    });

    if (!inv || inv.status !== 'PENDING' || inv.expiresAt < new Date()) {
      throw new AppError(400, 'INVALID_INVITATION', 'Invitation is invalid, expired, or already used');
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const fullName = parsed.data.fullName || inv.fullName;

    const result = await prisma.$transaction(async (tx) => {
      let user = await tx.user.findUnique({ where: { email: inv.email.toLowerCase() } });
      if (!user) {
        user = await tx.user.create({
          data: {
            email: inv.email.toLowerCase(),
            fullName,
            passwordHash,
            isActive: true,
          },
        });
      } else {
        user = await tx.user.update({
          where: { id: user.id },
          data: { fullName, passwordHash, isActive: true },
        });
      }

      const membership = await tx.organizationMembership.upsert({
        where: {
          organizationId_userId: { organizationId: inv.organizationId, userId: user.id },
        },
        update: { role: inv.role, isActive: true },
        create: {
          organizationId: inv.organizationId,
          userId: user.id,
          role: inv.role,
          isActive: true,
        },
      });

      if (inv.teamId) {
        await tx.teamMember.upsert({
          where: { teamId_membershipId: { teamId: inv.teamId, membershipId: membership.id } },
          update: {},
          create: { teamId: inv.teamId, membershipId: membership.id },
        });
      }

      await tx.staffInvitation.update({
        where: { id: inv.id },
        data: { status: 'ACCEPTED', acceptedAt: new Date() },
      });

      return { user, membership };
    });

    await recordAuditLog({
      organizationId: inv.organizationId,
      actorId: result.user.id,
      action: 'STAFF_INVITATION_ACCEPTED',
      entityType: 'StaffInvitation',
      entityId: inv.id,
      requestId: req.requestId,
    });

    res.json({ ok: true, email: result.user.email, role: result.membership.role });
  } catch (err) {
    next(err);
  }
});
