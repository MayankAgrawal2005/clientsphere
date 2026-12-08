'use client';

import React, { useState } from 'react';
import { DndContext, DragEndEvent, useDraggable, useDroppable } from '@dnd-kit/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, Plus, Search, UserCheck, Users } from 'lucide-react';
import { notify } from '@/lib/notify';
import { formatINRFromPaise, formatKolkataDateTime, hasPermission, UserRole } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/components/Providers';
import { PearlButton } from '@/components/ui/pearl-button';
import { NeumorphicLoader } from '@/components/ui/neumorphic-loader';

function OppCard({
  opp,
  stages,
  canMutateStage,
  canAssignOpp,
  onMove,
  onAssign,
}: {
  opp: any;
  stages: any[];
  canMutateStage: boolean;
  canAssignOpp: boolean;
  onMove: (opp: any, stageId: string) => void;
  onAssign: (opp: any) => void;
}) {
  const { attributes, listeners, setNodeRef, transform } = useDraggable({
    id: opp.id,
    disabled: !canMutateStage,
  });
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...(canMutateStage ? listeners : {})}
      {...(canMutateStage ? attributes : {})}
      className={`cs-card-sm rounded-2xl p-4 ${canMutateStage ? 'cursor-grab active:cursor-grabbing hover:border-[var(--cs-accent)]/40' : ''}`}
    >
      <div className="font-bold text-sm">{opp.title}</div>
      <div className="text-xs text-[var(--cs-text-muted)] mt-0.5">{opp.company?.name || '—'}</div>
      <div className="mt-3 flex items-center justify-between">
        <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
          {opp.expectedValuePaise !== null && opp.expectedValuePaise !== undefined
            ? formatINRFromPaise(opp.expectedValuePaise)
            : 'Budget Unknown'}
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

      {canMutateStage ? (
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
      ) : (
        <div className="mt-3 cs-inset rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-center text-[var(--cs-text-muted)]">
          Stage: {opp.stage?.name}
        </div>
      )}

      {canAssignOpp && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onAssign(opp)}
          className="cs-btn-secondary mt-2 w-full py-1.5 text-xs"
        >
          <UserCheck className="h-3.5 w-3.5" /> {opp.ownerId ? 'Reassign Owner' : 'Assign Owner'}
        </button>
      )}
    </div>
  );
}

function StageColumn({
  stage,
  opps,
  stages,
  canMutateStage,
  canAssignOpp,
  onMove,
  onAssign,
}: {
  stage: any;
  opps: any[];
  stages: any[];
  canMutateStage: boolean;
  canAssignOpp: boolean;
  onMove: (opp: any, stageId: string) => void;
  onAssign: (opp: any) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id, disabled: !canMutateStage });
  const totalPaise = opps.reduce((s, o) => s + (o.expectedValuePaise ?? 0), 0);

  return (
    <div
      ref={setNodeRef}
      className={`cs-card flex min-w-[275px] w-[275px] shrink-0 flex-col rounded-2xl p-4 transition-all ${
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
          opps.map((o) => (
            <OppCard
              key={o.id}
              opp={o}
              stages={stages}
              canMutateStage={canMutateStage}
              canAssignOpp={canAssignOpp}
              onMove={onMove}
              onAssign={onAssign}
            />
          ))
        )}
      </div>
    </div>
  );
}

export default function PipelinePage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const role = user?.role as UserRole;
  const canMutateStage = hasPermission(role, 'opportunity:write');
  const canAssignOpp = hasPermission(role, 'opportunity:assign');

  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [assignTarget, setAssignTarget] = useState<any>(null);
  const [assignOwnerId, setAssignOwnerId] = useState('');
  const [assignReason, setAssignReason] = useState('');
  const [closingModal, setClosingModal] = useState<{ opp: any; stage: any } | null>(null);
  const [reason, setReason] = useState('');
  const [form, setForm] = useState({ title: '', companyId: '', expectedValueINR: '' });

  const {
    data: pipelinesRes,
    isLoading: loadingPipelines,
    isError: errPipelines,
    refetch: refetchPipelines,
  } = useQuery({
    queryKey: ['pipelines', user?.organizationId],
    queryFn: () => apiFetch('/opportunities/pipelines'),
  });

  const {
    data: oppsRes,
    isLoading: loadingOpps,
    isError: errOpps,
    refetch: refetchOpps,
  } = useQuery({
    queryKey: ['opportunities', user?.organizationId, user?.id],
    queryFn: () => apiFetch('/opportunities'),
  });

  const { data: companiesRes } = useQuery({
    queryKey: ['companies', user?.organizationId],
    queryFn: () => apiFetch('/companies'),
    enabled: showCreate && canMutateStage,
  });

  const { data: staffRes } = useQuery({
    queryKey: ['staff', user?.organizationId],
    queryFn: () => apiFetch('/staff'),
    enabled: canAssignOpp,
  });

  const salesReps = (staffRes?.staff || []).filter(
    (s: any) => s.isActive && s.role === UserRole.SALES_REP
  );

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/opportunities', {
        method: 'POST',
        body: JSON.stringify({
          title: form.title,
          companyId: form.companyId,
          expectedValuePaise: form.expectedValueINR.trim() ? Math.round(Number(form.expectedValueINR) * 100) : null,
        }),
      }),
    onSuccess: () => {
      notify.success('Opportunity created');
      setShowCreate(false);
      setForm({ title: '', companyId: '', expectedValueINR: '' });
      qc.invalidateQueries({ queryKey: ['opportunities'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (err: any) => notify.error(err.message || 'Unable to create opportunity'),
  });

  const assignMut = useMutation({
    mutationFn: () =>
      apiFetch(`/opportunities/${assignTarget.id}/assign`, {
        method: 'POST',
        body: JSON.stringify({ ownerId: assignOwnerId, reason: assignReason || undefined }),
      }),
    onSuccess: (res) => {
      notify.success(`Opportunity assigned to ${res.data?.owner?.fullName || 'representative'}.`);
      setAssignTarget(null);
      setAssignOwnerId('');
      setAssignReason('');
      qc.invalidateQueries({ queryKey: ['opportunities'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (err: any) => notify.error(err.message || 'Unable to assign opportunity'),
  });

  const stageMutation = useMutation({
    mutationFn: ({ id, stageId, version, winLossReason }: any) =>
      apiFetch(`/opportunities/${id}/stage`, {
        method: 'PATCH',
        body: JSON.stringify({ stageId, version, winLossReason }),
      }),
    onMutate: async (vars: any) => {
      await qc.cancelQueries({ queryKey: ['opportunities'] });
      const prev = qc.getQueryData(['opportunities', user?.organizationId, user?.id]);
      qc.setQueryData(['opportunities', user?.organizationId, user?.id], (old: any) => {
        if (!old?.data) return old;
        return {
          ...old,
          data: old.data.map((o: any) => (o.id === vars.id ? { ...o, stageId: vars.stageId } : o)),
        };
      });
      return { prev };
    },
    onSuccess: () => {
      notify.success('Opportunity stage updated');
      setClosingModal(null);
      setReason('');
      qc.invalidateQueries({ queryKey: ['opportunities'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (err: any, _vars, ctx: any) => {
      if (ctx?.prev) qc.setQueryData(['opportunities', user?.organizationId, user?.id], ctx.prev);
      notify.error(err.message || 'Unable to update stage');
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
    if (!canMutateStage || opp.stageId === targetStageId) return;
    const targetStage = stages.find((s: any) => s.id === targetStageId);
    if (targetStage?.isWon || targetStage?.isLost) {
      setClosingModal({ opp, stage: targetStage });
      return;
    }
    stageMutation.mutate({ id: opp.id, stageId: targetStageId, version: opp.version });
  }

  function onDragEnd(event: DragEndEvent) {
    if (!canMutateStage) return;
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
          <p className="text-sm text-[var(--cs-text-muted)]">
            {canMutateStage
              ? 'Track and manage your sales opportunities across stages.'
              : 'Monitor team opportunities and assign ownership to Sales Representatives.'}
          </p>
        </div>
        {canMutateStage && (
          <PearlButton onClick={() => setShowCreate(true)} variant="violet">
            <Plus className="h-4 w-4" /> Create Opportunity
          </PearlButton>
        )}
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
                canMutateStage={canMutateStage}
                canAssignOpp={canAssignOpp}
                opps={filteredOpps.filter((o: any) => o.stageId === stage.id)}
                onMove={handleMove}
                onAssign={(o) => {
                  setAssignTarget(o);
                  setAssignOwnerId(o.ownerId && salesReps.some((r: any) => r.userId === o.ownerId) ? o.ownerId : '');
                  setAssignReason('');
                }}
              />
            ))}
          </div>
        </DndContext>
      )}

      {assignTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="cs-card w-full max-w-md rounded-3xl p-6 space-y-4">
            <h3 className="text-lg font-bold">Assign Opportunity</h3>
            <div className="cs-inset rounded-2xl p-3 text-xs space-y-1">
              <div className="font-bold">{assignTarget.title}</div>
              <div className="text-[var(--cs-text-muted)]">Company: {assignTarget.company?.name}</div>
              <div className="text-[var(--cs-text-muted)]">Current Owner: {assignTarget.owner?.fullName || 'Unassigned'}</div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Sales Representative *</label>
              {salesReps.length === 0 ? (
                <div className="cs-inset rounded-xl px-3.5 py-2.5 text-xs text-amber-600 dark:text-amber-400">
                  No active Sales Representatives available.
                </div>
              ) : (
                <select value={assignOwnerId} onChange={(e) => setAssignOwnerId(e.target.value)} className="cs-input">
                  <option value="">Select representative...</option>
                  {salesReps.map((rep: any) => (
                    <option key={rep.userId} value={rep.userId}>{rep.fullName} ({rep.email})</option>
                  ))}
                </select>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Assignment Note (Optional)</label>
              <input value={assignReason} onChange={(e) => setAssignReason(e.target.value)} placeholder="Handover note..." className="cs-input" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setAssignTarget(null)} className="cs-btn-secondary">Cancel</button>
              <PearlButton
                disabled={!assignOwnerId}
                loading={assignMut.isPending}
                onClick={() => assignMut.mutate()}
                variant="violet"
              >
                Confirm Assignment
              </PearlButton>
            </div>
          </div>
        </div>
      )}

      {showCreate && canMutateStage && (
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
              <label className="block text-xs font-semibold mb-1.5">Expected Value in INR (leave blank if unknown)</label>
              <input type="number" value={form.expectedValueINR} onChange={(e) => setForm({ ...form, expectedValueINR: e.target.value })} placeholder="Budget Unknown" className="cs-input" />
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
