'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Briefcase,
  CheckCircle2,
  Clock,
  LifeBuoy,
  TrendingUp,
  Users,
} from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatINRFromPaise, formatKolkataDateTime, formatStatusLabel, ROLE_LABELS, UserRole } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/components/Providers';
import { EmptyState, ErrorState } from '@/components/ui/state-views';

export default function DashboardOverviewPage() {
  const { user } = useAuth();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['dashboard', 'reports', user?.organizationId, user?.id],
    queryFn: () => apiFetch('/reports/dashboard'),
    enabled: Boolean(user),
  });

  if (isLoading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="cs-card h-28 animate-pulse rounded-2xl" />
        ))}
      </div>
    );
  }

  if (isError) {
    return <ErrorState message="Unable to load your dashboard right now." onRetry={refetch} />;
  }

  const summary = data?.summary || {};
  const intel = data?.intelligence || {};
  const leadChartData = (summary.leadsByStatus || []).map((l: any) => ({
    status: formatStatusLabel(l.status),
    count: l._count,
  }));

  const firstName = user?.fullName?.trim().split(/\s+/)[0] || 'there';
  const role = user?.role as UserRole;

  const cards =
    role === UserRole.SUPPORT_USER
      ? [
          { label: 'Assigned Onboardings', value: String(summary.onboardingsCount ?? 0), icon: CheckCircle2, accent: 'text-emerald-500' },
          { label: 'Pending Onboarding Tasks', value: String(summary.pendingOnboardingTasksCount ?? 0), icon: Clock, accent: 'text-cyan-500' },
          { label: 'Onboarding Progress', value: `${summary.onboardingProgressPct ?? 0}%`, icon: Activity, accent: 'text-indigo-500' },
          { label: 'Open Support Tickets', value: String(summary.openTicketsCount ?? 0), icon: LifeBuoy, accent: 'text-amber-500' },
          { label: 'In-Progress Tickets', value: String(summary.inProgressTicketsCount ?? 0), icon: Briefcase, accent: 'text-violet-500' },
          { label: 'High Priority Issues', value: String(summary.highPriorityTicketsCount ?? 0), icon: AlertTriangle, accent: 'text-rose-500' },
          { label: 'Resolved Tickets', value: String(summary.resolvedTicketsCount ?? 0), icon: CheckCircle2, accent: 'text-emerald-500' },
        ]
      : role === UserRole.MARKETING_USER
        ? [
            { label: 'Total Marketing Leads', value: String(summary.totalLeads ?? 0), icon: Users, accent: 'text-violet-500' },
            { label: 'New Leads', value: String(summary.newLeadsCount ?? 0), icon: TrendingUp, accent: 'text-emerald-500' },
            { label: 'CSV Imports Run', value: String((summary.recentImports || []).length), icon: BarChart3, accent: 'text-cyan-500' },
            { label: 'Duplicates Detected', value: String(summary.duplicateLeadsDetected ?? 0), icon: AlertTriangle, accent: 'text-amber-500' },
          ]
        : role === UserRole.SALES_REP
          ? [
              { label: 'My Assigned Leads', value: String(summary.totalLeads ?? 0), icon: Users, accent: 'text-violet-500' },
              { label: 'My Active Opportunities', value: String(summary.openOpportunitiesCount ?? 0), icon: Briefcase, accent: 'text-indigo-500' },
              { label: 'My Pipeline Value', value: formatINRFromPaise(summary.openPipelinePaise ?? 0), icon: BarChart3, accent: 'text-cyan-500' },
              { label: 'My Weighted Forecast', value: formatINRFromPaise(summary.weightedForecastPaise ?? 0), icon: TrendingUp, accent: 'text-emerald-500' },
              { label: 'My Pending Follow-ups', value: String(summary.pendingTasksCount ?? 0), icon: Clock, accent: 'text-amber-500' },
              { label: 'My Overdue Tasks', value: String(summary.overdueTasksCount ?? 0), icon: AlertTriangle, accent: 'text-rose-500' },
              { label: 'My Won Deals', value: String(summary.wonOpportunitiesCount ?? 0), icon: CheckCircle2, accent: 'text-emerald-500' },
              { label: 'My Quotations', value: String(summary.quotationsCount ?? 0), icon: Activity, accent: 'text-violet-500' },
            ]
          : role === UserRole.SALES_MANAGER
            ? [
                { label: 'Team Pipeline Value', value: formatINRFromPaise(summary.openPipelinePaise ?? 0), icon: Briefcase, accent: 'text-indigo-500' },
                { label: 'Team Weighted Forecast', value: formatINRFromPaise(intel.weightedForecastPaise ?? summary.weightedForecastPaise ?? 0), icon: TrendingUp, accent: 'text-emerald-500' },
                { label: 'Actionable Unassigned Leads', value: String(summary.unassignedLeadsCount ?? 0), icon: Users, accent: 'text-violet-500' },
                { label: 'Assigned Active Leads', value: String(summary.assignedActiveLeadsCount ?? 0), icon: CheckCircle2, accent: 'text-cyan-500' },
                { label: 'Pending Approvals', value: String(summary.pendingApprovalsCount ?? 0), icon: Clock, accent: 'text-amber-500' },
                { label: 'Overdue Team Tasks', value: String(summary.overdueTasksCount ?? 0), icon: AlertTriangle, accent: 'text-rose-500' },
              ]
            : [
                { label: 'Organization Leads', value: String(summary.totalLeads ?? 0), icon: Users, accent: 'text-violet-500' },
                { label: 'Organization Pipeline Value', value: formatINRFromPaise(summary.openPipelinePaise ?? 0), icon: Briefcase, accent: 'text-indigo-500' },
                { label: 'Weighted Sales Forecast', value: formatINRFromPaise(intel.weightedForecastPaise ?? summary.weightedForecastPaise ?? 0), icon: TrendingUp, accent: 'text-emerald-500' },
                { label: 'Active Employees', value: String(summary.activeEmployeesCount ?? 0), icon: CheckCircle2, accent: 'text-cyan-500' },
                { label: 'Pending Invitations', value: String(summary.pendingInvitationsCount ?? 0), icon: Clock, accent: 'text-amber-500' },
                { label: 'Pending Onboardings', value: String(summary.pendingOnboardingsCount ?? 0), icon: Activity, accent: 'text-emerald-500' },
                { label: 'Open Support Tickets', value: String(summary.openTicketsCount ?? 0), icon: LifeBuoy, accent: 'text-rose-500' },
              ];

  const hasClosedDeals = (summary.closedOpportunitiesCount ?? 0) > 0;
  const winRateDisplay = hasClosedDeals && intel.winRate !== null ? `${Math.round((intel.winRate ?? 0) * 100)}%` : 'No Closed Deals';

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">Welcome back, {firstName}</h1>
          <p className="text-sm text-[var(--cs-text-muted)]">
            {ROLE_LABELS[role] || 'Team'} Workspace · {user?.organizationName}
          </p>
        </div>
        <div className="cs-card-sm inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Live Workspace
        </div>
      </div>

      {role === UserRole.SALES_REP && summary.totalLeads === 0 && summary.openOpportunitiesCount === 0 && (
        <div className="cs-inset rounded-2xl px-5 py-4 text-xs font-medium text-[var(--cs-text-muted)]">
          No leads have been assigned to you yet. Once your Sales Manager assigns leads to you, they will appear here automatically.
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="cs-card rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs font-medium text-[var(--cs-text-muted)]">
              <span>{c.label}</span>
              <c.icon className={`h-4 w-4 ${c.accent}`} />
            </div>
            <div className="mt-2.5 text-2xl font-bold">{c.value}</div>
          </div>
        ))}
      </div>

      {/* Role-Specific Primary Sections */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="cs-card rounded-2xl p-6 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[var(--cs-accent)]" />
              {role === UserRole.SUPPORT_USER
                ? 'Support & Onboarding Summary'
                : role === UserRole.MARKETING_USER
                  ? 'Leads by Source'
                  : role === UserRole.SALES_MANAGER
                    ? 'Representative Performance'
                    : role === UserRole.SALES_REP
                      ? 'My Lead Funnel'
                      : 'Organization Sales Funnel'}
            </h2>
            {role !== UserRole.SUPPORT_USER && role !== UserRole.MARKETING_USER && (
              <span className="text-xs font-semibold text-[var(--cs-text-muted)]">
                Win Rate: {winRateDisplay}
              </span>
            )}
          </div>
          {role === UserRole.SALES_MANAGER ? (
            (summary.repPerformance || []).length > 0 ? (
              <div className="space-y-2.5">
                {(summary.repPerformance || []).map((rp: any) => (
                  <div key={rp.name} className="cs-inset flex items-center justify-between rounded-xl px-4 py-3 text-xs">
                    <span className="font-semibold">{rp.name}</span>
                    <div className="flex items-center gap-4 text-[var(--cs-text-muted)]">
                      <span>Open: <strong className="text-[var(--cs-text)]">{rp.openDeals}</strong></span>
                      <span>Won: <strong className="text-emerald-500">{rp.wonDeals}</strong></span>
                      <span>Pipeline: <strong className="text-[var(--cs-text)]">{formatINRFromPaise(rp.pipelinePaise)}</strong></span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState icon={Users} title="No data available for this period" description="Team opportunity performance will appear once representatives have active deals." />
            )
          ) : role === UserRole.MARKETING_USER ? (
            (summary.leadsBySource || []).length > 0 ? (
              <div className="space-y-4">
                <div className="h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={summary.leadsBySource}>
                      <XAxis dataKey="source" stroke="#667085" fontSize={12} />
                      <YAxis stroke="#667085" fontSize={12} allowDecimals={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--cs-surface)',
                          borderColor: 'var(--cs-divider)',
                          borderRadius: 12,
                          color: 'var(--cs-text)',
                        }}
                      />
                      <Bar dataKey="count" fill="#6D5DF6" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  {(summary.scoreDistribution || []).map((b: any) => (
                    <div key={b.band} className="cs-inset rounded-xl p-3 text-center text-xs">
                      <div className="text-[var(--cs-text-muted)]">{b.band}</div>
                      <div className="mt-1 text-base font-bold">{b.count}</div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <EmptyState icon={BarChart3} title="No data available for this period" description="Create leads or run a CSV import to view source distribution." />
            )
          ) : (
            <div className="h-64">
              {leadChartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={leadChartData}>
                    <XAxis dataKey="status" stroke="#667085" fontSize={12} />
                    <YAxis stroke="#667085" fontSize={12} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--cs-surface)',
                        borderColor: 'var(--cs-divider)',
                        borderRadius: 12,
                        color: 'var(--cs-text)',
                      }}
                    />
                    <Bar dataKey="count" fill="#6D5DF6" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <EmptyState
                  icon={BarChart3}
                  title="No data available for this period"
                  description={role === UserRole.SALES_REP ? 'No leads assigned to you yet.' : 'No records available yet.'}
                />
              )}
            </div>
          )}
        </div>

        <div className="space-y-6">
          {role === UserRole.MARKETING_USER ? (
            <div className="cs-card rounded-2xl p-6">
              <h2 className="text-sm font-bold flex items-center gap-2 mb-4">
                <Clock className="h-4 w-4 text-amber-500" />
                Recent CSV Imports
              </h2>
              <div className="space-y-2.5">
                {(summary.recentImports || []).slice(0, 4).map((imp: any) => (
                  <div key={imp.id} className="cs-inset rounded-xl px-3.5 py-2.5">
                    <div className="text-xs font-semibold truncate">{imp.fileName}</div>
                    <div className="text-[11px] text-[var(--cs-text-muted)] mt-0.5">
                      Imported {imp.importedCount} · Skipped {imp.skippedCount}
                    </div>
                  </div>
                ))}
                {(summary.recentImports || []).length === 0 && (
                  <p className="text-xs text-[var(--cs-text-muted)]">No import history available.</p>
                )}
              </div>
            </div>
          ) : (
            <div className="cs-card rounded-2xl p-6">
              <h2 className="text-sm font-bold flex items-center gap-2 mb-4">
                <Clock className="h-4 w-4 text-amber-500" />
                {role === UserRole.SUPPORT_USER ? 'Upcoming Support Follow-ups' : 'Upcoming Follow-ups'}
              </h2>
              <div className="space-y-2.5">
                {(summary.upcomingTasks || []).slice(0, 4).map((t: any) => (
                  <div key={t.id} className="cs-inset rounded-xl px-3.5 py-2.5">
                    <div className="text-xs font-semibold">{t.title}</div>
                    <div className="text-[11px] text-[var(--cs-text-muted)] mt-0.5">
                      Due {formatKolkataDateTime(t.dueAt)}
                    </div>
                  </div>
                ))}
                {(summary.upcomingTasks || []).length === 0 && (
                  <p className="text-xs text-[var(--cs-text-muted)]">No upcoming follow-ups.</p>
                )}
              </div>
            </div>
          )}

          <div className="cs-card rounded-2xl p-6">
            <h2 className="text-sm font-bold flex items-center gap-2 mb-4">
              <Activity className="h-4 w-4 text-[var(--cs-accent)]" />
              Recent Activity
            </h2>
            <div className="space-y-2.5">
              {(data?.recentActivities || []).slice(0, 4).map((act: any) => (
                <div key={act.id} className="cs-inset rounded-xl px-3.5 py-2.5">
                  <div className="text-xs font-semibold">{act.subject}</div>
                  <div className="text-[11px] text-[var(--cs-text-muted)] mt-0.5">
                    {formatStatusLabel(act.type)} · {formatKolkataDateTime(act.occurredAt)}
                  </div>
                </div>
              ))}
              {(data?.recentActivities || []).length === 0 && (
                <p className="text-xs text-[var(--cs-text-muted)]">No recent activity.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
