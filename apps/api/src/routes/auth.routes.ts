import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import {
  activateInvitationSchema,
  loginSchema,
  registerOrganizationSchema,
  updateProfileSchema,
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
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many sign-in attempts. Please wait a few minutes and try again.' } },
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many registration attempts. Please try again later.' } },
});

function setAuthCookies(res: any, accessToken: string, refreshToken: string, csrfToken: string, rememberMe = true) {
  const isProd = env.NODE_ENV === 'production';
  const refreshAge = rememberMe ? 7 * 24 * 60 * 60 * 1000 : undefined;
  res.cookie('cs_access_token', accessToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    ...(rememberMe ? { maxAge: 45 * 60 * 1000 } : {}),
    path: '/',
  });
  res.cookie('cs_refresh_token', refreshToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    ...(refreshAge ? { maxAge: refreshAge } : {}),
    path: '/api/v1/auth',
  });
  res.cookie('cs_csrf_token', csrfToken, {
    httpOnly: false,
    secure: isProd,
    sameSite: 'lax',
    ...(refreshAge ? { maxAge: refreshAge } : {}),
    path: '/',
  });
}

function clearAuthCookies(res: any) {
  const isProd = env.NODE_ENV === 'production';
  res.clearCookie('cs_access_token', { path: '/', httpOnly: true, secure: isProd, sameSite: 'lax' });
  res.clearCookie('cs_refresh_token', { path: '/api/v1/auth', httpOnly: true, secure: isProd, sameSite: 'lax' });
  res.clearCookie('cs_csrf_token', { path: '/', httpOnly: false, secure: isProd, sameSite: 'lax' });
}

authRouter.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Please enter a valid work email and password.');
    }

    // Revoke any previous session cookie so account switching never reuses an old session
    const prevRefresh = req.cookies?.cs_refresh_token as string | undefined;
    if (prevRefresh) {
      await prisma.userSession
        .updateMany({
          where: { refreshTokenHash: hashToken(prevRefresh), revokedAt: null },
          data: { revokedAt: new Date() },
        })
        .catch(() => {});
    }

    const email = parsed.data.email.trim().toLowerCase();
    if (
      env.NODE_ENV === 'production' &&
      process.env.ALLOW_DEMO_ACCOUNTS_IN_PROD !== 'true' &&
      email.endsWith('.clientsphere.test')
    ) {
      throw new AppError(403, 'DEMO_DISABLED', 'Public demo accounts are disabled in production.');
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        memberships: {
          where: { isActive: true },
          include: { organization: { select: { id: true, name: true, slug: true, status: true } } },
        },
      },
    });

    if (!user || !user.isActive) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password. Please try again.');
    }

    const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password. Please try again.');
    }

    const refreshToken = generateOpaqueToken(32);
    const ttlDays = parsed.data.rememberMe ? 7 : 1;

    // Platform Super Admin (independent of customer organizations)
    if (user.isSuperAdmin) {
      const session = await prisma.userSession.create({
        data: {
          userId: user.id,
          organizationId: null,
          refreshTokenHash: hashToken(refreshToken),
          userAgent: req.headers['user-agent']?.slice(0, 255) || null,
          ipAddress: req.ip || null,
          expiresAt: new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000),
        },
      });
      const accessToken = signAccessToken({
        sub: user.id,
        email: user.email,
        orgId: 'PLATFORM',
        role: UserRole.CRM_ADMIN,
        sessionId: session.id,
        isSuperAdmin: true,
      });
      const csrfToken = generateOpaqueToken(16);
      setAuthCookies(res, accessToken, refreshToken, csrfToken, parsed.data.rememberMe);

      await prisma.platformAuditLog.create({
        data: {
          actorId: user.id,
          action: 'SUPER_ADMIN_LOGIN',
          targetType: 'UserSession',
          targetId: session.id,
        },
      });

      return res.json({
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          phone: user.phone,
          role: 'SUPER_ADMIN',
          isSuperAdmin: true,
          organizationId: 'PLATFORM',
          organizationName: 'ClientSphere Platform',
        },
        organizations: [],
        accessToken,
        csrfToken,
      });
    }

    const primaryMembership = user.memberships[0];
    if (!primaryMembership) {
      throw new AppError(403, 'NO_MEMBERSHIP', 'Your account does not belong to any active workspace.');
    }

    if (primaryMembership.organization.status === 'SUSPENDED') {
      throw new AppError(403, 'ORG_SUSPENDED', 'Your organization is currently suspended. Please contact platform support.');
    }

    if (primaryMembership.organization.status === 'PENDING_VERIFICATION') {
      throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Please verify your work email before signing in.');
    }

    const session = await prisma.userSession.create({
      data: {
        userId: user.id,
        organizationId: primaryMembership.organizationId,
        refreshTokenHash: hashToken(refreshToken),
        userAgent: req.headers['user-agent']?.slice(0, 255) || null,
        ipAddress: req.ip || null,
        expiresAt: new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000),
      },
    });

    const accessToken = signAccessToken({
      sub: user.id,
      email: user.email,
      orgId: primaryMembership.organizationId,
      role: primaryMembership.role as UserRole,
      sessionId: session.id,
      isSuperAdmin: false,
    });

    const csrfToken = generateOpaqueToken(16);
    setAuthCookies(res, accessToken, refreshToken, csrfToken, parsed.data.rememberMe);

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
        phone: user.phone,
        role: primaryMembership.role,
        isSuperAdmin: false,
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

authRouter.post('/register', registerLimiter, async (req, res, next) => {
  try {
    const platformSetting = await prisma.platformSetting.findUnique({ where: { key: 'platform_config' } });
    const cfg = (platformSetting?.valueJson || {}) as Record<string, any>;
    if (cfg.publicRegistrationEnabled === false) {
      throw new AppError(403, 'REGISTRATION_DISABLED', 'Public organization registration is currently paused.');
    }

    const parsed = registerOrganizationSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message || 'Please check your registration details.');
    }

    const email = parsed.data.email.trim().toLowerCase();
    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      throw new AppError(409, 'EMAIL_EXISTS', 'This email address is already registered.');
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const slugBase = parsed.data.organizationName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'org';
    const slug = `${slugBase}-${generateOpaqueToken(3)}`;
    const rawVerifyToken = generateOpaqueToken(24);

    const created = await prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name: parsed.data.organizationName.trim(),
          slug,
          status: 'PENDING_VERIFICATION',
          timezone: 'Asia/Kolkata',
          currency: 'INR',
          aiEnabled: true,
        },
      });

      const user = await tx.user.create({
        data: {
          email,
          fullName: parsed.data.fullName.trim(),
          phone: parsed.data.phone?.trim() || null,
          passwordHash,
          isSuperAdmin: false,
          isActive: true,
        },
      });

      const membership = await tx.organizationMembership.create({
        data: {
          organizationId: org.id,
          userId: user.id,
          role: UserRole.CRM_ADMIN,
          isActive: true,
        },
      });

      const team = await tx.team.create({
        data: {
          organizationId: org.id,
          name: 'Sales Team',
          description: 'Default sales team',
        },
      });

      await tx.teamMember.create({
        data: { teamId: team.id, membershipId: membership.id, isLead: true },
      });

      const pipeline = await tx.pipeline.create({
        data: { organizationId: org.id, name: 'Standard Sales Pipeline', isDefault: true },
      });

      const stages = [
        { name: 'Discovery', orderIndex: 1, probability: 15, isWon: false, isLost: false },
        { name: 'Qualification', orderIndex: 2, probability: 35, isWon: false, isLost: false },
        { name: 'Proposal', orderIndex: 3, probability: 60, isWon: false, isLost: false },
        { name: 'Negotiation', orderIndex: 4, probability: 80, isWon: false, isLost: false },
        { name: 'Closed Won', orderIndex: 5, probability: 100, isWon: true, isLost: false },
        { name: 'Closed Lost', orderIndex: 6, probability: 0, isWon: false, isLost: true },
      ];
      await tx.pipelineStage.createMany({
        data: stages.map((s) => ({ ...s, pipelineId: pipeline.id })),
      });

      await tx.leadSource.createMany({
        data: [
          { organizationId: org.id, name: 'Website Enquiry', channel: 'WEB' },
          { organizationId: org.id, name: 'Referral', channel: 'REFERRAL' },
          { organizationId: org.id, name: 'CSV Import', channel: 'IMPORT' },
        ],
      });

      await tx.emailVerificationToken.create({
        data: {
          userId: user.id,
          organizationId: org.id,
          tokenHash: hashToken(rawVerifyToken),
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });

      await tx.platformAuditLog.create({
        data: {
          actorId: user.id,
          action: 'ORGANIZATION_REGISTERED',
          targetType: 'Organization',
          targetId: org.id,
          metadataJson: { organizationName: org.name, adminEmail: email },
        },
      });

      return { org, user };
    }, { timeout: 20000, maxWait: 10000 });

    const verifyLink = `${env.FRONTEND_URL}/verify-email?token=${rawVerifyToken}`;
    const emailLog = await sendTransactionalEmail({
      organizationId: created.org.id,
      to: email,
      subject: `Verify your ClientSphere workspace — ${created.org.name}`,
      htmlContent: buildBrandedEmailHtml(
        'Verify Your Work Email',
        `<p>Hello ${created.user.fullName},</p>
         <p>Welcome to ClientSphere! Click below to verify your email and activate <strong>${created.org.name}</strong>:</p>
         <p><a href="${verifyLink}" style="color:#6d5df6;font-weight:600;">Verify Email &amp; Activate Workspace</a></p>`
      ),
      templateName: 'organization_verification',
    });

    res.status(201).json({
      ok: true,
      organizationId: created.org.id,
      organizationName: created.org.name,
      emailDeliveryStatus: emailLog.status,
      ...(env.NODE_ENV !== 'production' ? { verificationToken: rawVerifyToken } : {}),
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/verify-email', async (req, res, next) => {
  try {
    const schema = z.object({ token: z.string().min(16) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Valid verification token required.');

    const record = await prisma.emailVerificationToken.findUnique({
      where: { tokenHash: hashToken(parsed.data.token) },
    });

    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new AppError(400, 'INVALID_TOKEN', 'Verification link is invalid or has expired.');
    }

    await prisma.$transaction([
      prisma.emailVerificationToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
      prisma.user.update({ where: { id: record.userId }, data: { emailVerifiedAt: new Date() } }),
      prisma.organization.update({ where: { id: record.organizationId }, data: { status: 'ACTIVE' } }),
      prisma.platformAuditLog.create({
        data: {
          actorId: record.userId,
          action: 'ORGANIZATION_VERIFIED',
          targetType: 'Organization',
          targetId: record.organizationId,
        },
      }),
    ]);

    res.json({ ok: true, message: 'Email verified and workspace activated. You can now sign in.' });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/resend-verification', registerLimiter, async (req, res, next) => {
  try {
    const schema = z.object({ email: z.string().email() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Valid email required.');

    const email = parsed.data.email.trim().toLowerCase();
    if (
      env.NODE_ENV === 'production' &&
      process.env.ALLOW_DEMO_ACCOUNTS_IN_PROD !== 'true' &&
      email.endsWith('.clientsphere.test')
    ) {
      throw new AppError(403, 'DEMO_DISABLED', 'Public demo accounts are disabled in production.');
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: { memberships: { include: { organization: true }, take: 1 } },
    });

    if (user && user.memberships[0]?.organization.status === 'PENDING_VERIFICATION') {
      const org = user.memberships[0].organization;
      const rawVerifyToken = generateOpaqueToken(24);
      await prisma.emailVerificationToken.create({
        data: {
          userId: user.id,
          organizationId: org.id,
          tokenHash: hashToken(rawVerifyToken),
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });
      const verifyLink = `${env.FRONTEND_URL}/verify-email?token=${rawVerifyToken}`;
      await sendTransactionalEmail({
        organizationId: org.id,
        to: email,
        subject: `Verify your ClientSphere workspace — ${org.name}`,
        htmlContent: buildBrandedEmailHtml(
          'Verify Your Work Email',
          `<p>Hello ${user.fullName},</p><p><a href="${verifyLink}">Verify Email &amp; Activate Workspace</a></p>`
        ),
        templateName: 'organization_verification',
      });
    }

    res.json({ ok: true, message: 'If your workspace is pending verification, a new email has been sent.' });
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
        await prisma.userSession.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Session expired. Please sign in again.');
    }

    if (existing.user.isSuperAdmin && !existing.organizationId) {
      const newRefreshToken = generateOpaqueToken(32);
      const newSession = await prisma.$transaction(async (tx) => {
        const created = await tx.userSession.create({
          data: {
            userId: existing.userId,
            organizationId: null,
            refreshTokenHash: hashToken(newRefreshToken),
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
        });
        await tx.userSession.update({ where: { id: existing.id }, data: { revokedAt: new Date(), replacedById: created.id } });
        return created;
      });
      const accessToken = signAccessToken({
        sub: existing.user.id,
        email: existing.user.email,
        orgId: 'PLATFORM',
        role: UserRole.CRM_ADMIN,
        sessionId: newSession.id,
        isSuperAdmin: true,
      });
      const csrfToken = generateOpaqueToken(16);
      setAuthCookies(res, accessToken, newRefreshToken, csrfToken);
      return res.json({ accessToken, csrfToken });
    }

    if (!existing.organizationId) {
      throw new AppError(403, 'MEMBERSHIP_INACTIVE', 'Organization membership inactive');
    }

    const membership = await prisma.organizationMembership.findUnique({
      where: {
        organizationId_userId: {
          organizationId: existing.organizationId,
          userId: existing.userId,
        },
      },
      include: { organization: { select: { status: true } } },
    });

    if (!membership || !membership.isActive || membership.organization.status === 'SUSPENDED') {
      throw new AppError(403, 'MEMBERSHIP_INACTIVE', 'Organization membership inactive or suspended');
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
      isSuperAdmin: false,
    });
    const csrfToken = generateOpaqueToken(16);
    setAuthCookies(res, accessToken, newRefreshToken, csrfToken);

    res.json({ accessToken, csrfToken });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', async (req, res, next) => {
  try {
    const refreshToken = req.cookies?.cs_refresh_token as string | undefined;
    if (refreshToken) {
      await prisma.userSession
        .updateMany({
          where: { refreshTokenHash: hashToken(refreshToken), revokedAt: null },
          data: { revokedAt: new Date() },
        })
        .catch(() => {});
    }
    const accessToken = req.cookies?.cs_access_token as string | undefined;
    if (accessToken) {
      try {
        const { verifyAccessToken } = await import('../lib/jwt');
        const payload = verifyAccessToken(accessToken);
        if (payload?.sessionId) {
          await prisma.userSession
            .updateMany({
              where: { id: payload.sessionId, revokedAt: null },
              data: { revokedAt: new Date() },
            })
            .catch(() => {});
        }
      } catch {
        // Best-effort revocation even when access token is expired
      }
    }
    clearAuthCookies(res);
    res.json({ ok: true });
  } catch (err) {
    clearAuthCookies(res);
    next(err);
  }
});

authRouter.get('/me', authenticate, async (req, res, next) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    if (req.auth!.isSuperAdmin) {
      return res.json({
        user: {
          id: req.auth!.userId,
          email: req.auth!.email,
          fullName: req.auth!.fullName,
          phone: req.auth!.phone,
          role: 'SUPER_ADMIN',
          isSuperAdmin: true,
          organizationId: 'PLATFORM',
          organizationName: 'ClientSphere Platform',
        },
        organizations: [],
      });
    }

    const memberships = await prisma.organizationMembership.findMany({
      where: { userId: req.auth!.userId, isActive: true, organization: { status: 'ACTIVE' } },
      include: { organization: { select: { id: true, name: true, slug: true, aiEnabled: true } } },
    });
    res.json({
      user: {
        id: req.auth!.userId,
        email: req.auth!.email,
        fullName: req.auth!.fullName,
        phone: req.auth!.phone,
        role: req.auth!.role,
        isSuperAdmin: false,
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

authRouter.patch('/profile', authenticate, async (req, res, next) => {
  try {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Please enter a valid full name.');
    }

    const updated = await prisma.user.update({
      where: { id: req.auth!.userId },
      data: {
        fullName: parsed.data.fullName.trim(),
        phone: parsed.data.phone?.trim() || null,
      },
      select: { id: true, email: true, fullName: true, phone: true },
    });

    res.json({ user: updated });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/change-password', authenticate, async (req, res, next) => {
  try {
    const schema = z.object({ currentPassword: z.string().min(6), newPassword: z.string().min(8).max(128) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'New password must be at least 8 characters.');

    const user = await prisma.user.findUnique({ where: { id: req.auth!.userId } });
    if (!user) throw new AppError(404, 'NOT_FOUND', 'User not found');

    const valid = await bcrypt.compare(parsed.data.currentPassword, user.passwordHash);
    if (!valid) throw new AppError(400, 'INVALID_PASSWORD', 'Current password is incorrect.');

    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });

    res.json({ ok: true, message: 'Password updated successfully.' });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/switch-org', authenticate, async (req, res, next) => {
  try {
    if (req.auth!.isSuperAdmin) {
      throw new AppError(403, 'FORBIDDEN', 'Super Admin operates at the platform level');
    }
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
    if (!membership || !membership.isActive || membership.organization.status !== 'ACTIVE') {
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
      isSuperAdmin: false,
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
           <p><a href="${resetLink}" style="color:#6d5df6;">Reset Password</a></p>`
        ),
        templateName: 'password_reset',
      });
    }

    res.json({ ok: true, message: 'If an account exists, a password reset link has been sent.' });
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
      throw new AppError(400, 'INVALID_TOKEN', 'Reset link is invalid or expired.');
    }

    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
    await prisma.$transaction([
      prisma.user.update({ where: { id: tokenRecord.userId }, data: { passwordHash } }),
      prisma.passwordResetToken.update({ where: { id: tokenRecord.id }, data: { usedAt: new Date() } }),
      prisma.userSession.updateMany({ where: { userId: tokenRecord.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);

    res.json({ ok: true, message: 'Password updated successfully. Please sign in.' });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/invitation-preview', async (req, res, next) => {
  try {
    const token = String(req.query.token || '');
    if (!token || token.length < 16) {
      throw new AppError(400, 'INVALID_INVITATION', 'Invitation link is invalid.');
    }

    const inv = await prisma.staffInvitation.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { organization: { select: { name: true } } },
    });

    if (!inv) {
      throw new AppError(404, 'INVALID_INVITATION', 'Invitation not found or invalid.');
    }
    if (inv.status === 'ACCEPTED') {
      return res.json({ status: 'ACCEPTED', email: inv.email, fullName: inv.fullName, organizationName: inv.organization.name });
    }
    if (inv.status !== 'PENDING' || inv.expiresAt < new Date()) {
      throw new AppError(400, 'EXPIRED_INVITATION', 'This invitation has expired or been revoked.');
    }

    res.json({
      status: 'PENDING',
      fullName: inv.fullName,
      email: inv.email,
      role: inv.role,
      organizationName: inv.organization.name,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/activate-invitation', async (req, res, next) => {
  try {
    const parsed = activateInvitationSchema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid activation details.');

    const inv = await prisma.staffInvitation.findUnique({
      where: { tokenHash: hashToken(parsed.data.token) },
    });

    if (!inv || inv.status !== 'PENDING' || inv.expiresAt < new Date()) {
      throw new AppError(400, 'INVALID_INVITATION', 'Invitation link is invalid, expired, or already used.');
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const fullName = parsed.data.fullName?.trim() || inv.fullName;

    const result = await prisma.$transaction(async (tx) => {
      let user = await tx.user.findUnique({ where: { email: inv.email.toLowerCase() } });
      if (!user) {
        user = await tx.user.create({
          data: {
            email: inv.email.toLowerCase(),
            fullName,
            phone: inv.phone ?? null,
            passwordHash,
            isActive: true,
            emailVerifiedAt: new Date(),
          },
        });
      } else {
        user = await tx.user.update({
          where: { id: user.id },
          data: { fullName, phone: inv.phone ?? user.phone, passwordHash, isActive: true, emailVerifiedAt: new Date() },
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

    res.json({ ok: true, fullName: result.user.fullName, email: result.user.email, role: result.membership.role });
  } catch (err) {
    next(err);
  }
});
