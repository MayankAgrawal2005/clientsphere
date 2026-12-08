'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, Workflow } from 'lucide-react';
import { notify } from '@/lib/notify';
import { AutomationTrigger, formatKolkataDateTime, formatStatusLabel } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';
import { PearlButton } from '@/components/ui/pearl-button';
import { NeumorphicLoader } from '@/components/ui/neumorphic-loader';
import { EmptyState } from '@/components/ui/state-views';

const ACTION_OPTIONS = [
  { value: 'CREATE_ONBOARDING', label: 'Create Customer Onboarding' },
  { value: 'CREATE_TASK', label: 'Create Follow-up Task' },
  { value: 'CREATE_NOTIFICATION', label: 'Create In-App Notification' },
  { value: 'SEND_EMAIL', label: 'Send Authorized Email' },
];

export default function AutomationsPage() {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [triggerEvent, setTriggerEvent] = useState(AutomationTrigger.OPPORTUNITY_WON);
  const [actionType, setActionType] = useState('CREATE_ONBOARDING');
  const [actionTitle, setActionTitle] = useState('');

  const { data, isLoading } = useQuery({ queryKey: ['automations'], queryFn: () => apiFetch('/automations') });

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/automations', {
        method: 'POST',
        body: JSON.stringify({
          name,
          triggerEvent,
          conditionsJson: [],
          actionsJson: [
            {
              type: actionType,
              ...(actionTitle.trim() ? { title: actionTitle.trim() } : {}),
            },
          ],
        }),
      }),
    onSuccess: () => {
      notify.success('Automation rule created');
      setName('');
      setActionTitle('');
      qc.invalidateQueries({ queryKey: ['automations'] });
    },
    onError: (e: any) => notify.error(e.message),
  });

  const toggleMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/automations/${id}/toggle`, { method: 'PATCH' }),
    onSuccess: () => {
      notify.success('Rule updated');
      qc.invalidateQueries({ queryKey: ['automations'] });
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/automations/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      notify.success('Rule deleted');
      qc.invalidateQueries({ queryKey: ['automations'] });
    },
  });

  const rules = data?.rules || [];
  const executions = data?.executions || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Workflow Automations</h1>
        <p className="text-sm text-[var(--cs-text-muted)]">Configure automated triggers and actions for your sales and support lifecycle.</p>
      </div>

      <div className="cs-card rounded-2xl p-6 space-y-4">
        <h2 className="text-sm font-bold">Create Automation Rule</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Rule Name *</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Auto-onboard won customers" className="cs-input" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">When Trigger Occurs</label>
            <select value={triggerEvent} onChange={(e) => setTriggerEvent(e.target.value as AutomationTrigger)} className="cs-input">
              {Object.values(AutomationTrigger).map((t) => (
                <option key={t} value={t}>{formatStatusLabel(t)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Execute Action</label>
            <select value={actionType} onChange={(e) => setActionType(e.target.value)} className="cs-input">
              {ACTION_OPTIONS.map((a) => (
                <option key={a.value} value={a.value}>{a.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Action Title / Note (Optional)</label>
            <input value={actionTitle} onChange={(e) => setActionTitle(e.target.value)} placeholder="Follow-up or notification title" className="cs-input" />
          </div>
        </div>
        <PearlButton onClick={() => createMut.mutate()} disabled={!name.trim()} loading={createMut.isPending} variant="violet">
          <Plus className="h-4 w-4" /> Save Automation Rule
        </PearlButton>
      </div>

      {isLoading ? (
        <div className="cs-card rounded-2xl py-12 flex justify-center"><NeumorphicLoader label="Loading automations..." /></div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="cs-card rounded-2xl p-6 space-y-3">
            <h2 className="text-sm font-bold flex items-center gap-2"><Workflow className="h-4 w-4 text-[var(--cs-accent)]" /> Configured Rules</h2>
            {rules.length === 0 ? (
              <EmptyState title="No automation rules configured." />
            ) : (
              rules.map((r: any) => (
                <div key={r.id} className="cs-card-sm flex flex-wrap items-center justify-between gap-2 rounded-xl p-3.5 text-xs">
                  <div>
                    <div className="font-bold">{r.name}</div>
                    <div className="text-[var(--cs-text-muted)]">
                      Trigger: {formatStatusLabel(r.triggerEvent)} → Action: {formatStatusLabel(r.actionsJson?.[0]?.type)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button onClick={() => toggleMut.mutate(r.id)} className={r.isEnabled ? 'cs-btn-primary px-3 py-1 text-xs' : 'cs-btn-secondary px-3 py-1 text-xs'}>
                      {r.isEnabled ? 'Enabled' : 'Disabled'}
                    </button>
                    <button onClick={() => deleteMut.mutate(r.id)} aria-label="Delete rule" className="p-1.5 text-rose-500">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="cs-card rounded-2xl p-6 space-y-3">
            <h2 className="text-sm font-bold">Recent Executions</h2>
            {executions.length === 0 ? (
              <EmptyState title="No automation executions yet." />
            ) : (
              executions.map((ex: any) => (
                <div key={ex.id} className="cs-inset rounded-xl p-3.5 text-xs">
                  <div className="flex justify-between">
                    <span className="font-bold">{ex.rule?.name}</span>
                    <span className={`font-semibold ${ex.status === 'COMPLETED' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
                      {formatStatusLabel(ex.status)}
                    </span>
                  </div>
                  <div className="text-[var(--cs-text-muted)] mt-1">
                    Action: {formatStatusLabel(ex.steps?.[0]?.actionType)} · {formatKolkataDateTime(ex.startedAt)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
