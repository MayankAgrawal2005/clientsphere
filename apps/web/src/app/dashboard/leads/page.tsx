'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightCircle, Plus, Search, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { formatINRFromPaise, formatStatusLabel, LeadStatus } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';
import { PearlButton } from '@/components/ui/pearl-button';
import { NeumorphicLoader } from '@/components/ui/neumorphic-loader';

export default function LeadsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [selectedLead, setSelectedLead] = useState<any>(null);
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', companyName: '', jobTitle: '', estimatedBudgetINR: '' });

  const { data, isLoading } = useQuery({
    queryKey: ['leads', search],
    queryFn: () => apiFetch(`/leads?search=${encodeURIComponent(search)}`),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/leads', {
        method: 'POST',
        body: JSON.stringify({
          fullName: form.fullName,
          email: form.email || null,
          phone: form.phone || null,
          companyName: form.companyName || null,
          jobTitle: form.jobTitle || null,
          estimatedBudgetPaise: form.estimatedBudgetINR ? Math.round(Number(form.estimatedBudgetINR) * 100) : null,
          consentMarketing: true,
        }),
      }),
    onSuccess: () => {
      toast.success('Lead created and scored');
      setShowCreate(false);
      setForm({ fullName: '', email: '', phone: '', companyName: '', jobTitle: '', estimatedBudgetINR: '' });
      qc.invalidateQueries({ queryKey: ['leads'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: LeadStatus }) =>
      apiFetch(`/leads/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => {
      toast.success('Lead status updated');
      qc.invalidateQueries({ queryKey: ['leads'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const convertMutation = useMutation({
    mutationFn: (lead: any) =>
      apiFetch(`/leads/${lead.id}/convert`, {
        method: 'POST',
        body: JSON.stringify({
          companyName: lead.companyName || `${lead.fullName} Co.`,
          createOpportunity: true,
          opportunityTitle: `${lead.companyName || lead.fullName} — Deal`,
          expectedValuePaise: lead.estimatedBudgetPaise || 5000000,
        }),
      }),
    onSuccess: () => {
      toast.success('Lead converted to Company, Contact & Opportunity!');
      qc.invalidateQueries({ queryKey: ['leads'] });
      qc.invalidateQueries({ queryKey: ['opportunities'] });
      qc.invalidateQueries({ queryKey: ['contacts'] });
      qc.invalidateQueries({ queryKey: ['companies'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const leads = data?.data || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Leads</h1>
          <p className="text-sm text-[var(--cs-text-muted)]">Capture, qualify, and convert prospects into active deals.</p>
        </div>
        <PearlButton onClick={() => setShowCreate(true)} variant="violet">
          <Plus className="h-4 w-4" /> Create Lead
        </PearlButton>
      </div>

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--cs-text-muted)]" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search leads by name, email, or company..."
          className="cs-input !pl-10"
        />
      </div>

      <div className="cs-card rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--cs-divider)] text-xs uppercase text-[var(--cs-text-muted)]">
              <tr>
                <th className="px-4 py-3">Lead</th>
                <th className="px-4 py-3">Company</th>
                <th className="px-4 py-3">Score</th>
                <th className="px-4 py-3">Est. Budget</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--cs-divider)]">
              {isLoading && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center">
                    <NeumorphicLoader label="Loading leads..." />
                  </td>
                </tr>
              )}
              {!isLoading && leads.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-xs text-[var(--cs-text-muted)]">
                    No leads found. Create a new lead to get started.
                  </td>
                </tr>
              )}
              {leads.map((lead: any) => (
                <tr key={lead.id} className="hover:bg-[var(--cs-bg-secondary)]/60 transition-colors">
                  <td className="px-4 py-3">
                    <div className="font-semibold">{lead.fullName}</div>
                    <div className="text-xs text-[var(--cs-text-muted)]">{lead.email || 'No email'}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div>{lead.companyName || '—'}</div>
                    <div className="text-xs text-[var(--cs-text-muted)]">{lead.jobTitle || ''}</div>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => setSelectedLead(lead)}
                      className="cs-inset inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400"
                    >
                      <Sparkles className="h-3 w-3" /> {lead.score}/100
                    </button>
                  </td>
                  <td className="px-4 py-3 text-xs font-medium">
                    {lead.estimatedBudgetPaise ? formatINRFromPaise(lead.estimatedBudgetPaise) : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span className="cs-inset rounded-full px-2.5 py-0.5 text-xs font-semibold">
                      {formatStatusLabel(lead.status)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-2">
                    {lead.status === 'NEW' && (
                      <button
                        onClick={() => statusMutation.mutate({ id: lead.id, status: LeadStatus.QUALIFIED })}
                        className="cs-btn-secondary px-3 py-1 text-xs"
                      >
                        Qualify
                      </button>
                    )}
                    {lead.status === 'QUALIFIED' && (
                      <button
                        onClick={() => convertMutation.mutate(lead)}
                        disabled={convertMutation.isPending}
                        className="cs-btn-primary px-3 py-1 text-xs"
                      >
                        <ArrowRightCircle className="h-3.5 w-3.5" /> Convert
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {selectedLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="cs-card w-full max-w-md rounded-3xl p-6">
            <h3 className="text-base font-bold">Lead Score Breakdown: {selectedLead.fullName}</h3>
            <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 mt-1">
              Total Score: {selectedLead.score} / 100
            </p>
            <div className="mt-4 space-y-2">
              {(selectedLead.scoreDetails?.factorsJson || []).map((f: any, idx: number) => (
                <div key={idx} className="cs-inset flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs">
                  <div>
                    <div className="font-semibold">{f.factor}</div>
                    <div className="text-[var(--cs-text-muted)]">{f.reason}</div>
                  </div>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">+{f.points}</span>
                </div>
              ))}
            </div>
            <button onClick={() => setSelectedLead(null)} className="cs-btn-secondary mt-5 w-full">Close</button>
          </div>
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="cs-card w-full max-w-md rounded-3xl p-6 space-y-4">
            <h3 className="text-lg font-bold">Create New Lead</h3>
            <input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Full Name *" className="cs-input" />
            <input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Email" className="cs-input" />
            <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Phone" className="cs-input" />
            <input value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} placeholder="Company Name" className="cs-input" />
            <input value={form.jobTitle} onChange={(e) => setForm({ ...form, jobTitle: e.target.value })} placeholder="Job Title" className="cs-input" />
            <input type="number" value={form.estimatedBudgetINR} onChange={(e) => setForm({ ...form, estimatedBudgetINR: e.target.value })} placeholder="Estimated Budget (INR)" className="cs-input" />
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setShowCreate(false)} className="cs-btn-secondary">Cancel</button>
              <PearlButton onClick={() => createMutation.mutate()} disabled={!form.fullName} loading={createMutation.isPending} variant="violet">
                Save Lead
              </PearlButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
