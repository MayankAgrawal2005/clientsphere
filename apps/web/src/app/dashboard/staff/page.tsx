'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { UserRole } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';

export default function StaffAdminPage() {
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<UserRole>(UserRole.SALES_REP);

  const { data: staffRes } = useQuery({ queryKey: ['staff'], queryFn: () => apiFetch('/staff') });
  const { data: statusRes } = useQuery({ queryKey: ['integrations-status'], queryFn: () => apiFetch('/integrations/status') });

  const inviteMut = useMutation({
    mutationFn: () => apiFetch('/staff/invite', { method: 'POST', body: JSON.stringify({ email, fullName, role }) }),
    onSuccess: (res) => {
      toast.success(`Invitation queued (${res.emailDeliveryStatus})`);
      setEmail('');
      setFullName('');
      qc.invalidateQueries({ queryKey: ['staff'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-white">Staff, Integrations &amp; Audit</h1>
        <p className="text-sm text-slate-400">Invite staff via Brevo, monitor integration health, and inspect audit logs.</p>
      </div>

      <div className="cs-card rounded-xl p-5 flex flex-wrap gap-3 items-center">
        <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full Name" className="cs-input max-w-[200px]" />
        <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Staff Email" className="cs-input max-w-[220px]" />
        <select value={role} onChange={(e) => setRole(e.target.value as UserRole)} className="cs-input max-w-[180px]">
          {Object.values(UserRole).map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <button onClick={() => inviteMut.mutate()} disabled={!email || !fullName} className="cs-btn-primary">
          <UserPlus className="h-4 w-4" /> Invite Staff
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="cs-card rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">Organization Staff</h2>
          {(staffRes?.staff || []).map((s: any) => (
            <div key={s.userId} className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-xs">
              <div>
                <div className="font-medium text-white">{s.fullName}</div>
                <div className="text-slate-400">{s.email}</div>
              </div>
              <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-emerald-300">{s.role}</span>
            </div>
          ))}
        </div>

        <div className="cs-card rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">Integration Modes &amp; Audit Trail</h2>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {Object.entries(statusRes?.providers || {}).map(([k, v]: [string, any]) => (
              <div key={k} className="rounded-lg bg-white/5 p-2.5">
                <div className="uppercase text-[10px] text-slate-400">{k}</div>
                <div className="font-medium text-slate-200">{v.mode || v.provider}</div>
              </div>
            ))}
          </div>
          <div className="space-y-1.5 pt-2">
            {(statusRes?.auditLogs || []).slice(0, 5).map((a: any) => (
              <div key={a.id} className="text-[11px] text-slate-400 border-b border-white/5 pb-1">
                <span className="text-slate-200">{a.action}</span> · {a.entityType} by {a.actor?.fullName || 'System'}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
