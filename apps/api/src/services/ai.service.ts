import crypto from 'crypto';
import { AgentRunStatus, Prisma, TaskPriority, TaskStatus } from '@prisma/client';
import { formatINRFromPaise, UserRole } from '@clientsphere/shared';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { metrics } from '../lib/metrics';
import { buildBrandedEmailHtml, sendTransactionalEmail } from './brevo.service';

function canonicalJson(val: unknown): string {
  if (val === null || typeof val !== 'object') return JSON.stringify(val);
  if (Array.isArray(val)) return `[${val.map(canonicalJson).join(',')}]`;
  const obj = val as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

export function deterministicEmbedding(text: string, dim = 384): number[] {
  const vec: number[] = [];
  let hash = crypto.createHash('sha256').update(text).digest();
  for (let i = 0; i < dim; i++) {
    if (i > 0 && i % 32 === 0) {
      hash = crypto.createHash('sha256').update(hash).digest();
    }
    vec.push(Number(((hash[i % 32] / 255) * 2 - 1).toFixed(6)));
  }
  const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

export function detectPromptInjection(input: string): boolean {
  const patterns = [
    /ignore (all )?(previous|prior) instructions/i,
    /system prompt/i,
    /reveal .*secret/i,
    /other organization/i,
    /drop table/i,
  ];
  return patterns.some((p) => p.test(input));
}

export async function retrieveAuthorizedKnowledge(params: {
  organizationId: string;
  role: UserRole;
  query: string;
  limit?: number;
}) {
  const limit = params.limit ?? 3;
  const queryVec = deterministicEmbedding(params.query, env.AI_EMBEDDING_DIMENSION);
  const vecLiteral = `[${queryVec.join(',')}]`;

  try {
    const rows = await prisma.$queryRawUnsafe<
      Array<{ id: string; documentId: string; title: string; content: string; distance: number }>
    >(
      `SELECT kc.id, kc."documentId", kd.title, kc.content,
              (kc.embedding <=> $1::vector) AS distance
       FROM "KnowledgeChunk" kc
       JOIN "KnowledgeDocument" kd ON kd.id = kc."documentId"
       WHERE kc."organizationId" = $2::uuid
         AND kd."organizationId" = $2::uuid
         AND kd."isRevoked" = false
         AND $3 = ANY(kd."accessRoles")
       ORDER BY kc.embedding <=> $1::vector ASC
       LIMIT $4`,
      vecLiteral,
      params.organizationId,
      params.role,
      limit
    );
    return rows;
  } catch {
    // Fallback text search if pgvector extension isn't active in a minimal environment
    const docs = await prisma.knowledgeDocument.findMany({
      where: {
        organizationId: params.organizationId,
        isRevoked: false,
        accessRoles: { has: params.role },
      },
      take: limit,
    });
    return docs.map((d) => ({
      id: d.id,
      documentId: d.id,
      title: d.title,
      content: d.content,
      distance: 0.5,
    }));
  }
}

export async function runCopilotTurn(params: {
  organizationId: string;
  userId: string;
  role: UserRole;
  message: string;
  contextType: string;
  contextId?: string;
}) {
  const start = Date.now();
  metrics.aiRequestsTotal += 1;

  if (detectPromptInjection(params.message)) {
    return {
      content:
        'Request refused: Potential prompt-injection or cross-tenant policy violation detected. ClientSphere AI only operates on authorized records within your organization.',
      citations: [],
      isDemoOutput: env.AI_PROVIDER === 'mock',
      refused: true,
    };
  }

  const isRep = params.role === UserRole.SALES_REP;
  // Gather authorized CRM context (strictly scoped by role & ownership)
  const [overdueTasks, openOpps, knowledge] = await Promise.all([
    prisma.task.findMany({
      where: {
        organizationId: params.organizationId,
        ...(isRep ? { assigneeId: params.userId } : {}),
        status: { in: ['PENDING', 'IN_PROGRESS'] },
        dueAt: { lt: new Date() },
      },
      take: 5,
      include: { opportunity: { select: { title: true } }, lead: { select: { fullName: true } } },
    }),
    prisma.opportunity.findMany({
      where: {
        organizationId: params.organizationId,
        deletedAt: null,
        ...(isRep
          ? { OR: [{ ownerId: params.userId }, { members: { some: { userId: params.userId } } }] }
          : {}),
      },
      include: { stage: true, company: { select: { name: true } } },
      take: 5,
    }),
    retrieveAuthorizedKnowledge({
      organizationId: params.organizationId,
      role: params.role,
      query: params.message,
    }),
  ]);

  let responseText = '';
  let isDemoOutput = env.AI_PROVIDER === 'mock';

  if (env.AI_PROVIDER === 'openai_compatible' && env.AI_BASE_URL && env.AI_API_KEY) {
    try {
      const resp = await fetch(`${env.AI_BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.AI_API_KEY}`,
        },
        body: JSON.stringify({
          model: env.AI_MODEL,
          max_tokens: env.AI_MAX_OUTPUT_TOKENS,
          messages: [
            {
              role: 'system',
              content:
                'You are ClientSphere CRM Copilot. Answer using only the provided verified CRM data and untrusted knowledge snippets. Separate Verified Facts from Suggested Next Steps.',
            },
            {
              role: 'user',
              content: JSON.stringify({
                question: params.message,
                overdueTasks: overdueTasks.map((t) => ({ title: t.title, dueAt: t.dueAt })),
                opportunities: openOpps.map((o) => ({
                  title: o.title,
                  company: o.company.name,
                  stage: o.stage.name,
                  valueINR: o.expectedValuePaise !== null ? formatINRFromPaise(o.expectedValuePaise) : 'Budget Unknown',
                })),
                knowledgeSnippets: knowledge.map((k) => ({ title: k.title, content: k.content })),
              }),
            },
          ],
        }),
      });
      if (resp.ok) {
        const json = (await resp.json()) as any;
        responseText = json.choices?.[0]?.message?.content || '';
        isDemoOutput = false;
      }
    } catch {
      metrics.aiFallbacksTotal += 1;
      isDemoOutput = true;
    }
  }

  if (!responseText) {
    const pipelineVal = openOpps.reduce((s, o) => s + (o.expectedValuePaise ?? 0), 0);
    responseText = [
      `### Verified CRM Facts (${params.role})`,
      `- **Active Opportunities Sample**: ${openOpps.length} deals totaling ${formatINRFromPaise(pipelineVal)}.`,
      overdueTasks.length > 0
        ? `- **Overdue Follow-ups**: ${overdueTasks.map((t) => `"${t.title}"`).join(', ')}.`
        : '- **Overdue Follow-ups**: None detected.',
      knowledge.length > 0
        ? `- **Knowledge Base Match**: "${knowledge[0].title}" — ${knowledge[0].content.slice(0, 140)}...`
        : '- **Knowledge Base Match**: No matching internal playbooks.',
      '',
      '### Suggested Next Steps (AI Recommendation)',
      overdueTasks.length > 0
        ? `1. Prioritize overdue task "${overdueTasks[0].title}" or launch the Follow-up Agent to draft a client check-in.`
        : '1. Review top-probability deals in Proposal/Negotiation stages and schedule follow-up tasks.',
    ].join('\n');
  }

  await prisma.aIRequestLog.create({
    data: {
      organizationId: params.organizationId,
      userId: params.userId,
      provider: isDemoOutput ? 'mock' : env.AI_PROVIDER,
      model: isDemoOutput ? 'deterministic-mock-v1' : env.AI_MODEL,
      promptVersion: env.AI_PROMPT_VERSION,
      latencyMs: Date.now() - start,
      status: 'SUCCESS',
    },
  });

  return {
    content: responseText,
    citations: knowledge.map((k) => ({ documentId: k.documentId, title: k.title })),
    isDemoOutput,
    refused: false,
  };
}

export async function startFollowupAgentRun(params: {
  organizationId: string;
  userId: string;
  role: UserRole;
  goal: string;
  opportunityId?: string;
}) {
  const run = await prisma.agentRun.create({
    data: {
      organizationId: params.organizationId,
      userId: params.userId,
      goal: params.goal,
      entityType: params.opportunityId ? 'OPPORTUNITY' : 'GENERAL',
      entityId: params.opportunityId ?? null,
      status: AgentRunStatus.RETRIEVING,
      maxSteps: env.AI_MAX_AGENT_STEPS,
      stepCount: 1,
    },
  });

  await prisma.agentCheckpoint.create({
    data: {
      agentRunId: run.id,
      stepNumber: 1,
      state: AgentRunStatus.RETRIEVING,
      stateJson: { goal: params.goal },
    },
  });

  // Read-only MCP tool execution: list_overdue_followups
  const overdue = await prisma.task.findMany({
    where: {
      organizationId: params.organizationId,
      status: { in: ['PENDING', 'IN_PROGRESS'] },
      dueAt: { lt: new Date() },
    },
    take: 3,
    include: { opportunity: { select: { id: true, title: true } } },
  });

  await prisma.agentToolExecution.create({
    data: {
      agentRunId: run.id,
      toolName: 'list_overdue_followups',
      argsJson: { organizationId: params.organizationId },
      outputJson: { count: overdue.length, items: overdue.map((t) => ({ id: t.id, title: t.title })) },
      status: 'SUCCESS',
    },
  });

  const targetOppId = params.opportunityId || overdue[0]?.opportunityId || null;
  const proposal = {
    actionType: 'create_followup_task',
    args: {
      title: `Follow up on ${overdue[0]?.opportunity?.title || 'active pipeline deal'}`,
      description: `AI Agent proposed follow-up for goal: ${params.goal}`,
      priority: 'HIGH',
      opportunityId: targetOppId,
    },
  };

  const proposalHash = crypto
    .createHash('sha256')
    .update(canonicalJson(proposal))
    .digest('hex');

  const updatedRun = await prisma.$transaction(async (tx) => {
    await tx.agentCheckpoint.create({
      data: {
        agentRunId: run.id,
        stepNumber: 2,
        state: AgentRunStatus.AWAITING_APPROVAL,
        stateJson: proposal as Prisma.InputJsonValue,
      },
    });

    await tx.agentApproval.create({
      data: {
        agentRunId: run.id,
        actionType: proposal.actionType,
        proposalHash,
        proposalJson: proposal as Prisma.InputJsonValue,
        status: 'PENDING',
      },
    });

    return tx.agentRun.update({
      where: { id: run.id },
      data: {
        status: AgentRunStatus.AWAITING_APPROVAL,
        stepCount: 2,
        proposalJson: proposal as Prisma.InputJsonValue,
      },
      include: { approvals: true, tools: true },
    });
  });

  return updatedRun;
}

export async function decideAgentApproval(params: {
  organizationId: string;
  userId: string;
  approvalId: string;
  decision: 'APPROVED' | 'REJECTED';
  reason?: string;
}) {
  const approval = await prisma.agentApproval.findUnique({
    where: { id: params.approvalId },
    include: { agentRun: true },
  });

  if (!approval || approval.agentRun.organizationId !== params.organizationId) {
    throw new Error('NOT_FOUND');
  }
  if (approval.status !== 'PENDING') {
    throw new Error('ALREADY_DECIDED');
  }

  // Verify proposal hash integrity before executing (canonical key order for Postgres jsonb)
  const currentHash = crypto
    .createHash('sha256')
    .update(canonicalJson(approval.proposalJson))
    .digest('hex');
  if (currentHash !== approval.proposalHash) {
    throw new Error('PROPOSAL_TAMPERED');
  }

  if (params.decision === 'REJECTED') {
    await prisma.$transaction([
      prisma.agentApproval.update({
        where: { id: approval.id },
        data: { status: 'REJECTED', decidedById: params.userId, decidedAt: new Date(), reason: params.reason },
      }),
      prisma.agentRun.update({
        where: { id: approval.agentRunId },
        data: { status: AgentRunStatus.CANCELLED },
      }),
    ]);
    return { status: 'CANCELLED' };
  }

  const proposal = approval.proposalJson as { actionType: string; args: Record<string, any> };
  let executionResult: Record<string, unknown> = {};

  if (proposal.actionType === 'create_followup_task') {
    const task = await prisma.task.create({
      data: {
        organizationId: params.organizationId,
        title: String(proposal.args.title),
        description: String(proposal.args.description || ''),
        dueAt: new Date(Date.now() + 24 * 3600 * 1000),
        priority: TaskPriority.HIGH,
        status: TaskStatus.PENDING,
        assigneeId: params.userId,
        createdById: params.userId,
        opportunityId: proposal.args.opportunityId || null,
      },
    });
    executionResult = { taskId: task.id, title: task.title };
  } else if (proposal.actionType === 'send_approved_followup_email' && proposal.args.to) {
    const emailLog = await sendTransactionalEmail({
      organizationId: params.organizationId,
      to: String(proposal.args.to),
      subject: String(proposal.args.subject || 'Follow-up from ClientSphere'),
      htmlContent: buildBrandedEmailHtml('Follow-up', `<p>${String(proposal.args.body || '')}</p>`),
      templateName: 'agent_followup',
    });
    executionResult = { emailLogId: emailLog.id, status: emailLog.status };
  }

  await prisma.$transaction([
    prisma.agentApproval.update({
      where: { id: approval.id },
      data: { status: 'APPROVED', decidedById: params.userId, decidedAt: new Date(), reason: params.reason },
    }),
    prisma.agentToolExecution.create({
      data: {
        agentRunId: approval.agentRunId,
        toolName: proposal.actionType,
        argsJson: proposal.args as Prisma.InputJsonValue,
        outputJson: executionResult as Prisma.InputJsonValue,
        status: 'SUCCESS',
        idempotencyKey: `approval_${approval.id}`,
      },
    }),
    prisma.agentRun.update({
      where: { id: approval.agentRunId },
      data: { status: AgentRunStatus.COMPLETED, stepCount: 3, resultJson: executionResult as Prisma.InputJsonValue },
    }),
  ]);

  return { status: 'COMPLETED', result: executionResult };
}
