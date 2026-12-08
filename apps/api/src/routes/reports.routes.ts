import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission } from '../middleware/auth';
import { callPythonIntelligence } from '../services/python.service';

export const reportsRouter = Router();
reportsRouter.use(authenticate);

reportsRouter.get('/dashboard', requirePermission('reports:read'), async (req, res, next) => {
  try {
    const orgId = req.auth!.orgId;

    const [
      leadCounts,
      opportunities,
      overdueTasks,
      openTickets,
      activeCampaigns,
      recentActivities,
      aiUsage,
    ] = await Promise.all([
      prisma.lead.groupBy({
        by: ['status'],
        where: { organizationId: orgId, deletedAt: null },
        _count: true,
      }),
      prisma.opportunity.findMany({
        where: { organizationId: orgId, deletedAt: null },
        include: { stage: true, owner: { select: { id: true, fullName: true } } },
      }),
      prisma.task.count({
        where: {
          organizationId: orgId,
          status: { in: ['PENDING', 'IN_PROGRESS'] },
          dueAt: { lt: new Date() },
        },
      }),
      prisma.supportTicket.count({
        where: { organizationId: orgId, status: { in: ['OPEN', 'IN_PROGRESS', 'WAITING_FOR_CUSTOMER'] } },
      }),
      prisma.campaign.count({ where: { organizationId: orgId, status: 'ACTIVE' } }),
      prisma.activity.findMany({
        where: { organizationId: orgId },
        orderBy: { occurredAt: 'desc' },
        take: 10,
      }),
      prisma.aIRequestLog.count({ where: { organizationId: orgId } }),
    ]);

    // Call Python intelligence service for authoritative sales velocity & weighted forecast
    const pyAnalytics = await callPythonIntelligence<Record<string, unknown>>(
      '/analytics/forecast',
      {
        opportunities: opportunities.map((o) => ({
          id: o.id,
          expectedValuePaise: o.expectedValuePaise,
          probability: o.probability,
          isWon: o.stage.isWon,
          isLost: o.stage.isLost,
          createdAt: o.createdAt.toISOString(),
          actualCloseDate: o.actualCloseDate?.toISOString() ?? null,
        })),
      },
      req.requestId
    );

    const openOpps = opportunities.filter((o) => !o.stage.isWon && !o.stage.isLost);
    const wonOpps = opportunities.filter((o) => o.stage.isWon);
    const openPipelinePaise = openOpps.reduce((s, o) => s + o.expectedValuePaise, 0);
    const weightedForecastPaise = openOpps.reduce(
      (s, o) => s + Math.round((o.expectedValuePaise * o.probability) / 100),
      0
    );
    const wonRevenuePaise = wonOpps.reduce((s, o) => s + o.expectedValuePaise, 0);

    res.json({
      summary: {
        totalLeads: leadCounts.reduce((s, c) => s + c._count, 0),
        leadsByStatus: leadCounts,
        openOpportunitiesCount: openOpps.length,
        openPipelinePaise,
        weightedForecastPaise,
        wonRevenuePaise,
        overdueTasksCount: overdueTasks,
        openTicketsCount: openTickets,
        activeCampaignsCount: activeCampaigns,
        aiRequestsCount: aiUsage,
      },
      intelligence: pyAnalytics ?? {
        weightedForecastPaise,
        openPipelinePaise,
        wonRevenuePaise,
        winRate: opportunities.length > 0 ? Number((wonOpps.length / opportunities.length).toFixed(2)) : 0,
        source: 'typescript-fallback',
      },
      recentActivities,
    });
  } catch (err) {
    next(err);
  }
});
