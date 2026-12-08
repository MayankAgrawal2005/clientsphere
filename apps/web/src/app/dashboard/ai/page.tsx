'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Check, Play, X } from 'lucide-react';
import { notify } from '@/lib/notify';
import { formatStatusLabel } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';
import { PearlButton } from '@/components/ui/pearl-button';
import { NeumorphicLoader } from '@/components/ui/neumorphic-loader';
import { EmptyState, ErrorState } from '@/components/ui/state-views';

export default function AiAgentPage() {
  const qc = useQueryClient();
  const [goal, setGoal] = useState('Review overdue follow-ups and propose a priority task');

  const { data: runsRes, isLoading, isError, refetch } = useQuery({ queryKey: ['agent-runs'], queryFn: () => apiFetch('/ai/agent/runs') });

  const startRun = useMutation({
    mutationFn: () => apiFetch('/ai/agent/runs', { method: 'POST', body: JSON.stringify({ goal }) }),
    onSuccess: () => {
      notify.success('Follow-up proposal generated for your review.');
      qc.invalidateQueries({ queryKey: ['agent-runs'] });
    },
    onError: (e: any) => notify.error(e.message || 'Unable to generate AI proposal.'),
  });

  const decideApproval = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'APPROVED' | 'REJECTED' }) =>
      apiFetch(`/ai/approvals/${id}/decide`, { method: 'POST', body: JSON.stringify({ decision }) }),
    onSuccess: (res) => {
      notify.success(`Proposal ${formatStatusLabel(res.data.status)}`);
      qc.invalidateQueries({ queryKey: ['agent-runs'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (e: any) => notify.error(e.message),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">AI Follow-up Assistant</h1>
        <p className="text-sm text-[var(--cs-text-muted)]">
          Generate intelligent follow-up recommendations. Actions only execute after your explicit approval.
        </p>
      </div>

      <div className="cs-card rounded-2xl p-5 flex flex-wrap gap-3 items-center">
        <input value={goal} onChange={(e) => setGoal(e.target.value)} className="cs-input flex-1 min-w-[260px]" />
        <PearlButton onClick={() => startRun.mutate()} loading={startRun.isPending} variant="violet">
          <Play className="h-4 w-4" /> Generate AI Proposal
        </PearlButton>
      </div>

      {isLoading ? (
        <div className="cs-card rounded-2xl py-12 flex justify-center"><NeumorphicLoader label="Loading proposals..." /></div>
      ) : isError ? (
        <ErrorState message="Unable to load AI assistant proposals." onRetry={refetch} />
      ) : (runsRes?.data || []).length === 0 ? (
        <EmptyState
          icon={Bot}
          title="No conversations yet"
          description="Enter a goal above and click Generate AI Proposal to review suggested CRM actions."
        />
      ) : (
        <div className="space-y-4">
          {(runsRes?.data || []).map((run: any) => (
            <div key={run.id} className="cs-card rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-bold flex items-center gap-2">
                  <Bot className="h-4 w-4 text-[var(--cs-accent)]" /> {run.goal}
                </span>
                <span className="cs-inset rounded-full px-3 py-0.5 text-xs font-semibold text-[var(--cs-accent)]">
                  {formatStatusLabel(run.status)}
                </span>
              </div>

              {run.approvals?.map((app: any) => (
                <div key={app.id} className="cs-inset rounded-2xl p-4 text-xs space-y-2">
                  <div className="font-bold text-amber-600 dark:text-amber-400">
                    Proposed Action: {formatStatusLabel(app.actionType)} ({formatStatusLabel(app.status)})
                  </div>
                  <div className="text-[var(--cs-text)]">
                    <strong>Task:</strong> {app.proposalJson?.args?.title || 'Follow-up action'}
                  </div>
                  {app.proposalJson?.args?.description && (
                    <div className="text-[var(--cs-text-muted)]">{app.proposalJson.args.description}</div>
                  )}
                  {app.status === 'PENDING' && (
                    <div className="pt-2 flex gap-2">
                      <PearlButton
                        size="sm"
                        variant="emerald"
                        onClick={() => decideApproval.mutate({ id: app.id, decision: 'APPROVED' })}
                        loading={decideApproval.isPending}
                      >
                        <Check className="h-3.5 w-3.5" /> Approve &amp; Execute
                      </PearlButton>
                      <button
                        onClick={() => decideApproval.mutate({ id: app.id, decision: 'REJECTED' })}
                        className="cs-btn-secondary px-3 py-1.5 text-xs"
                      >
                        <X className="h-3.5 w-3.5" /> Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
