'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { CheckCircle2, CreditCard, Printer, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { formatINRFromPaise, formatKolkataDateTime, formatStatusLabel } from '@clientsphere/shared';
import { NeumorphicLoader } from '@/components/ui/neumorphic-loader';
import { PearlButton } from '@/components/ui/pearl-button';

export default function PublicQuotationPage() {
  const { token } = useParams<{ token: string }>();
  const [quote, setQuote] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function loadQuote() {
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/quotations/public/${encodeURIComponent(token)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Unable to load quotation');
      setQuote(json.data);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadQuote();
  }, [token]);

  async function respond(decision: 'ACCEPT' | 'REJECT') {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/v1/quotations/public/${encodeURIComponent(token)}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, reason: reason || undefined }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Action failed');
      toast.success(decision === 'ACCEPT' ? 'Quotation accepted!' : 'Response recorded.');
      await loadQuote();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--cs-bg)]">
        <NeumorphicLoader label="Loading quotation..." />
      </div>
    );
  }

  if (error || !quote) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--cs-bg)] p-4">
        <div className="cs-card max-w-md w-full rounded-3xl p-8 text-center space-y-3">
          <XCircle className="h-12 w-12 text-rose-500 mx-auto" />
          <h1 className="text-xl font-bold">Quotation Unavailable</h1>
          <p className="text-sm text-[var(--cs-text-muted)]">{error || 'This link has expired.'}</p>
        </div>
      </div>
    );
  }

  const alreadyResponded = quote.status === 'ACCEPTED' || quote.status === 'REJECTED';

  return (
    <div className="min-h-screen bg-[var(--cs-bg)] text-[var(--cs-text)] py-10 px-4">
      <div className="mx-auto max-w-3xl cs-card rounded-3xl p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--cs-divider)] pb-5">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-[var(--cs-accent)]">
              {quote.organizationName}
            </div>
            <h1 className="text-2xl font-bold mt-1">{quote.title}</h1>
            <p className="text-xs text-[var(--cs-text-muted)] mt-1">
              Quotation {quote.quotationNumber} · Prepared for {quote.companyName}
              {quote.contactName ? ` (${quote.contactName})` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="cs-inset rounded-full px-3 py-1 text-xs font-bold">
              {formatStatusLabel(quote.status)}
            </span>
            <button onClick={() => window.print()} className="cs-btn-secondary px-3 py-1.5 text-xs">
              <Printer className="h-3.5 w-3.5" /> Print / PDF
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--cs-divider)] text-xs uppercase text-[var(--cs-text-muted)]">
              <tr>
                <th className="py-2.5">Description</th>
                <th className="py-2.5">Qty</th>
                <th className="py-2.5">Unit Price</th>
                <th className="py-2.5">GST</th>
                <th className="py-2.5 text-right">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--cs-divider)]">
              {quote.items.map((it: any) => (
                <tr key={it.id}>
                  <td className="py-3 font-medium">{it.description}</td>
                  <td className="py-3">{it.quantity}</td>
                  <td className="py-3">{formatINRFromPaise(it.unitPricePaise)}</td>
                  <td className="py-3">{(it.taxRateBps / 100).toFixed(0)}%</td>
                  <td className="py-3 text-right font-semibold">{formatINRFromPaise(it.lineTotalPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="cs-inset rounded-2xl p-4 space-y-1.5 text-sm">
          <div className="flex justify-between"><span>Subtotal</span><span>{formatINRFromPaise(quote.subtotalPaise)}</span></div>
          <div className="flex justify-between"><span>GST</span><span>{formatINRFromPaise(quote.taxPaise)}</span></div>
          <div className="flex justify-between text-base font-bold pt-2 border-t border-[var(--cs-divider)]">
            <span>Grand Total</span>
            <span className="text-[var(--cs-accent)]">{formatINRFromPaise(quote.totalPaise)}</span>
          </div>
          <div className="text-xs text-[var(--cs-text-muted)] pt-1">
            Valid until {formatKolkataDateTime(quote.validUntil)}
          </div>
        </div>

        {quote.termsAndConditions && (
          <div className="text-xs text-[var(--cs-text-muted)]">
            <div className="font-bold text-[var(--cs-text)] mb-1">Terms &amp; Conditions</div>
            <p>{quote.termsAndConditions}</p>
          </div>
        )}

        {alreadyResponded ? (
          <div className="cs-inset rounded-2xl p-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-6 w-6 text-emerald-500" />
              <div>
                <div className="font-bold text-sm">Quotation {formatStatusLabel(quote.status)}</div>
                {quote.customerResponseNote && (
                  <div className="text-xs text-[var(--cs-text-muted)]">Note: {quote.customerResponseNote}</div>
                )}
              </div>
            </div>
            {quote.paymentRequest?.paymentLinkUrl && (
              <a href={quote.paymentRequest.paymentLinkUrl} target="_blank" rel="noreferrer">
                <PearlButton variant="emerald" size="sm">
                  <CreditCard className="h-4 w-4" /> Pay (Test Mode)
                </PearlButton>
              </a>
            )}
          </div>
        ) : (
          <div className="space-y-3 pt-2">
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Optional comment or rejection reason..."
              className="cs-input"
            />
            <div className="flex flex-wrap gap-3">
              <PearlButton onClick={() => respond('ACCEPT')} loading={submitting} variant="emerald">
                Accept Quotation
              </PearlButton>
              <button onClick={() => respond('REJECT')} disabled={submitting} className="cs-btn-danger">
                Reject Quotation
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
