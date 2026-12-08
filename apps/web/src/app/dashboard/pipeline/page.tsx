'use client';

import React, { useState } from 'react';
import { DndContext, DragEndEvent, useDraggable, useDroppable } from '@dnd-kit/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { toast } from 'sonner';
import { formatINRFromPaise } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';

function OppCard({ opp, stages, onMove }: { opp: any; stages: any[]; onMove: (opp: any, stageId: string) => void }) {
  const { attributes, listeners, setNodeRef, transform } = useDraggable({ id: opp.id });
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      className="rounded-xl border border-white/10 bg-[#0b0f17] p-3.5 shadow-sm hover:border-emerald-500/40 transition-colors cursor-grab active:cursor-grabbing"
    >
      <div className="font-medium text-sm text-white">{opp.title}</div>
      <div className="text-xs text-slate-400 mt-0.5">{opp.company?.name}</div>
      <div className="mt-2.5 flex items-center justify-between">
        <span className="text-xs font-semibold text-emerald-400">
          {formatINRFromPaise(opp.expectedValuePaise)}
        </span>
        <span className="text-[11px] text-slate-500">{opp.probability}%</span>
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
        <span>{opp.owner?.fullName}</span>
        {opp.members?.length > 0 && (
          <span className="inline-flex items-center gap-1 text-cyan-400">
            <Users className="h-3 w-3" /> +{opp.members.length}
          </span>
        )}
      </div>
      {/* Mobile / accessible fallback selector */}
      <select
        value={opp.stageId}
        onPointerDown={(e) => e.stopPropagation()}
        onChange={(e) => onMove(opp, e.target.value)}
        aria-label={`Move ${opp.title} stage`}
        className="mt-2.5 w-full rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-slate-300"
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
  const totalPaise = opps.reduce((s, o) => s + o.expectedValuePaise, 0);

  return (
    <div
      ref={setNodeRef}
      className={`flex min-w-[260px] flex-1 flex-col rounded-xl border p-3 transition-colors ${
        isOver ? 'border-emerald-500/60 bg-emerald-500/5' : 'border-white/5 bg-charcoal/80'
      }`}
    >
      <div className="flex items-center justify-between pb-3 border-b border-white/5">
        <div>
          <div className="text-xs font-semibold text-white">{stage.name}</div>
          <div className="text-[11px] text-slate-400">
            {opps.length} deals · {formatINRFromPaise(totalPaise)}
          </div>
        </div>
        <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-400">{stage.probability}%</span>
      </div>

      <div className="mt-3 space-y-2.5">
        {opps.map((o) => (
          <OppCard key={o.id} opp={o} stages={stages} onMove={onMove} />
        ))}
      </div>
    </div>
  );
}

export default function PipelinePage() {
  const qc = useQueryClient();
  const [closingModal, setClosingModal] = useState<{ opp: any; stage: any } | null>(null);
  const [reason, setReason] = useState('');

  const { data: pipelinesRes } = useQuery({
    queryKey: ['pipelines'],
    queryFn: () => apiFetch('/opportunities/pipelines'),
  });
  const { data: oppsRes, isLoading } = useQuery({
    queryKey: ['opportunities'],
    queryFn: () => apiFetch('/opportunities'),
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
      toast.success('Pipeline stage updated');
      setClosingModal(null);
      setReason('');
      qc.invalidateQueries({ queryKey: ['opportunities'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (err: any, _vars, ctx: any) => {
      if (ctx?.prev) qc.setQueryData(['opportunities'], ctx.prev);
      toast.error(err.message);
    },
  });

  const stages = pipelinesRes?.data?.[0]?.stages || [];
  const opps = oppsRes?.data || [];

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
    const opp = opps.find((o: any) => o.id === active.id);
    if (opp) handleMove(opp, String(over.id));
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-white">Sales Pipeline</h1>
        <p className="text-sm text-slate-400">Drag deals across stages or use the stage selector. Concurrent updates are protected.</p>
      </div>

      {isLoading ? (
        <div className="h-64 animate-pulse rounded-xl bg-white/5" />
      ) : (
        <DndContext onDragEnd={onDragEnd}>
          <div className="flex gap-4 overflow-x-auto pb-4">
            {stages.map((stage: any) => (
              <StageColumn
                key={stage.id}
                stage={stage}
                stages={stages}
                opps={opps.filter((o: any) => o.stageId === stage.id)}
                onMove={handleMove}
              />
            ))}
          </div>
        </DndContext>
      )}

      {closingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="cs-card w-full max-w-md rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-white">
              Move to {closingModal.stage.name}
            </h3>
            <p className="text-xs text-slate-400">
              Please provide a win/loss reason for {closingModal.opp.title}.
            </p>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Signed annual SLA contract"
              className="cs-input"
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setClosingModal(null)} className="cs-btn-secondary">Cancel</button>
              <button
                disabled={!reason.trim() || stageMutation.isPending}
                onClick={() =>
                  stageMutation.mutate({
                    id: closingModal.opp.id,
                    stageId: closingModal.stage.id,
                    version: closingModal.opp.version,
                    winLossReason: reason,
                  })
                }
                className="cs-btn-primary"
              >
                Confirm Stage
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
