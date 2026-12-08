'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { formatINRFromPaise, formatKolkataDateTime, formatStatusLabel } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';
import { PearlButton } from '@/components/ui/pearl-button';

export default function QuotationsPage() {
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [opportunityId, setOpportunityId] = useState('');
  const [description, setDescription] = useState('CRM Implementation Package');
  const [unitPriceINR, setUnitPriceINR] = useState('100000');

  const { data: qtRes } = useQuery({ queryKey: ['quotations'], queryFn: () => apiFetch('/quotations') });
  const { data: oppsRes } = useQuery({ queryKey: ['opportunities'], queryFn: () => apiFetch('/opportunities') });

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/quotations', {
        method: 'POST',
        body: JSON.stringify({
          opportunityId,
          validUntil: new Date(Date.now() + 15 * 86400 * 1000).toISOString(),
          items: [{ description, quantity: 1, unitPricePaise: Math.round(Number(unitPriceINR) * 100), discountPaise: 0, taxRateBps: 1800 }],
        }),
      }),
    onSuccess: () => {
      toast.success('Quotation created');
      setShowCreate(false);
      qc.invalidateQueries({ queryKey: ['quotations'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const payLinkMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/quotations/${id}/payment-link`, { method: 'POST' }),
    onSuccess: () => {
      toast.success('Test Mode payment link generated');
      qc.invalidateQueries({ queryKey: ['quotations'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const quotations = qtRes?.data || [];
  const opps = oppsRes?.data || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Quotations &amp; Sandbox Payments</h1>
          <p className="text-sm text-[var(--cs-text-muted)]">
            Create GST-calculated quotations and optional Razorpay <span className="font-semibold text-amber-600 dark:text-amber-400">Test Mode</span> deposit links.
          </p>
        </div>
        <PearlButton onClick={() => setShowCreate(true)} variant="violet"><Plus className="h-4 w-4" /> Create Quotation</PearlButton>
      </div>

      <div className="space-y-4">
        {quotations.map((q: any) => (
          <div key={q.id} className="cs-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-bold">{q.quotationNumber}</span>
                <span className="cs-inset rounded-full px-2.5 py-0.5 text-xs font-semibold">{formatStatusLabel(q.status)}</span>
                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">TEST MODE</span>
              </div>
              <div className="text-xs text-[var(--cs-text-muted)] mt-1">
                {q.opportunity?.title} ({q.opportunity?.company?.name}) · Valid until {formatKolkataDateTime(q.validUntil)}
              </div>
              {q.paymentRequests?.length > 0 && (
                <div className="mt-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  Payment Request: {formatStatusLabel(q.paymentRequests[0].status)}
                </div>
              )}
            </div>
            <div className="flex items-center gap-4">
              <div className="text-right">
                <div className="text-lg font-bold">{formatINRFromPaise(q.totalPaise)}</div>
                <div className="text-[11px] text-[var(--cs-text-muted)]">incl. 18% GST</div>
              </div>
              <button onClick={() => payLinkMut.mutate(q.id)} className="cs-btn-secondary text-xs">
                <CreditCard className="h-3.5 w-3.5" /> Test Payment Link
              </button>
            </div>
          </div>
        ))}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="cs-card w-full max-w-md rounded-3xl p-6 space-y-4">
            <h3 className="text-lg font-bold">Create Quotation</h3>
            <select value={opportunityId} onChange={(e) => setOpportunityId(e.target.value)} className="cs-input">
              <option value="">Select Opportunity...</option>
              {opps.map((o: any) => <option key={o.id} value={o.id}>{o.title}</option>)}
            </select>
            <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Line Item Description" className="cs-input" />
            <input type="number" value={unitPriceINR} onChange={(e) => setUnitPriceINR(e.target.value)} placeholder="Unit Price (INR)" className="cs-input" />
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="cs-btn-secondary">Cancel</button>
              <PearlButton onClick={() => createMut.mutate()} disabled={!opportunityId} loading={createMut.isPending} variant="violet">Create</PearlButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
