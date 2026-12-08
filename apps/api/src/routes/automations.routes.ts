import { Router } from 'express';
import { AutomationTrigger } from '@clientsphere/shared';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/error';

export const automationsRouter = Router();
automationsRouter.use(authenticate);

automationsRouter.get('/', requirePermission('automation:manage'), async (req, res, next) => {
  try {
    const [rules, executions, failedJobs] = await Promise.all([
      prisma.automationRule.findMany({
        where: { organizationId: req.auth!.orgId },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.automationExecution.findMany({
        where: { organizationId: req.auth!.orgId },
        include: { rule: { select: { name: true, triggerEvent: true } }, steps: true },
        orderBy: { startedAt: 'desc' },
        take: 30,
      }),
      prisma.backgroundJob.findMany({
        where: { organizationId: req.auth!.orgId, status: { in: ['FAILED', 'DEAD_LETTER'] } },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
    ]);
    res.json({ rules, executions, failedJobs });
  } catch (err) {
    next(err);
  }
});

automationsRouter.post('/', requirePermission('automation:manage'), async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(2).max(150),
      description: z.string().max(400).optional(),
      triggerEvent: z.nativeEnum(AutomationTrigger),
      conditionsJson: z.array(z.record(z.unknown())).default([]),
      actionsJson: z.array(z.record(z.unknown())).min(1),
      isEnabled: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid automation rule details');

    const rule = await prisma.automationRule.create({
      data: {
        organizationId: req.auth!.orgId,
        name: parsed.data.name,
        description: parsed.data.description,
        triggerEvent: parsed.data.triggerEvent,
        conditionsJson: parsed.data.conditionsJson as Prisma.InputJsonValue,
        actionsJson: parsed.data.actionsJson as Prisma.InputJsonValue,
        isEnabled: parsed.data.isEnabled,
      },
    });
    res.status(201).json({ data: rule });
  } catch (err) {
    next(err);
  }
});

automationsRouter.patch('/:id/toggle', requirePermission('automation:manage'), async (req, res, next) => {
  try {
    const rule = await prisma.automationRule.findFirst({
      where: { id: String(req.params.id), organizationId: req.auth!.orgId },
    });
    if (!rule) throw new AppError(404, 'NOT_FOUND', 'Automation rule not found');

    const updated = await prisma.automationRule.update({
      where: { id: rule.id },
      data: { isEnabled: !rule.isEnabled, version: { increment: 1 } },
    });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

automationsRouter.delete('/:id', requirePermission('automation:manage'), async (req, res, next) => {
  try {
    const rule = await prisma.automationRule.findFirst({
      where: { id: String(req.params.id), organizationId: req.auth!.orgId },
    });
    if (!rule) throw new AppError(404, 'NOT_FOUND', 'Automation rule not found');

    await prisma.automationRule.delete({ where: { id: rule.id } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
