'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { notify } from '@/lib/notify';
import { formatStatusLabel, TicketPriority, TicketStatus } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';
import { PearlButton } from '@/components/ui/pearl-button';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/state-views';

export default function SupportPage() {
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');

  const { data: ticketsRes, isLoading: loadingTickets, isError: errorTickets, refetch: refetchTickets } = useQuery({
    queryKey: ['tickets'],
    queryFn: () => apiFetch('/support/tickets'),
  });
  const { data: onboardingRes, isLoading: loadingOnboarding, isError: errorOnboarding, refetch: refetchOnboarding } = useQuery({
    queryKey: ['onboarding'],
    queryFn: () => apiFetch('/support/onboarding'),
  });

  const createTicket = useMutation({
    mutationFn: () =>
      apiFetch('/support/tickets', {
        method: 'POST',
        body: JSON.stringify({ subject, description, priority: TicketPriority.HIGH }),
      }),
    onSuccess: () => {
      notify.success('Support ticket created');
      setShowCreate(false);
      setSubject('');
      setDescription('');
      qc.invalidateQueries({ queryKey: ['tickets'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (e: any) => notify.error(e.message),
  });

  const resolveTicket = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/support/tickets/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: TicketStatus.RESOLVED, resolutionNotes: 'Resolved by support team.' }),
      }),
    onSuccess: () => {
      notify.success('Ticket marked resolved');
      qc.invalidateQueries({ queryKey: ['tickets'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Customer Support &amp; Onboarding</h1>
          <p className="text-sm text-[var(--cs-text-muted)]">Manage post-sale customer onboarding checklists and support tickets.</p>
        </div>
        <PearlButton onClick={() => setShowCreate(true)} variant="violet"><Plus className="h-4 w-4" /> New Ticket</PearlButton>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="cs-card rounded-2xl p-6 space-y-3">
          <h2 className="text-sm font-bold">Support Tickets</h2>
          {loadingTickets ? (
            <LoadingState label="Loading support tickets..." />
          ) : errorTickets ? (
            <ErrorState message="Unable to load support tickets." onRetry={refetchTickets} />
          ) : (ticketsRes?.data || []).length === 0 ? (
            <EmptyState title="No support tickets found" description="Create a support ticket when a customer needs assistance." />
          ) : (
            (ticketsRes?.data || []).map((t: any) => (
              <div key={t.id} className="cs-card-sm rounded-xl p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[var(--cs-accent)]">{t.ticketRef} · {formatStatusLabel(t.priority)}</span>
                  <span className="cs-inset rounded-full px-2.5 py-0.5 font-semibold">{formatStatusLabel(t.status)}</span>
                </div>
                <div className="mt-1.5 text-sm font-bold">{t.subject}</div>
                <p className="mt-1 text-xs text-[var(--cs-text-muted)]">{t.description}</p>
                {t.status !== 'RESOLVED' && (
                  <button onClick={() => resolveTicket.mutate(t.id)} className="cs-btn-secondary mt-3 px-3 py-1 text-xs">
                    Mark Resolved
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        <div className="cs-card rounded-2xl p-6 space-y-3">
          <h2 className="text-sm font-bold">Customer Onboarding</h2>
          {loadingOnboarding ? (
            <LoadingState label="Loading onboarding records..." />
          ) : errorOnboarding ? (
            <ErrorState message="Unable to load onboarding records." onRetry={refetchOnboarding} />
          ) : (onboardingRes?.data || []).length === 0 ? (
            <EmptyState title="No customers awaiting onboarding" description="Customer onboarding checklists appear automatically when deals are won." />
          ) : (
            (onboardingRes?.data || []).map((ob: any) => (
              <div key={ob.id} className="cs-card-sm rounded-xl p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold">{ob.company?.name}</span>
                  <span className="cs-inset rounded-full px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    {formatStatusLabel(ob.status)}
                  </span>
                </div>
                <div className="text-xs text-[var(--cs-text-muted)] mt-0.5">Deal: {ob.opportunity?.title}</div>
                <ul className="mt-2.5 space-y-1 text-xs">
                  {(ob.checklistJson || []).map((c: any, i: number) => (
                    <li key={i}>{c.done ? '✓' : '○'} {c.step}</li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </div>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="cs-card w-full max-w-md rounded-3xl p-6 space-y-4">
            <h3 className="text-lg font-bold">Create Support Ticket</h3>
            <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject *" className="cs-input" />
            <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description *" className="cs-input" />
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="cs-btn-secondary">Cancel</button>
              <PearlButton onClick={() => createTicket.mutate()} disabled={!subject || !description} loading={createTicket.isPending} variant="violet">Create</PearlButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
