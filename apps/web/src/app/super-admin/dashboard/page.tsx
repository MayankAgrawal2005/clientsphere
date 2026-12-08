'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  Bot,
  Building2,
  CheckCircle2,
  HeartPulse,
  Layers,
  LayoutDashboard,
  LogOut,
  Mail,
  Plug,
  Search,
  Settings,
  ShieldAlert,
  User,
  Users,
} from 'lucide-react';
import { notify } from '@/lib/notify';
import { formatKolkataDateTime, formatStatusLabel } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/components/Providers';
import { ThemeToggle } from '@/components/ThemeToggle';
import { PearlButton } from '@/components/ui/pearl-button';
import { NeumorphicLoader } from '@/components/ui/neumorphic-loader';
import { EmptyState } from '@/components/ui/state-views';

type Tab =
  | 'overview'
  | 'organizations'
  | 'users'
  | 'analytics'
  | 'health'
  | 'integrations'
  | 'audit'
  | 'settings'
  | 'profile';

export default function SuperAdminDashboardPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('overview');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [suspendTarget, setSuspendTarget] = useState<any>(null);
  const [suspendReason, setSuspendReason] = useState('');

  useEffect(() => {
    if (!isLoading && (!user || !user.isSuperAdmin)) {
      router.replace(user ? '/dashboard' : '/login');
    }
  }, [isLoading, user, router]);

  const { data: overview, isLoading: loadingOverview } = useQuery({
    queryKey: ['super-admin', 'overview'],
    queryFn: () => apiFetch('/super-admin/overview'),
    enabled: Boolean(user?.isSuperAdmin),
  });

  const { data: orgsRes } = useQuery({
    queryKey: ['super-admin', 'organizations', search, statusFilter],
    queryFn: () =>
      apiFetch(`/super-admin/organizations?search=${encodeURIComponent(search)}&status=${encodeURIComponent(statusFilter)}`),
    enabled: Boolean(user?.isSuperAdmin),
  });

  const { data: usersRes } = useQuery({
    queryKey: ['super-admin', 'users', search],
    queryFn: () => apiFetch(`/super-admin/users?search=${encodeURIComponent(search)}`),
    enabled: Boolean(user?.isSuperAdmin) && tab === 'users',
  });

  const { data: auditRes } = useQuery({
    queryKey: ['super-admin', 'audit'],
    queryFn: () => apiFetch('/super-admin/audit-logs'),
    enabled: Boolean(user?.isSuperAdmin) && tab === 'audit',
  });

  const [settingsForm, setSettingsForm] = useState({
    publicRegistrationEnabled: true,
    aiDailyLimitPerOrg: 100,
    emailDailyLimitPerOrg: 50,
    maintenanceMode: false,
  });

  useEffect(() => {
    if (overview?.settings) {
      setSettingsForm(overview.settings);
    }
  }, [overview?.settings]);

  const suspendMut = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiFetch(`/super-admin/organizations/${id}/suspend`, { method: 'POST', body: JSON.stringify({ reason }) }),
    onSuccess: () => {
      notify.success('Organization suspended');
      setSuspendTarget(null);
      setSuspendReason('');
      qc.invalidateQueries({ queryKey: ['super-admin'] });
    },
    onError: (e: any) => notify.error(e.message),
  });

  const reactivateMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/super-admin/organizations/${id}/reactivate`, { method: 'POST' }),
    onSuccess: () => {
      notify.success('Organization reactivated');
      qc.invalidateQueries({ queryKey: ['super-admin'] });
    },
    onError: (e: any) => notify.error(e.message),
  });

  const saveSettingsMut = useMutation({
    mutationFn: () => apiFetch('/super-admin/settings', { method: 'PATCH', body: JSON.stringify(settingsForm) }),
    onSuccess: () => {
      notify.success('Platform settings saved');
      qc.invalidateQueries({ queryKey: ['super-admin'] });
    },
    onError: (e: any) => notify.error(e.message),
  });

  async function handleLogout() {
    await qc.cancelQueries();
    await apiFetch('/auth/logout', { method: 'POST' }).catch(() => {});
    qc.setQueryData(['auth', 'me'], null);
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
    notify.success('Signed out successfully.');
    router.replace('/login');
  }

  if (isLoading || !user?.isSuperAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--cs-bg)]">
        <NeumorphicLoader label="Loading platform console..." />
      </div>
    );
  }

  const metrics = overview?.metrics || {};
  const navItems: Array<{ id: Tab; label: string; icon: React.ElementType }> = [
    { id: 'overview', label: 'Platform Overview', icon: LayoutDashboard },
    { id: 'organizations', label: 'Organizations', icon: Building2 },
    { id: 'users', label: 'Platform Users', icon: Users },
    { id: 'analytics', label: 'Platform Analytics', icon: BarChart3 },
    { id: 'health', label: 'System Health', icon: HeartPulse },
    { id: 'integrations', label: 'Platform Integrations', icon: Plug },
    { id: 'audit', label: 'Platform Audit Logs', icon: ShieldAlert },
    { id: 'settings', label: 'Settings', icon: Settings },
    { id: 'profile', label: 'My Profile', icon: User },
  ];

  return (
    <div className="flex min-h-screen bg-[var(--cs-bg)] text-[var(--cs-text)]">
      {/* Sidebar — 100dvh fixed 3-part layout */}
      <aside className="hidden lg:flex lg:sticky lg:top-0 h-[100dvh] max-h-[100dvh] w-64 shrink-0 flex-col overflow-hidden border-r border-[var(--cs-divider)] bg-[var(--cs-bg-secondary)] p-4">
        <div className="flex shrink-0 items-center gap-2.5 px-2 pb-6">
          <div className="cs-card-sm flex h-9 w-9 items-center justify-center rounded-xl text-[var(--cs-accent)]">
            <Layers className="h-4 w-4" />
          </div>
          <div>
            <div className="font-bold text-sm">ClientSphere</div>
            <div className="text-[11px] font-semibold text-[var(--cs-accent)]">Platform Super Admin</div>
          </div>
        </div>

        <nav className="flex-1 min-h-0 overflow-y-auto space-y-1.5">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                tab === item.id
                  ? 'cs-inset text-[var(--cs-accent)] font-semibold'
                  : 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'
              }`}
            >
              <item.icon className="h-4 w-4" />
              {item.label}
            </button>
          ))}
        </nav>

        <div className="shrink-0 border-t border-[var(--cs-divider)] pt-4 space-y-3">
          <div className="px-2">
            <div className="text-xs font-bold">{user.fullName}</div>
            <div className="text-[11px] text-[var(--cs-text-muted)]">Platform Owner</div>
          </div>
          <button onClick={handleLogout} className="cs-btn-secondary w-full text-xs">
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="flex h-16 items-center justify-between border-b border-[var(--cs-divider)] px-6">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-bold">ClientSphere Platform Console</h1>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex lg:hidden gap-1">
              {navItems.map((n) => (
                <button key={n.id} onClick={() => setTab(n.id)} className="cs-btn-secondary px-2.5 py-1.5 text-xs">
                  {n.label}
                </button>
              ))}
            </div>
            <ThemeToggle />
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto space-y-6">
          {loadingOverview ? (
            <div className="py-16 flex justify-center"><NeumorphicLoader label="Loading platform metrics..." /></div>
          ) : (
            <>
              {tab === 'overview' && (
                <div className="space-y-6">
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {[
                      { label: 'Total Organizations', value: metrics.totalOrgs ?? 0, icon: Building2 },
                      { label: 'Active Organizations', value: metrics.activeOrgs ?? 0, icon: CheckCircle2 },
                      { label: 'Total Platform Users', value: metrics.totalUsers ?? 0, icon: Users },
                      { label: 'AI & Email Requests', value: `${metrics.aiRequestsCount ?? 0} / ${metrics.emailLogsCount ?? 0}`, icon: Bot },
                    ].map((c) => (
                      <div key={c.label} className="cs-card rounded-2xl p-5">
                        <div className="flex items-center justify-between text-xs text-[var(--cs-text-muted)]">
                          <span>{c.label}</span>
                          <c.icon className="h-4 w-4 text-[var(--cs-accent)]" />
                        </div>
                        <div className="mt-2 text-2xl font-bold">{c.value}</div>
                      </div>
                    ))}
                  </div>

                  <div className="grid gap-6 lg:grid-cols-2">
                    <div className="cs-card rounded-2xl p-6">
                      <h2 className="text-sm font-bold mb-4 flex items-center gap-2">
                        <Activity className="h-4 w-4 text-[var(--cs-accent)]" /> Integration Health
                      </h2>
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        {Object.entries(overview?.integrations || {}).map(([k, v]) => (
                          <div key={k} className="cs-inset rounded-xl p-3">
                            <div className="uppercase text-[10px] text-[var(--cs-text-muted)]">{k}</div>
                            <div className="mt-1 font-semibold">{String(v)}</div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="cs-card rounded-2xl p-6">
                      <h2 className="text-sm font-bold mb-4 flex items-center gap-2">
                        <Mail className="h-4 w-4 text-emerald-500" /> Recent Organization Registrations
                      </h2>
                      <div className="space-y-2.5">
                        {(overview?.recentRegistrations || []).map((o: any) => (
                          <div key={o.id} className="cs-card-sm flex items-center justify-between rounded-xl px-4 py-2.5 text-xs">
                            <div>
                              <div className="font-semibold">{o.name}</div>
                              <div className="text-[var(--cs-text-muted)]">{o.adminName} · {o.adminEmail}</div>
                            </div>
                            <span className="cs-inset rounded-full px-2.5 py-0.5 font-semibold">{formatStatusLabel(o.status)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {tab === 'analytics' && (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { label: 'Total Organizations', value: metrics.totalOrgs ?? 0 },
                    { label: 'Active Organizations', value: metrics.activeOrgs ?? 0 },
                    { label: 'Total Platform Users', value: metrics.totalUsers ?? 0 },
                    { label: 'AI Requests Logged', value: metrics.aiRequestsCount ?? 0 },
                    { label: 'Emails Logged', value: metrics.emailLogsCount ?? 0 },
                  ].map((item) => (
                    <div key={item.label} className="cs-card rounded-2xl p-5">
                      <div className="text-xs text-[var(--cs-text-muted)]">{item.label}</div>
                      <div className="mt-2 text-2xl font-bold">{item.value}</div>
                    </div>
                  ))}
                </div>
              )}

              {tab === 'health' && (
                <div className="cs-card rounded-2xl p-6 space-y-4">
                  <h2 className="text-sm font-bold flex items-center gap-2">
                    <HeartPulse className="h-4 w-4 text-[var(--cs-accent)]" /> System Health
                  </h2>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
                    <div className="cs-inset rounded-xl p-4">
                      <div className="text-[var(--cs-text-muted)]">Platform API</div>
                      <div className="mt-1 font-bold text-emerald-500">Operational</div>
                    </div>
                    <div className="cs-inset rounded-xl p-4">
                      <div className="text-[var(--cs-text-muted)]">Database Pool</div>
                      <div className="mt-1 font-bold text-emerald-500">Connected</div>
                    </div>
                    <div className="cs-inset rounded-xl p-4">
                      <div className="text-[var(--cs-text-muted)]">Maintenance Mode</div>
                      <div className="mt-1 font-bold">{settingsForm.maintenanceMode ? 'Enabled' : 'Disabled'}</div>
                    </div>
                  </div>
                </div>
              )}

              {tab === 'integrations' && (
                <div className="cs-card rounded-2xl p-6 space-y-4">
                  <h2 className="text-sm font-bold flex items-center gap-2">
                    <Plug className="h-4 w-4 text-[var(--cs-accent)]" /> Platform Integrations
                  </h2>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
                    {Object.entries(overview?.integrations || {}).map(([k, v]) => (
                      <div key={k} className="cs-inset rounded-xl p-4">
                        <div className="uppercase text-[10px] text-[var(--cs-text-muted)]">{k}</div>
                        <div className="mt-1 font-semibold">{String(v)}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tab === 'profile' && (
                <div className="cs-card rounded-2xl p-6 max-w-lg space-y-3 text-sm">
                  <h2 className="font-bold">My Profile</h2>
                  <div className="cs-inset rounded-xl p-4 space-y-2 text-xs">
                    <div><span className="text-[var(--cs-text-muted)]">Name:</span> <strong>{user.fullName}</strong></div>
                    <div><span className="text-[var(--cs-text-muted)]">Email:</span> <strong>{user.email}</strong></div>
                    <div><span className="text-[var(--cs-text-muted)]">Role:</span> <strong>Platform Super Admin</strong></div>
                    <div><span className="text-[var(--cs-text-muted)]">Scope:</span> <strong>ClientSphere Platform</strong></div>
                  </div>
                </div>
              )}

              {tab === 'organizations' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-3 items-center justify-between">
                    <div className="relative flex-1 max-w-sm">
                      <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--cs-text-muted)]" />
                      <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search organizations..." className="cs-input !pl-10" />
                    </div>
                    <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="cs-input max-w-[200px]">
                      <option value="">All Statuses</option>
                      <option value="ACTIVE">Active</option>
                      <option value="PENDING_VERIFICATION">Pending Verification</option>
                      <option value="SUSPENDED">Suspended</option>
                    </select>
                  </div>

                  {(orgsRes?.data || []).length === 0 ? (
                    <div className="p-6">
                      <EmptyState
                        icon={Building2}
                        title={
                          statusFilter === 'PENDING_VERIFICATION'
                            ? 'No organizations are awaiting email verification.'
                            : statusFilter === 'SUSPENDED'
                              ? 'No suspended organizations.'
                              : 'No organizations match the selected filter.'
                        }
                        description="Organizations will appear here as soon as they register or match your filter criteria."
                      />
                    </div>
                  ) : (
                    <div className="cs-card rounded-2xl overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="border-b border-[var(--cs-divider)] text-xs uppercase text-[var(--cs-text-muted)]">
                            <tr>
                              <th className="px-4 py-3">Organization</th>
                              <th className="px-4 py-3">Administrator</th>
                              <th className="px-4 py-3">Users</th>
                              <th className="px-4 py-3">Status</th>
                              <th className="px-4 py-3">Registered</th>
                              <th className="px-4 py-3 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--cs-divider)]">
                            {(orgsRes?.data || []).map((o: any) => (
                              <tr key={o.id}>
                                <td className="px-4 py-3 font-semibold">{o.name}</td>
                                <td className="px-4 py-3 text-xs">
                                  <div>{o.adminName}</div>
                                  <div className="text-[var(--cs-text-muted)]">{o.adminEmail}</div>
                                </td>
                                <td className="px-4 py-3 text-xs">{o.userCount}</td>
                                <td className="px-4 py-3 text-xs">
                                  <span className={`rounded-full px-2.5 py-0.5 font-semibold ${
                                    o.status === 'ACTIVE'
                                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                      : o.status === 'SUSPENDED'
                                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                        : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                  }`}>
                                    {formatStatusLabel(o.status)}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-xs text-[var(--cs-text-muted)]">{formatKolkataDateTime(o.createdAt)}</td>
                                <td className="px-4 py-3 text-right">
                                  {o.status !== 'SUSPENDED' ? (
                                    <button onClick={() => setSuspendTarget(o)} className="cs-btn-danger px-3 py-1 text-xs">
                                      Suspend
                                    </button>
                                  ) : (
                                    <button onClick={() => reactivateMut.mutate(o.id)} className="cs-btn-secondary px-3 py-1 text-xs">
                                      Reactivate
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {tab === 'users' && (
                <div className="cs-card rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-[var(--cs-divider)] text-xs uppercase text-[var(--cs-text-muted)]">
                        <tr>
                          <th className="px-4 py-3">Name</th>
                          <th className="px-4 py-3">Email</th>
                          <th className="px-4 py-3">Organization &amp; Role</th>
                          <th className="px-4 py-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--cs-divider)]">
                        {(usersRes?.data || []).map((u: any) => (
                          <tr key={u.id}>
                            <td className="px-4 py-3 font-medium">{u.fullName}</td>
                            <td className="px-4 py-3 text-xs text-[var(--cs-text-muted)]">{u.email}</td>
                            <td className="px-4 py-3 text-xs">
                              {(u.memberships || []).map((m: any) => `${m.organization?.name} (${formatStatusLabel(m.role)})`).join(', ') || '—'}
                            </td>
                            <td className="px-4 py-3 text-xs">{u.isActive ? 'Active' : 'Inactive'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {tab === 'audit' && (
                <div className="cs-card rounded-2xl p-6 space-y-2.5">
                  <h2 className="text-sm font-bold mb-2">Platform Audit Events</h2>
                  {(auditRes?.data || []).map((a: any) => (
                    <div key={a.id} className="cs-inset rounded-xl px-4 py-2.5 text-xs flex justify-between gap-4">
                      <div>
                        <span className="font-semibold">{formatStatusLabel(a.action)}</span>
                        {a.reason && <span className="text-[var(--cs-text-muted)]"> · Reason: {a.reason}</span>}
                      </div>
                      <span className="text-[var(--cs-text-muted)]">{formatKolkataDateTime(a.createdAt)}</span>
                    </div>
                  ))}
                </div>
              )}

              {tab === 'settings' && (
                <div className="cs-card rounded-2xl p-6 max-w-xl space-y-4">
                  <h2 className="text-base font-bold">Platform Governance Settings</h2>
                  <label className="flex items-center justify-between text-sm">
                    <span>Allow Public Organization Registration</span>
                    <input type="checkbox" checked={settingsForm.publicRegistrationEnabled} onChange={(e) => setSettingsForm({ ...settingsForm, publicRegistrationEnabled: e.target.checked })} className="h-4 w-4 accent-[#6D5DF6]" />
                  </label>
                  <label className="flex items-center justify-between text-sm">
                    <span>Platform Maintenance Mode</span>
                    <input type="checkbox" checked={settingsForm.maintenanceMode} onChange={(e) => setSettingsForm({ ...settingsForm, maintenanceMode: e.target.checked })} className="h-4 w-4 accent-[#6D5DF6]" />
                  </label>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Daily AI Request Limit per Organization</label>
                    <input type="number" value={settingsForm.aiDailyLimitPerOrg} onChange={(e) => setSettingsForm({ ...settingsForm, aiDailyLimitPerOrg: Number(e.target.value) })} className="cs-input" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Daily Email Limit per Organization</label>
                    <input type="number" value={settingsForm.emailDailyLimitPerOrg} onChange={(e) => setSettingsForm({ ...settingsForm, emailDailyLimitPerOrg: Number(e.target.value) })} className="cs-input" />
                  </div>
                  <PearlButton onClick={() => saveSettingsMut.mutate()} loading={saveSettingsMut.isPending} variant="violet">
                    Save Platform Settings
                  </PearlButton>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {suspendTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="cs-card w-full max-w-md rounded-3xl p-6 space-y-4">
            <h3 className="text-base font-bold">Suspend {suspendTarget.name}</h3>
            <p className="text-xs text-[var(--cs-text-muted)]">
              Suspending an organization blocks sign-ins and revokes active sessions while preserving all business records.
            </p>
            <textarea
              rows={3}
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
              placeholder="Enter reason for suspension..."
              className="cs-input"
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setSuspendTarget(null)} className="cs-btn-secondary">Cancel</button>
              <button
                disabled={suspendReason.trim().length < 3 || suspendMut.isPending}
                onClick={() => suspendMut.mutate({ id: suspendTarget.id, reason: suspendReason })}
                className="cs-btn-danger"
              >
                Confirm Suspension
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
