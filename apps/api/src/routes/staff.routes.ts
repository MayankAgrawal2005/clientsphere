import { Router } from 'express';
import { inviteStaffSchema, UserRole } from '@clientsphere/shared';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/error';
import { generateOpaqueToken, hashToken } from '../lib/jwt';
import { env } from '../config/env';
import { buildBrandedEmailHtml, sendTransactionalEmail } from '../services/brevo.service';
import { recordAuditLog } from '../services/audit.service';

export const staffRouter = Router();
staffRouter.use(authenticate);

staffRouter.get('/', async (req, res, next) => {
  try {
    const [memberships, invitations, teams] = await Promise.all([
      prisma.organizationMembership.findMany({
        where: { organizationId: req.auth!.orgId },
        include: {
          user: { select: { id: true, email: true, fullName: true, phone: true, isActive: true, createdAt: true } },
          teamMembers: { include: { team: { select: { id: true, name: true } } } },
        },
        orderBy: { createdAt: 'asc' },
      }),
      req.auth!.role === UserRole.CRM_ADMIN
        ? prisma.staffInvitation.findMany({
            where: { organizationId: req.auth!.orgId },
            orderBy: { createdAt: 'desc' },
          })
        : Promise.resolve([]),
      prisma.team.findMany({ where: { organizationId: req.auth!.orgId }, orderBy: { name: 'asc' } }),
    ]);

    res.json({
      staff: memberships.map((m) => ({
        userId: m.user.id,
        email: m.user.email,
        fullName: m.user.fullName,
        phone: m.user.phone,
        role: m.role,
        isActive: m.isActive && m.user.isActive,
        joinedAt: m.createdAt,
        teams: m.teamMembers.map((tm) => tm.team),
      })),
      invitations,
      teams,
    });
  } catch (err) {
    next(err);
  }
});

staffRouter.post('/invite', requirePermission('staff:manage'), async (req, res, next) => {
  try {
    const parsed = inviteStaffSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message || 'Please check the invitation details.');
    }

    const email = parsed.data.email.trim().toLowerCase();
    const rawToken = generateOpaqueToken(24);
    const expiresAt = new Date(Date.now() + env.INVITATION_TTL_HOURS * 3600 * 1000);

    const invitation = await prisma.staffInvitation.create({
      data: {
        organizationId: req.auth!.orgId,
        email,
        fullName: parsed.data.fullName.trim(),
        phone: parsed.data.phone?.trim() || null,
        designation: parsed.data.designation?.trim() || null,
        role: parsed.data.role,
        teamId: parsed.data.teamId ?? null,
        tokenHash: hashToken(rawToken),
        invitedById: req.auth!.userId,
        expiresAt,
      },
    });

    const activationLink = `${env.FRONTEND_URL}/activate-invite?token=${rawToken}`;
    const emailLog = await sendTransactionalEmail({
      organizationId: req.auth!.orgId,
      to: email,
      subject: `You are invited to join ${req.auth!.orgName} on ClientSphere`,
      htmlContent: buildBrandedEmailHtml(
        'Team Invitation',
        `<p>Hello ${parsed.data.fullName},</p>
         <p>You have been invited to join <strong>${req.auth!.orgName}</strong> on ClientSphere.</p>
         <p><a href="${activationLink}" style="color:#6d5df6;font-weight:600;">Activate Your Account</a></p>`
      ),
      templateName: 'staff_invitation',
    });

    await recordAuditLog({
      organizationId: req.auth!.orgId,
      actorId: req.auth!.userId,
      action: 'STAFF_INVITED',
      entityType: 'StaffInvitation',
      entityId: invitation.id,
      metadata: { email, role: parsed.data.role },
      requestId: req.requestId,
    });

    res.status(201).json({
      invitation,
      emailDeliveryStatus: emailLog.status,
      ...(env.NODE_ENV !== 'production' && !env.BREVO_API_KEY ? { devActivationLink: activationLink } : {}),
    });
  } catch (err) {
    next(err);
  }
});

staffRouter.post('/invitations/:id/resend', requirePermission('staff:manage'), async (req, res, next) => {
  try {
    const inv = await prisma.staffInvitation.findFirst({
      where: { id: String(req.params.id), organizationId: req.auth!.orgId, status: 'PENDING' },
    });
    if (!inv) throw new AppError(404, 'NOT_FOUND', 'Pending invitation not found.');

    const rawToken = generateOpaqueToken(24);
    const updated = await prisma.staffInvitation.update({
      where: { id: inv.id },
      data: {
        tokenHash: hashToken(rawToken),
        expiresAt: new Date(Date.now() + env.INVITATION_TTL_HOURS * 3600 * 1000),
      },
    });

    const activationLink = `${env.FRONTEND_URL}/activate-invite?token=${rawToken}`;
    const emailLog = await sendTransactionalEmail({
      organizationId: req.auth!.orgId,
      to: inv.email,
      subject: `Reminder: Join ${req.auth!.orgName} on ClientSphere`,
      htmlContent: buildBrandedEmailHtml(
        'Team Invitation Reminder',
        `<p>Hello ${inv.fullName},</p>
         <p><a href="${activationLink}" style="color:#6d5df6;font-weight:600;">Activate Your Account</a></p>`
      ),
      templateName: 'staff_invitation_resend',
    });

    res.json({ invitation: updated, emailDeliveryStatus: emailLog.status });
  } catch (err) {
    next(err);
  }
});

staffRouter.patch('/:userId', requirePermission('staff:manage'), async (req, res, next) => {
  try {
    const schema = z.object({
      role: z.nativeEnum(UserRole).optional(),
      isActive: z.boolean().optional(),
      teamId: z.string().uuid().nullable().optional(),
      fullName: z.string().min(2).max(120).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid staff update details.');

    const targetUserId = String(req.params.userId);
    const membership = await prisma.organizationMembership.findUnique({
      where: {
        organizationId_userId: { organizationId: req.auth!.orgId, userId: targetUserId },
      },
    });
    if (!membership) throw new AppError(404, 'NOT_FOUND', 'Staff member not found in organization.');

    // Prevent removing/deactivating the last active CRM Administrator
    const demotingAdmin =
      membership.role === UserRole.CRM_ADMIN &&
      ((parsed.data.isActive === false) || (parsed.data.role && parsed.data.role !== UserRole.CRM_ADMIN));

    if (demotingAdmin) {
      const adminCount = await prisma.organizationMembership.count({
        where: { organizationId: req.auth!.orgId, role: UserRole.CRM_ADMIN, isActive: true },
      });
      if (adminCount <= 1) {
        throw new AppError(400, 'LAST_ADMIN', 'Cannot remove or deactivate the last active CRM Administrator.');
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (parsed.data.fullName) {
        await tx.user.update({ where: { id: targetUserId }, data: { fullName: parsed.data.fullName.trim() } });
      }
      const m = await tx.organizationMembership.update({
        where: { id: membership.id },
        data: {
          ...(parsed.data.role ? { role: parsed.data.role } : {}),
          ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
        },
      });
      if (parsed.data.teamId !== undefined) {
        await tx.teamMember.deleteMany({ where: { membershipId: membership.id } });
        if (parsed.data.teamId) {
          await tx.teamMember.create({ data: { teamId: parsed.data.teamId, membershipId: membership.id } });
        }
      }
      await tx.userSession.updateMany({
        where: { organizationId: req.auth!.orgId, userId: targetUserId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return m;
    });

    await recordAuditLog({
      organizationId: req.auth!.orgId,
      actorId: req.auth!.userId,
      action: 'STAFF_UPDATED',
      entityType: 'OrganizationMembership',
      entityId: updated.id,
      metadata: parsed.data,
      requestId: req.requestId,
    });

    res.json({ membership: updated });
  } catch (err) {
    next(err);
  }
});

staffRouter.post('/teams', requirePermission('staff:manage'), async (req, res, next) => {
  try {
    const schema = z.object({ name: z.string().min(2).max(100), description: z.string().max(300).optional() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Team name is required.');

    const team = await prisma.team.create({
      data: {
        organizationId: req.auth!.orgId,
        name: parsed.data.name.trim(),
        description: parsed.data.description?.trim() || null,
      },
    });
    res.status(201).json({ team });
  } catch (err) {
    next(err);
  }
});
