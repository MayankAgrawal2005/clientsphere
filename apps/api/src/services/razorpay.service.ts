import crypto from 'crypto';
import { PaymentStatus } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';

export function assertTestModeOnly() {
  if (env.RAZORPAY_MODE !== 'test') {
    throw new Error('Only Razorpay TEST mode is permitted');
  }
  if (env.RAZORPAY_KEY_ID.startsWith('rzp_live_')) {
    throw new Error('Live Razorpay keys are strictly forbidden');
  }
}

export async function createSandboxPaymentLink(params: {
  organizationId: string;
  quotationId: string;
  amountPaise: number;
  customerName: string;
  customerEmail?: string | null;
}) {
  assertTestModeOnly();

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

  // Deterministic Test-Mode Sandbox Link when Razorpay keys are not configured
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
