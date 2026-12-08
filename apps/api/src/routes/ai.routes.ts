import { Router } from 'express';
import { aiCopilotRequestSchema } from '@clientsphere/shared';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/error';
import {
  decideAgentApproval,
  deterministicEmbedding,
  runCopilotTurn,
  startFollowupAgentRun,
} from '../services/ai.service';

export const aiRouter = Router();
aiRouter.use(authenticate);

aiRouter.post('/copilot', requirePermission('ai:use'), async (req, res, next) => {
  try {
    const parsed = aiCopilotRequestSchema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid AI request');

    const conv = parsed.data.conversationId
      ? await prisma.aIConversation.findFirst({
          where: { id: parsed.data.conversationId, organizationId: req.auth!.orgId, userId: req.auth!.userId },
        })
      : await prisma.aIConversation.create({
          data: {
            organizationId: req.auth!.orgId,
            userId: req.auth!.userId,
            title: parsed.data.message.slice(0, 60),
            contextType: parsed.data.contextType,
            contextId: parsed.data.contextId ?? null,
          },
        });

    if (!conv) throw new AppError(404, 'NOT_FOUND', 'Conversation not found');

    await prisma.aIMessage.create({
      data: { conversationId: conv.id, role: 'user', content: parsed.data.message, isDemoOutput: false },
    });

    const reply = await runCopilotTurn({
      organizationId: req.auth!.orgId,
      userId: req.auth!.userId,
      role: req.auth!.role,
      message: parsed.data.message,
      contextType: parsed.data.contextType,
      contextId: parsed.data.contextId,
    });

    const assistantMsg = await prisma.aIMessage.create({
      data: {
        conversationId: conv.id,
        role: 'assistant',
        content: reply.content,
        citationsJson: reply.citations,
        isDemoOutput: reply.isDemoOutput,
      },
    });

    res.json({ conversationId: conv.id, message: assistantMsg, refused: reply.refused });
  } catch (err) {
    next(err);
  }
});

aiRouter.get('/agent/runs', requirePermission('ai:use'), async (req, res, next) => {
  try {
    const runs = await prisma.agentRun.findMany({
      where: { organizationId: req.auth!.orgId },
      include: { approvals: true, tools: true },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    res.json({ data: runs });
  } catch (err) {
    next(err);
  }
});

aiRouter.post('/agent/runs', requirePermission('ai:use'), async (req, res, next) => {
  try {
    const schema = z.object({ goal: z.string().min(3).max(500), opportunityId: z.string().uuid().optional() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Agent goal required');

    const run = await startFollowupAgentRun({
      organizationId: req.auth!.orgId,
      userId: req.auth!.userId,
      role: req.auth!.role,
      goal: parsed.data.goal,
      opportunityId: parsed.data.opportunityId,
    });
    res.status(201).json({ data: run });
  } catch (err) {
    next(err);
  }
});

aiRouter.post('/approvals/:id/decide', requirePermission('ai:approve'), async (req, res, next) => {
  try {
    const schema = z.object({
      decision: z.enum(['APPROVED', 'REJECTED']),
      reason: z.string().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Decision required');

    const result = await decideAgentApproval({
      organizationId: req.auth!.orgId,
      userId: req.auth!.userId,
      approvalId: String(req.params.id),
      decision: parsed.data.decision,
      reason: parsed.data.reason,
    });
    res.json({ data: result });
  } catch (err: any) {
    if (err.message === 'NOT_FOUND') return next(new AppError(404, 'NOT_FOUND', 'Approval not found'));
    if (err.message === 'ALREADY_DECIDED') return next(new AppError(409, 'ALREADY_DECIDED', 'Approval already decided'));
    if (err.message === 'PROPOSAL_TAMPERED') return next(new AppError(409, 'PROPOSAL_TAMPERED', 'Proposal changed; new approval required'));
    next(err);
  }
});

aiRouter.get('/knowledge', requirePermission('ai:manage'), async (req, res, next) => {
  try {
    const docs = await prisma.knowledgeDocument.findMany({
      where: { organizationId: req.auth!.orgId },
      orderBy: { updatedAt: 'desc' },
    });
    res.json({ data: docs });
  } catch (err) {
    next(err);
  }
});

aiRouter.post('/knowledge', requirePermission('ai:manage'), async (req, res, next) => {
  try {
    const schema = z.object({
      title: z.string().min(2).max(200),
      content: z.string().min(10).max(10000),
      accessRoles: z.array(z.string()).default(['CRM_ADMIN', 'SALES_MANAGER', 'SALES_REP']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid knowledge document');

    const doc = await prisma.knowledgeDocument.create({
      data: {
        organizationId: req.auth!.orgId,
        title: parsed.data.title,
        content: parsed.data.content,
        accessRoles: parsed.data.accessRoles,
      },
    });

    const vec = deterministicEmbedding(doc.content, 384);
    await prisma.$executeRawUnsafe(
      `INSERT INTO "KnowledgeChunk" ("id", "organizationId", "documentId", "chunkIndex", "content", "embeddingModel", "embeddingDim", "embedding")
       VALUES (gen_random_uuid(), $1::uuid, $2::uuid, 0, $3, 'mock-384', 384, $4::vector)`,
      req.auth!.orgId,
      doc.id,
      doc.content,
      `[${vec.join(',')}]`
    ).catch(() => {});

    res.status(201).json({ data: doc });
  } catch (err) {
    next(err);
  }
});

// MCP-compatible tool discovery endpoint
aiRouter.get('/mcp/tools', (_req, res) => {
  res.json({
    protocol: 'mcp-compatible-v1',
    tools: [
      { name: 'get_lead_summary', mode: 'READ_ONLY', description: 'Retrieve authorized lead summary and score factors' },
      { name: 'get_opportunity_history', mode: 'READ_ONLY', description: 'Retrieve opportunity stage history and activities' },
      { name: 'list_overdue_followups', mode: 'READ_ONLY', description: 'List overdue tasks for current tenant' },
      { name: 'get_pipeline_metrics', mode: 'READ_ONLY', description: 'Retrieve weighted forecast and pipeline totals' },
      { name: 'create_followup_task', mode: 'APPROVAL_GATED_WRITE', description: 'Propose and create a follow-up task after human approval' },
      { name: 'send_approved_followup_email', mode: 'APPROVAL_GATED_WRITE', description: 'Send a follow-up email via Brevo after human approval' },
    ],
  });
});
