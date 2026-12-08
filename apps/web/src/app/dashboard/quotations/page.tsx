'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, CreditCard, ExternalLink, FileText, Plus, RefreshCw, Send, Trash2 } from 'lucide-react';
import { notify } from '@/lib/notify';
import { formatINRFromPaise, formatKolkataDateTime, formatStatusLabel, hasPermission, UserRole } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/components/Providers';
import { PearlButton } from '@/components/ui/pearl-button';
import { NeumorphicLoader } from '@/components/ui/neumorphic-loader';
import { EmptyState, ErrorState } from '@/components/ui/state-views';

interface LineItemDraft {
  description: string;
  quantity: number;
  unitPriceINR: string;
  discountINR: string;
  taxRateBps: number;
}

export default function QuotationsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const role = user?.role as UserRole;
  const canWrite = hasPermission(role, 'quotation:write');
  const canPay = hasPermission(role, 'payment:request');

  const [showCreate, setShowCreate] = useState(false);
  const [opportunityId, setOpportunityId] = useState('');
  const [title, setTitle] = useState('');
  const [terms, setTerms] = useState('50% advance on acceptance, 50% on delivery.');
  const [items, setItems] = useState<LineItemDraft[]>([
    { description: '', quantity: 1, unitPriceINR: '0', discountINR: '0', taxRateBps: 1800 },
  ]);

  const [sendTarget, setSendTarget] = useState<any>(null);
  const [sendEmail, setSendEmail] = useState('');
  const [generatedQuoteUrl, setGeneratedQuoteUrl] = useState('');

  const [payTarget, setPayTarget] = useState<any>(null);
  const [payAmountINR, setPayAmountINR] = useState('');

  const { data: qtRes, isLoading, isError, refetch } = useQuery({
    queryKey: ['quotations', user?.organizationId],
    queryFn: () => apiFetch('/quotations'),
  });
  const { data: oppsRes } = useQuery({
    queryKey: ['opportunities', user?.organizationId],
    queryFn: () => apiFetch('/opportunities'),
    enabled: showCreate,
  });

  function onSelectOpportunity(id: string) {
    setOpportunityId(id);
    const opp = (oppsRes?.data || []).find((o: any) => o.id === id);
    if (opp) {
      setTitle(opp.title);
      const val = opp.expectedValuePaise ? String(Math.round(opp.expectedValuePaise / 100)) : '0';
      setItems([{ description: opp.title, quantity: 1, unitPriceINR: val, discountINR: '0', taxRateBps: 1800 }]);
    }
  }

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/quotations', {
        method: 'POST',
        body: JSON.stringify({
          opportunityId,
          title: title || undefined,
          validUntil: new Date(Date.now() + 15 * 86400 * 1000).toISOString(),
          termsAndConditions: terms || null,
          items: items.map((it) => ({
            description: it.description,
            quantity: Number(it.quantity) || 1,
            unitPricePaise: Math.round(Number(it.unitPriceINR || 0) * 100),
            discountPaise: Math.round(Number(it.discountINR || 0) * 100),
            taxRateBps: Number(it.taxRateBps),
          })),
        }),
      }),
    onSuccess: () => {
      notify.success('Quotation created successfully.');
      setShowCreate(false);
      qc.invalidateQueries({ queryKey: ['quotations'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (e: any) => notify.error(e.message),
  });

  const sendMut = useMutation({
    mutationFn: () =>
      apiFetch(`/quotations/${sendTarget.id}/send`, {
        method: 'POST',
        body: JSON.stringify(sendEmail.trim() ? { recipientEmail: sendEmail.trim() } : {}),
      }),
    onSuccess: (res) => {
      setGeneratedQuoteUrl(res.customerUrl);
      notify.success('Quotation link ready & queued for customer.');
      qc.invalidateQueries({ queryKey: ['quotations'] });
    },
    onError: (e: any) => notify.error(e.message),
  });

  const reconcileMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/quotations/${id}/reconcile`, { method: 'POST' }),
    onSuccess: () => {
      notify.success('Payment status synced');
      qc.invalidateQueries({ queryKey: ['quotations'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (e: any) => notify.error(e.message || 'Unable to check payment status'),
  });

  const payLinkMut = useMutation({
    mutationFn: () =>
      apiFetch(`/quotations/${payTarget.id}/payment-link`, {
        method: 'POST',
        body: JSON.stringify({
          amountPaise: payAmountINR ? Math.round(Number(payAmountINR) * 100) : undefined,
        }),
      }),
    onSuccess: () => {
      notify.success('Razorpay Test Mode payment link generated.');
      setPayTarget(null);
      qc.invalidateQueries({ queryKey: ['quotations'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (e: any) => notify.error(e.message),
  });

  const previewTotals = items.reduce(
    (acc, it) => {
      const base = Math.max(0, (Number(it.quantity) || 1) * Number(it.unitPriceINR || 0) - Number(it.discountINR || 0));
      const tax = (base * Number(it.taxRateBps)) / 10000;
      return { subtotal: acc.subtotal + base, tax: acc.tax + tax, total: acc.total + base + tax };
    },
    { subtotal: 0, tax: 0, total: 0 }
  );

  const quotations = qtRes?.data || [];
  const opps = oppsRes?.data || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Quotations &amp; Sandbox Payments</h1>
          <p className="text-sm text-[var(--cs-text-muted)]">
            Build GST-accurate quotations, send customer acceptance links, and generate Razorpay <span className="font-semibold text-amber-600 dark:text-amber-400">Test Mode</span> payment requests.
          </p>
        </div>
        {canWrite && (
          <PearlButton onClick={() => setShowCreate(true)} variant="violet"><Plus className="h-4 w-4" /> Create Quotation</PearlButton>
        )}
      </div>

      {isLoading ? (
        <div className="cs-card rounded-2xl py-16 flex justify-center"><NeumorphicLoader label="Loading quotations..." /></div>
      ) : isError ? (
        <ErrorState message="Unable to load quotations." onRetry={refetch} />
      ) : quotations.length === 0 ? (
        <EmptyState icon={FileText} title="No quotations have been created." description="Create a quotation from an active opportunity." />
      ) : (
        <div className="space-y-4">
          {quotations.map((q: any) => {
            const latestPay = q.paymentRequests?.[0];
            return (
              <div key={q.id} className="cs-card rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-bold">{q.quotationNumber}</span>
                    <span className="text-xs font-medium text-[var(--cs-text-muted)]">{q.title || q.opportunity?.title}</span>
                    <span className="cs-inset rounded-full px-2.5 py-0.5 text-xs font-semibold">{formatStatusLabel(q.status)}</span>
                    <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">TEST MODE</span>
                  </div>
                  <div className="text-xs text-[var(--cs-text-muted)]">
                    {q.opportunity?.company?.name} · Valid until {formatKolkataDateTime(q.validUntil)}
                    {q.paidPaise > 0 && ` · Paid: ${formatINRFromPaise(q.paidPaise)} · Outstanding: ${formatINRFromPaise(q.outstandingPaise)}`}
                  </div>
                  {latestPay && (
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                      <span className={`font-semibold ${
                        q.outstandingPaise === 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}>
                        {q.outstandingPaise === 0
                          ? 'Payment Completed'
                          : q.paidPaise > 0
                            ? 'Partially Paid'
                            : 'Awaiting Payment'}
                        {latestPay.transactions?.[0]?.providerPaymentId ? ` · Ref: ${latestPay.transactions[0].providerPaymentId}` : ''}
                      </span>
                      {latestPay.paymentLinkUrl && q.outstandingPaise > 0 && (
                        <>
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText(latestPay.paymentLinkUrl);
                              notify.success('Payment link copied');
                            }}
                            className="cs-btn-secondary px-2.5 py-1 text-[11px]"
                          >
                            <Copy className="h-3 w-3" /> Copy Link
                          </button>
                          <a href={latestPay.paymentLinkUrl} target="_blank" rel="noreferrer" className="cs-btn-secondary px-2.5 py-1 text-[11px]">
                            <ExternalLink className="h-3 w-3" /> Open Link
                          </a>
                        </>
                      )}
                      {q.outstandingPaise > 0 && (
                        <button
                          onClick={() => reconcileMut.mutate(q.id)}
                          disabled={reconcileMut.isPending}
                          className="cs-btn-secondary px-2.5 py-1 text-[11px]"
                        >
                          <RefreshCw className="h-3 w-3" /> Check Payment Status
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="text-right mr-2">
                    <div className="text-lg font-bold">{formatINRFromPaise(q.totalPaise)}</div>
                    <div className="text-[11px] text-[var(--cs-text-muted)]">incl. {formatINRFromPaise(q.taxPaise)} GST</div>
                  </div>
                  {canWrite && (
                    <button
                      onClick={() => {
                        setSendTarget(q);
                        setSendEmail(q.opportunity?.contacts?.[0]?.contact?.email || '');
                        setGeneratedQuoteUrl('');
                      }}
                      className="cs-btn-secondary text-xs"
                    >
                      <Send className="h-3.5 w-3.5" /> Send to Customer
                    </button>
                  )}
                  {canPay && q.outstandingPaise > 0 && (
                    <button
                      onClick={() => {
                        setPayTarget(q);
                        setPayAmountINR(String(Math.round(q.outstandingPaise / 100)));
                      }}
                      className="cs-btn-primary text-xs"
                    >
                      <CreditCard className="h-3.5 w-3.5" /> Request Payment
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Quotation Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm overflow-y-auto">
          <div className="cs-card w-full max-w-2xl rounded-3xl p-6 space-y-4 my-8">
            <h3 className="text-lg font-bold">Create Professional Quotation</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold mb-1">Opportunity *</label>
                <select value={opportunityId} onChange={(e) => onSelectOpportunity(e.target.value)} className="cs-input">
                  <option value="">Select Opportunity...</option>
                  {opps.map((o: any) => <option key={o.id} value={o.id}>{o.title}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Quotation Title</label>
                <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Project Proposal" className="cs-input" />
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold">Service Line Items</span>
                <button
                  type="button"
                  onClick={() => setItems([...items, { description: '', quantity: 1, unitPriceINR: '0', discountINR: '0', taxRateBps: 1800 }])}
                  className="cs-btn-secondary px-2.5 py-1 text-xs"
                >
                  + Add Item
                </button>
              </div>
              {items.map((it, idx) => (
                <div key={idx} className="cs-inset rounded-2xl p-3 grid gap-2 sm:grid-cols-12 items-end">
                  <div className="sm:col-span-5">
                    <label className="block text-[10px] font-semibold mb-1">Description</label>
                    <input
                      value={it.description}
                      onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))}
                      placeholder="Service description"
                      className="cs-input py-1.5 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] font-semibold mb-1">Qty</label>
                    <input
                      type="number"
                      min={1}
                      value={it.quantity}
                      onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, quantity: Number(e.target.value) } : x)))}
                      className="cs-input py-1.5 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] font-semibold mb-1">Price (INR)</label>
                    <input
                      type="number"
                      value={it.unitPriceINR}
                      onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, unitPriceINR: e.target.value } : x)))}
                      className="cs-input py-1.5 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] font-semibold mb-1">GST</label>
                    <select
                      value={it.taxRateBps}
                      onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, taxRateBps: Number(e.target.value) } : x)))}
                      className="cs-input py-1.5 text-xs"
                    >
                      <option value={0}>0%</option>
                      <option value={500}>5%</option>
                      <option value={1200}>12%</option>
                      <option value={1800}>18%</option>
                      <option value={2800}>28%</option>
                    </select>
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    {items.length > 1 && (
                      <button type="button" onClick={() => setItems(items.filter((_, i) => i !== idx))} className="p-1.5 text-rose-500">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Terms &amp; Conditions</label>
              <textarea rows={2} value={terms} onChange={(e) => setTerms(e.target.value)} className="cs-input text-xs" />
            </div>

            <div className="cs-inset rounded-2xl p-4 flex flex-wrap justify-between text-xs">
              <span>Subtotal: <strong>₹{previewTotals.subtotal.toLocaleString('en-IN')}</strong></span>
              <span>GST: <strong>₹{previewTotals.tax.toLocaleString('en-IN')}</strong></span>
              <span>Grand Total: <strong className="text-[var(--cs-accent)]">₹{previewTotals.total.toLocaleString('en-IN')}</strong></span>
            </div>

            <div className="flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="cs-btn-secondary">Cancel</button>
              <PearlButton onClick={() => createMut.mutate()} disabled={!opportunityId || items.some((i) => !i.description.trim())} loading={createMut.isPending} variant="violet">
                Save Quotation
              </PearlButton>
            </div>
          </div>
        </div>
      )}

      {/* Send Quotation Modal */}
      {sendTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="cs-card w-full max-w-md rounded-3xl p-6 space-y-4">
            <h3 className="text-lg font-bold">Send {sendTarget.quotationNumber} to Customer</h3>
            <div>
              <label className="block text-xs font-semibold mb-1">Customer Email</label>
              <input type="email" value={sendEmail} onChange={(e) => setSendEmail(e.target.value)} placeholder="customer@company.com" className="cs-input" />
            </div>
            {generatedQuoteUrl && (
              <div className="cs-inset rounded-2xl p-3 text-xs space-y-2">
                <div className="font-semibold text-emerald-600 dark:text-emerald-400">Customer Acceptance Link Ready:</div>
                <div className="break-all text-[11px]">{generatedQuoteUrl}</div>
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(generatedQuoteUrl);
                      notify.success('Link copied');
                    }}
                    className="cs-btn-secondary px-2.5 py-1 text-xs"
                  >
                    <Copy className="h-3 w-3" /> Copy
                  </button>
                  <a href={generatedQuoteUrl} target="_blank" rel="noreferrer" className="cs-btn-secondary px-2.5 py-1 text-xs">
                    <ExternalLink className="h-3 w-3" /> Preview
                  </a>
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button onClick={() => setSendTarget(null)} className="cs-btn-secondary">Close</button>
              <PearlButton onClick={() => sendMut.mutate()} loading={sendMut.isPending} variant="violet">
                Generate &amp; Send
              </PearlButton>
            </div>
          </div>
        </div>
      )}

      {/* Razorpay Test Payment Request Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="cs-card w-full max-w-md rounded-3xl p-6 space-y-4">
            <h3 className="text-lg font-bold">Request Test Payment — {payTarget.quotationNumber}</h3>
            <div className="cs-inset rounded-2xl p-3 text-xs space-y-1">
              <div className="flex justify-between"><span>Total:</span><strong>{formatINRFromPaise(payTarget.totalPaise)}</strong></div>
              <div className="flex justify-between"><span>Outstanding:</span><strong>{formatINRFromPaise(payTarget.outstandingPaise)}</strong></div>
              <div className="text-amber-600 dark:text-amber-400 font-semibold pt-1">Razorpay Test Mode Only — No real money processed</div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Requested Amount (INR)</label>
              <input type="number" value={payAmountINR} onChange={(e) => setPayAmountINR(e.target.value)} className="cs-input" />
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setPayTarget(null)} className="cs-btn-secondary">Cancel</button>
              <PearlButton onClick={() => payLinkMut.mutate()} loading={payLinkMut.isPending} variant="emerald">
                Generate Payment Link
              </PearlButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
