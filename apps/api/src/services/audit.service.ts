import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';

export async function recordAuditLog(params: {
  organizationId: string;
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
  requestId?: string;
}) {
  await prisma.auditLog.create({
    data: {
      organizationId: params.organizationId,
      actorId: params.actorId ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId ?? null,
      metadataJson: (params.metadata ?? {}) as Prisma.InputJsonValue,
      requestId: params.requestId,
    },
  });
}
