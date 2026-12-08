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
    const isMarketing = auth.role === UserRole.MARKETING_USER;
    const isManager = auth.role === UserRole.SALES_MANAGER;
    const isAdmin = auth.role === UserRole.CRM_ADMIN;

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
      activeEmployeesCount,
      pendingInvitationsCount,
      pendingOnboardingsCount,
      inProgressTicketsCount,
      supportOnboardings,
      recentImports,
      marketingLeads,
      assignedActiveLeadsCount,
      pendingApprovalsCount,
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
      isAdmin
        ? prisma.organizationMembership.count({ where: { organizationId: orgId, isActive: true } })
        : Promise.resolve(0),
      isAdmin
        ? prisma.staffInvitation.count({ where: { organizationId: orgId, status: 'PENDING' } })
        : Promise.resolve(0),
      isAdmin || isSupport
        ? prisma.customerOnboarding.count({
            where: {
              organizationId: orgId,
              status: { in: ['NOT_STARTED', 'IN_PROGRESS'] },
              ...(isSupport ? { OR: [{ assignedToId: auth.userId }, { assignedToId: null }] } : {}),
            },
          })
        : Promise.resolve(0),
      isSupport
        ? prisma.supportTicket.count({
            where: {
              organizationId: orgId,
              status: 'IN_PROGRESS',
              OR: [{ assignedToId: auth.userId }, { assignedToId: null }],
            },
          })
        : Promise.resolve(0),
      isSupport
        ? prisma.customerOnboarding.findMany({
            where: {
              organizationId: orgId,
              OR: [{ assignedToId: auth.userId }, { assignedToId: null }],
            },
            select: { checklistJson: true },
          })
        : Promise.resolve([]),
      isMarketing
        ? prisma.importJob.findMany({
            where: { organizationId: orgId },
            orderBy: { createdAt: 'desc' },
            take: 5,
            select: { id: true, fileName: true, totalRows: true, importedCount: true, skippedCount: true, status: true, createdAt: true },
          })
        : Promise.resolve([]),
      isMarketing
        ? prisma.lead.findMany({
            where: leadWhere,
            select: { status: true, score: true, source: { select: { name: true } } },
          })
        : Promise.resolve([]),
      isManager
        ? prisma.lead.count({
            where: {
              organizationId: orgId,
              deletedAt: null,
              ownerId: { not: null },
              status: { in: ['NEW', 'CONTACTED', 'QUALIFIED'] },
            },
          })
        : Promise.resolve(0),
      isManager
        ? prisma.agentApproval.count({ where: { status: 'PENDING', agentRun: { organizationId: orgId } } })
        : Promise.resolve(0),
    ]);

    const openOpps = opportunities.filter((o) => !o.stage.isWon && !o.stage.isLost);
    const wonOpps = opportunities.filter((o) => o.stage.isWon);
    const closedOpps = opportunities.filter((o) => o.stage.isWon || o.stage.isLost);

    // Exclude unknown-budget opportunities (null) from monetary forecasting
    const openPipelinePaise = isMarketing ? 0 : openOpps.reduce((s, o) => s + (o.expectedValuePaise ?? 0), 0);
    const weightedForecastPaise = isMarketing
      ? 0
      : openOpps.reduce((s, o) => s + Math.round(((o.expectedValuePaise ?? 0) * o.probability) / 100), 0);
    const wonRevenuePaise = isMarketing ? 0 : wonOpps.reduce((s, o) => s + (o.expectedValuePaise ?? 0), 0);

    const pyAnalytics =
      !isMarketing && opportunities.length > 0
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

    const leadsBySourceMap = new Map<string, number>();
    let scoreHot = 0;
    let scoreWarm = 0;
    let scoreCold = 0;
    for (const ml of marketingLeads) {
      const src = ml.source?.name || 'Direct / Manual';
      leadsBySourceMap.set(src, (leadsBySourceMap.get(src) || 0) + 1);
      const sc = ml.score ?? 0;
      if (sc >= 75) scoreHot++;
      else if (sc >= 45) scoreWarm++;
      else scoreCold++;
    }

    const repPerfMap = new Map<string, { name: string; openDeals: number; wonDeals: number; pipelinePaise: number }>();
    if (isManager) {
      for (const o of opportunities) {
        const key = o.owner?.id || 'unassigned';
        const name = o.owner?.fullName || 'Unassigned';
        const cur = repPerfMap.get(key) || { name, openDeals: 0, wonDeals: 0, pipelinePaise: 0 };
        if (o.stage.isWon) cur.wonDeals++;
        else if (!o.stage.isLost) {
          cur.openDeals++;
          cur.pipelinePaise += o.expectedValuePaise ?? 0;
        }
        repPerfMap.set(key, cur);
      }
    }

    let pendingOnboardingTasksCount = 0;
    let completedOnboardingTasksCount = 0;
    for (const ob of supportOnboardings) {
      const items = Array.isArray(ob.checklistJson) ? (ob.checklistJson as any[]) : [];
      for (const item of items) {
        if (item?.done) completedOnboardingTasksCount++;
        else pendingOnboardingTasksCount++;
      }
    }
    const totalOnboardingTasks = pendingOnboardingTasksCount + completedOnboardingTasksCount;
    const onboardingProgressPct =
      totalOnboardingTasks > 0 ? Math.round((completedOnboardingTasksCount / totalOnboardingTasks) * 100) : 0;

    res.json({
      summary: {
        totalLeads: leadCounts.reduce((s, c) => s + c._count, 0),
        unassignedLeadsCount,
        assignedActiveLeadsCount,
        newLeadsCount: leadCounts.find((c) => c.status === 'NEW')?._count ?? 0,
        leadsByStatus: leadCounts,
        leadsBySource: Array.from(leadsBySourceMap.entries()).map(([source, count]) => ({ source, count })),
        scoreDistribution: isMarketing
          ? [
              { band: 'Hot (75+)', count: scoreHot },
              { band: 'Warm (45-74)', count: scoreWarm },
              { band: 'Cold (<45)', count: scoreCold },
            ]
          : [],
        recentImports,
        duplicateLeadsDetected: recentImports.reduce((s, j) => s + (j.skippedCount || 0), 0),
        openOpportunitiesCount: isMarketing ? 0 : openOpps.length,
        wonOpportunitiesCount: isMarketing ? 0 : wonOpps.length,
        closedOpportunitiesCount: isMarketing ? 0 : closedOpps.length,
        openPipelinePaise,
        weightedForecastPaise,
        wonRevenuePaise,
        pendingApprovalsCount,
        repPerformance: Array.from(repPerfMap.values()),
        activeEmployeesCount,
        pendingInvitationsCount,
        pendingOnboardingsCount,
        pendingTasksCount: upcomingTasks.length,
        overdueTasksCount: overdueTasks,
        upcomingTasks,
        openTicketsCount: openTickets,
        inProgressTicketsCount,
        resolvedTicketsCount: resolvedTickets,
        highPriorityTicketsCount: highPriorityTickets,
        onboardingsCount,
        pendingOnboardingTasksCount,
        onboardingProgressPct,
        activeCampaignsCount: activeCampaigns,
        quotationsCount: isMarketing ? 0 : quotationsCount,
        aiRequestsCount: aiUsage,
      },
      intelligence: pyAnalytics ?? {
        weightedForecastPaise,
        openPipelinePaise,
        wonRevenuePaise,
        winRate: !isMarketing && closedOpps.length > 0 ? Number((wonOpps.length / closedOpps.length).toFixed(2)) : null,
      },
      recentActivities,
    });
  } catch (err) {
    next(err);
  }
});
