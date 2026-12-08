import { Router } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { normalizeEmail, normalizePhone } from '@clientsphere/shared';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/error';
import { generateOpaqueToken, hashToken } from '../lib/jwt';
import { computeExplainableLeadScore } from './leads.routes';
import { emitDomainEvent } from '../services/automation.service';
import { env } from '../config/env';
import { metrics } from '../lib/metrics';

export const integrationsRouter = Router();

// Public authenticated external lead capture endpoint (uses X-Integration-Key, NOT user session)
integrationsRouter.post('/public/lead-capture', async (req, res, next) => {
  try {
    const apiKey = req.headers['x-integration-key'] as string | undefined;
    if (!apiKey) throw new AppError(401, 'MISSING_KEY', 'X-Integration-Key header required');

    const keyRecord = await prisma.integrationKey.findUnique({
      where: { keyHash: hashToken(apiKey) },
    });
    if (!keyRecord || !keyRecord.isActive || keyRecord.revokedAt) {
      throw new AppError(401, 'INVALID_KEY', 'Invalid or revoked integration key');
    }

    const schema = z.object({
      fullName: z.string().min(2).max(120),
      email: z.string().email().optional(),
      phone: z.string().max(30).optional(),
      companyName: z.string().max(150).optional(),
      interestedService: z.string().max(150).optional(),
      consentMarketing: z.boolean().default(false),
      idempotencyKey: z.string().max(120).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid lead capture payload');

    if (parsed.data.idempotencyKey) {
      const existingEvent = await prisma.integrationEvent.findUnique({
        where: {
          organizationId_provider_idempotencyKey: {
            organizationId: keyRecord.organizationId,
            provider: 'LEAD_CAPTURE',
            idempotencyKey: parsed.data.idempotencyKey,
          },
        },
      });
      if (existingEvent) {
        return res.json({ ok: true, idempotentReplay: true });
      }
    }

    const normEmail = parsed.data.email ? normalizeEmail(parsed.data.email) : null;
    const normPhone = normalizePhone(parsed.data.phone);
    const { totalScore } = computeExplainableLeadScore({
      email: normEmail,
      phone: normPhone,
      companyName: parsed.data.companyName,
      consentMarketing: parsed.data.consentMarketing,
    });

    const lead = await prisma.lead.create({
      data: {
        organizationId: keyRecord.organizationId,
        fullName: parsed.data.fullName,
        email: parsed.data.email ?? null,
        normalizedEmail: normEmail,
        phone: parsed.data.phone ?? null,
        normalizedPhone: normPhone,
        companyName: parsed.data.companyName ?? null,
        interestedService: parsed.data.interestedService ?? null,
        consentMarketing: parsed.data.consentMarketing,
        score: totalScore,
      },
    });

    await prisma.integrationEvent.create({
      data: {
        organizationId: keyRecord.organizationId,
        provider: 'LEAD_CAPTURE',
        eventType: 'EXTERNAL_LEAD_CAPTURED',
        idempotencyKey: parsed.data.idempotencyKey ?? null,
        payloadJson: { leadId: lead.id },
      },
    });

    await prisma.integrationKey.update({
      where: { id: keyRecord.id },
      data: { lastUsedAt: new Date() },
    });

    await emitDomainEvent({
      organizationId: keyRecord.organizationId,
      eventType: 'LEAD_CREATED',
      payload: { leadId: lead.id, score: totalScore, email: lead.email },
    });

    res.status(201).json({ ok: true, leadId: lead.id });
  } catch (err) {
    next(err);
  }
});

// Authenticated CRM integration management, calendar ICS, telephony simulator, audit logs
integrationsRouter.use(authenticate);

integrationsRouter.get('/keys', requirePermission('integration:manage'), async (req, res, next) => {
  try {
    const keys = await prisma.integrationKey.findMany({
      where: { organizationId: req.auth!.orgId },
      select: { id: true, name: true, keyPrefix: true, isActive: true, lastUsedAt: true, createdAt: true },
    });
    res.json({ data: keys });
  } catch (err) {
    next(err);
  }
});

integrationsRouter.post('/keys', requirePermission('integration:manage'), async (req, res, next) => {
  try {
    const schema = z.object({ name: z.string().min(2).max(100) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Key name required');

    const rawKey = `cs_live_${generateOpaqueToken(20)}`;
    const record = await prisma.integrationKey.create({
      data: {
        organizationId: req.auth!.orgId,
        name: parsed.data.name,
        keyPrefix: rawKey.slice(0, 14),
        keyHash: hashToken(rawKey),
      },
    });
    res.status(201).json({ data: { id: record.id, name: record.name, keyPrefix: record.keyPrefix }, rawKey });
  } catch (err) {
    next(err);
  }
});

integrationsRouter.get('/status', async (req, res, next) => {
  try {
    const [emailLogs, auditLogs] = await Promise.all([
      prisma.emailDeliveryLog.findMany({
        where: { organizationId: req.auth!.orgId },
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
      req.auth!.role === 'CRM_ADMIN'
        ? prisma.auditLog.findMany({
            where: { organizationId: req.auth!.orgId },
            include: { actor: { select: { fullName: true, email: true } } },
            orderBy: { createdAt: 'desc' },
            take: 30,
          })
        : Promise.resolve([]),
    ]);

    res.json({
      providers: {
        brevo: { configured: Boolean(env.BREVO_API_KEY), mode: env.BREVO_API_KEY ? 'LIVE_SANDBOX' : 'LOCAL_PREVIEW' },
        razorpay: { configured: Boolean(env.RAZORPAY_KEY_ID), mode: 'TEST_MODE_ONLY' },
        calendar: { provider: env.CALENDAR_PROVIDER, mode: 'SANDBOX_ICS' },
        telephony: { mode: 'SIMULATOR' },
        ai: { provider: env.AI_PROVIDER, enabled: env.AI_ENABLED === 'true' },
      },
      emailLogs,
      auditLogs,
      metrics: req.auth!.role === 'CRM_ADMIN' ? metrics.snapshot() : undefined,
    });
  } catch (err) {
    next(err);
  }
});

// Downloadable ICS calendar event (Calendar Sandbox)
integrationsRouter.post('/calendar/ics', async (req, res, next) => {
  try {
    const schema = z.object({
      title: z.string().min(2).max(200),
      description: z.string().max(1000).default('ClientSphere CRM Meeting'),
      startIso: z.string().datetime(),
      durationMins: z.number().int().min(15).max(480).default(30),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid calendar event');

    const start = new Date(parsed.data.startIso);
    const end = new Date(start.getTime() + parsed.data.durationMins * 60000);
    const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//ClientSphere//Calendar Sandbox//EN',
      'BEGIN:VEVENT',
      `UID:${crypto.randomUUID()}@clientsphere.test`,
      `DTSTAMP:${fmt(new Date())}`,
      `DTSTART:${fmt(start)}`,
      `DTEND:${fmt(end)}`,
      `SUMMARY:${parsed.data.title}`,
      `DESCRIPTION:${parsed.data.description}`,
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');

    res.setHeader('Content-Type', 'text/calendar');
    res.setHeader('Content-Disposition', 'attachment; filename="meeting.ics"');
    res.send(ics);
  } catch (err) {
    next(err);
  }
});

// Telephony Simulator
integrationsRouter.post('/telephony/simulate', async (req, res, next) => {
  try {
    const schema = z.object({
      eventType: z.enum(['CALL_STARTED', 'CALL_COMPLETED', 'MISSED_CALL']),
      leadId: z.string().uuid().optional(),
      opportunityId: z.string().uuid().optional(),
      durationMins: z.number().int().nonnegative().default(5),
      outcome: z.string().max(120).default('CONNECTED'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid telephony event');

    const activity = await prisma.activity.create({
      data: {
        organizationId: req.auth!.orgId,
        type: 'CALL',
        subject: `[Telephony Simulator] ${parsed.data.eventType}`,
        description: `Simulated call event (${parsed.data.outcome})`,
        durationMins: parsed.data.durationMins,
        outcome: parsed.data.outcome,
        createdById: req.auth!.userId,
        leadId: parsed.data.leadId ?? null,
        opportunityId: parsed.data.opportunityId ?? null,
      },
    });
    res.status(201).json({ data: activity, simulatorNotice: 'Simulated telephony event recorded.' });
  } catch (err) {
    next(err);
  }
});
