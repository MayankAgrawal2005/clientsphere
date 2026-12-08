import { Router } from 'express';
import { PaymentStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { verifyRazorpayWebhookSignature } from '../services/razorpay.service';
import { AppError } from '../middleware/error';
import { emitDomainEvent } from '../services/automation.service';

export const webhooksRouter = Router();

webhooksRouter.post('/razorpay', async (req, res, next) => {
  try {
    const rawBody = (req as any).rawBody as Buffer | undefined;
    const signature = req.headers['x-razorpay-signature'] as string | undefined;

    if (!rawBody || !verifyRazorpayWebhookSignature(rawBody, signature)) {
      throw new AppError(401, 'INVALID_SIGNATURE', 'Razorpay webhook signature verification failed');
    }

    const eventId = (req.headers['x-razorpay-event-id'] as string) || req.body?.event_id || req.body?.payload?.payment?.entity?.id;
    if (!eventId) throw new AppError(400, 'MISSING_EVENT_ID', 'Webhook event ID required');

    // Idempotent webhook protection
    const existing = await prisma.webhookEvent.findUnique({
      where: { provider_eventId: { provider: 'RAZORPAY', eventId: String(eventId) } },
    });
    if (existing) {
      return res.json({ ok: true, idempotentReplay: true });
    }

    const paymentEntity = req.body?.payload?.payment?.entity;
    const providerRef = paymentEntity?.notes?.providerRef || req.body?.providerRef;
    const providerPaymentId = paymentEntity?.id || `pay_test_${eventId}`;
    const amountPaise = Number(paymentEntity?.amount || 0);

    const paymentReq = providerRef
      ? await prisma.paymentRequest.findUnique({ where: { providerRef } })
      : null;

    if (!paymentReq) {
      // Ignore Razorpay webhook events that do not belong to ClientSphere payment requests
      return res.status(202).json({
        ok: true,
        ignored: true,
        reason: 'Event does not match a ClientSphere payment request',
      });
    }

    await prisma.$transaction(async (tx) => {
      await tx.webhookEvent.create({
        data: {
          organizationId: paymentReq?.organizationId ?? null,
          provider: 'RAZORPAY',
          eventId: String(eventId),
          signatureValid: true,
          payloadJson: req.body,
        },
      });

      if (paymentReq) {
        // Server-side amount validation
        const status =
          amountPaise === paymentReq.amountPaise ? PaymentStatus.PAID : PaymentStatus.FAILED;

        await tx.paymentRequest.update({
          where: { id: paymentReq.id },
          data: { status },
        });
        await tx.paymentTransaction.create({
          data: {
            organizationId: paymentReq.organizationId,
            paymentRequestId: paymentReq.id,
            providerPaymentId: String(providerPaymentId),
            amountPaise,
            status,
            rawPayloadJson: req.body,
          },
        });
      }
    });

    if (paymentReq && amountPaise === paymentReq.amountPaise) {
      await emitDomainEvent({
        organizationId: paymentReq.organizationId,
        eventType: 'PAYMENT_CONFIRMED',
        payload: { paymentRequestId: paymentReq.id, quotationId: paymentReq.quotationId, amountPaise },
      });
    }

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
