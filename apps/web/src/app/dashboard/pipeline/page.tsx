'use client';

import React, { useState } from 'react';
import { DndContext, DragEndEvent, useDraggable, useDroppable } from '@dnd-kit/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, Plus, Search, Users } from 'lucide-react';
import { toast } from 'sonner';
import { formatINRFromPaise, formatKolkataDateTime } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';
import { PearlButton } from '@/components/ui/pearl-button';
import { NeumorphicLoader } from '@/components/ui/neumorphic-loader';

function OppCard({ opp, stages, onMove }: { opp: any; stages: any[]; onMove: (opp: any, stageId: string) => void }) {
  const { attributes, listeners, setNodeRef, transform } = useDraggable({ id: opp.id });
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      className="cs-card-sm rounded-2xl p-4 cursor-grab active:cursor-grabbing hover:border-[var(--cs-accent)]/40"
    >
      <div className="font-bold text-sm">{opp.title}</div>
      <div className="text-xs text-[var(--cs-text-muted)] mt-0.5">{opp.company?.name || '—'}</div>
      <div className="mt-3 flex items-center justify-between">
        <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
          {formatINRFromPaise(opp.expectedValuePaise)}
        </span>
        <span className="cs-inset rounded-full px-2 py-0.5 text-[11px] font-semibold">{opp.probability}%</span>
      </div>
      <div className="mt-2.5 flex items-center justify-between text-[11px] text-[var(--cs-text-muted)]">
        <span>{opp.owner?.fullName || 'Unassigned'}</span>
        {opp.members?.length > 0 && (
          <span className="inline-flex items-center gap-1 text-[var(--cs-accent)] font-medium">
            <Users className="h-3 w-3" /> +{opp.members.length}
          </span>
        )}
      </div>
      {opp.expectedCloseDate && (
        <div className="mt-1.5 flex items-center gap-1 text-[10px] text-[var(--cs-text-muted)]">
          <Calendar className="h-3 w-3" /> {formatKolkataDateTime(opp.expectedCloseDate, { dateStyle: 'medium', timeStyle: undefined })}
        </div>
      )}
      <select
        value={opp.stageId}
        onPointerDown={(e) => e.stopPropagation()}
        onChange={(e) => onMove(opp, e.target.value)}
        aria-label={`Change stage for ${opp.title}`}
        className="cs-input mt-3 py-1.5 text-xs"
      >
        {stages.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function StageColumn({ stage, opps, stages, onMove }: { stage: any; opps: any[]; stages: any[]; onMove: (opp: any, stageId: string) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });
  const totalPaise = opps.reduce((s, o) => s + (o.expectedValuePaise || 0), 0);

  return (
    <div
      ref={setNodeRef}
      className={`cs-card flex min-w-[270px] w-[270px] shrink-0 flex-col rounded-2xl p-4 transition-all ${
        isOver ? 'ring-2 ring-[var(--cs-accent)]' : ''
      }`}
    >
      <div className="flex items-center justify-between border-b border-[var(--cs-divider)] pb-3">
        <div>
          <div className="text-sm font-bold">{stage.name}</div>
          <div className="text-[11px] text-[var(--cs-text-muted)]">
            {opps.length} {opps.length === 1 ? 'deal' : 'deals'} · {formatINRFromPaise(totalPaise)}
          </div>
        </div>
        <span className="cs-inset rounded-full px-2 py-0.5 text-[11px] font-semibold">{stage.probability}%</span>
      </div>

      <div className="mt-3 space-y-3 min-h-[120px]">
        {opps.length === 0 ? (
          <div className="cs-inset rounded-xl p-4 text-center text-xs text-[var(--cs-text-muted)]">
            No opportunities in {stage.name}
          </div>
        ) : (
          opps.map((o) => <OppCard key={o.id} opp={o} stages={stages} onMove={onMove} />)
        )}
      </div>
    </div>
  );
}

export default function PipelinePage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [closingModal, setClosingModal] = useState<{ opp: any; stage: any } | null>(null);
  const [reason, setReason] = useState('');
  const [form, setForm] = useState({ title: '', companyId: '', expectedValueINR: '100000' });

  const {
    data: pipelinesRes,
    isLoading: loadingPipelines,
    isError: errPipelines,
    refetch: refetchPipelines,
  } = useQuery({
    queryKey: ['pipelines'],
    queryFn: () => apiFetch('/opportunities/pipelines'),
  });

  const {
    data: oppsRes,
    isLoading: loadingOpps,
    isError: errOpps,
    refetch: refetchOpps,
  } = useQuery({
    queryKey: ['opportunities'],
    queryFn: () => apiFetch('/opportunities'),
  });

  const { data: companiesRes } = useQuery({
    queryKey: ['companies'],
    queryFn: () => apiFetch('/companies'),
    enabled: showCreate,
  });

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/opportunities', {
        method: 'POST',
        body: JSON.stringify({
          title: form.title,
          companyId: form.companyId,
          expectedValuePaise: Math.round(Number(form.expectedValueINR || 0) * 100),
        }),
      }),
    onSuccess: () => {
      toast.success('Opportunity created');
      setShowCreate(false);
      setForm({ title: '', companyId: '', expectedValueINR: '100000' });
      qc.invalidateQueries({ queryKey: ['opportunities'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (err: any) => toast.error(err.message || 'Unable to create opportunity'),
  });

  const stageMutation = useMutation({
    mutationFn: ({ id, stageId, version, winLossReason }: any) =>
      apiFetch(`/opportunities/${id}/stage`, {
        method: 'PATCH',
        body: JSON.stringify({ stageId, version, winLossReason }),
      }),
    onMutate: async (vars: any) => {
      await qc.cancelQueries({ queryKey: ['opportunities'] });
      const prev = qc.getQueryData(['opportunities']);
      qc.setQueryData(['opportunities'], (old: any) => {
        if (!old?.data) return old;
        return {
          ...old,
          data: old.data.map((o: any) => (o.id === vars.id ? { ...o, stageId: vars.stageId } : o)),
        };
      });
      return { prev };
    },
    onSuccess: () => {
      toast.success('Opportunity stage updated');
      setClosingModal(null);
      setReason('');
      qc.invalidateQueries({ queryKey: ['opportunities'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (err: any, _vars, ctx: any) => {
      if (ctx?.prev) qc.setQueryData(['opportunities'], ctx.prev);
      toast.error(err.message || 'Unable to update stage');
    },
  });

  const stages = pipelinesRes?.data?.[0]?.stages || [];
  const allOpps = oppsRes?.data || [];
  const filteredOpps = search.trim()
    ? allOpps.filter(
        (o: any) =>
          o.title?.toLowerCase().includes(search.toLowerCase()) ||
          o.company?.name?.toLowerCase().includes(search.toLowerCase())
      )
    : allOpps;

  function handleMove(opp: any, targetStageId: string) {
    if (opp.stageId === targetStageId) return;
    const targetStage = stages.find((s: any) => s.id === targetStageId);
    if (targetStage?.isWon || targetStage?.isLost) {
      setClosingModal({ opp, stage: targetStage });
      return;
    }
    stageMutation.mutate({ id: opp.id, stageId: targetStageId, version: opp.version });
  }

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over) return;
    const opp = allOpps.find((o: any) => o.id === active.id);
    if (opp) handleMove(opp, String(over.id));
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Sales Pipeline</h1>
          <p className="text-sm text-[var(--cs-text-muted)]">Track and manage your sales opportunities across stages.</p>
        </div>
        <PearlButton onClick={() => setShowCreate(true)} variant="violet">
          <Plus className="h-4 w-4" /> Create Opportunity
        </PearlButton>
      </div>

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--cs-text-muted)]" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search opportunities or companies..."
          className="cs-input !pl-10"
        />
      </div>

      {loadingPipelines || loadingOpps ? (
        <div className="cs-card rounded-2xl py-16 flex justify-center">
          <NeumorphicLoader label="Loading your sales pipeline..." />
        </div>
      ) : errPipelines || errOpps ? (
        <div className="cs-card rounded-2xl p-8 text-center space-y-3">
          <p className="text-sm font-semibold">Unable to load your sales pipeline. Please try again.</p>
          <button
            onClick={() => {
              refetchPipelines();
              refetchOpps();
            }}
            className="cs-btn-secondary"
          >
            Retry
          </button>
        </div>
      ) : (
        <DndContext onDragEnd={onDragEnd}>
          <div className="flex gap-5 overflow-x-auto pb-4">
            {stages.map((stage: any) => (
              <StageColumn
                key={stage.id}
                stage={stage}
                stages={stages}
                opps={filteredOpps.filter((o: any) => o.stageId === stage.id)}
                onMove={handleMove}
              />
            ))}
          </div>
        </DndContext>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="cs-card w-full max-w-md rounded-3xl p-6 space-y-4">
            <h3 className="text-lg font-bold">Create Opportunity</h3>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Opportunity Title *</label>
              <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Enterprise CRM Rollout" className="cs-input" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Company *</label>
              <select value={form.companyId} onChange={(e) => setForm({ ...form, companyId: e.target.value })} className="cs-input">
                <option value="">Select company...</option>
                {(companiesRes?.data || []).map((c: any) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Expected Value (INR)</label>
              <input type="number" value={form.expectedValueINR} onChange={(e) => setForm({ ...form, expectedValueINR: e.target.value })} className="cs-input" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setShowCreate(false)} className="cs-btn-secondary">Cancel</button>
              <PearlButton
                onClick={() => createMut.mutate()}
                disabled={!form.title || !form.companyId}
                loading={createMut.isPending}
                variant="violet"
              >
                Save Opportunity
              </PearlButton>
            </div>
          </div>
        </div>
      )}

      {closingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="cs-card w-full max-w-md rounded-3xl p-6 space-y-4">
            <h3 className="text-base font-bold">Move to {closingModal.stage.name}</h3>
            <p className="text-xs text-[var(--cs-text-muted)]">
              Please provide a brief outcome note for {closingModal.opp.title}.
            </p>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Signed annual service agreement"
              className="cs-input"
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setClosingModal(null)} className="cs-btn-secondary">Cancel</button>
              <PearlButton
                disabled={!reason.trim()}
                loading={stageMutation.isPending}
                onClick={() =>
                  stageMutation.mutate({
                    id: closingModal.opp.id,
                    stageId: closingModal.stage.id,
                    version: closingModal.opp.version,
                    winLossReason: reason,
                  })
                }
                variant="emerald"
              >
                Confirm Stage
              </PearlButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
