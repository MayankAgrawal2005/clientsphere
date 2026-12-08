import { Router } from 'express';
import { createQuotationSchema, formatINRFromPaise, QuotationStatus } from '@clientsphere/shared';
import { QuotationStatus as PrismaQuotationStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/error';
import { createSandboxPaymentLink } from '../services/razorpay.service';
import { buildBrandedEmailHtml, sendTransactionalEmail } from '../services/brevo.service';
import { emitDomainEvent } from '../services/automation.service';

export const quotationsRouter = Router();
quotationsRouter.use(authenticate);

quotationsRouter.get('/', requirePermission('quotation:read'), async (req, res, next) => {
  try {
    const quotations = await prisma.quotation.findMany({
      where: { organizationId: req.auth!.orgId },
      include: {
        opportunity: { select: { id: true, title: true, company: { select: { id: true, name: true } } } },
        items: true,
        paymentRequests: { include: { transactions: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ data: quotations });
  } catch (err) {
    next(err);
  }
});

quotationsRouter.post('/', requirePermission('quotation:write'), async (req, res, next) => {
  try {
    const parsed = createQuotationSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid quotation payload', parsed.error.flatten());
    }

    const opp = await prisma.opportunity.findFirst({
      where: { id: parsed.data.opportunityId, organizationId: req.auth!.orgId },
    });
    if (!opp) throw new AppError(404, 'NOT_FOUND', 'Opportunity not found');

    let subtotalPaise = 0;
    let taxPaise = 0;
    const computedItems = parsed.data.items.map((item) => {
      const base = item.quantity * item.unitPricePaise - item.discountPaise;
      const itemTax = Math.round((base * item.taxRateBps) / 10000);
      const lineTotalPaise = Math.max(0, base + itemTax);
      subtotalPaise += Math.max(0, base);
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
        status: PrismaQuotationStatus.DRAFT,
        subtotalPaise,
        taxPaise,
        totalPaise,
        validUntil: new Date(parsed.data.validUntil),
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

quotationsRouter.patch('/:id/status', requirePermission('quotation:write'), async (req, res, next) => {
  try {
    const schema = z.object({ status: z.nativeEnum(QuotationStatus), recipientEmail: z.string().email().optional() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid status');

    const qt = await prisma.quotation.findFirst({
      where: { id: String(req.params.id), organizationId: req.auth!.orgId },
      include: { opportunity: { include: { company: true } } },
    });
    if (!qt) throw new AppError(404, 'NOT_FOUND', 'Quotation not found');

    const updated = await prisma.quotation.update({
      where: { id: qt.id },
      data: { status: parsed.data.status as PrismaQuotationStatus },
    });

    if (parsed.data.status === QuotationStatus.SENT && parsed.data.recipientEmail) {
      await sendTransactionalEmail({
        organizationId: req.auth!.orgId,
        to: parsed.data.recipientEmail,
        subject: `Quotation ${qt.quotationNumber} from ${req.auth!.orgName}`,
        htmlContent: buildBrandedEmailHtml(
          `Quotation ${qt.quotationNumber}`,
          `<p>Please find your quotation for <strong>${qt.opportunity.title}</strong>.</p>
           <p>Total Amount: <strong>${formatINRFromPaise(qt.totalPaise)}</strong></p>`
        ),
        templateName: 'quotation_sent',
      });
    }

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

quotationsRouter.post('/:id/payment-link', requirePermission('payment:request'), async (req, res, next) => {
  try {
    const qt = await prisma.quotation.findFirst({
      where: { id: String(req.params.id), organizationId: req.auth!.orgId },
      include: { opportunity: { include: { company: true } } },
    });
    if (!qt) throw new AppError(404, 'NOT_FOUND', 'Quotation not found');

    // Authoritative amount comes strictly from DB quotation, never from client body
    const paymentRequest = await createSandboxPaymentLink({
      organizationId: req.auth!.orgId,
      quotationId: qt.id,
      amountPaise: qt.totalPaise,
      customerName: qt.opportunity.company.name,
    });

    res.status(201).json({
      data: paymentRequest,
      mode: 'TEST_MODE',
      notice: 'Sandbox/Test Mode payment link generated. No real money is processed.',
    });
  } catch (err) {
    next(err);
  }
});
