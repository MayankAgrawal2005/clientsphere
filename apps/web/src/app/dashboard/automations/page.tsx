'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Workflow } from 'lucide-react';
import { toast } from 'sonner';
import { AutomationTrigger, formatStatusLabel } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';
import { PearlButton } from '@/components/ui/pearl-button';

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
        <h1 className="text-2xl font-bold">Workflow Automations</h1>
        <p className="text-sm text-[var(--cs-text-muted)]">Configure automated triggers, conditions, and follow-up actions.</p>
      </div>

      <div className="cs-card rounded-2xl p-5 flex flex-wrap gap-3 items-center">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New Rule Name..." className="cs-input max-w-xs" />
        <select value={triggerEvent} onChange={(e) => setTriggerEvent(e.target.value as AutomationTrigger)} className="cs-input max-w-xs">
          {Object.values(AutomationTrigger).map((t) => <option key={t} value={t}>{formatStatusLabel(t)}</option>)}
        </select>
        <PearlButton onClick={() => createMut.mutate()} disabled={!name} loading={createMut.isPending} variant="violet">
          <Plus className="h-4 w-4" /> Add Rule
        </PearlButton>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="cs-card rounded-2xl p-6 space-y-3">
          <h2 className="text-sm font-bold flex items-center gap-2"><Workflow className="h-4 w-4 text-[var(--cs-accent)]" /> Configured Rules</h2>
          {(data?.rules || []).map((r: any) => (
            <div key={r.id} className="cs-card-sm flex items-center justify-between rounded-xl p-3.5 text-xs">
              <div>
                <div className="font-bold">{r.name}</div>
                <div className="text-[var(--cs-text-muted)]">Trigger: {formatStatusLabel(r.triggerEvent)}</div>
              </div>
              <button onClick={() => toggleMut.mutate(r.id)} className={r.isEnabled ? 'cs-btn-primary px-3 py-1 text-xs' : 'cs-btn-secondary px-3 py-1 text-xs'}>
                {r.isEnabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>
          ))}
        </div>

        <div className="cs-card rounded-2xl p-6 space-y-3">
          <h2 className="text-sm font-bold">Recent Executions</h2>
          {(data?.executions || []).map((ex: any) => (
            <div key={ex.id} className="cs-inset rounded-xl p-3.5 text-xs">
              <div className="flex justify-between">
                <span className="font-bold">{ex.rule?.name}</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">{formatStatusLabel(ex.status)}</span>
              </div>
              <div className="text-[var(--cs-text-muted)] mt-1">Steps completed: {ex.steps?.length ?? 0}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
