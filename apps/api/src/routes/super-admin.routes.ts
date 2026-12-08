import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticate, requireSuperAdmin } from '../middleware/auth';
import { AppError } from '../middleware/error';
import { env } from '../config/env';

export const superAdminRouter = Router();
superAdminRouter.use(authenticate, requireSuperAdmin);

superAdminRouter.get('/overview', async (_req, res, next) => {
  try {
    const [
      totalOrgs,
      activeOrgs,
      pendingOrgs,
      suspendedOrgs,
      totalUsers,
      activeUsers,
      recentOrgs,
      aiRequestsCount,
      emailLogsCount,
      failedJobsCount,
      pendingJobsCount,
      settings,
    ] = await Promise.all([
      prisma.organization.count(),
      prisma.organization.count({ where: { status: 'ACTIVE' } }),
      prisma.organization.count({ where: { status: 'PENDING_VERIFICATION' } }),
      prisma.organization.count({ where: { status: 'SUSPENDED' } }),
      prisma.user.count({ where: { isSuperAdmin: false } }),
      prisma.user.count({ where: { isSuperAdmin: false, isActive: true } }),
      prisma.organization.findMany({
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: {
          _count: { select: { memberships: true } },
          memberships: {
            where: { role: 'CRM_ADMIN' },
            take: 1,
            include: { user: { select: { fullName: true, email: true } } },
          },
        },
      }),
      prisma.aIRequestLog.count(),
      prisma.emailDeliveryLog.count(),
      prisma.backgroundJob.count({ where: { status: { in: ['FAILED', 'DEAD_LETTER'] } } }),
      prisma.backgroundJob.count({ where: { status: { in: ['PENDING', 'PROCESSING'] } } }),
      prisma.platformSetting.findUnique({ where: { key: 'platform_config' } }),
    ]);

    res.json({
      metrics: {
        totalOrgs,
        activeOrgs,
        pendingOrgs,
        suspendedOrgs,
        totalUsers,
        activeUsers,
        aiRequestsCount,
        emailLogsCount,
        failedJobsCount,
        pendingJobsCount,
      },
      recentRegistrations: recentOrgs.map((o) => ({
        id: o.id,
        name: o.name,
        status: o.status,
        createdAt: o.createdAt,
        userCount: o._count.memberships,
        adminName: o.memberships[0]?.user.fullName || '—',
        adminEmail: o.memberships[0]?.user.email || '—',
      })),
      integrations: {
        database: 'Connected',
        email: env.BREVO_API_KEY ? 'Configured' : 'Not Configured',
        payments: env.PAYMENTS_ENABLED === 'true' && env.RAZORPAY_KEY_ID ? 'Configured (Test Mode)' : 'Not Configured',
        ai: env.AI_ENABLED === 'true' ? 'Active' : 'Disabled',
      },
      settings: settings?.valueJson ?? {
        publicRegistrationEnabled: true,
        aiDailyLimitPerOrg: 100,
        emailDailyLimitPerOrg: 50,
        maintenanceMode: false,
      },
    });
  } catch (err) {
    next(err);
  }
});

superAdminRouter.get('/organizations', async (req, res, next) => {
  try {
    const search = String(req.query.search || '').trim();
    const status = req.query.status ? String(req.query.status) : undefined;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));

    const where: any = {
      ...(status ? { status } : {}),
      ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}),
    };

    const [orgs, total] = await Promise.all([
      prisma.organization.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          _count: { select: { memberships: true, auditLogs: true } },
          memberships: {
            where: { role: 'CRM_ADMIN' },
            take: 1,
            include: { user: { select: { id: true, fullName: true, email: true } } },
          },
        },
      }),
      prisma.organization.count({ where }),
    ]);

    res.json({
      data: orgs.map((o) => ({
        id: o.id,
        name: o.name,
        slug: o.slug,
        status: o.status,
        suspensionReason: o.suspensionReason,
        suspendedAt: o.suspendedAt,
        createdAt: o.createdAt,
        updatedAt: o.updatedAt,
        userCount: o._count.memberships,
        activityCount: o._count.auditLogs,
        adminName: o.memberships[0]?.user.fullName || '—',
        adminEmail: o.memberships[0]?.user.email || '—',
      })),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
});

superAdminRouter.post('/organizations/:id/suspend', async (req, res, next) => {
  try {
    const schema = z.object({ reason: z.string().min(3).max(500) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'A suspension reason of at least 3 characters is required.');
    }

    const orgId = String(req.params.id);
    const org = await prisma.organization.findUnique({ where: { id: orgId } });
    if (!org) throw new AppError(404, 'NOT_FOUND', 'Organization not found');

    const updated = await prisma.$transaction(async (tx) => {
      const o = await tx.organization.update({
        where: { id: orgId },
        data: {
          status: 'SUSPENDED',
          suspensionReason: parsed.data.reason,
          suspendedAt: new Date(),
        },
      });
      await tx.userSession.updateMany({
        where: { organizationId: orgId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.platformAuditLog.create({
        data: {
          actorId: req.auth!.userId,
          action: 'ORGANIZATION_SUSPENDED',
          targetType: 'Organization',
          targetId: orgId,
          reason: parsed.data.reason,
        },
      });
      return o;
    });

    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

superAdminRouter.post('/organizations/:id/reactivate', async (req, res, next) => {
  try {
    const orgId = String(req.params.id);
    const org = await prisma.organization.findUnique({ where: { id: orgId } });
    if (!org) throw new AppError(404, 'NOT_FOUND', 'Organization not found');

    const updated = await prisma.$transaction(async (tx) => {
      const o = await tx.organization.update({
        where: { id: orgId },
        data: {
          status: 'ACTIVE',
          suspensionReason: null,
          suspendedAt: null,
        },
      });
      await tx.platformAuditLog.create({
        data: {
          actorId: req.auth!.userId,
          action: 'ORGANIZATION_REACTIVATED',
          targetType: 'Organization',
          targetId: orgId,
        },
      });
      return o;
    });

    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

superAdminRouter.get('/users', async (req, res, next) => {
  try {
    const search = String(req.query.search || '').trim();
    const users = await prisma.user.findMany({
      where: {
        isSuperAdmin: false,
        ...(search
          ? {
              OR: [
                { fullName: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        isActive: true,
        emailVerifiedAt: true,
        createdAt: true,
        memberships: {
          select: {
            role: true,
            isActive: true,
            organization: { select: { id: true, name: true, status: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ data: users });
  } catch (err) {
    next(err);
  }
});

superAdminRouter.get('/audit-logs', async (_req, res, next) => {
  try {
    const logs = await prisma.platformAuditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    res.json({ data: logs });
  } catch (err) {
    next(err);
  }
});

superAdminRouter.get('/settings', async (_req, res, next) => {
  try {
    const setting = await prisma.platformSetting.findUnique({ where: { key: 'platform_config' } });
    res.json({
      data: setting?.valueJson ?? {
        publicRegistrationEnabled: true,
        aiDailyLimitPerOrg: 100,
        emailDailyLimitPerOrg: 50,
        maintenanceMode: false,
      },
    });
  } catch (err) {
    next(err);
  }
});

superAdminRouter.patch('/settings', async (req, res, next) => {
  try {
    const schema = z.object({
      publicRegistrationEnabled: z.boolean(),
      aiDailyLimitPerOrg: z.number().int().min(0).max(10000),
      emailDailyLimitPerOrg: z.number().int().min(0).max(5000),
      maintenanceMode: z.boolean(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid platform settings');

    const updated = await prisma.platformSetting.upsert({
      where: { key: 'platform_config' },
      update: { valueJson: parsed.data, updatedById: req.auth!.userId },
      create: { key: 'platform_config', valueJson: parsed.data, updatedById: req.auth!.userId },
    });

    await prisma.platformAuditLog.create({
      data: {
        actorId: req.auth!.userId,
        action: 'PLATFORM_SETTINGS_UPDATED',
        targetType: 'PlatformSetting',
        metadataJson: parsed.data,
      },
    });

    res.json({ data: updated.valueJson });
  } catch (err) {
    next(err);
  }
});
