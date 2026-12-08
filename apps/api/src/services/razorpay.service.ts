import crypto from 'crypto';
import { PaymentStatus } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { emitDomainEvent } from './automation.service';

export function assertTestModeOnly() {
  if (env.RAZORPAY_MODE !== 'test') {
    throw new Error('Only Razorpay TEST mode is permitted');
  }
  if (env.RAZORPAY_KEY_ID.startsWith('rzp_live_')) {
    throw new Error('Live Razorpay keys are strictly forbidden');
  }
}

export async function reconcilePaymentRequest(paymentRequestId: string) {
  const pr = await prisma.paymentRequest.findUnique({
    where: { id: paymentRequestId },
    include: { quotation: true, transactions: true },
  });
  if (!pr || !pr.providerRef) return pr;

  // If already PAID with a verified transaction, return idempotently
  if (pr.status === PaymentStatus.PAID && pr.transactions.length > 0) {
    return pr;
  }

  if (env.PAYMENTS_ENABLED === 'true' && env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET && !pr.providerRef.startsWith('cs_plink_test_')) {
    assertTestModeOnly();
    const auth = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64');
    const resp = await fetch(`https://api.razorpay.com/v1/payment_links/${encodeURIComponent(pr.providerRef)}`, {
      headers: { Authorization: `Basic ${auth}` },
    });

    if (resp.ok) {
      const link = (await resp.json()) as {
        id: string;
        status: string;
        amount: number;
        amount_paid?: number;
        currency: string;
        payments?: Array<{ payment_id?: string; amount?: number; status?: string }>;
      };

      if (link.status === 'paid' && link.currency === 'INR' && (link.amount_paid ?? link.amount) >= pr.amountPaise) {
        const providerPaymentId = link.payments?.[0]?.payment_id || `pay_rzp_${link.id}`;
        await prisma.$transaction(async (tx) => {
          await tx.paymentRequest.update({
            where: { id: pr.id },
            data: { status: PaymentStatus.PAID },
          });
          await tx.paymentTransaction.upsert({
            where: { providerPaymentId },
            update: { status: PaymentStatus.PAID, rawPayloadJson: link as any },
            create: {
              organizationId: pr.organizationId,
              paymentRequestId: pr.id,
              providerPaymentId,
              amountPaise: link.amount_paid ?? pr.amountPaise,
              status: PaymentStatus.PAID,
              rawPayloadJson: link as any,
            },
          });
          // Expire any other stale LINK_CREATED requests on the same quotation
          await tx.paymentRequest.updateMany({
            where: {
              quotationId: pr.quotationId,
              id: { not: pr.id },
              status: PaymentStatus.LINK_CREATED,
            },
            data: { status: PaymentStatus.EXPIRED },
          });
        });

        await emitDomainEvent({
          organizationId: pr.organizationId,
          eventType: 'PAYMENT_CONFIRMED',
          payload: { paymentRequestId: pr.id, quotationId: pr.quotationId, amountPaise: pr.amountPaise },
        });
      } else if (link.status === 'expired' || link.status === 'cancelled') {
        await prisma.paymentRequest.update({
          where: { id: pr.id },
          data: { status: PaymentStatus.EXPIRED },
        });
      }
    }
  }

  return prisma.paymentRequest.findUnique({
    where: { id: pr.id },
    include: { transactions: true },
  });
}

export async function createSandboxPaymentLink(params: {
  organizationId: string;
  quotationId: string;
  amountPaise: number;
  customerName: string;
  customerEmail?: string | null;
}) {
  assertTestModeOnly();

  // Check if an active LINK_CREATED request already exists for this quotation
  const existingActive = await prisma.paymentRequest.findFirst({
    where: {
      organizationId: params.organizationId,
      quotationId: params.quotationId,
      status: PaymentStatus.LINK_CREATED,
    },
    orderBy: { createdAt: 'desc' },
  });

  if (existingActive) {
    const reconciled = await reconcilePaymentRequest(existingActive.id);
    if (reconciled && reconciled.status === PaymentStatus.LINK_CREATED && reconciled.amountPaise === params.amountPaise) {
      return reconciled;
    }
  }

  const expiresAt = new Date(Date.now() + 72 * 3600 * 1000);
  const providerRef = `cs_plink_test_${crypto.randomBytes(8).toString('hex')}`;

  if (env.PAYMENTS_ENABLED === 'true' && env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET) {
    const auth = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64');
    const resp = await fetch('https://api.razorpay.com/v1/payment_links', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: params.amountPaise,
        currency: 'INR',
        description: `ClientSphere Test Payment for Quotation ${params.quotationId}`,
        customer: {
          name: params.customerName,
          email: params.customerEmail || 'test@clientsphere.test',
        },
        notes: {
          app: 'clientsphere',
          providerRef,
          organizationId: params.organizationId,
          quotationId: params.quotationId,
          mode: 'TEST_MODE',
        },
      }),
    });

    if (resp.ok) {
      const data = (await resp.json()) as { id: string; short_url: string };
      return prisma.paymentRequest.create({
        data: {
          organizationId: params.organizationId,
          quotationId: params.quotationId,
          amountPaise: params.amountPaise,
          currency: 'INR',
          mode: 'TEST',
          providerRef: data.id,
          paymentLinkUrl: data.short_url,
          status: PaymentStatus.LINK_CREATED,
          expiresAt,
        },
      });
    }
  }

  return prisma.paymentRequest.create({
    data: {
      organizationId: params.organizationId,
      quotationId: params.quotationId,
      amountPaise: params.amountPaise,
      currency: 'INR',
      mode: 'TEST',
      providerRef,
      paymentLinkUrl: `${env.FRONTEND_URL}/payments/test-checkout/${providerRef}`,
      status: PaymentStatus.LINK_CREATED,
      expiresAt,
    },
  });
}

export function verifyRazorpayWebhookSignature(rawBody: Buffer, signature: string | undefined): boolean {
  if (!signature || !env.RAZORPAY_WEBHOOK_SECRET) return false;
  const expected = crypto
    .createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET)
    .update(rawBody)
    .digest('hex');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}
