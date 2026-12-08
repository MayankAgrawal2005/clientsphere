import { Router } from 'express';
import { createOpportunitySchema, UserRole } from '@clientsphere/shared';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/error';
import { recordAuditLog } from '../services/audit.service';
import { emitDomainEvent } from '../services/automation.service';

export const opportunitiesRouter = Router();
opportunitiesRouter.use(authenticate);

opportunitiesRouter.get('/pipelines', requirePermission('opportunity:read'), async (req, res, next) => {
  try {
    let pipelines = await prisma.pipeline.findMany({
      where: { organizationId: req.auth!.orgId },
      include: { stages: { orderBy: { orderIndex: 'asc' } } },
    });

    if (pipelines.length === 0) {
      const created = await prisma.pipeline.create({
        data: {
          organizationId: req.auth!.orgId,
          name: 'Standard Sales Pipeline',
          isDefault: true,
          stages: {
            create: [
              { name: 'Discovery', orderIndex: 1, probability: 15, isWon: false, isLost: false },
              { name: 'Qualification', orderIndex: 2, probability: 35, isWon: false, isLost: false },
              { name: 'Proposal', orderIndex: 3, probability: 60, isWon: false, isLost: false },
              { name: 'Negotiation', orderIndex: 4, probability: 80, isWon: false, isLost: false },
              { name: 'Closed Won', orderIndex: 5, probability: 100, isWon: true, isLost: false },
              { name: 'Closed Lost', orderIndex: 6, probability: 0, isWon: false, isLost: true },
            ],
          },
        },
        include: { stages: { orderBy: { orderIndex: 'asc' } } },
      });
      pipelines = [created];
    }

    res.json({ data: pipelines });
  } catch (err) {
    next(err);
  }
});

opportunitiesRouter.get('/', requirePermission('opportunity:read'), async (req, res, next) => {
  try {
    const where: any = {
      organizationId: req.auth!.orgId,
      deletedAt: null,
    };

    if (req.auth!.role === UserRole.SALES_REP) {
      where.OR = [
        { ownerId: req.auth!.userId },
        { members: { some: { userId: req.auth!.userId } } },
      ];
    }

    const opportunities = await prisma.opportunity.findMany({
      where,
      include: {
        company: { select: { id: true, name: true } },
        stage: true,
        owner: { select: { id: true, fullName: true, email: true } },
        members: { include: { user: { select: { id: true, fullName: true, email: true } } } },
        contacts: { where: { isPrimary: true }, include: { contact: { select: { id: true, fullName: true, email: true } } }, take: 1 },
        tasks: { where: { status: { in: ['PENDING', 'IN_PROGRESS'] } }, select: { id: true, dueAt: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    res.json({ data: opportunities });
  } catch (err) {
    next(err);
  }
});

opportunitiesRouter.get('/:id', requirePermission('opportunity:read'), async (req, res, next) => {
  try {
    const opp = await prisma.opportunity.findFirst({
      where: { id: String(req.params.id), organizationId: req.auth!.orgId, deletedAt: null },
      include: {
        company: true,
        stage: true,
        pipeline: { include: { stages: { orderBy: { orderIndex: 'asc' } } } },
        owner: { select: { id: true, fullName: true, email: true } },
        members: { include: { user: { select: { id: true, fullName: true, email: true } } } },
        contacts: { include: { contact: true } },
        stageHistory: { include: { toStage: true }, orderBy: { changedAt: 'desc' } },
        activities: { orderBy: { occurredAt: 'desc' } },
        tasks: { orderBy: { dueAt: 'asc' } },
        quotations: { include: { items: true, paymentRequests: true } },
      },
    });
    if (!opp) throw new AppError(404, 'NOT_FOUND', 'Opportunity not found');

    const isMember = opp.members.some((m) => m.userId === req.auth!.userId);
    if (req.auth!.role === UserRole.SALES_REP && opp.ownerId !== req.auth!.userId && !isMember) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this opportunity');
    }

    res.json({ data: opp });
  } catch (err) {
    next(err);
  }
});

opportunitiesRouter.post('/', requirePermission('opportunity:write'), async (req, res, next) => {
  try {
    const parsed = createOpportunitySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid opportunity payload', parsed.error.flatten());
    }

    const company = await prisma.company.findFirst({
      where: { id: parsed.data.companyId, organizationId: req.auth!.orgId },
    });
    if (!company) throw new AppError(404, 'NOT_FOUND', 'Company not found in organization');

    const pipeline = await prisma.pipeline.findFirst({
      where: {
        organizationId: req.auth!.orgId,
        ...(parsed.data.pipelineId ? { id: parsed.data.pipelineId } : { isDefault: true }),
      },
      include: { stages: { orderBy: { orderIndex: 'asc' } } },
    });
    if (!pipeline || pipeline.stages.length === 0) {
      throw new AppError(400, 'NO_PIPELINE', 'Pipeline not found');
    }

    const stage = parsed.data.stageId
      ? pipeline.stages.find((s) => s.id === parsed.data.stageId)
      : pipeline.stages[0];
    if (!stage) throw new AppError(400, 'INVALID_STAGE', 'Stage does not belong to pipeline');

    const opp = await prisma.opportunity.create({
      data: {
        organizationId: req.auth!.orgId,
        title: parsed.data.title,
        companyId: company.id,
        pipelineId: pipeline.id,
        stageId: stage.id,
        ownerId: req.auth!.userId,
        expectedValuePaise: parsed.data.expectedValuePaise,
        probability: parsed.data.probability ?? stage.probability,
        expectedCloseDate: parsed.data.expectedCloseDate ? new Date(parsed.data.expectedCloseDate) : null,
        members: parsed.data.collaboratorIds?.length
          ? {
              create: parsed.data.collaboratorIds.map((uid) => ({
                userId: uid,
                role: 'COLLABORATOR',
                canEdit: true,
              })),
            }
          : undefined,
      },
      include: { stage: true, company: true },
    });

    res.status(201).json({ data: opp });
  } catch (err) {
    next(err);
  }
});

opportunitiesRouter.patch('/:id/stage', requirePermission('opportunity:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      stageId: z.string().uuid(),
      version: z.number().int().optional(),
      winLossReason: z.string().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid stage transition payload');

    const opp = await prisma.opportunity.findFirst({
      where: { id: String(req.params.id), organizationId: req.auth!.orgId, deletedAt: null },
      include: { members: true, stage: true },
    });
    if (!opp) throw new AppError(404, 'NOT_FOUND', 'Opportunity not found');

    const canEditAsMember = opp.members.some((m) => m.userId === req.auth!.userId && m.canEdit);
    if (req.auth!.role === UserRole.SALES_REP && opp.ownerId !== req.auth!.userId && !canEditAsMember) {
      throw new AppError(403, 'FORBIDDEN', 'Not authorized to move this opportunity');
    }

    if (parsed.data.version !== undefined && parsed.data.version !== opp.version) {
      throw new AppError(409, 'CONFLICT', 'Opportunity was updated concurrently. Please refresh.');
    }

    const targetStage = await prisma.pipelineStage.findFirst({
      where: { id: parsed.data.stageId, pipelineId: opp.pipelineId },
    });
    if (!targetStage) throw new AppError(400, 'INVALID_STAGE', 'Target stage does not belong to this pipeline');

    if ((targetStage.isWon || targetStage.isLost) && !parsed.data.winLossReason && !opp.winLossReason) {
      throw new AppError(400, 'REASON_REQUIRED', 'Win/loss reason is required when closing an opportunity');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.opportunity.update({
        where: { id: opp.id },
        data: {
          stageId: targetStage.id,
          probability: targetStage.probability,
          winLossReason: parsed.data.winLossReason ?? opp.winLossReason,
          actualCloseDate: targetStage.isWon || targetStage.isLost ? new Date() : null,
          version: { increment: 1 },
        },
        include: { stage: true, company: true, owner: { select: { id: true, fullName: true } } },
      });

      await tx.opportunityStageHistory.create({
        data: {
          opportunityId: opp.id,
          fromStageId: opp.stageId,
          toStageId: targetStage.id,
          changedById: req.auth!.userId,
          note: parsed.data.winLossReason ?? null,
        },
      });

      await tx.activity.create({
        data: {
          organizationId: req.auth!.orgId,
          type: 'STAGE_CHANGE',
          subject: `Stage moved from ${opp.stage.name} to ${targetStage.name}`,
          createdById: req.auth!.userId,
          opportunityId: opp.id,
          companyId: opp.companyId,
        },
      });

      return u;
    });

    await recordAuditLog({
      organizationId: req.auth!.orgId,
      actorId: req.auth!.userId,
      action: 'OPPORTUNITY_STAGE_CHANGED',
      entityType: 'Opportunity',
      entityId: opp.id,
      metadata: { from: opp.stage.name, to: targetStage.name },
      requestId: req.requestId,
    });

    if (targetStage.isWon) {
      // Ensure automatic customer onboarding handover exists idempotently
      const supportMember = await prisma.organizationMembership.findFirst({
        where: { organizationId: req.auth!.orgId, role: 'SUPPORT_USER', isActive: true },
      });
      await prisma.customerOnboarding.upsert({
        where: { opportunityId: opp.id },
        update: {},
        create: {
          organizationId: req.auth!.orgId,
          opportunityId: opp.id,
          companyId: opp.companyId,
          assignedToId: supportMember?.userId ?? null,
          status: 'NOT_STARTED',
          dueDate: new Date(Date.now() + 7 * 86400 * 1000),
          checklistJson: [
            { step: 'Kickoff call scheduled', done: false },
            { step: 'Workspace provisioned', done: false },
            { step: 'Customer training completed', done: false },
          ],
        },
      });

      await emitDomainEvent({
        organizationId: req.auth!.orgId,
        eventType: 'OPPORTUNITY_WON',
        payload: {
          opportunityId: opp.id,
          companyId: opp.companyId,
          ownerId: opp.ownerId,
          expectedValuePaise: opp.expectedValuePaise ?? 0,
        },
      });
    } else if (targetStage.isLost) {
      await emitDomainEvent({
        organizationId: req.auth!.orgId,
        eventType: 'OPPORTUNITY_LOST',
        payload: { opportunityId: opp.id, ownerId: opp.ownerId },
      });
    }

    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

opportunitiesRouter.post('/:id/collaborators', requirePermission('opportunity:collaborate'), async (req, res, next) => {
  try {
    const schema = z.object({ userId: z.string().uuid(), canEdit: z.boolean().default(true) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Valid userId required');

    const [opp, member] = await Promise.all([
      prisma.opportunity.findFirst({ where: { id: String(req.params.id), organizationId: req.auth!.orgId } }),
      prisma.organizationMembership.findUnique({
        where: { organizationId_userId: { organizationId: req.auth!.orgId, userId: parsed.data.userId } },
      }),
    ]);
    if (!opp) throw new AppError(404, 'NOT_FOUND', 'Opportunity not found');
    if (!member || !member.isActive) throw new AppError(400, 'INVALID_USER', 'User not in organization');

    const collab = await prisma.opportunityMember.upsert({
      where: { opportunityId_userId: { opportunityId: opp.id, userId: parsed.data.userId } },
      update: { canEdit: parsed.data.canEdit },
      create: { opportunityId: opp.id, userId: parsed.data.userId, canEdit: parsed.data.canEdit },
    });

    res.status(201).json({ data: collab });
  } catch (err) {
    next(err);
  }
});

opportunitiesRouter.post('/:id/assign', requirePermission('opportunity:assign'), async (req, res, next) => {
  try {
    const schema = z.object({ ownerId: z.string().uuid(), reason: z.string().max(300).optional() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Valid Sales Representative ID required');

    const [opp, targetMember] = await Promise.all([
      prisma.opportunity.findFirst({ where: { id: String(req.params.id), organizationId: req.auth!.orgId, deletedAt: null } }),
      prisma.organizationMembership.findUnique({
        where: { organizationId_userId: { organizationId: req.auth!.orgId, userId: parsed.data.ownerId } },
        include: { user: { select: { fullName: true, isActive: true } } },
      }),
    ]);

    if (!opp) throw new AppError(404, 'NOT_FOUND', 'Opportunity not found');
    if (!targetMember || !targetMember.isActive || !targetMember.user.isActive || targetMember.role !== UserRole.SALES_REP) {
      throw new AppError(400, 'INVALID_OWNER', 'Opportunities can only be assigned to an active Sales Representative.');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.opportunity.update({
        where: { id: opp.id },
        data: { ownerId: parsed.data.ownerId, version: { increment: 1 } },
        include: {
          stage: true,
          company: { select: { id: true, name: true } },
          owner: { select: { id: true, fullName: true, email: true } },
        },
      });
      await tx.activity.create({
        data: {
          organizationId: req.auth!.orgId,
          type: 'NOTE',
          subject: `Opportunity assigned to ${targetMember.user.fullName}`,
          description: parsed.data.reason ?? null,
          createdById: req.auth!.userId,
          opportunityId: opp.id,
          companyId: opp.companyId,
        },
      });
      await tx.notification.create({
        data: {
          organizationId: req.auth!.orgId,
          userId: parsed.data.ownerId,
          title: 'Opportunity assigned to you',
          message: `${opp.title} was assigned to you by ${req.auth!.fullName}.`,
          linkUrl: '/dashboard/pipeline',
        },
      });
      return u;
    });

    await recordAuditLog({
      organizationId: req.auth!.orgId,
      actorId: req.auth!.userId,
      action: 'OPPORTUNITY_ASSIGNED',
      entityType: 'Opportunity',
      entityId: opp.id,
      metadata: { fromOwnerId: opp.ownerId, toOwnerId: parsed.data.ownerId },
      requestId: req.requestId,
    });

    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

opportunitiesRouter.patch('/:id', requirePermission('opportunity:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      title: z.string().min(2).max(200).optional(),
      expectedValuePaise: z.number().int().nonnegative().nullable().optional(),
      expectedCloseDate: z.string().datetime().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid opportunity update');

    const opp = await prisma.opportunity.findFirst({
      where: { id: String(req.params.id), organizationId: req.auth!.orgId, deletedAt: null },
      include: { members: true },
    });
    if (!opp) throw new AppError(404, 'NOT_FOUND', 'Opportunity not found');
    const isMember = opp.members.some((m) => m.userId === req.auth!.userId && m.canEdit);
    if (req.auth!.role === UserRole.SALES_REP && opp.ownerId !== req.auth!.userId && !isMember) {
      throw new AppError(403, 'FORBIDDEN', 'You can only edit your assigned opportunities.');
    }

    const updated = await prisma.opportunity.update({
      where: { id: opp.id },
      data: {
        ...(parsed.data.title ? { title: parsed.data.title.trim() } : {}),
        ...(parsed.data.expectedValuePaise !== undefined ? { expectedValuePaise: parsed.data.expectedValuePaise } : {}),
        ...(parsed.data.expectedCloseDate !== undefined
          ? { expectedCloseDate: parsed.data.expectedCloseDate ? new Date(parsed.data.expectedCloseDate) : null }
          : {}),
        version: { increment: 1 },
      },
    });

    await recordAuditLog({
      organizationId: req.auth!.orgId,
      actorId: req.auth!.userId,
      action: 'OPPORTUNITY_UPDATED',
      entityType: 'Opportunity',
      entityId: opp.id,
      metadata: parsed.data,
      requestId: req.requestId,
    });

    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});
