import { EmailDeliveryStatus } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { logger } from '../lib/logger';

export interface SendEmailInput {
  organizationId: string;
  to: string;
  subject: string;
  htmlContent: string;
  templateName: string;
}

export async function sendTransactionalEmail(input: SendEmailInput) {
  const restrictExternal = env.DEMO_RESTRICT_EXTERNAL_RECIPIENTS === 'true';
  const effectiveRecipient =
    restrictExternal && env.EMAIL_TEST_RECIPIENT ? env.EMAIL_TEST_RECIPIENT : input.to;

  // Check daily limit
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const sentToday = await prisma.emailDeliveryLog.count({
    where: {
      organizationId: input.organizationId,
      createdAt: { gte: todayStart },
      status: { in: [EmailDeliveryStatus.ACCEPTED_BY_PROVIDER, EmailDeliveryStatus.DELIVERED] },
    },
  });

  if (sentToday >= env.EMAIL_DAILY_LIMIT) {
    return prisma.emailDeliveryLog.create({
      data: {
        organizationId: input.organizationId,
        recipientEmail: effectiveRecipient,
        intendedRecipient: input.to,
        templateName: input.templateName,
        subject: input.subject,
        status: EmailDeliveryStatus.FAILED,
        errorMessage: `Daily email quota (${env.EMAIL_DAILY_LIMIT}) reached`,
      },
    });
  }

  const log = await prisma.emailDeliveryLog.create({
    data: {
      organizationId: input.organizationId,
      recipientEmail: effectiveRecipient,
      intendedRecipient: input.to,
      templateName: input.templateName,
      subject: input.subject,
      status: EmailDeliveryStatus.QUEUED,
      attempts: 1,
    },
  });

  if (!env.BREVO_API_KEY) {
    // Truthful local preview mode — never claim real delivery
    logger.info(
      { logId: log.id, to: effectiveRecipient, template: input.templateName },
      'BREVO_API_KEY not configured; recorded email in local preview mode'
    );
    return prisma.emailDeliveryLog.update({
      where: { id: log.id },
      data: {
        status: EmailDeliveryStatus.UNKNOWN,
        errorMessage: 'LOCAL_PREVIEW_MODE: BREVO_API_KEY not configured (email not sent externally)',
      },
    });
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': env.BREVO_API_KEY,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: env.EMAIL_FROM_NAME, email: env.EMAIL_FROM },
        ...(process.env.EMAIL_REPLY_TO ? { replyTo: { email: process.env.EMAIL_REPLY_TO } } : {}),
        to: [{ email: effectiveRecipient }],
        subject: input.subject,
        htmlContent: input.htmlContent,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    const data = (await resp.json().catch(() => ({}))) as { messageId?: string; message?: string };

    if (!resp.ok) {
      return prisma.emailDeliveryLog.update({
        where: { id: log.id },
        data: {
          status: EmailDeliveryStatus.FAILED,
          errorMessage: data.message || `Brevo HTTP ${resp.status}`,
        },
      });
    }

    return prisma.emailDeliveryLog.update({
      where: { id: log.id },
      data: {
        status: EmailDeliveryStatus.ACCEPTED_BY_PROVIDER,
        providerMessageId: data.messageId || null,
      },
    });
  } catch (err) {
    return prisma.emailDeliveryLog.update({
      where: { id: log.id },
      data: {
        status: EmailDeliveryStatus.UNKNOWN,
        errorMessage: err instanceof Error ? err.message : 'Ambiguous network response',
      },
    });
  }
}

export function buildBrandedEmailHtml(title: string, bodyHtml: string): string {
  return `
  <div style="font-family:Inter,Arial,sans-serif;background:#090b10;color:#e2e8f0;padding:32px;border-radius:12px;max-width:600px;margin:0 auto;">
    <div style="border-bottom:1px solid #1e293b;padding-bottom:16px;margin-bottom:24px;">
      <span style="color:#10b981;font-weight:700;font-size:20px;">ClientSphere</span>
      <span style="color:#64748b;font-size:12px;margin-left:8px;">Enterprise CRM</span>
    </div>
    <h2 style="color:#f8fafc;margin-top:0;">${title}</h2>
    <div style="line-height:1.6;color:#cbd5e1;">${bodyHtml}</div>
    <div style="margin-top:32px;padding-top:16px;border-top:1px solid #1e293b;font-size:12px;color:#64748b;">
      Sent via ClientSphere Educational CRM Platform. Timezone: Asia/Kolkata.
    </div>
  </div>`;
}
