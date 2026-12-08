'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Workflow } from 'lucide-react';
import { toast } from 'sonner';
import { AutomationTrigger } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';

export default function AutomationsPage() {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [triggerEvent, setTriggerEvent] = useState(AutomationTrigger.LEAD_CREATED);

  const { data } = useQuery({ queryKey: ['automations'], queryFn: () => apiFetch('/automations') });

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/automations', {
        method: 'POST',
        body: JSON.stringify({
          name,
          triggerEvent,
          conditionsJson: [],
          actionsJson: [{ type: 'CREATE_TASK', title: `Automated follow-up (${name})` }],
        }),
      }),
    onSuccess: () => {
      toast.success('Automation rule created');
      setName('');
      qc.invalidateQueries({ queryKey: ['automations'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const toggleMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/automations/${id}/toggle`, { method: 'PATCH' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['automations'] }),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-white">Workflow Automations</h1>
        <p className="text-sm text-slate-400">Trigger → Condition → Action rules backed by transactional outbox &amp; loop protection.</p>
      </div>

      <div className="cs-card rounded-xl p-5 flex flex-wrap gap-3 items-center">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New Rule Name..." className="cs-input max-w-xs" />
        <select value={triggerEvent} onChange={(e) => setTriggerEvent(e.target.value as AutomationTrigger)} className="cs-input max-w-xs">
          {Object.values(AutomationTrigger).map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <button onClick={() => createMut.mutate()} disabled={!name} className="cs-btn-primary">
          <Plus className="h-4 w-4" /> Add Rule
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="cs-card rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2"><Workflow className="h-4 w-4 text-emerald-400" /> Active Rules</h2>
          {(data?.rules || []).map((r: any) => (
            <div key={r.id} className="flex items-center justify-between rounded-lg bg-white/5 p-3 text-xs">
              <div>
                <div className="font-semibold text-white">{r.name}</div>
                <div className="text-slate-400">Trigger: {r.triggerEvent} · v{r.version}</div>
              </div>
              <button onClick={() => toggleMut.mutate(r.id)} className={r.isEnabled ? 'cs-btn-primary px-2.5 py-1 text-xs' : 'cs-btn-secondary px-2.5 py-1 text-xs'}>
                {r.isEnabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>
          ))}
        </div>

        <div className="cs-card rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">Recent Executions</h2>
          {(data?.executions || []).map((ex: any) => (
            <div key={ex.id} className="rounded-lg bg-white/5 p-3 text-xs">
              <div className="flex justify-between">
                <span className="font-medium text-white">{ex.rule?.name}</span>
                <span className="text-emerald-400">{ex.status}</span>
              </div>
              <div className="text-slate-500 mt-1">Steps: {ex.steps?.length ?? 0} · Depth: {ex.depth}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
