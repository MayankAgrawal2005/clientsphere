import { Router } from 'express';
import multer from 'multer';
import { normalizeEmail, normalizePhone, sanitizeCsvCell } from '@clientsphere/shared';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/error';
import { callPythonIntelligence } from '../services/python.service';
import { computeExplainableLeadScore } from './leads.routes';
import { emitDomainEvent } from '../services/automation.service';

export const campaignsRouter = Router();
campaignsRouter.use(authenticate);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 }, // 2MB bounded for free tier
});

campaignsRouter.get('/campaigns', requirePermission('campaign:read'), async (req, res, next) => {
  try {
    const campaigns = await prisma.campaign.findMany({
      where: { organizationId: req.auth!.orgId },
      include: { _count: { select: { leads: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ data: campaigns });
  } catch (err) {
    next(err);
  }
});

campaignsRouter.post('/campaigns', requirePermission('campaign:write'), async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(2).max(150),
      channel: z.string().min(2).max(60),
      budgetPaise: z.number().int().nonnegative().default(0),
      status: z.enum(['DRAFT', 'ACTIVE', 'PAUSED', 'COMPLETED']).default('ACTIVE'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid campaign payload');

    const campaign = await prisma.campaign.create({
      data: { organizationId: req.auth!.orgId, ...parsed.data },
    });
    res.status(201).json({ data: campaign });
  } catch (err) {
    next(err);
  }
});

campaignsRouter.get('/imports/sample-csv', (_req, res) => {
  const csv = [
    'fullName,email,phone,companyName,jobTitle,estimatedBudgetINR,consentMarketing',
    'Aarav Patel,aarav.patel@techcorp.example.com,9876543299,TechCorp India,CTO,150000,true',
    'Meera Nair,meera.nair@cloudops.example.com,9822334455,CloudOps Ltd,VP Sales,90000,true',
  ].join('\n');
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="clientsphere-sample-leads.csv"');
  res.send(csv);
});

campaignsRouter.get('/imports', requirePermission('lead:import'), async (req, res, next) => {
  try {
    const jobs = await prisma.importJob.findMany({
      where: { organizationId: req.auth!.orgId },
      orderBy: { createdAt: 'desc' },
      take: 25,
    });
    res.json({ data: jobs });
  } catch (err) {
    next(err);
  }
});

campaignsRouter.post('/imports/preview', requirePermission('lead:import'), upload.single('file'), async (req, res, next) => {
  try {
    const csvText = req.file ? req.file.buffer.toString('utf8') : String(req.body?.csvText || '');
    if (!csvText.trim()) throw new AppError(400, 'EMPTY_CSV', 'CSV file or content is required');

    const fileName = req.file?.originalname || 'upload.csv';
    const idempotencyKey = (req.headers['idempotency-key'] as string) || null;

    if (idempotencyKey) {
      const existing = await prisma.importJob.findUnique({
        where: { organizationId_idempotencyKey: { organizationId: req.auth!.orgId, idempotencyKey } },
        include: { rows: true },
      });
      if (existing) return res.json({ data: existing, idempotentReplay: true });
    }

    // Fetch existing emails/phones for duplicate detection
    const existingLeads = await prisma.lead.findMany({
      where: { organizationId: req.auth!.orgId, deletedAt: null },
      select: { id: true, fullName: true, normalizedEmail: true, normalizedPhone: true },
      take: 500,
    });

    // Delegate parsing, normalization, fuzzy duplicate detection & scoring to Python FastAPI
    const pyResult = await callPythonIntelligence<{
      totalRows: number;
      rows: Array<{
        rowNumber: number;
        raw: Record<string, unknown>;
        normalized: Record<string, unknown> | null;
        status: 'VALID' | 'DUPLICATE' | 'INVALID';
        errorText?: string;
        score: number;
      }>;
    }>(
      '/leads/process-csv',
      { csvText, existingLeads },
      req.requestId
    );

    // Fallback JS parser if Python service is offline
    const rows =
      pyResult?.rows ??
      csvText
        .trim()
        .split(/\r?\n/)
        .slice(1, 201)
        .map((line, idx) => {
          const [fullName, email, phone, companyName, jobTitle, budgetInr, consent] = line.split(',').map((c) => c?.trim());
          const normEmail = email ? normalizeEmail(email) : null;
          const isDup = normEmail && existingLeads.some((l) => l.normalizedEmail === normEmail);
          if (!fullName) {
            return { rowNumber: idx + 1, raw: { line }, normalized: null, status: 'INVALID' as const, errorText: 'Missing fullName', score: 0 };
          }
          const budgetPaise = budgetInr && !Number.isNaN(Number(budgetInr)) ? Math.round(Number(budgetInr) * 100) : 0;
          const { totalScore } = computeExplainableLeadScore({ email: normEmail, phone, companyName, jobTitle, estimatedBudgetPaise: budgetPaise, consentMarketing: consent === 'true' });
          return {
            rowNumber: idx + 1,
            raw: { fullName, email, phone, companyName, jobTitle },
            normalized: {
              fullName,
              email: email || null,
              normalizedEmail: normEmail,
              phone: phone || null,
              normalizedPhone: normalizePhone(phone),
              companyName: companyName || null,
              jobTitle: jobTitle || null,
              estimatedBudgetPaise: budgetPaise,
              consentMarketing: consent === 'true',
            },
            status: isDup ? ('DUPLICATE' as const) : ('VALID' as const),
            errorText: isDup ? 'Exact email duplicate found' : undefined,
            score: totalScore,
          };
        });

    const job = await prisma.importJob.create({
      data: {
        organizationId: req.auth!.orgId,
        uploadedById: req.auth!.userId,
        fileName,
        idempotencyKey,
        status: 'PREVIEW',
        totalRows: rows.length,
        rows: {
          create: rows.map((r) => ({
            rowNumber: r.rowNumber,
            rawJson: r.raw as Prisma.InputJsonValue,
            normalized: (r.normalized ?? Prisma.JsonNull) as Prisma.InputJsonValue,
            status: r.status,
            errorText: r.errorText ?? null,
            score: r.score,
          })),
        },
      },
      include: { rows: true },
    });

    res.status(201).json({ data: job });
  } catch (err) {
    next(err);
  }
});

campaignsRouter.post('/imports/:id/commit', requirePermission('lead:import'), async (req, res, next) => {
  try {
    const schema = z.object({ duplicateStrategy: z.enum(['SKIP', 'IMPORT_ANYWAY']).default('SKIP') });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid commit options');

    const job = await prisma.importJob.findFirst({
      where: { id: String(req.params.id), organizationId: req.auth!.orgId },
      include: { rows: true },
    });
    if (!job) throw new AppError(404, 'NOT_FOUND', 'Import job not found');
    if (job.status === 'COMPLETED') return res.json({ data: job, idempotentReplay: true });

    let importedCount = 0;
    let skippedCount = 0;
    let failedCount = 0;

    await prisma.$transaction(async (tx) => {
      for (const row of job.rows) {
        if (row.status === 'INVALID') {
          failedCount++;
          continue;
        }
        if (row.status === 'DUPLICATE' && parsed.data.duplicateStrategy === 'SKIP') {
          skippedCount++;
          await tx.importRow.update({ where: { id: row.id }, data: { status: 'SKIPPED' } });
          continue;
        }
        const norm = (row.normalized || {}) as Record<string, any>;
        await tx.lead.create({
          data: {
            organizationId: req.auth!.orgId,
            fullName: String(norm.fullName || 'Imported Lead'),
            email: norm.email ?? null,
            normalizedEmail: norm.normalizedEmail ?? null,
            phone: norm.phone ?? null,
            normalizedPhone: norm.normalizedPhone ?? null,
            companyName: norm.companyName ?? null,
            jobTitle: norm.jobTitle ?? null,
            estimatedBudgetPaise: norm.estimatedBudgetPaise ?? null,
            consentMarketing: Boolean(norm.consentMarketing),
            score: row.score,
          },
        });
        await tx.importRow.update({ where: { id: row.id }, data: { status: 'IMPORTED' } });
        importedCount++;
      }

      await tx.importJob.update({
        where: { id: job.id },
        data: { status: 'COMPLETED', importedCount, skippedCount, failedCount },
      });
    });

    await emitDomainEvent({
      organizationId: req.auth!.orgId,
      eventType: 'LEAD_IMPORTED',
      payload: { importJobId: job.id, importedCount },
    });

    const updated = await prisma.importJob.findUnique({ where: { id: job.id } });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

campaignsRouter.get('/reports/export-leads', requirePermission('reports:export'), async (req, res, next) => {
  try {
    const leads = await prisma.lead.findMany({
      where: { organizationId: req.auth!.orgId, deletedAt: null },
      take: 500,
    });
    const header = 'fullName,email,phone,companyName,status,score';
    const lines = leads.map((l) =>
      [l.fullName, l.email, l.phone, l.companyName, l.status, l.score].map(sanitizeCsvCell).join(',')
    );
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="leads-export.csv"');
    res.send([header, ...lines].join('\n'));
  } catch (err) {
    next(err);
  }
});
