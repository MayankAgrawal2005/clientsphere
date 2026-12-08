import { Router } from 'express';
import { createTaskSchema, TaskStatus } from '@clientsphere/shared';
import { ActivityType, TaskStatus as PrismaTaskStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticate } from '../middleware/auth';
import { AppError } from '../middleware/error';

export const tasksRouter = Router();
tasksRouter.use(authenticate);

tasksRouter.get('/tasks', async (req, res, next) => {
  try {
    const status = req.query.status ? String(req.query.status) : undefined;
    const isRep = req.auth!.role === 'SALES_REP';
    const tasks = await prisma.task.findMany({
      where: {
        organizationId: req.auth!.orgId,
        ...(isRep ? { OR: [{ assigneeId: req.auth!.userId }, { createdById: req.auth!.userId }] } : {}),
        ...(status ? { status: status as PrismaTaskStatus } : {}),
      },
      include: {
        assignee: { select: { id: true, fullName: true } },
        lead: { select: { id: true, fullName: true } },
        opportunity: { select: { id: true, title: true } },
      },
      orderBy: { dueAt: 'asc' },
    });
    res.json({ data: tasks });
  } catch (err) {
    next(err);
  }
});

tasksRouter.post('/tasks', async (req, res, next) => {
  try {
    const parsed = createTaskSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid task payload', parsed.error.flatten());
    }

    const task = await prisma.task.create({
      data: {
        organizationId: req.auth!.orgId,
        title: parsed.data.title,
        description: parsed.data.description ?? null,
        dueAt: new Date(parsed.data.dueAt),
        priority: parsed.data.priority,
        status: parsed.data.status,
        assigneeId: parsed.data.assigneeId || req.auth!.userId,
        createdById: req.auth!.userId,
        leadId: parsed.data.leadId ?? null,
        opportunityId: parsed.data.opportunityId ?? null,
        contactId: parsed.data.contactId ?? null,
      },
    });
    res.status(201).json({ data: task });
  } catch (err) {
    next(err);
  }
});

tasksRouter.patch('/tasks/:id', async (req, res, next) => {
  try {
    const schema = z.object({ status: z.nativeEnum(TaskStatus) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid status');

    const existing = await prisma.task.findFirst({
      where: { id: req.params.id, organizationId: req.auth!.orgId },
    });
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Task not found');

    const updated = await prisma.task.update({
      where: { id: existing.id },
      data: {
        status: parsed.data.status as PrismaTaskStatus,
        completedAt: parsed.data.status === TaskStatus.COMPLETED ? new Date() : null,
      },
    });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

tasksRouter.get('/activities', async (req, res, next) => {
  try {
    const activities = await prisma.activity.findMany({
      where: { organizationId: req.auth!.orgId },
      include: {
        createdBy: { select: { id: true, fullName: true } },
        lead: { select: { id: true, fullName: true } },
        opportunity: { select: { id: true, title: true } },
      },
      orderBy: { occurredAt: 'desc' },
      take: 50,
    });
    res.json({ data: activities });
  } catch (err) {
    next(err);
  }
});

tasksRouter.post('/activities', async (req, res, next) => {
  try {
    const schema = z.object({
      type: z.nativeEnum(ActivityType),
      subject: z.string().min(2).max(200),
      description: z.string().max(2000).optional(),
      durationMins: z.number().int().positive().optional(),
      outcome: z.string().max(100).optional(),
      leadId: z.string().uuid().optional(),
      contactId: z.string().uuid().optional(),
      companyId: z.string().uuid().optional(),
      opportunityId: z.string().uuid().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid activity payload');

    const activity = await prisma.activity.create({
      data: {
        organizationId: req.auth!.orgId,
        createdById: req.auth!.userId,
        ...parsed.data,
      },
    });
    res.status(201).json({ data: activity });
  } catch (err) {
    next(err);
  }
});
