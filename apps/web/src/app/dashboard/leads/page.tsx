'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightCircle, Plus, Search, Sparkles, UserCheck, Users } from 'lucide-react';
import { notify } from '@/lib/notify';
import { formatINRFromPaise, formatKolkataDateTime, formatStatusLabel, hasPermission, LeadStatus, UserRole } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/components/Providers';
import { PearlButton } from '@/components/ui/pearl-button';
import { NeumorphicLoader } from '@/components/ui/neumorphic-loader';
import { EmptyState, ErrorState } from '@/components/ui/state-views';

export default function LeadsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const role = user?.role as UserRole;
  const canCreate = hasPermission(role, 'lead:create');
  const canAssign = hasPermission(role, 'lead:assign');
  const canConvert = hasPermission(role, 'lead:convert');
  const canQualify = hasPermission(role, 'lead:update') && role !== UserRole.MARKETING_USER;

  const [search, setSearch] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [selectedLeadScore, setSelectedLeadScore] = useState<any>(null);
  const [assignTarget, setAssignTarget] = useState<any>(null);
  const [bulkAssignOpen, setBulkAssignOpen] = useState(false);
  const [convertTarget, setConvertTarget] = useState<any>(null);

  const [assignForm, setAssignForm] = useState({ ownerId: '', reason: '', nextFollowUpAt: '' });
  const [convertForm, setConvertForm] = useState({
    opportunityTitle: '',
    companyName: '',
    expectedValueINR: '',
    ownerId: '',
    expectedCloseDate: '',
  });
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    companyName: '',
    interestedService: '',
    sourceName: 'Website Enquiry',
    estimatedBudgetINR: '',
    jobTitle: '',
    notes: '',
    consentMarketing: true,
  });

  const queryParams = new URLSearchParams();
  if (search.trim()) queryParams.set('search', search.trim());
  if (ownerFilter === 'UNASSIGNED') queryParams.set('unassigned', 'true');
  else if (ownerFilter) queryParams.set('ownerId', ownerFilter);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['leads', user?.organizationId, search, ownerFilter],
    queryFn: () => apiFetch(`/leads?${queryParams.toString()}`),
  });

  const { data: staffRes } = useQuery({
    queryKey: ['staff', user?.organizationId],
    queryFn: () => apiFetch('/staff'),
    enabled: canAssign || canConvert,
  });

  const salesReps = (staffRes?.staff || []).filter(
    (s: any) => s.isActive && s.role === UserRole.SALES_REP
  );

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/leads', {
        method: 'POST',
        body: JSON.stringify({
          fullName: form.fullName,
          email: form.email || null,
          phone: form.phone || null,
          companyName: form.companyName || null,
          interestedService: form.interestedService || null,
          sourceName: form.sourceName || 'Website Enquiry',
          jobTitle: form.jobTitle || null,
          notes: form.notes || null,
          estimatedBudgetPaise: form.estimatedBudgetINR ? Math.round(Number(form.estimatedBudgetINR) * 100) : null,
          consentMarketing: form.consentMarketing,
        }),
      }),
    onSuccess: () => {
      notify.success('Lead created successfully.');
      setShowCreate(false);
      setForm({
        fullName: '',
        email: '',
        phone: '',
        companyName: '',
        interestedService: '',
        sourceName: 'Website Enquiry',
        estimatedBudgetINR: '',
        jobTitle: '',
        notes: '',
        consentMarketing: true,
      });
      qc.invalidateQueries({ queryKey: ['leads'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (err: any) => notify.error(err.message || 'Unable to create lead.'),
  });

  const assignMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/leads/${assignTarget.id}/assign`, {
        method: 'POST',
        body: JSON.stringify({
          ownerId: assignForm.ownerId,
          reason: assignForm.reason || undefined,
          nextFollowUpAt: assignForm.nextFollowUpAt ? new Date(assignForm.nextFollowUpAt).toISOString() : null,
        }),
      }),
    onSuccess: (res) => {
      notify.success(`Lead assigned to ${res.data?.owner?.fullName || 'representative'}.`);
      setAssignTarget(null);
      setAssignForm({ ownerId: '', reason: '', nextFollowUpAt: '' });
      qc.invalidateQueries({ queryKey: ['leads'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (err: any) => notify.error(err.message || 'Unable to assign lead.'),
  });

  const bulkAssignMutation = useMutation({
    mutationFn: () =>
      apiFetch('/leads/bulk-assign', {
        method: 'POST',
        body: JSON.stringify({
          leadIds: selectedIds,
          ownerId: assignForm.ownerId,
          reason: assignForm.reason || undefined,
        }),
      }),
    onSuccess: (res) => {
      notify.success(`${res.updatedCount} lead(s) assigned to ${res.assignedToName}.`);
      setBulkAssignOpen(false);
      setSelectedIds([]);
      setAssignForm({ ownerId: '', reason: '', nextFollowUpAt: '' });
      qc.invalidateQueries({ queryKey: ['leads'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (err: any) => notify.error(err.message || 'Unable to assign leads.'),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: LeadStatus }) =>
      apiFetch(`/leads/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => {
      notify.success('Lead status updated.');
      qc.invalidateQueries({ queryKey: ['leads'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (err: any) => notify.error(err.message),
  });

  const convertMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/leads/${convertTarget.id}/convert`, {
        method: 'POST',
        body: JSON.stringify({
          companyName: convertForm.companyName || convertTarget.companyName || `${convertTarget.fullName} Co.`,
          createOpportunity: true,
          opportunityTitle: convertForm.opportunityTitle || `${convertTarget.companyName || convertTarget.fullName} — Deal`,
          expectedValuePaise: convertForm.expectedValueINR.trim()
            ? Math.round(Number(convertForm.expectedValueINR) * 100)
            : null,
          ownerId: convertForm.ownerId || convertTarget.ownerId || user?.id,
          expectedCloseDate: convertForm.expectedCloseDate ? new Date(convertForm.expectedCloseDate).toISOString() : null,
        }),
      }),
    onSuccess: () => {
      notify.success('Lead converted to Company, Contact & Opportunity.');
      setConvertTarget(null);
      qc.invalidateQueries({ queryKey: ['leads'] });
      qc.invalidateQueries({ queryKey: ['opportunities'] });
      qc.invalidateQueries({ queryKey: ['contacts'] });
      qc.invalidateQueries({ queryKey: ['companies'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (err: any) => notify.error(err.message || 'Unable to convert lead.'),
  });

  const leads = data?.data || [];

  function openConvertModal(lead: any) {
    setConvertTarget(lead);
    setConvertForm({
      opportunityTitle: `${lead.companyName || lead.fullName}${lead.interestedService ? ` — ${lead.interestedService}` : ''}`,
      companyName: lead.companyName || '',
      expectedValueINR: lead.estimatedBudgetPaise ? String(Math.round(lead.estimatedBudgetPaise / 100)) : '',
      ownerId: lead.ownerId || user?.id || '',
      expectedCloseDate: '',
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Leads</h1>
          <p className="text-sm text-[var(--cs-text-muted)]">
            {role === UserRole.SALES_REP
              ? 'View your assigned leads, qualify prospects, and convert them into opportunities.'
              : 'Capture, score, assign, and track prospective customers.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {canAssign && selectedIds.length > 0 && (
            <PearlButton onClick={() => setBulkAssignOpen(true)} variant="indigo">
              <Users className="h-4 w-4" /> Assign Selected ({selectedIds.length})
            </PearlButton>
          )}
          {canCreate && (
            <PearlButton onClick={() => setShowCreate(true)} variant="violet">
              <Plus className="h-4 w-4" /> Create Lead
            </PearlButton>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--cs-text-muted)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search leads by name, email, or service..."
            className="cs-input !pl-10"
          />
        </div>
        {canAssign && (
          <select value={ownerFilter} onChange={(e) => setOwnerFilter(e.target.value)} className="cs-input max-w-[220px]">
            <option value="">All Representatives</option>
            <option value="UNASSIGNED">Unassigned Leads</option>
            {salesReps.map((rep: any) => (
              <option key={rep.userId} value={rep.userId}>{rep.fullName}</option>
            ))}
          </select>
        )}
      </div>

      {isLoading ? (
        <div className="cs-card rounded-2xl py-16 flex justify-center">
          <NeumorphicLoader label="Loading your leads..." />
        </div>
      ) : isError ? (
        <ErrorState message="Unable to load leads right now." onRetry={refetch} />
      ) : leads.length === 0 ? (
        <EmptyState
          title={role === UserRole.SALES_REP ? 'No leads have been assigned to you yet.' : 'No leads found.'}
          description={
            role === UserRole.SALES_REP
              ? 'Leads assigned to you by your Sales Manager will appear here.'
              : 'Create a new lead or import leads via CSV to get started.'
          }
          action={
            canCreate ? (
              <PearlButton onClick={() => setShowCreate(true)} variant="violet">
                <Plus className="h-4 w-4" /> Create Lead
              </PearlButton>
            ) : undefined
          }
        />
      ) : (
        <div className="cs-card rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--cs-divider)] text-xs uppercase text-[var(--cs-text-muted)]">
                <tr>
                  {canAssign && <th className="px-3 py-3 w-8" />}
                  <th className="px-4 py-3">Lead</th>
                  <th className="px-4 py-3">Company &amp; Service</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Est. Budget</th>
                  <th className="px-4 py-3">Assigned To</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--cs-divider)]">
                {leads.map((lead: any) => (
                  <tr key={lead.id} className="hover:bg-[var(--cs-bg-secondary)]/60 transition-colors">
                    {canAssign && (
                      <td className="px-3 py-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(lead.id)}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked ? [...prev, lead.id] : prev.filter((id) => id !== lead.id)
                            )
                          }
                          aria-label={`Select ${lead.fullName}`}
                          className="h-4 w-4 accent-[#6D5DF6]"
                        />
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <div className="font-semibold">{lead.fullName}</div>
                      <div className="text-xs text-[var(--cs-text-muted)]">{lead.email || lead.phone || '—'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{lead.companyName || '—'}</div>
                      <div className="text-xs text-[var(--cs-text-muted)]">{lead.interestedService || lead.source?.name || 'General'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => setSelectedLeadScore(lead)}
                        className="cs-inset inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400"
                      >
                        <Sparkles className="h-3 w-3" /> {lead.score}/100
                      </button>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium">
                      {lead.estimatedBudgetPaise ? formatINRFromPaise(lead.estimatedBudgetPaise) : 'Budget Unknown'}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {lead.owner?.fullName ? (
                        <span className="font-semibold">{lead.owner.fullName}</span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400 font-medium">Unassigned</span>
                      )}
                      {lead.nextFollowUpAt && (
                        <div className="text-[10px] text-[var(--cs-text-muted)]">
                          Follow-up: {formatKolkataDateTime(lead.nextFollowUpAt, { dateStyle: 'short', timeStyle: undefined })}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="cs-inset rounded-full px-2.5 py-0.5 text-xs font-semibold">
                        {formatStatusLabel(lead.status)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      {canAssign && lead.status !== 'CONVERTED' && (
                        <button
                          onClick={() => {
                            setAssignTarget(lead);
                            setAssignForm({ ownerId: lead.ownerId || '', reason: '', nextFollowUpAt: '' });
                          }}
                          className="cs-btn-secondary px-2.5 py-1 text-xs"
                        >
                          <UserCheck className="h-3.5 w-3.5" /> {lead.ownerId ? 'Reassign' : 'Assign'}
                        </button>
                      )}
                      {canQualify && (lead.status === 'NEW' || lead.status === 'CONTACTED') && (
                        <button
                          onClick={() => statusMutation.mutate({ id: lead.id, status: LeadStatus.QUALIFIED })}
                          className="cs-btn-secondary px-2.5 py-1 text-xs"
                        >
                          Qualify
                        </button>
                      )}
                      {canConvert && lead.status === 'QUALIFIED' && (
                        <button
                          onClick={() => openConvertModal(lead)}
                          className="cs-btn-primary px-2.5 py-1 text-xs"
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
      )}

      {/* Explainable Score Modal */}
      {selectedLeadScore && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="cs-card w-full max-w-md rounded-3xl p-6">
            <h3 className="text-base font-bold">Lead Score Breakdown: {selectedLeadScore.fullName}</h3>
            <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 mt-1">
              Total Score: {selectedLeadScore.score} / 100 · {selectedLeadScore.score >= 70 ? 'High Priority' : selectedLeadScore.score >= 40 ? 'Medium Priority' : 'Low Priority'}
            </p>
            <div className="mt-4 space-y-2">
              {(selectedLeadScore.scoreDetails?.factorsJson || []).map((f: any, idx: number) => (
                <div key={idx} className="cs-inset flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs">
                  <div>
                    <div className="font-semibold">{f.factor}</div>
                    <div className="text-[var(--cs-text-muted)]">{f.reason}</div>
                  </div>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">+{f.points}</span>
                </div>
              ))}
            </div>
            <button onClick={() => setSelectedLeadScore(null)} className="cs-btn-secondary mt-5 w-full">Close</button>
          </div>
        </div>
      )}

      {/* Assign / Bulk Assign Modal */}
      {(assignTarget || bulkAssignOpen) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="cs-card w-full max-w-md rounded-3xl p-6 space-y-4">
            <h3 className="text-lg font-bold">
              {bulkAssignOpen ? `Assign ${selectedIds.length} Selected Leads` : `Assign Lead: ${assignTarget.fullName}`}
            </h3>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Sales Representative *</label>
              {salesReps.length === 0 ? (
                <div className="cs-inset rounded-xl px-3.5 py-2.5 text-xs text-amber-600 dark:text-amber-400">
                  No active Sales Representatives available.
                </div>
              ) : (
                <select value={assignForm.ownerId} onChange={(e) => setAssignForm({ ...assignForm, ownerId: e.target.value })} className="cs-input">
                  <option value="">Select representative...</option>
                  {salesReps.map((rep: any) => (
                    <option key={rep.userId} value={rep.userId}>{rep.fullName} ({rep.email})</option>
                  ))}
                </select>
              )}
            </div>
            {!bulkAssignOpen && (
              <div>
                <label className="block text-xs font-semibold mb-1.5">Follow-up Deadline (Optional)</label>
                <input type="datetime-local" value={assignForm.nextFollowUpAt} onChange={(e) => setAssignForm({ ...assignForm, nextFollowUpAt: e.target.value })} className="cs-input" />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold mb-1.5">Assignment Note (Optional)</label>
              <input value={assignForm.reason} onChange={(e) => setAssignForm({ ...assignForm, reason: e.target.value })} placeholder="Priority inbound inquiry" className="cs-input" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => { setAssignTarget(null); setBulkAssignOpen(false); }} className="cs-btn-secondary">Cancel</button>
              <PearlButton
                disabled={!assignForm.ownerId}
                loading={assignMutation.isPending || bulkAssignMutation.isPending}
                onClick={() => (bulkAssignOpen ? bulkAssignMutation.mutate() : assignMutation.mutate())}
                variant="violet"
              >
                Confirm Assignment
              </PearlButton>
            </div>
          </div>
        </div>
      )}

      {/* Lead Conversion Modal */}
      {convertTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="cs-card w-full max-w-md rounded-3xl p-6 space-y-4">
            <h3 className="text-lg font-bold">Convert Lead to Opportunity</h3>
            <p className="text-xs text-[var(--cs-text-muted)]">
              This will create or link the customer Contact, Company, and Opportunity.
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">Opportunity Title *</label>
              <input value={convertForm.opportunityTitle} onChange={(e) => setConvertForm({ ...convertForm, opportunityTitle: e.target.value })} className="cs-input" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Customer Company *</label>
              <input value={convertForm.companyName} onChange={(e) => setConvertForm({ ...convertForm, companyName: e.target.value })} className="cs-input" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Confirmed / Estimated Amount in INR (leave blank if unknown)</label>
              <input type="number" value={convertForm.expectedValueINR} onChange={(e) => setConvertForm({ ...convertForm, expectedValueINR: e.target.value })} placeholder="Budget Unknown" className="cs-input" />
            </div>
            {salesReps.length > 0 && (
              <div>
                <label className="block text-xs font-semibold mb-1">Opportunity Owner</label>
                <select value={convertForm.ownerId} onChange={(e) => setConvertForm({ ...convertForm, ownerId: e.target.value })} className="cs-input">
                  {salesReps.map((rep: any) => (
                    <option key={rep.userId} value={rep.userId}>{rep.fullName}</option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setConvertTarget(null)} className="cs-btn-secondary">Cancel</button>
              <PearlButton onClick={() => convertMutation.mutate()} loading={convertMutation.isPending} variant="emerald">
                Convert Lead
              </PearlButton>
            </div>
          </div>
        </div>
      )}

      {/* Create Lead Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm overflow-y-auto">
          <div className="cs-card w-full max-w-lg rounded-3xl p-6 space-y-4 my-8">
            <h3 className="text-lg font-bold">Create New Lead</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold mb-1">Full Name *</label>
                <input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Pooja Sharma" className="cs-input" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Customer Company</label>
                <input value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} placeholder="Fresh Mart Pvt Ltd" className="cs-input" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Email</label>
                <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="pooja@company.com" className="cs-input" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Phone Number</label>
                <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91 98765 43210" className="cs-input" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Interested Product / Service</label>
                <input value={form.interestedService} onChange={(e) => setForm({ ...form, interestedService: e.target.value })} placeholder="Website Development" className="cs-input" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Estimated Budget (INR)</label>
                <input type="number" value={form.estimatedBudgetINR} onChange={(e) => setForm({ ...form, estimatedBudgetINR: e.target.value })} placeholder="Leave blank if unknown" className="cs-input" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Lead Source</label>
                <select value={form.sourceName} onChange={(e) => setForm({ ...form, sourceName: e.target.value })} className="cs-input">
                  <option value="Website Enquiry">Website Enquiry</option>
                  <option value="LinkedIn Campaign">LinkedIn Campaign</option>
                  <option value="Partner Referral">Partner Referral</option>
                  <option value="Phone Inquiry">Phone Inquiry</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Customer Designation (Optional)</label>
                <input value={form.jobTitle} onChange={(e) => setForm({ ...form, jobTitle: e.target.value })} placeholder="e.g., Founder, Manager" className="cs-input" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Requirement / Notes</label>
              <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Customer requirement details..." className="cs-input" />
            </div>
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
