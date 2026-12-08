'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, RefreshCw, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { notify } from '@/lib/notify';
import { formatKolkataDateTime, formatStatusLabel, ROLE_LABELS, UserRole } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';
import { PearlButton } from '@/components/ui/pearl-button';
import { NeumorphicLoader } from '@/components/ui/neumorphic-loader';
import { EmptyState, ErrorState } from '@/components/ui/state-views';

type AdminTab = 'staff' | 'invitations' | 'teams' | 'integrations';

export default function StaffAdminPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<AdminTab>('staff');
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [teamName, setTeamName] = useState('');
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    role: UserRole.SALES_REP,
    teamId: '',
    phone: '',
    designation: '',
  });

  const { data: staffRes, isLoading, isError, refetch } = useQuery({ queryKey: ['staff'], queryFn: () => apiFetch('/staff') });
  const { data: statusRes } = useQuery({ queryKey: ['integrations-status'], queryFn: () => apiFetch('/integrations/status') });

  const inviteMut = useMutation({
    mutationFn: () =>
      apiFetch('/staff/invite', {
        method: 'POST',
        body: JSON.stringify({
          fullName: form.fullName,
          email: form.email,
          role: form.role,
          teamId: form.teamId || null,
          phone: form.phone || null,
          designation: form.designation || null,
        }),
      }),
    onSuccess: (res) => {
      const delivered = res.emailDeliveryStatus === 'ACCEPTED_BY_PROVIDER' || res.emailDeliveryStatus === 'DELIVERED';
      notify.success(delivered ? 'Invitation created and email sent.' : 'Invitation created (Pending Activation).');
      setShowInviteModal(false);
      setForm({ fullName: '', email: '', role: UserRole.SALES_REP, teamId: '', phone: '', designation: '' });
      qc.invalidateQueries({ queryKey: ['staff'] });
    },
    onError: (e: any) => notify.error(e.message || 'Unable to send invitation.'),
  });

  const resendMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/staff/invitations/${id}/resend`, { method: 'POST' }),
    onSuccess: () => {
      notify.success('Invitation email resent.');
      qc.invalidateQueries({ queryKey: ['staff'] });
    },
    onError: (e: any) => notify.error(e.message),
  });

  const toggleActiveMut = useMutation({
    mutationFn: ({ userId, isActive }: { userId: string; isActive: boolean }) =>
      apiFetch(`/staff/${userId}`, { method: 'PATCH', body: JSON.stringify({ isActive }) }),
    onSuccess: () => {
      notify.success('Team member status updated.');
      qc.invalidateQueries({ queryKey: ['staff'] });
    },
    onError: (e: any) => notify.error(e.message),
  });

  const createTeamMut = useMutation({
    mutationFn: () => apiFetch('/staff/teams', { method: 'POST', body: JSON.stringify({ name: teamName }) }),
    onSuccess: () => {
      notify.success('Team created');
      setTeamName('');
      qc.invalidateQueries({ queryKey: ['staff'] });
    },
    onError: (e: any) => notify.error(e.message),
  });

  const staff = staffRes?.staff || [];
  const invitations = staffRes?.invitations || [];
  const teams = staffRes?.teams || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Team &amp; Organization Admin</h1>
          <p className="text-sm text-[var(--cs-text-muted)]">Manage your team, invitations, and organization settings.</p>
        </div>
        <PearlButton onClick={() => setShowInviteModal(true)} variant="violet">
          <UserPlus className="h-4 w-4" /> Add Staff
        </PearlButton>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'staff', label: `Team Members (${staff.length})` },
          { id: 'invitations', label: `Invitations (${invitations.length})` },
          { id: 'teams', label: `Teams (${teams.length})` },
          { id: 'integrations', label: 'Integrations & Audit' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as AdminTab)}
            className={tab === t.id ? 'cs-btn-primary text-xs' : 'cs-btn-secondary text-xs'}
          >
            {t.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="cs-card rounded-2xl py-16 flex justify-center"><NeumorphicLoader label="Loading team..." /></div>
      ) : isError ? (
        <ErrorState message="Unable to load team members and invitations." onRetry={refetch} />
      ) : (
        <>
          {tab === 'staff' && (
            staff.length === 0 ? (
              <EmptyState icon={Users} title="No team members found" description="Invite colleagues to collaborate in your organization." />
            ) : (
            <div className="cs-card rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[var(--cs-divider)] text-xs uppercase text-[var(--cs-text-muted)]">
                    <tr>
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Team</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--cs-divider)]">
                    {staff.map((s: any) => (
                      <tr key={s.userId}>
                        <td className="px-4 py-3 font-semibold">{s.fullName}</td>
                        <td className="px-4 py-3 text-xs text-[var(--cs-text-muted)]">{s.email}</td>
                        <td className="px-4 py-3 text-xs">
                          <span className="cs-inset rounded-full px-2.5 py-0.5 font-semibold text-[var(--cs-accent)]">
                            {ROLE_LABELS[s.role as UserRole] || s.role}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs">{(s.teams || []).map((t: any) => t.name).join(', ') || '—'}</td>
                        <td className="px-4 py-3 text-xs">
                          <span className={s.isActive ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-rose-500 font-semibold'}>
                            {s.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={() => toggleActiveMut.mutate({ userId: s.userId, isActive: !s.isActive })}
                            className="cs-btn-secondary px-3 py-1 text-xs"
                          >
                            {s.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            )
          )}

          {tab === 'invitations' && (
            <div className="cs-card rounded-2xl p-6 space-y-3">
              {invitations.length === 0 ? (
                <EmptyState icon={UserPlus} title="No pending invitations" description="Click Add Staff to invite a new team member." />
              ) : (
                invitations.map((inv: any) => (
                  <div key={inv.id} className="cs-card-sm flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-xs">
                    <div>
                      <div className="font-bold">{inv.fullName} ({inv.email})</div>
                      <div className="text-[var(--cs-text-muted)]">
                        {ROLE_LABELS[inv.role as UserRole] || inv.role} · {inv.status === 'PENDING' ? 'Pending Activation' : formatStatusLabel(inv.status)}
                      </div>
                    </div>
                    {inv.status === 'PENDING' && (
                      <button onClick={() => resendMut.mutate(inv.id)} className="cs-btn-secondary px-3 py-1.5 text-xs">
                        <RefreshCw className="h-3 w-3" /> Resend
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'teams' && (
            <div className="cs-card rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap gap-3">
                <input value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="New team name..." className="cs-input max-w-xs" />
                <PearlButton onClick={() => createTeamMut.mutate()} disabled={!teamName.trim()} loading={createTeamMut.isPending} size="sm" variant="violet">
                  <Plus className="h-3.5 w-3.5" /> Create Team
                </PearlButton>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {teams.map((t: any) => (
                  <div key={t.id} className="cs-card-sm rounded-xl p-4 flex items-center gap-3">
                    <Users className="h-4 w-4 text-[var(--cs-accent)]" />
                    <div>
                      <div className="font-semibold text-sm">{t.name}</div>
                      <div className="text-xs text-[var(--cs-text-muted)]">{t.description || 'Sales & Operations'}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'integrations' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="cs-card rounded-2xl p-6 space-y-3">
                <h2 className="text-sm font-bold flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-500" /> Connected Services</h2>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="cs-inset rounded-xl p-3">
                    <div className="text-[var(--cs-text-muted)]">Email Delivery</div>
                    <div className="font-semibold mt-0.5">{statusRes?.providers?.brevo?.configured ? 'Connected' : 'Preview Mode'}</div>
                  </div>
                  <div className="cs-inset rounded-xl p-3">
                    <div className="text-[var(--cs-text-muted)]">Payments</div>
                    <div className="font-semibold mt-0.5">{statusRes?.providers?.razorpay?.configured ? 'Connected (Test Mode)' : 'Not Configured'}</div>
                  </div>
                  <div className="cs-inset rounded-xl p-3">
                    <div className="text-[var(--cs-text-muted)]">Calendar</div>
                    <div className="font-semibold mt-0.5">Calendar Sandbox</div>
                  </div>
                  <div className="cs-inset rounded-xl p-3">
                    <div className="text-[var(--cs-text-muted)]">AI Assistant</div>
                    <div className="font-semibold mt-0.5">{statusRes?.providers?.ai?.enabled ? 'Active' : 'Disabled'}</div>
                  </div>
                </div>
              </div>
              <div className="cs-card rounded-2xl p-6 space-y-2.5">
                <h2 className="text-sm font-bold">Recent Activity Logs</h2>
                {(statusRes?.auditLogs || []).slice(0, 6).map((a: any) => (
                  <div key={a.id} className="cs-inset rounded-xl px-3 py-2 text-xs flex justify-between gap-2">
                    <span><strong>{formatStatusLabel(a.action)}</strong> by {a.actor?.fullName || 'System'}</span>
                    <span className="text-[var(--cs-text-muted)]">{formatKolkataDateTime(a.createdAt)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {showInviteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="cs-card w-full max-w-md rounded-3xl p-6 space-y-4">
            <h3 className="text-lg font-bold">Add Team Member</h3>
            <div>
              <label className="block text-xs font-semibold mb-1">Full Name *</label>
              <input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Priya Sharma" className="cs-input" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Work Email *</label>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="priya@company.com" className="cs-input" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold mb-1">Role *</label>
                <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })} className="cs-input">
                  <option value={UserRole.SALES_MANAGER}>Sales Manager</option>
                  <option value={UserRole.SALES_REP}>Sales Representative</option>
                  <option value={UserRole.MARKETING_USER}>Marketing Executive</option>
                  <option value={UserRole.SUPPORT_USER}>Support Executive</option>
                  <option value={UserRole.CRM_ADMIN}>CRM Administrator</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Team</label>
                <select value={form.teamId} onChange={(e) => setForm({ ...form, teamId: e.target.value })} className="cs-input">
                  <option value="">No Team</option>
                  {teams.map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold mb-1">Phone (Optional)</label>
                <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91 98765 43210" className="cs-input" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Designation (Optional)</label>
                <input value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} placeholder="Account Executive" className="cs-input" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setShowInviteModal(false)} className="cs-btn-secondary">Cancel</button>
              <PearlButton
                onClick={() => inviteMut.mutate()}
                disabled={!form.fullName || !form.email}
                loading={inviteMut.isPending}
                variant="violet"
              >
                {inviteMut.isPending ? 'Sending invitation...' : 'Invite Staff'}
              </PearlButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
