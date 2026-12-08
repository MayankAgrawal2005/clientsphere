'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { TicketPriority, TicketStatus } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';

export default function SupportPage() {
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');

  const { data: ticketsRes } = useQuery({ queryKey: ['tickets'], queryFn: () => apiFetch('/support/tickets') });
  const { data: onboardingRes } = useQuery({ queryKey: ['onboarding'], queryFn: () => apiFetch('/support/onboarding') });

  const createTicket = useMutation({
    mutationFn: () =>
      apiFetch('/support/tickets', {
        method: 'POST',
        body: JSON.stringify({ subject, description, priority: TicketPriority.HIGH }),
      }),
    onSuccess: () => {
      toast.success('Support ticket created');
      setShowCreate(false);
      setSubject('');
      setDescription('');
      qc.invalidateQueries({ queryKey: ['tickets'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const resolveTicket = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/support/tickets/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: TicketStatus.RESOLVED, resolutionNotes: 'Resolved by support team.' }),
      }),
    onSuccess: () => {
      toast.success('Ticket marked resolved');
      qc.invalidateQueries({ queryKey: ['tickets'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-white">Customer Support &amp; Onboarding</h1>
          <p className="text-sm text-slate-400">Post-sale customer onboarding checklists and support ticket resolution.</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="cs-btn-primary"><Plus className="h-4 w-4" /> New Ticket</button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="cs-card rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">Support Tickets</h2>
          {(ticketsRes?.data || []).map((t: any) => (
            <div key={t.id} className="rounded-lg border border-white/5 bg-white/[0.02] p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-emerald-400">{t.ticketRef} · {t.priority}</span>
                <span className="text-xs text-slate-400">{t.status}</span>
              </div>
              <div className="mt-1 text-sm font-medium text-white">{t.subject}</div>
              <p className="mt-1 text-xs text-slate-400">{t.description}</p>
              {t.status !== 'RESOLVED' && (
                <button onClick={() => resolveTicket.mutate(t.id)} className="cs-btn-secondary mt-3 px-2.5 py-1 text-xs">
                  Mark Resolved
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="cs-card rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">Customer Onboarding</h2>
          {(onboardingRes?.data || []).map((ob: any) => (
            <div key={ob.id} className="rounded-lg border border-white/5 bg-white/[0.02] p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-white">{ob.company?.name}</span>
                <span className="text-xs text-cyan-400">{ob.status}</span>
              </div>
              <div className="text-xs text-slate-400 mt-0.5">Deal: {ob.opportunity?.title}</div>
              <ul className="mt-2 space-y-1 text-xs text-slate-300">
                {(ob.checklistJson || []).map((c: any, i: number) => (
                  <li key={i}>{c.done ? '✓' : '○'} {c.step}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="cs-card w-full max-w-md rounded-2xl p-6 space-y-4">
            <h3 className="text-lg font-semibold text-white">Create Support Ticket</h3>
            <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject *" className="cs-input" />
            <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description *" className="cs-input" />
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="cs-btn-secondary">Cancel</button>
              <button onClick={() => createTicket.mutate()} disabled={!subject || !description} className="cs-btn-primary">Create</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
