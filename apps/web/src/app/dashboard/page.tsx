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
import { formatINRFromPaise, formatKolkataDateTime, ROLE_LABELS, UserRole } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/components/Providers';

export default function DashboardOverviewPage() {
  const { user } = useAuth();
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard', 'reports'],
    queryFn: () => apiFetch('/reports/dashboard'),
  });

  if (isLoading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-xl bg-white/5" />
        ))}
      </div>
    );
  }

  const summary = data?.summary || {};
  const intel = data?.intelligence || {};
  const leadChartData = (summary.leadsByStatus || []).map((l: any) => ({
    status: l.status,
    count: l._count,
  }));

  const cards = [
    {
      label: 'Weighted Pipeline Forecast',
      value: formatINRFromPaise(intel.weightedForecastPaise ?? summary.weightedForecastPaise ?? 0),
      icon: TrendingUp,
      accent: 'text-emerald-400',
    },
    {
      label: 'Open Pipeline Value',
      value: formatINRFromPaise(summary.openPipelinePaise ?? 0),
      icon: Briefcase,
      accent: 'text-cyan-400',
    },
    {
      label: 'Total Leads',
      value: String(summary.totalLeads ?? 0),
      icon: Users,
      accent: 'text-violet-400',
    },
    {
      label: user?.role === UserRole.SUPPORT_USER ? 'Open Support Tickets' : 'Overdue Follow-ups',
      value: String(user?.role === UserRole.SUPPORT_USER ? summary.openTicketsCount ?? 0 : summary.overdueTasksCount ?? 0),
      icon: user?.role === UserRole.SUPPORT_USER ? LifeBuoy : AlertTriangle,
      accent: 'text-amber-400',
    },
  ];

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold text-white">
            Welcome back, {user?.fullName}
          </h1>
          <p className="text-sm text-slate-400">
            {ROLE_LABELS[user?.role as UserRole]} Workspace · Live metrics from {user?.organizationName}
          </p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Intelligence Engine: {intel.source || 'active'}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="cs-card rounded-xl p-5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>{c.label}</span>
              <c.icon className={`h-4 w-4 ${c.accent}`} />
            </div>
            <div className="mt-2.5 text-2xl font-semibold text-white">{c.value}</div>
          </div>
        ))}
      </div>

      {/* Charts & Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="cs-card rounded-xl p-6 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-emerald-400" />
              Lead Funnel Distribution
            </h2>
            <span className="text-xs text-slate-400">
              Win Rate: {Math.round((intel.winRate ?? 0) * 100)}%
            </span>
          </div>
          <div className="h-64">
            {leadChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={leadChartData}>
                  <XAxis dataKey="status" stroke="#64748b" fontSize={12} />
                  <YAxis stroke="#64748b" fontSize={12} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0d111a', borderColor: 'rgba(255,255,255,0.1)', borderRadius: 8 }}
                  />
                  <Bar dataKey="count" fill="#10b981" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-500">
                No lead data available yet.
              </div>
            )}
          </div>
        </div>

        <div className="cs-card rounded-xl p-6">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2 mb-4">
            <Activity className="h-4 w-4 text-cyan-400" />
            Recent CRM Activity
          </h2>
          <div className="space-y-3">
            {(data?.recentActivities || []).slice(0, 6).map((act: any) => (
              <div key={act.id} className="border-l-2 border-emerald-500/40 pl-3 py-0.5">
                <div className="text-xs font-medium text-slate-200">{act.subject}</div>
                <div className="text-[11px] text-slate-500">
                  {act.type} · {formatKolkataDateTime(act.occurredAt)}
                </div>
              </div>
            ))}
            {(data?.recentActivities || []).length === 0 && (
              <p className="text-xs text-slate-500">No recent activities recorded.</p>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
