'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Check, Play, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';

export default function AiAgentPage() {
  const qc = useQueryClient();
  const [goal, setGoal] = useState('Review overdue follow-ups and propose a priority task');

  const { data: runsRes } = useQuery({ queryKey: ['agent-runs'], queryFn: () => apiFetch('/ai/agent/runs') });
  const { data: toolsRes } = useQuery({ queryKey: ['mcp-tools'], queryFn: () => apiFetch('/ai/mcp/tools') });

  const startRun = useMutation({
    mutationFn: () => apiFetch('/ai/agent/runs', { method: 'POST', body: JSON.stringify({ goal }) }),
    onSuccess: () => {
      toast.success('Follow-up Agent proposed an action awaiting your approval');
      qc.invalidateQueries({ queryKey: ['agent-runs'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const decideApproval = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'APPROVED' | 'REJECTED' }) =>
      apiFetch(`/ai/approvals/${id}/decide`, { method: 'POST', body: JSON.stringify({ decision }) }),
    onSuccess: (res) => {
      toast.success(`Agent action ${res.data.status}`);
      qc.invalidateQueries({ queryKey: ['agent-runs'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-white">Stateful Sales Follow-up Agent &amp; MCP Tools</h1>
        <p className="text-sm text-slate-400">
          Bounded state machine with checkpoints. Consequential write actions require explicit human approval.
        </p>
      </div>

      <div className="cs-card rounded-xl p-5 flex flex-wrap gap-3">
        <input value={goal} onChange={(e) => setGoal(e.target.value)} className="cs-input flex-1 min-w-[260px]" />
        <button onClick={() => startRun.mutate()} disabled={startRun.isPending} className="cs-btn-primary">
          <Play className="h-4 w-4" /> Run Follow-up Agent
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-4">
          {(runsRes?.data || []).map((run: any) => (
            <div key={run.id} className="cs-card rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-white flex items-center gap-2">
                  <Bot className="h-4 w-4 text-violet-400" /> {run.goal}
                </span>
                <span className="rounded-full bg-violet-500/15 px-2.5 py-0.5 text-xs text-violet-300">{run.status}</span>
              </div>

              {run.approvals?.map((app: any) => (
                <div key={app.id} className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3.5 text-xs">
                  <div className="font-semibold text-amber-300">Proposed Action: {app.actionType} ({app.status})</div>
                  <pre className="mt-1.5 text-[11px] text-slate-300 overflow-x-auto">
                    {JSON.stringify(app.proposalJson?.args, null, 2)}
                  </pre>
                  {app.status === 'PENDING' && (
                    <div className="mt-3 flex gap-2">
                      <button
                        onClick={() => decideApproval.mutate({ id: app.id, decision: 'APPROVED' })}
                        className="cs-btn-primary px-3 py-1 text-xs"
                      >
                        <Check className="h-3.5 w-3.5" /> Approve &amp; Execute
                      </button>
                      <button
                        onClick={() => decideApproval.mutate({ id: app.id, decision: 'REJECTED' })}
                        className="cs-btn-secondary px-3 py-1 text-xs"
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

        <div className="cs-card rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">MCP Tool Registry</h2>
          {(toolsRes?.tools || []).map((t: any) => (
            <div key={t.name} className="rounded-lg bg-white/5 p-3 text-xs">
              <div className="font-mono text-emerald-400">{t.name}</div>
              <div className="text-[10px] text-amber-300 mt-0.5">{t.mode}</div>
              <div className="text-slate-400 mt-1">{t.description}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
