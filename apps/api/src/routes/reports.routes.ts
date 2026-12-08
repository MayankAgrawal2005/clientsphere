import { Router } from 'express';
import { UserRole } from '@clientsphere/shared';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission } from '../middleware/auth';
import { callPythonIntelligence } from '../services/python.service';
import { getLeadScopeWhere, getOpportunityScopeWhere, getQuotationScopeWhere } from '../lib/scope';

export const reportsRouter = Router();
reportsRouter.use(authenticate);

reportsRouter.get('/dashboard', requirePermission('reports:read'), async (req, res, next) => {
  try {
    const auth = req.auth!;
    const orgId = auth.orgId;
    const isRep = auth.role === UserRole.SALES_REP;
    const isSupport = auth.role === UserRole.SUPPORT_USER;

    const [leadWhere, oppWhere, qtWhere] = await Promise.all([
      getLeadScopeWhere(auth),
      Promise.resolve(getOpportunityScopeWhere(auth)),
      Promise.resolve(getQuotationScopeWhere(auth)),
    ]);

    const taskWhere: any = {
      organizationId: orgId,
      status: { in: ['PENDING', 'IN_PROGRESS'] },
      ...(isRep ? { assigneeId: auth.userId } : {}),
    };

    const activityWhere: any = {
      organizationId: orgId,
      ...(isRep ? { createdById: auth.userId } : {}),
    };

    const [
      leadCounts,
      unassignedLeadsCount,
      opportunities,
      overdueTasks,
      upcomingTasks,
      openTickets,
      resolvedTickets,
      highPriorityTickets,
      onboardingsCount,
      activeCampaigns,
      quotationsCount,
      recentActivities,
      aiUsage,
    ] = await Promise.all([
      isSupport
        ? Promise.resolve([])
        : prisma.lead.groupBy({ by: ['status'], where: leadWhere, _count: true }),
      isSupport || isRep
        ? Promise.resolve(0)
        : prisma.lead.count({
            where: {
              organizationId: orgId,
              deletedAt: null,
              ownerId: null,
              status: { in: ['NEW', 'CONTACTED', 'QUALIFIED'] },
            },
          }),
      isSupport
        ? Promise.resolve([])
        : prisma.opportunity.findMany({
            where: oppWhere,
            include: { stage: true, owner: { select: { id: true, fullName: true } } },
          }),
      prisma.task.count({ where: { ...taskWhere, dueAt: { lt: new Date() } } }),
      prisma.task.findMany({
        where: taskWhere,
        orderBy: { dueAt: 'asc' },
        take: 5,
        include: { lead: { select: { fullName: true } }, opportunity: { select: { title: true } } },
      }),
      prisma.supportTicket.count({
        where: {
          organizationId: orgId,
          status: { in: ['OPEN', 'IN_PROGRESS', 'WAITING_FOR_CUSTOMER'] },
          ...(isSupport ? { OR: [{ assignedToId: auth.userId }, { assignedToId: null }] } : {}),
        },
      }),
      prisma.supportTicket.count({
        where: {
          organizationId: orgId,
          status: { in: ['RESOLVED', 'CLOSED'] },
          ...(isSupport ? { assignedToId: auth.userId } : {}),
        },
      }),
      prisma.supportTicket.count({
        where: {
          organizationId: orgId,
          priority: { in: ['HIGH', 'CRITICAL'] },
          status: { in: ['OPEN', 'IN_PROGRESS', 'WAITING_FOR_CUSTOMER'] },
        },
      }),
      prisma.customerOnboarding.count({
        where: {
          organizationId: orgId,
          ...(isSupport ? { OR: [{ assignedToId: auth.userId }, { assignedToId: null }] } : {}),
        },
      }),
      prisma.campaign.count({ where: { organizationId: orgId, status: 'ACTIVE' } }),
      isSupport ? Promise.resolve(0) : prisma.quotation.count({ where: qtWhere }),
      prisma.activity.findMany({
        where: activityWhere,
        orderBy: { occurredAt: 'desc' },
        take: 10,
      }),
      prisma.aIRequestLog.count({ where: { organizationId: orgId } }),
    ]);

    const openOpps = opportunities.filter((o) => !o.stage.isWon && !o.stage.isLost);
    const wonOpps = opportunities.filter((o) => o.stage.isWon);
    const closedOpps = opportunities.filter((o) => o.stage.isWon || o.stage.isLost);

    // Exclude unknown-budget opportunities (null) from monetary forecasting
    const openPipelinePaise = openOpps.reduce((s, o) => s + (o.expectedValuePaise ?? 0), 0);
    const weightedForecastPaise = openOpps.reduce(
      (s, o) => s + Math.round(((o.expectedValuePaise ?? 0) * o.probability) / 100),
      0
    );
    const wonRevenuePaise = wonOpps.reduce((s, o) => s + (o.expectedValuePaise ?? 0), 0);

    const pyAnalytics =
      opportunities.length > 0
        ? await callPythonIntelligence<Record<string, unknown>>(
            '/analytics/forecast',
            {
              opportunities: opportunities.map((o) => ({
                id: o.id,
                expectedValuePaise: o.expectedValuePaise ?? 0,
                probability: o.probability,
                isWon: o.stage.isWon,
                isLost: o.stage.isLost,
                createdAt: o.createdAt.toISOString(),
                actualCloseDate: o.actualCloseDate?.toISOString() ?? null,
              })),
            },
            req.requestId
          )
        : null;

    res.json({
      summary: {
        totalLeads: leadCounts.reduce((s, c) => s + c._count, 0),
        unassignedLeadsCount,
        leadsByStatus: leadCounts,
        openOpportunitiesCount: openOpps.length,
        wonOpportunitiesCount: wonOpps.length,
        closedOpportunitiesCount: closedOpps.length,
        openPipelinePaise,
        weightedForecastPaise,
        wonRevenuePaise,
        overdueTasksCount: overdueTasks,
        upcomingTasks,
        openTicketsCount: openTickets,
        resolvedTicketsCount: resolvedTickets,
        highPriorityTicketsCount: highPriorityTickets,
        onboardingsCount,
        activeCampaignsCount: activeCampaigns,
        quotationsCount,
        aiRequestsCount: aiUsage,
      },
      intelligence: pyAnalytics ?? {
        weightedForecastPaise,
        openPipelinePaise,
        wonRevenuePaise,
        winRate: closedOpps.length > 0 ? Number((wonOpps.length / closedOpps.length).toFixed(2)) : null,
      },
      recentActivities,
    });
  } catch (err) {
    next(err);
  }
});
