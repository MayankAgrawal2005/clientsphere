import { UserRole } from '@clientsphere/shared';
import { Prisma } from '@prisma/client';
import { AuthContext } from '../middleware/auth';
import { prisma } from './prisma';

export async function getLeadScopeWhere(auth: AuthContext): Promise<Prisma.LeadWhereInput> {
  const base: Prisma.LeadWhereInput = { organizationId: auth.orgId, deletedAt: null };
  if (auth.role !== UserRole.SALES_REP) return base;

  const shares = await prisma.recordShare.findMany({
    where: { organizationId: auth.orgId, entityType: 'LEAD', sharedWithId: auth.userId },
    select: { entityId: true },
  });
  return {
    ...base,
    OR: [
      { ownerId: auth.userId },
      ...(shares.length ? [{ id: { in: shares.map((s) => s.entityId) } }] : []),
    ],
  };
}

export function getOpportunityScopeWhere(auth: AuthContext): Prisma.OpportunityWhereInput {
  const base: Prisma.OpportunityWhereInput = { organizationId: auth.orgId, deletedAt: null };
  if (auth.role === UserRole.SALES_REP) {
    return {
      ...base,
      OR: [{ ownerId: auth.userId }, { members: { some: { userId: auth.userId } } }],
    };
  }
  return base;
}

export function getCompanyScopeWhere(auth: AuthContext): Prisma.CompanyWhereInput {
  const base: Prisma.CompanyWhereInput = { organizationId: auth.orgId, deletedAt: null };
  if (auth.role === UserRole.SALES_REP) {
    return {
      ...base,
      OR: [
        { ownerId: auth.userId },
        {
          opportunities: {
            some: {
              deletedAt: null,
              OR: [{ ownerId: auth.userId }, { members: { some: { userId: auth.userId } } }],
            },
          },
        },
      ],
    };
  }
  if (auth.role === UserRole.SUPPORT_USER) {
    return {
      ...base,
      OR: [
        { onboardings: { some: { OR: [{ assignedToId: auth.userId }, { assignedToId: null }] } } },
        { supportTickets: { some: { OR: [{ assignedToId: auth.userId }, { assignedToId: null }] } } },
      ],
    };
  }
  return base;
}

export function getContactScopeWhere(auth: AuthContext): Prisma.ContactWhereInput {
  const base: Prisma.ContactWhereInput = { organizationId: auth.orgId, deletedAt: null };
  if (auth.role === UserRole.SALES_REP) {
    return {
      ...base,
      OR: [
        {
          opportunities: {
            some: {
              opportunity: {
                deletedAt: null,
                OR: [{ ownerId: auth.userId }, { members: { some: { userId: auth.userId } } }],
              },
            },
          },
        },
        {
          companyLinks: {
            some: {
              company: {
                OR: [
                  { ownerId: auth.userId },
                  { opportunities: { some: { ownerId: auth.userId } } },
                ],
              },
            },
          },
        },
      ],
    };
  }
  if (auth.role === UserRole.SUPPORT_USER) {
    return {
      ...base,
      OR: [
        { supportTickets: { some: { OR: [{ assignedToId: auth.userId }, { assignedToId: null }] } } },
        {
          companyLinks: {
            some: {
              company: {
                onboardings: { some: { OR: [{ assignedToId: auth.userId }, { assignedToId: null }] } },
              },
            },
          },
        },
      ],
    };
  }
  return base;
}

export function getQuotationScopeWhere(auth: AuthContext): Prisma.QuotationWhereInput {
  const base: Prisma.QuotationWhereInput = { organizationId: auth.orgId };
  if (auth.role === UserRole.SALES_REP) {
    return {
      ...base,
      OR: [
        { createdById: auth.userId },
        {
          opportunity: {
            deletedAt: null,
            OR: [{ ownerId: auth.userId }, { members: { some: { userId: auth.userId } } }],
          },
        },
      ],
    };
  }
  return base;
}
