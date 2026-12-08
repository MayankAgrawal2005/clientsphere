import { Router } from 'express';
import { createQuotationSchema, formatINRFromPaise, QuotationStatus, UserRole } from '@clientsphere/shared';
import { QuotationStatus as PrismaQuotationStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/error';
import { createSandboxPaymentLink, reconcilePaymentRequest } from '../services/razorpay.service';
import { buildBrandedEmailHtml, sendTransactionalEmail } from '../services/brevo.service';
import { emitDomainEvent } from '../services/automation.service';
import { getQuotationScopeWhere } from '../lib/scope';
import { generateOpaqueToken, hashToken } from '../lib/jwt';
import { env } from '../config/env';

export const quotationsRouter = Router();

// Public customer-facing quotation view & response (token-scoped, NO CRM login required)
quotationsRouter.get('/public/:token', async (req, res, next) => {
  try {
    const tokenHash = hashToken(String(req.params.token));
    const qt = await prisma.quotation.findUnique({
      where: { publicTokenHash: tokenHash },
      include: {
        organization: { select: { name: true } },
        opportunity: {
          select: {
            title: true,
            company: { select: { name: true, location: true } },
            contacts: { where: { isPrimary: true }, include: { contact: { select: { fullName: true, email: true } } }, take: 1 },
          },
        },
        items: true,
        paymentRequests: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true, status: true, paymentLinkUrl: true, amountPaise: true, mode: true },
        },
      },
    });

    if (!qt || !qt.publicTokenExpiresAt || qt.publicTokenExpiresAt < new Date()) {
      throw new AppError(404, 'QUOTATION_EXPIRED', 'This quotation link is invalid or has expired.');
    }

    res.json({
      data: {
        id: qt.id,
        quotationNumber: qt.quotationNumber,
        title: qt.title || qt.opportunity.title,
        organizationName: qt.organization.name,
        companyName: qt.opportunity.company.name,
        contactName: qt.opportunity.contacts[0]?.contact?.fullName || null,
        status: qt.status,
        subtotalPaise: qt.subtotalPaise,
        taxPaise: qt.taxPaise,
        totalPaise: qt.totalPaise,
        validUntil: qt.validUntil,
        termsAndConditions: qt.termsAndConditions,
        notes: qt.notes,
        items: qt.items,
        paymentRequest: qt.paymentRequests[0] || null,
        respondedAt: qt.respondedAt,
        customerResponseNote: qt.customerResponseNote,
      },
    });
  } catch (err) {
    next(err);
  }
});

quotationsRouter.post('/public/:token/respond', async (req, res, next) => {
  try {
    const schema = z.object({
      decision: z.enum(['ACCEPT', 'REJECT']),
      reason: z.string().max(1000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Valid decision (ACCEPT or REJECT) required');

    const tokenHash = hashToken(String(req.params.token));
    const qt = await prisma.quotation.findUnique({
      where: { publicTokenHash: tokenHash },
      include: { opportunity: true },
    });

    if (!qt || !qt.publicTokenExpiresAt || qt.publicTokenExpiresAt < new Date()) {
      throw new AppError(404, 'QUOTATION_EXPIRED', 'This quotation link is invalid or has expired.');
    }

    if (qt.status === PrismaQuotationStatus.ACCEPTED || qt.status === PrismaQuotationStatus.REJECTED) {
      return res.json({ data: { status: qt.status, idempotentReplay: true } });
    }

    if (qt.validUntil < new Date() || qt.status === PrismaQuotationStatus.EXPIRED) {
      throw new AppError(400, 'QUOTATION_EXPIRED', 'This quotation has expired.');
    }

    const nextStatus =
      parsed.data.decision === 'ACCEPT' ? PrismaQuotationStatus.ACCEPTED : PrismaQuotationStatus.REJECTED;

    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.quotation.update({
        where: { id: qt.id },
        data: {
          status: nextStatus,
          customerResponseNote: parsed.data.reason?.trim() || null,
          respondedAt: new Date(),
        },
      });
      await tx.activity.create({
        data: {
          organizationId: qt.organizationId,
          type: 'QUOTATION',
          subject: `Customer ${parsed.data.decision === 'ACCEPT' ? 'accepted' : 'rejected'} quotation ${qt.quotationNumber}`,
          description: parsed.data.reason?.trim() || null,
          opportunityId: qt.opportunityId,
          companyId: qt.opportunity.companyId,
        },
      });
      await tx.notification.create({
        data: {
          organizationId: qt.organizationId,
          userId: qt.opportunity.ownerId,
          title: `Quotation ${qt.quotationNumber} ${parsed.data.decision === 'ACCEPT' ? 'Accepted' : 'Rejected'}`,
          message: `Customer responded to quotation ${qt.quotationNumber}.`,
          linkUrl: '/dashboard/quotations',
        },
      });
      return u;
    });

    if (nextStatus === PrismaQuotationStatus.ACCEPTED) {
      await emitDomainEvent({
        organizationId: qt.organizationId,
        eventType: 'QUOTATION_ACCEPTED',
        payload: { quotationId: qt.id, opportunityId: qt.opportunityId, totalPaise: qt.totalPaise },
      });
    }

    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

// Authenticated CRM Quotation Routes
quotationsRouter.use(authenticate);

quotationsRouter.get('/', requirePermission('quotation:read'), async (req, res, next) => {
  try {
    const scopeWhere = getQuotationScopeWhere(req.auth!);
    let quotations = await prisma.quotation.findMany({
      where: scopeWhere,
      include: {
        opportunity: {
          select: {
            id: true,
            title: true,
            ownerId: true,
            company: { select: { id: true, name: true } },
            contacts: { where: { isPrimary: true }, include: { contact: { select: { fullName: true, email: true } } }, take: 1 },
          },
        },
        items: true,
        paymentRequests: {
          orderBy: { createdAt: 'desc' },
          include: { transactions: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Bounded reconciliation of pending Razorpay links on load
    const pendingPrs = quotations
      .flatMap((q) => q.paymentRequests)
      .filter((pr) => pr.status === 'LINK_CREATED' || pr.status === 'PENDING')
      .slice(0, 5);
    if (pendingPrs.length > 0) {
      await Promise.all(pendingPrs.map((pr) => reconcilePaymentRequest(pr.id).catch(() => null)));
      quotations = await prisma.quotation.findMany({
        where: scopeWhere,
        include: {
          opportunity: {
            select: {
              id: true,
              title: true,
              ownerId: true,
              company: { select: { id: true, name: true } },
              contacts: { where: { isPrimary: true }, include: { contact: { select: { fullName: true, email: true } } }, take: 1 },
            },
          },
          items: true,
          paymentRequests: {
            orderBy: { createdAt: 'desc' },
            include: { transactions: true },
          },
        },
        orderBy: { createdAt: 'desc' },
      });
    }

    const enriched = quotations.map((q) => {
      const paidPaise = q.paymentRequests.reduce(
        (sum, pr) => sum + (pr.status === 'PAID' ? pr.amountPaise : 0),
        0
      );
      return {
        ...q,
        paidPaise,
        outstandingPaise: Math.max(0, q.totalPaise - paidPaise),
      };
    });

    res.json({ data: enriched });
  } catch (err) {
    next(err);
  }
});

quotationsRouter.post('/', requirePermission('quotation:write'), async (req, res, next) => {
  try {
    const parsed = createQuotationSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid quotation details', parsed.error.flatten());
    }

    const opp = await prisma.opportunity.findFirst({
      where: { id: parsed.data.opportunityId, organizationId: req.auth!.orgId, deletedAt: null },
      include: { members: true },
    });
    if (!opp) throw new AppError(404, 'NOT_FOUND', 'Opportunity not found');

    if (
      req.auth!.role === UserRole.SALES_REP &&
      opp.ownerId !== req.auth!.userId &&
      !opp.members.some((m) => m.userId === req.auth!.userId)
    ) {
      throw new AppError(403, 'FORBIDDEN', 'You can only create quotations for your assigned or shared opportunities');
    }

    let subtotalPaise = 0;
    let taxPaise = 0;
    const computedItems = parsed.data.items.map((item) => {
      const base = Math.max(0, item.quantity * item.unitPricePaise - item.discountPaise);
      const itemTax = Math.round((base * item.taxRateBps) / 10000);
      const lineTotalPaise = base + itemTax;
      subtotalPaise += base;
      taxPaise += itemTax;
      return { ...item, lineTotalPaise };
    });

    const totalPaise = subtotalPaise + taxPaise;
    const count = await prisma.quotation.count({ where: { organizationId: req.auth!.orgId } });
    const quotationNumber = `QT-2026-${String(count + 1).padStart(3, '0')}`;

    const quotation = await prisma.quotation.create({
      data: {
        organizationId: req.auth!.orgId,
        opportunityId: opp.id,
        quotationNumber,
        title: parsed.data.title || opp.title,
        status: PrismaQuotationStatus.DRAFT,
        subtotalPaise,
        taxPaise,
        totalPaise,
        validUntil: new Date(parsed.data.validUntil),
        termsAndConditions: parsed.data.termsAndConditions ?? null,
        notes: parsed.data.notes ?? null,
        createdById: req.auth!.userId,
        items: { create: computedItems },
      },
      include: { items: true },
    });

    res.status(201).json({ data: quotation });
  } catch (err) {
    next(err);
  }
});

quotationsRouter.post('/:id/send', requirePermission('quotation:write'), async (req, res, next) => {
  try {
    const schema = z.object({ recipientEmail: z.string().email().optional() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Valid recipient email required');

    const scopeWhere = getQuotationScopeWhere(req.auth!);
    const qt = await prisma.quotation.findFirst({
      where: { AND: [scopeWhere, { id: String(req.params.id) }] },
      include: {
        opportunity: {
          include: {
            company: true,
            contacts: { where: { isPrimary: true }, include: { contact: true }, take: 1 },
          },
        },
      },
    });
    if (!qt) throw new AppError(404, 'NOT_FOUND', 'Quotation not found');

    const rawToken = generateOpaqueToken(24);
    const expiresAt = qt.validUntil > new Date() ? qt.validUntil : new Date(Date.now() + 14 * 86400 * 1000);
    const customerUrl = `${env.FRONTEND_URL}/quote/${rawToken}`;

    const updated = await prisma.quotation.update({
      where: { id: qt.id },
      data: {
        status: qt.status === PrismaQuotationStatus.DRAFT ? PrismaQuotationStatus.SENT : qt.status,
        publicTokenHash: hashToken(rawToken),
        publicTokenExpiresAt: expiresAt,
      },
    });

    const targetEmail = parsed.data.recipientEmail || qt.opportunity.contacts[0]?.contact?.email;
    let emailStatus = 'NOT_SENT';
    if (targetEmail) {
      const log = await sendTransactionalEmail({
        organizationId: req.auth!.orgId,
        to: targetEmail,
        subject: `Quotation ${qt.quotationNumber} from ${req.auth!.orgName}`,
        htmlContent: buildBrandedEmailHtml(
          `Quotation ${qt.quotationNumber}`,
          `<p>Hello,</p>
           <p>Please review your quotation for <strong>${qt.title || qt.opportunity.title}</strong> (${formatINRFromPaise(qt.totalPaise)}).</p>
           <p><a href="${customerUrl}" style="color:#6d5df6;font-weight:600;">View, Download &amp; Respond to Quotation</a></p>`
        ),
        templateName: 'quotation_sent',
      });
      emailStatus = log.status;
    }

    res.json({ data: updated, customerUrl, emailStatus });
  } catch (err) {
    next(err);
  }
});

quotationsRouter.patch('/:id/status', requirePermission('quotation:write'), async (req, res, next) => {
  try {
    const schema = z.object({ status: z.nativeEnum(QuotationStatus), recipientEmail: z.string().email().optional() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid status');

    const scopeWhere = getQuotationScopeWhere(req.auth!);
    const qt = await prisma.quotation.findFirst({
      where: { AND: [scopeWhere, { id: String(req.params.id) }] },
      include: { opportunity: { include: { company: true } } },
    });
    if (!qt) throw new AppError(404, 'NOT_FOUND', 'Quotation not found');
    if (qt.status === PrismaQuotationStatus.ACCEPTED) {
      throw new AppError(400, 'LOCKED', 'Accepted quotations cannot be modified directly.');
    }

    const updated = await prisma.quotation.update({
      where: { id: qt.id },
      data: { status: parsed.data.status as PrismaQuotationStatus },
    });

    if (parsed.data.status === QuotationStatus.ACCEPTED) {
      await emitDomainEvent({
        organizationId: req.auth!.orgId,
        eventType: 'QUOTATION_ACCEPTED',
        payload: { quotationId: qt.id, opportunityId: qt.opportunityId, totalPaise: qt.totalPaise },
      });
    }

    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

quotationsRouter.post('/:id/reconcile', requirePermission('quotation:read'), async (req, res, next) => {
  try {
    const scopeWhere = getQuotationScopeWhere(req.auth!);
    const qt = await prisma.quotation.findFirst({
      where: { AND: [scopeWhere, { id: String(req.params.id) }] },
      include: { paymentRequests: { orderBy: { createdAt: 'desc' } } },
    });
    if (!qt) throw new AppError(404, 'NOT_FOUND', 'Quotation not found');

    const results = [];
    for (const pr of qt.paymentRequests.slice(0, 5)) {
      if (pr.status === 'LINK_CREATED' || pr.status === 'PENDING') {
        results.push(await reconcilePaymentRequest(pr.id).catch(() => pr));
      } else {
        results.push(pr);
      }
    }

    res.json({ data: results });
  } catch (err) {
    next(err);
  }
});

quotationsRouter.post('/:id/payment-link', requirePermission('payment:request'), async (req, res, next) => {
  try {
    const schema = z.object({ amountPaise: z.number().int().positive().optional() });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid payment amount');

    const scopeWhere = getQuotationScopeWhere(req.auth!);
    const qt = await prisma.quotation.findFirst({
      where: { AND: [scopeWhere, { id: String(req.params.id) }] },
      include: {
        opportunity: {
          include: {
            company: true,
            contacts: { where: { isPrimary: true }, include: { contact: true }, take: 1 },
          },
        },
        paymentRequests: true,
      },
    });
    if (!qt) throw new AppError(404, 'NOT_FOUND', 'Quotation not found');

    const paidPaise = qt.paymentRequests.reduce((s, p) => s + (p.status === 'PAID' ? p.amountPaise : 0), 0);
    const outstandingPaise = Math.max(0, qt.totalPaise - paidPaise);
    if (outstandingPaise <= 0) {
      throw new AppError(400, 'ALREADY_PAID', 'This quotation is already fully paid.');
    }

    const requestedAmount = parsed.data.amountPaise ?? outstandingPaise;
    if (requestedAmount > outstandingPaise) {
      throw new AppError(400, 'AMOUNT_EXCEEDS_BALANCE', 'Requested amount exceeds outstanding balance.');
    }

    const paymentRequest = await createSandboxPaymentLink({
      organizationId: req.auth!.orgId,
      quotationId: qt.id,
      amountPaise: requestedAmount,
      customerName: qt.opportunity.contacts[0]?.contact?.fullName || qt.opportunity.company.name,
      customerEmail: qt.opportunity.contacts[0]?.contact?.email,
    });

    res.status(201).json({
      data: paymentRequest,
      mode: 'TEST_MODE',
      notice: 'Razorpay Test Mode payment link generated. No real money is processed.',
    });
  } catch (err) {
    next(err);
  }
});
