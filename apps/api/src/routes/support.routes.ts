import { Router } from 'express';
import { createTicketSchema, OnboardingStatus, TicketPriority, TicketStatus } from '@clientsphere/shared';
import { OnboardingStatus as PrismaOnboardingStatus, TicketStatus as PrismaTicketStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/error';
import { emitDomainEvent } from '../services/automation.service';

export const supportRouter = Router();
supportRouter.use(authenticate);

supportRouter.get('/onboarding', requirePermission('onboarding:read'), async (req, res, next) => {
  try {
    const records = await prisma.customerOnboarding.findMany({
      where: { organizationId: req.auth!.orgId },
      include: {
        company: { select: { id: true, name: true } },
        opportunity: { select: { id: true, title: true } },
        assignedTo: { select: { id: true, fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ data: records });
  } catch (err) {
    next(err);
  }
});

supportRouter.patch('/onboarding/:id', requirePermission('onboarding:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      status: z.nativeEnum(OnboardingStatus).optional(),
      checklistJson: z.array(z.object({ step: z.string(), done: z.boolean() })).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid onboarding update');

    const existing = await prisma.customerOnboarding.findFirst({
      where: { id: String(req.params.id), organizationId: req.auth!.orgId },
    });
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Onboarding record not found');

    const updated = await prisma.customerOnboarding.update({
      where: { id: existing.id },
      data: {
        ...(parsed.data.status ? { status: parsed.data.status as PrismaOnboardingStatus } : {}),
        ...(parsed.data.checklistJson ? { checklistJson: parsed.data.checklistJson } : {}),
        ...(parsed.data.status === OnboardingStatus.COMPLETED ? { completedAt: new Date() } : {}),
      },
    });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

supportRouter.get('/tickets', requirePermission('support:read'), async (req, res, next) => {
  try {
    const tickets = await prisma.supportTicket.findMany({
      where: { organizationId: req.auth!.orgId },
      include: {
        company: { select: { id: true, name: true } },
        contact: { select: { id: true, fullName: true } },
        assignedTo: { select: { id: true, fullName: true } },
        comments: { include: { author: { select: { id: true, fullName: true } } }, orderBy: { createdAt: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ data: tickets });
  } catch (err) {
    next(err);
  }
});

supportRouter.post('/tickets', requirePermission('support:write'), async (req, res, next) => {
  try {
    const parsed = createTicketSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid ticket payload', parsed.error.flatten());
    }

    const count = await prisma.supportTicket.count({ where: { organizationId: req.auth!.orgId } });
    const ticketRef = `TKT-2026-${String(count + 1).padStart(3, '0')}`;

    const ticket = await prisma.supportTicket.create({
      data: {
        organizationId: req.auth!.orgId,
        ticketRef,
        companyId: parsed.data.companyId ?? null,
        contactId: parsed.data.contactId ?? null,
        opportunityId: parsed.data.opportunityId ?? null,
        assignedToId: req.auth!.userId,
        subject: parsed.data.subject,
        description: parsed.data.description,
        priority: parsed.data.priority,
        status: parsed.data.status,
      },
    });

    await emitDomainEvent({
      organizationId: req.auth!.orgId,
      eventType: 'SUPPORT_TICKET_CREATED',
      payload: { ticketId: ticket.id, priority: ticket.priority },
    });

    res.status(201).json({ data: ticket });
  } catch (err) {
    next(err);
  }
});

supportRouter.patch('/tickets/:id', requirePermission('support:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      status: z.nativeEnum(TicketStatus).optional(),
      priority: z.nativeEnum(TicketPriority).optional(),
      resolutionNotes: z.string().max(2000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid ticket update');

    const existing = await prisma.supportTicket.findFirst({
      where: { id: String(req.params.id), organizationId: req.auth!.orgId },
    });
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Ticket not found');

    const updated = await prisma.supportTicket.update({
      where: { id: existing.id },
      data: {
        ...(parsed.data.status ? { status: parsed.data.status as PrismaTicketStatus } : {}),
        ...(parsed.data.priority ? { priority: parsed.data.priority } : {}),
        ...(parsed.data.resolutionNotes !== undefined ? { resolutionNotes: parsed.data.resolutionNotes } : {}),
        ...(parsed.data.status === TicketStatus.RESOLVED ? { resolvedAt: new Date() } : {}),
      },
    });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

supportRouter.post('/tickets/:id/comments', requirePermission('support:write'), async (req, res, next) => {
  try {
    const schema = z.object({ body: z.string().min(1).max(2000), isInternal: z.boolean().default(false) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Comment body required');

    const ticket = await prisma.supportTicket.findFirst({
      where: { id: String(req.params.id), organizationId: req.auth!.orgId },
    });
    if (!ticket) throw new AppError(404, 'NOT_FOUND', 'Ticket not found');

    const comment = await prisma.ticketComment.create({
      data: {
        ticketId: ticket.id,
        authorId: req.auth!.userId,
        body: parsed.data.body,
        isInternal: parsed.data.isInternal,
      },
      include: { author: { select: { id: true, fullName: true } } },
    });
    res.status(201).json({ data: comment });
  } catch (err) {
    next(err);
  }
});
