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
  LifeBuoy,
  TrendingUp,
  Users,
} from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatINRFromPaise, formatKolkataDateTime, formatStatusLabel, ROLE_LABELS, UserRole } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/components/Providers';

export default function DashboardOverviewPage() {
  const { user } = useAuth();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['dashboard', 'reports'],
    queryFn: () => apiFetch('/reports/dashboard'),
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
    return (
      <div className="cs-card rounded-2xl p-8 text-center space-y-3">
        <p className="text-sm font-semibold">Unable to load dashboard metrics right now.</p>
        <button onClick={() => refetch()} className="cs-btn-secondary">Try Again</button>
      </div>
    );
  }

  const summary = data?.summary || {};
  const intel = data?.intelligence || {};
  const leadChartData = (summary.leadsByStatus || []).map((l: any) => ({
    status: formatStatusLabel(l.status),
    count: l._count,
  }));

  const firstName = user?.fullName?.trim().split(/\s+/)[0] || 'there';

  const cards =
    user?.role === UserRole.SUPPORT_USER
      ? [
          { label: 'Open Support Tickets', value: String(summary.openTicketsCount ?? 0), icon: LifeBuoy, accent: 'text-amber-500' },
          { label: 'Active Customers', value: String(summary.openOpportunitiesCount ?? 0), icon: CheckCircle2, accent: 'text-emerald-500' },
          { label: 'Pending Follow-ups', value: String(summary.overdueTasksCount ?? 0), icon: AlertTriangle, accent: 'text-rose-500' },
          { label: 'Recent Interactions', value: String((data?.recentActivities || []).length), icon: Activity, accent: 'text-indigo-500' },
        ]
      : user?.role === UserRole.MARKETING_USER
        ? [
            { label: 'Total Leads', value: String(summary.totalLeads ?? 0), icon: Users, accent: 'text-violet-500' },
            { label: 'Active Campaigns', value: String(summary.activeCampaignsCount ?? 0), icon: TrendingUp, accent: 'text-emerald-500' },
            { label: 'Open Opportunities', value: String(summary.openOpportunitiesCount ?? 0), icon: Briefcase, accent: 'text-indigo-500' },
            { label: 'Pipeline Value', value: formatINRFromPaise(summary.openPipelinePaise ?? 0), icon: BarChart3, accent: 'text-cyan-500' },
          ]
        : [
            {
              label: 'Weighted Sales Forecast',
              value: formatINRFromPaise(intel.weightedForecastPaise ?? summary.weightedForecastPaise ?? 0),
              icon: TrendingUp,
              accent: 'text-emerald-500',
            },
            {
              label: 'Open Pipeline Value',
              value: formatINRFromPaise(summary.openPipelinePaise ?? 0),
              icon: Briefcase,
              accent: 'text-indigo-500',
            },
            {
              label: 'Total Leads',
              value: String(summary.totalLeads ?? 0),
              icon: Users,
              accent: 'text-violet-500',
            },
            {
              label: 'Overdue Follow-ups',
              value: String(summary.overdueTasksCount ?? 0),
              icon: AlertTriangle,
              accent: 'text-amber-500',
            },
          ];

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">Welcome back, {firstName}</h1>
          <p className="text-sm text-[var(--cs-text-muted)]">
            {ROLE_LABELS[user?.role as UserRole] || 'Team'} Workspace · {user?.organizationName}
          </p>
        </div>
        <div className="cs-card-sm inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Live Workspace Synced
        </div>
      </div>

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

      {/* Charts & Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="cs-card rounded-2xl p-6 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[var(--cs-accent)]" />
              Lead Funnel Overview
            </h2>
            <span className="text-xs font-semibold text-[var(--cs-text-muted)]">
              Win Rate: {Math.round((intel.winRate ?? 0) * 100)}%
            </span>
          </div>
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
              <div className="flex h-full items-center justify-center text-xs text-[var(--cs-text-muted)]">
                No lead data recorded yet.
              </div>
            )}
          </div>
        </div>

        <div className="cs-card rounded-2xl p-6">
          <h2 className="text-sm font-bold flex items-center gap-2 mb-4">
            <Activity className="h-4 w-4 text-[var(--cs-accent)]" />
            Recent Activity
          </h2>
          <div className="space-y-3">
            {(data?.recentActivities || []).slice(0, 6).map((act: any) => (
              <div key={act.id} className="cs-inset rounded-xl px-3.5 py-2.5">
                <div className="text-xs font-semibold">{act.subject}</div>
                <div className="text-[11px] text-[var(--cs-text-muted)] mt-0.5">
                  {formatStatusLabel(act.type)} · {formatKolkataDateTime(act.occurredAt)}
                </div>
              </div>
            ))}
            {(data?.recentActivities || []).length === 0 && (
              <p className="text-xs text-[var(--cs-text-muted)]">No recent activities recorded.</p>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
