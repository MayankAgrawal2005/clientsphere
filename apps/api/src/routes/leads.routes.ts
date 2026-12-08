import { Router } from 'express';
import {
  ALLOWED_LEAD_TRANSITIONS,
  convertLeadSchema,
  createLeadSchema,
  LeadStatus,
  normalizeEmail,
  normalizePhone,
  updateLeadSchema,
  UserRole,
} from '@clientsphere/shared';
import { LeadStatus as PrismaLeadStatus, Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/error';
import { recordAuditLog } from '../services/audit.service';
import { emitDomainEvent } from '../services/automation.service';
import { getLeadScopeWhere } from '../lib/scope';

export const leadsRouter = Router();
leadsRouter.use(authenticate);

export function computeExplainableLeadScore(input: {
  email?: string | null;
  phone?: string | null;
  companyName?: string | null;
  jobTitle?: string | null;
  estimatedBudgetPaise?: number | null;
  consentMarketing?: boolean;
}) {
  const factors: Array<{ factor: string; points: number; reason: string }> = [];
  if (input.email) {
    const isFree = /@(gmail|yahoo|hotmail|outlook)\./i.test(input.email);
    factors.push({
      factor: isFree ? 'Personal Email' : 'Corporate Email',
      points: isFree ? 8 : 20,
      reason: isFree ? 'Consumer email domain' : 'Verified business domain',
    });
  }
  if (input.phone) {
    factors.push({ factor: 'Phone Provided', points: 10, reason: 'Direct phone contact available' });
  }
  if (input.companyName) {
    factors.push({ factor: 'Company Identified', points: 15, reason: input.companyName });
  }
  if (input.jobTitle && /(vp|director|cto|ceo|head|founder|manager)/i.test(input.jobTitle)) {
    factors.push({ factor: 'Decision Maker Title', points: 20, reason: input.jobTitle });
  }
  if (input.estimatedBudgetPaise && input.estimatedBudgetPaise >= 10000000) {
    factors.push({ factor: 'Budget >= ₹1,00,000', points: 25, reason: 'High-value opportunity potential' });
  } else if (input.estimatedBudgetPaise && input.estimatedBudgetPaise > 0) {
    factors.push({ factor: 'Budget Specified', points: 12, reason: 'Qualified budget range' });
  }
  if (input.consentMarketing) {
    factors.push({ factor: 'Marketing Consent', points: 10, reason: 'Explicit opt-in granted' });
  }
  const totalScore = Math.min(100, factors.reduce((s, f) => s + f.points, 0));
  return { totalScore, factors };
}

leadsRouter.get('/', requirePermission('lead:read'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const search = String(req.query.search || '').trim();
    const status = req.query.status ? String(req.query.status) : undefined;
    const ownerId = req.query.ownerId ? String(req.query.ownerId) : undefined;
    const unassigned = req.query.unassigned === 'true';
    const sourceId = req.query.sourceId ? String(req.query.sourceId) : undefined;
    const minScore = req.query.minScore ? Number(req.query.minScore) : undefined;

    const scopeWhere = await getLeadScopeWhere(req.auth!);

    const filters: Prisma.LeadWhereInput[] = [scopeWhere];
    if (status) filters.push({ status: status as PrismaLeadStatus });
    if (ownerId) filters.push({ ownerId });
    if (unassigned) filters.push({ ownerId: null });
    if (sourceId) filters.push({ sourceId });
    if (minScore !== undefined && !Number.isNaN(minScore)) filters.push({ score: { gte: minScore } });
    if (search) {
      filters.push({
        OR: [
          { fullName: { contains: search, mode: 'insensitive' } },
          { email: { contains: search, mode: 'insensitive' } },
          { companyName: { contains: search, mode: 'insensitive' } },
          { interestedService: { contains: search, mode: 'insensitive' } },
        ],
      });
    }

    const where: Prisma.LeadWhereInput = { AND: filters };

    const [items, total] = await Promise.all([
      prisma.lead.findMany({
        where,
        include: {
          owner: { select: { id: true, fullName: true, email: true } },
          source: { select: { id: true, name: true } },
          scoreDetails: true,
          activities: { orderBy: { occurredAt: 'desc' }, take: 1, select: { id: true, subject: true, occurredAt: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.lead.count({ where }),
    ]);

    res.json({
      data: items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
});

leadsRouter.get('/:id', requirePermission('lead:read'), async (req, res, next) => {
  try {
    const lead = await prisma.lead.findFirst({
      where: { id: String(req.params.id), organizationId: req.auth!.orgId, deletedAt: null },
      include: {
        owner: { select: { id: true, fullName: true, email: true } },
        source: true,
        campaign: true,
        scoreDetails: true,
        assignmentHistory: { orderBy: { createdAt: 'desc' } },
        activities: { orderBy: { occurredAt: 'desc' } },
        tasks: { orderBy: { dueAt: 'asc' } },
      },
    });
    if (!lead) throw new AppError(404, 'NOT_FOUND', 'Lead not found');

    if (req.auth!.role === UserRole.SALES_REP && lead.ownerId !== req.auth!.userId) {
      const share = await prisma.recordShare.findFirst({
        where: {
          organizationId: req.auth!.orgId,
          entityType: 'LEAD',
          entityId: lead.id,
          sharedWithId: req.auth!.userId,
        },
      });
      if (!share) throw new AppError(403, 'FORBIDDEN', 'You do not have access to this lead');
    }

    res.json({ data: lead });
  } catch (err) {
    next(err);
  }
});

leadsRouter.post('/', requirePermission('lead:create'), async (req, res, next) => {
  try {
    const parsed = createLeadSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid lead payload', parsed.error.flatten());
    }

    const normEmail = parsed.data.email ? normalizeEmail(parsed.data.email) : null;
    const normPhone = normalizePhone(parsed.data.phone);

    let sourceId: string | null = null;
    if (parsed.data.sourceName) {
      const src = await prisma.leadSource.upsert({
        where: { organizationId_name: { organizationId: req.auth!.orgId, name: parsed.data.sourceName } },
        update: {},
        create: { organizationId: req.auth!.orgId, name: parsed.data.sourceName },
      });
      sourceId = src.id;
    }

    const { totalScore, factors } = computeExplainableLeadScore({
      email: normEmail,
      phone: normPhone,
      companyName: parsed.data.companyName,
      jobTitle: parsed.data.jobTitle,
      estimatedBudgetPaise: parsed.data.estimatedBudgetPaise,
      consentMarketing: parsed.data.consentMarketing,
    });

    const lead = await prisma.lead.create({
      data: {
        organizationId: req.auth!.orgId,
        fullName: parsed.data.fullName,
        email: parsed.data.email ?? null,
        normalizedEmail: normEmail,
        phone: parsed.data.phone ?? null,
        normalizedPhone: normPhone,
        companyName: parsed.data.companyName ?? null,
        jobTitle: parsed.data.jobTitle ?? null,
        sourceId,
        campaignId: parsed.data.campaignId ?? null,
        interestedService: parsed.data.interestedService ?? null,
        estimatedBudgetPaise: parsed.data.estimatedBudgetPaise ?? null,
        consentMarketing: parsed.data.consentMarketing,
        notes: parsed.data.notes ?? null,
        nextFollowUpAt: parsed.data.nextFollowUpAt ? new Date(parsed.data.nextFollowUpAt) : null,
        ownerId: req.auth!.role === UserRole.SALES_REP ? req.auth!.userId : null,
        score: totalScore,
        scoreDetails: {
          create: {
            organizationId: req.auth!.orgId,
            totalScore,
            factorsJson: factors as Prisma.InputJsonValue,
          },
        },
      },
      include: { scoreDetails: true },
    });

    await recordAuditLog({
      organizationId: req.auth!.orgId,
      actorId: req.auth!.userId,
      action: 'LEAD_CREATED',
      entityType: 'Lead',
      entityId: lead.id,
      requestId: req.requestId,
    });

    await emitDomainEvent({
      organizationId: req.auth!.orgId,
      eventType: 'LEAD_CREATED',
      payload: { leadId: lead.id, score: totalScore, ownerId: lead.ownerId, email: lead.email },
    });

    res.status(201).json({ data: lead });
  } catch (err) {
    next(err);
  }
});

leadsRouter.patch('/:id', requirePermission('lead:update'), async (req, res, next) => {
  try {
    const parsed = updateLeadSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid lead update payload', parsed.error.flatten());
    }

    const existing = await prisma.lead.findFirst({
      where: { id: String(req.params.id), organizationId: req.auth!.orgId, deletedAt: null },
    });
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Lead not found');

    if (req.auth!.role === UserRole.SALES_REP && existing.ownerId !== req.auth!.userId) {
      throw new AppError(403, 'FORBIDDEN', 'Sales reps can only update their own leads');
    }

    if (parsed.data.version !== undefined && parsed.data.version !== existing.version) {
      throw new AppError(409, 'CONFLICT', 'Lead was modified by another user. Refresh and retry.');
    }

    if (parsed.data.status && parsed.data.status !== existing.status) {
      const allowed = ALLOWED_LEAD_TRANSITIONS[existing.status as LeadStatus] || [];
      if (!allowed.includes(parsed.data.status)) {
        throw new AppError(
          400,
          'INVALID_TRANSITION',
          `Cannot transition lead from ${existing.status} to ${parsed.data.status}`
        );
      }
    }

    if (parsed.data.ownerId !== undefined && parsed.data.ownerId !== existing.ownerId) {
      if (![UserRole.CRM_ADMIN, UserRole.SALES_MANAGER, UserRole.MARKETING_USER].includes(req.auth!.role)) {
        throw new AppError(403, 'FORBIDDEN', 'Not authorized to reassign leads');
      }
    }

    const { totalScore, factors } = computeExplainableLeadScore({
      email: parsed.data.email ?? existing.normalizedEmail,
      phone: parsed.data.phone ?? existing.normalizedPhone,
      companyName: parsed.data.companyName ?? existing.companyName,
      jobTitle: parsed.data.jobTitle ?? existing.jobTitle,
      estimatedBudgetPaise: parsed.data.estimatedBudgetPaise ?? existing.estimatedBudgetPaise,
      consentMarketing: parsed.data.consentMarketing ?? existing.consentMarketing,
    });

    const updated = await prisma.$transaction(async (tx) => {
      const lead = await tx.lead.update({
        where: { id: existing.id },
        data: {
          ...(parsed.data.fullName ? { fullName: parsed.data.fullName } : {}),
          ...(parsed.data.email !== undefined
            ? { email: parsed.data.email, normalizedEmail: parsed.data.email ? normalizeEmail(parsed.data.email) : null }
            : {}),
          ...(parsed.data.phone !== undefined
            ? { phone: parsed.data.phone, normalizedPhone: normalizePhone(parsed.data.phone) }
            : {}),
          ...(parsed.data.companyName !== undefined ? { companyName: parsed.data.companyName } : {}),
          ...(parsed.data.jobTitle !== undefined ? { jobTitle: parsed.data.jobTitle } : {}),
          ...(parsed.data.status ? { status: parsed.data.status as PrismaLeadStatus } : {}),
          ...(parsed.data.ownerId !== undefined ? { ownerId: parsed.data.ownerId } : {}),
          ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
          score: totalScore,
          version: { increment: 1 },
        },
      });

      await tx.leadScore.upsert({
        where: { leadId: lead.id },
        update: { totalScore, factorsJson: factors as Prisma.InputJsonValue, calculatedAt: new Date() },
        create: { organizationId: req.auth!.orgId, leadId: lead.id, totalScore, factorsJson: factors as Prisma.InputJsonValue },
      });

      if (parsed.data.ownerId !== undefined && parsed.data.ownerId !== existing.ownerId) {
        await tx.leadAssignmentHistory.create({
          data: {
            organizationId: req.auth!.orgId,
            leadId: lead.id,
            fromOwnerId: existing.ownerId,
            toOwnerId: parsed.data.ownerId,
            assignedById: req.auth!.userId,
          },
        });
      }
      return lead;
    });

    await recordAuditLog({
      organizationId: req.auth!.orgId,
      actorId: req.auth!.userId,
      action: 'LEAD_UPDATED',
      entityType: 'Lead',
      entityId: updated.id,
      requestId: req.requestId,
    });

    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

leadsRouter.post('/bulk-assign', requirePermission('lead:assign'), async (req, res, next) => {
  try {
    const schema = z.object({
      leadIds: z.array(z.string().uuid()).min(1).max(100),
      ownerId: z.string().uuid(),
      teamId: z.string().uuid().optional().nullable(),
      reason: z.string().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Valid leadIds and ownerId required');

    const targetMember = await prisma.organizationMembership.findUnique({
      where: { organizationId_userId: { organizationId: req.auth!.orgId, userId: parsed.data.ownerId } },
      include: { user: { select: { fullName: true, isActive: true } } },
    });
    if (!targetMember || !targetMember.isActive || !targetMember.user.isActive || targetMember.role !== UserRole.SALES_REP) {
      throw new AppError(400, 'INVALID_OWNER', 'Leads can only be assigned to an active Sales Representative.');
    }

    const leads = await prisma.lead.findMany({
      where: { id: { in: parsed.data.leadIds }, organizationId: req.auth!.orgId, deletedAt: null },
    });

    await prisma.$transaction(async (tx) => {
      for (const lead of leads) {
        await tx.lead.update({
          where: { id: lead.id },
          data: {
            ownerId: parsed.data.ownerId,
            ...(parsed.data.teamId !== undefined ? { teamId: parsed.data.teamId } : {}),
            version: { increment: 1 },
          },
        });
        await tx.leadAssignmentHistory.create({
          data: {
            organizationId: req.auth!.orgId,
            leadId: lead.id,
            fromOwnerId: lead.ownerId,
            toOwnerId: parsed.data.ownerId,
            assignedById: req.auth!.userId,
            reason: parsed.data.reason ?? 'Bulk assigned by manager',
          },
        });
        // Revoke obsolete record shares on reassignment
        await tx.recordShare.deleteMany({
          where: { organizationId: req.auth!.orgId, entityType: 'LEAD', entityId: lead.id },
        });
      }
      if (leads.length > 0) {
        await tx.notification.create({
          data: {
            organizationId: req.auth!.orgId,
            userId: parsed.data.ownerId,
            title: `${leads.length} lead(s) assigned to you`,
            message: `${req.auth!.fullName} assigned ${leads.length} lead(s) to you.`,
            linkUrl: '/dashboard/leads',
          },
        });
      }
    });

    res.json({ ok: true, updatedCount: leads.length, assignedToName: targetMember.user.fullName });
  } catch (err) {
    next(err);
  }
});

leadsRouter.post('/:id/assign', requirePermission('lead:assign'), async (req, res, next) => {
  try {
    const schema = z.object({
      ownerId: z.string().uuid(),
      teamId: z.string().uuid().optional().nullable(),
      nextFollowUpAt: z.string().datetime().optional().nullable(),
      reason: z.string().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Valid ownerId required');

    const [lead, targetMember] = await Promise.all([
      prisma.lead.findFirst({ where: { id: String(req.params.id), organizationId: req.auth!.orgId, deletedAt: null } }),
      prisma.organizationMembership.findUnique({
        where: { organizationId_userId: { organizationId: req.auth!.orgId, userId: parsed.data.ownerId } },
        include: { user: { select: { fullName: true, isActive: true } } },
      }),
    ]);

    if (!lead) throw new AppError(404, 'NOT_FOUND', 'Lead not found');
    if (!targetMember || !targetMember.isActive || !targetMember.user.isActive || targetMember.role !== UserRole.SALES_REP) {
      throw new AppError(400, 'INVALID_OWNER', 'Leads can only be assigned to an active Sales Representative.');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const l = await tx.lead.update({
        where: { id: lead.id },
        data: {
          ownerId: parsed.data.ownerId,
          ...(parsed.data.teamId !== undefined ? { teamId: parsed.data.teamId } : {}),
          ...(parsed.data.nextFollowUpAt ? { nextFollowUpAt: new Date(parsed.data.nextFollowUpAt) } : {}),
          version: { increment: 1 },
        },
        include: { owner: { select: { id: true, fullName: true, email: true } } },
      });
      await tx.leadAssignmentHistory.create({
        data: {
          organizationId: req.auth!.orgId,
          leadId: lead.id,
          fromOwnerId: lead.ownerId,
          toOwnerId: parsed.data.ownerId,
          assignedById: req.auth!.userId,
          reason: parsed.data.reason ?? 'Assigned by manager',
        },
      });
      // Revoke obsolete record shares on reassignment
      await tx.recordShare.deleteMany({
        where: { organizationId: req.auth!.orgId, entityType: 'LEAD', entityId: lead.id },
      });
      await tx.activity.create({
        data: {
          organizationId: req.auth!.orgId,
          type: 'NOTE',
          subject: `Lead assigned to ${targetMember.user.fullName}`,
          description: parsed.data.reason ?? null,
          createdById: req.auth!.userId,
          leadId: lead.id,
        },
      });
      await tx.notification.create({
        data: {
          organizationId: req.auth!.orgId,
          userId: parsed.data.ownerId,
          title: 'New lead assigned',
          message: `${lead.fullName}${lead.companyName ? ` (${lead.companyName})` : ''} was assigned to you.`,
          linkUrl: '/dashboard/leads',
        },
      });
      return l;
    });

    await emitDomainEvent({
      organizationId: req.auth!.orgId,
      eventType: 'LEAD_ASSIGNED',
      payload: { leadId: lead.id, ownerId: parsed.data.ownerId },
    });

    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

leadsRouter.post('/:id/convert', requirePermission('lead:convert'), async (req, res, next) => {
  try {
    const parsed = convertLeadSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid conversion payload', parsed.error.flatten());
    }

    const idempotencyKey = (req.headers['idempotency-key'] as string) || null;
    if (idempotencyKey) {
      const existingConv = await prisma.leadConversion.findUnique({
        where: { organizationId_idempotencyKey: { organizationId: req.auth!.orgId, idempotencyKey } },
      });
      if (existingConv) {
        return res.json({ data: existingConv, idempotentReplay: true });
      }
    }

    const lead = await prisma.lead.findFirst({
      where: { id: String(req.params.id), organizationId: req.auth!.orgId, deletedAt: null },
    });
    if (!lead) throw new AppError(404, 'NOT_FOUND', 'Lead not found');
    if (lead.status === PrismaLeadStatus.CONVERTED) {
      throw new AppError(409, 'ALREADY_CONVERTED', 'Lead has already been converted');
    }
    if (lead.status !== PrismaLeadStatus.QUALIFIED) {
      throw new AppError(400, 'MUST_BE_QUALIFIED', 'Only QUALIFIED leads can be converted');
    }
    if (req.auth!.role === UserRole.SALES_REP && lead.ownerId !== req.auth!.userId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only convert leads assigned to you');
    }

    const conversion = await prisma.$transaction(async (tx) => {
      // 1. Resolve or create Company
      let companyId = parsed.data.companyId;
      if (!companyId) {
        const company = await tx.company.create({
          data: {
            organizationId: req.auth!.orgId,
            name: parsed.data.companyName || lead.companyName || `${lead.fullName} Co.`,
            ownerId: lead.ownerId || req.auth!.userId,
          },
        });
        companyId = company.id;
      }

      // 2. Resolve or create Contact
      let contactId = parsed.data.contactId;
      if (!contactId) {
        const existingContact = lead.normalizedEmail
          ? await tx.contact.findUnique({
              where: {
                organizationId_normalizedEmail: {
                  organizationId: req.auth!.orgId,
                  normalizedEmail: lead.normalizedEmail,
                },
              },
            })
          : null;

        if (existingContact) {
          contactId = existingContact.id;
        } else {
          const contact = await tx.contact.create({
            data: {
              organizationId: req.auth!.orgId,
              fullName: lead.fullName,
              email: lead.email,
              normalizedEmail: lead.normalizedEmail,
              phone: lead.phone,
              normalizedPhone: lead.normalizedPhone,
              consentMarketing: lead.consentMarketing,
            },
          });
          contactId = contact.id;
        }
      }

      // Link Contact <-> Company (M:N) — never use interestedService as relationshipType
      await tx.contactCompany.upsert({
        where: {
          organizationId_contactId_companyId: {
            organizationId: req.auth!.orgId,
            contactId,
            companyId,
          },
        },
        update: { ...(lead.jobTitle ? { jobTitle: lead.jobTitle } : {}) },
        create: {
          organizationId: req.auth!.orgId,
          contactId,
          companyId,
          jobTitle: lead.jobTitle ?? null,
          relationshipType: 'NOT_SPECIFIED',
          isPrimary: true,
        },
      });

      // 3. Optionally create Opportunity (NO arbitrary ₹50,000 fallback; preserve assigned ownerId)
      let opportunityId: string | null = null;
      if (parsed.data.createOpportunity) {
        const pipeline = await tx.pipeline.findFirst({
          where: { organizationId: req.auth!.orgId, isDefault: true },
          include: { stages: { orderBy: { orderIndex: 'asc' } } },
        });
        if (!pipeline || pipeline.stages.length === 0) {
          throw new AppError(400, 'NO_PIPELINE', 'No default sales pipeline configured');
        }
        const firstStage = parsed.data.stageId
          ? pipeline.stages.find((s) => s.id === parsed.data.stageId) || pipeline.stages[0]
          : pipeline.stages[0];

        const resolvedValuePaise =
          parsed.data.expectedValuePaise !== undefined
            ? parsed.data.expectedValuePaise
            : lead.estimatedBudgetPaise ?? null;

        const opp = await tx.opportunity.create({
          data: {
            organizationId: req.auth!.orgId,
            title: parsed.data.opportunityTitle || `${lead.companyName || lead.fullName} — ${lead.interestedService || 'Opportunity'}`,
            companyId,
            pipelineId: parsed.data.pipelineId || pipeline.id,
            stageId: firstStage.id,
            ownerId: parsed.data.ownerId || lead.ownerId || req.auth!.userId,
            expectedValuePaise: resolvedValuePaise,
            probability: firstStage.probability,
            expectedCloseDate: parsed.data.expectedCloseDate ? new Date(parsed.data.expectedCloseDate) : null,
            contacts: { create: { contactId, isPrimary: true } },
          },
        });
        opportunityId = opp.id;
      }

      // 4. Mark lead CONVERTED
      await tx.lead.update({
        where: { id: lead.id },
        data: { status: PrismaLeadStatus.CONVERTED, version: { increment: 1 } },
      });

      // 5. Record conversion & activity
      const conv = await tx.leadConversion.create({
        data: {
          organizationId: req.auth!.orgId,
          leadId: lead.id,
          companyId,
          contactId,
          opportunityId,
          convertedById: req.auth!.userId,
          idempotencyKey,
        },
      });

      await tx.activity.create({
        data: {
          organizationId: req.auth!.orgId,
          type: 'LEAD_CONVERSION',
          subject: `Lead ${lead.fullName} converted`,
          createdById: req.auth!.userId,
          leadId: lead.id,
          companyId,
          contactId,
          opportunityId,
        },
      });

      return conv;
    }, { timeout: 20000, maxWait: 10000 });

    await recordAuditLog({
      organizationId: req.auth!.orgId,
      actorId: req.auth!.userId,
      action: 'LEAD_CONVERTED',
      entityType: 'LeadConversion',
      entityId: conversion.id,
      requestId: req.requestId,
    });

    res.status(201).json({ data: conversion });
  } catch (err) {
    next(err);
  }
});
