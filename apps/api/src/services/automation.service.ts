import { OnboardingStatus, Prisma, TaskPriority, TaskStatus } from '@prisma/client';
import crypto from 'crypto';
import { prisma } from '../lib/prisma';
import { logger } from '../lib/logger';
import { sendTransactionalEmail, buildBrandedEmailHtml } from './brevo.service';

const MAX_AUTOMATION_DEPTH = 5;

export async function emitDomainEvent(params: {
  organizationId: string;
  eventType: string;
  payload: Record<string, unknown>;
  causationId?: string;
  depth?: number;
}) {
  const depth = params.depth ?? 0;
  if (depth > MAX_AUTOMATION_DEPTH) {
    logger.warn({ eventType: params.eventType, depth }, 'Automation loop prevented: max depth exceeded');
    return null;
  }

  const causationId = params.causationId || crypto.randomUUID();
  const outbox = await prisma.outboxEvent.create({
    data: {
      organizationId: params.organizationId,
      eventType: params.eventType,
      payloadJson: params.payload as Prisma.InputJsonValue,
      causationId,
      depth,
    },
  });

  // Process synchronously in bounded mode or enqueue for worker
  await processOutboxEvent(outbox.id).catch((err) => {
    logger.error({ err, outboxId: outbox.id }, 'Outbox processing deferred for recovery');
  });

  return outbox;
}

function evaluateConditions(
  conditions: Array<{ field: string; op: string; value: unknown }>,
  payload: Record<string, unknown>
): boolean {
  if (!Array.isArray(conditions) || conditions.length === 0) return true;
  return conditions.every((cond) => {
    const actual = payload[cond.field];
    switch (cond.op) {
      case 'eq':
        return actual === cond.value;
      case 'neq':
        return actual !== cond.value;
      case 'gte':
        return Number(actual) >= Number(cond.value);
      case 'lte':
        return Number(actual) <= Number(cond.value);
      case 'contains':
        return String(actual ?? '').toLowerCase().includes(String(cond.value ?? '').toLowerCase());
      default:
        return true;
    }
  });
}

export async function processOutboxEvent(outboxId: string) {
  const event = await prisma.outboxEvent.findUnique({ where: { id: outboxId } });
  if (!event || event.processedAt) return;

  const rules = await prisma.automationRule.findMany({
    where: {
      organizationId: event.organizationId,
      triggerEvent: event.eventType,
      isEnabled: true,
    },
  });

  const payload = (event.payloadJson || {}) as Record<string, unknown>;

  for (const rule of rules) {
    const conditions = (rule.conditionsJson || []) as Array<{ field: string; op: string; value: unknown }>;
    if (!evaluateConditions(conditions, payload)) continue;

    // Idempotency guard via unique (organizationId, ruleId, eventId)
    const existing = await prisma.automationExecution.findUnique({
      where: {
        organizationId_ruleId_eventId: {
          organizationId: event.organizationId,
          ruleId: rule.id,
          eventId: event.id,
        },
      },
    });
    if (existing) continue;

    const execution = await prisma.automationExecution.create({
      data: {
        organizationId: event.organizationId,
        ruleId: rule.id,
        eventId: event.id,
        causationId: event.causationId || event.id,
        depth: event.depth,
        status: 'RUNNING',
      },
    });

    const actions = (rule.actionsJson || []) as Array<Record<string, unknown>>;
    let failed = false;

    for (let i = 0; i < actions.length; i++) {
      const action = actions[i];
      const actionType = String(action.type || 'UNKNOWN');
      try {
        let result: Record<string, unknown> = {};
        if (actionType === 'CREATE_NOTIFICATION') {
          const targetUserId = String(payload.ownerId || payload.userId || '');
          if (targetUserId) {
            await prisma.notification.create({
              data: {
                organizationId: event.organizationId,
                userId: targetUserId,
                title: String(action.title || `Automation: ${rule.name}`),
                message: String(action.message || `Triggered by ${event.eventType}`),
              },
            });
            result = { notifiedUserId: targetUserId };
          }
        } else if (actionType === 'CREATE_TASK') {
          const assigneeId = String(payload.ownerId || payload.assigneeId || '');
          if (assigneeId) {
            const t = await prisma.task.create({
              data: {
                organizationId: event.organizationId,
                title: String(action.title || 'Automated Follow-up Task'),
                dueAt: new Date(Date.now() + 24 * 3600 * 1000),
                priority: TaskPriority.HIGH,
                status: TaskStatus.PENDING,
                assigneeId,
                leadId: payload.leadId ? String(payload.leadId) : null,
                opportunityId: payload.opportunityId ? String(payload.opportunityId) : null,
              },
            });
            result = { taskId: t.id };
          }
        } else if (actionType === 'CREATE_ONBOARDING' && payload.opportunityId && payload.companyId) {
          const supportMember = await prisma.organizationMembership.findFirst({
            where: { organizationId: event.organizationId, role: 'SUPPORT_USER', isActive: true },
          });
          const ob = await prisma.customerOnboarding.upsert({
            where: { opportunityId: String(payload.opportunityId) },
            update: {},
            create: {
              organizationId: event.organizationId,
              opportunityId: String(payload.opportunityId),
              companyId: String(payload.companyId),
              assignedToId: supportMember?.userId ?? null,
              status: OnboardingStatus.NOT_STARTED,
              dueDate: new Date(Date.now() + 7 * 86400 * 1000),
              checklistJson: [
                { step: 'Kickoff call scheduled', done: false },
                { step: 'Workspace provisioned', done: false },
                { step: 'Customer training completed', done: false },
              ],
            },
          });
          result = { onboardingId: ob.id };
        } else if (actionType === 'SEND_EMAIL' && payload.email) {
          const emailLog = await sendTransactionalEmail({
            organizationId: event.organizationId,
            to: String(payload.email),
            subject: String(action.subject || `ClientSphere Update: ${rule.name}`),
            htmlContent: buildBrandedEmailHtml(
              String(action.subject || rule.name),
              `<p>${String(action.body || 'Automated CRM notification.')}</p>`
            ),
            templateName: 'automation_email',
          });
          result = { emailLogId: emailLog.id, status: emailLog.status };
        }

        await prisma.automationStepExecution.create({
          data: {
            executionId: execution.id,
            stepIndex: i,
            actionType,
            status: 'SUCCESS',
            resultJson: result as Prisma.InputJsonValue,
          },
        });
      } catch (stepErr) {
        failed = true;
        await prisma.automationStepExecution.create({
          data: {
            executionId: execution.id,
            stepIndex: i,
            actionType,
            status: 'FAILED',
            errorText: stepErr instanceof Error ? stepErr.message : 'Step execution failed',
          },
        });
      }
    }

    await prisma.automationExecution.update({
      where: { id: execution.id },
      data: {
        status: failed ? 'FAILED' : 'COMPLETED',
        completedAt: new Date(),
      },
    });
  }

  await prisma.outboxEvent.update({
    where: { id: event.id },
    data: { processedAt: new Date() },
  });
}
