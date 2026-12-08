'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Plus, Search } from 'lucide-react';
import { notify } from '@/lib/notify';
import { formatINRFromPaise, hasPermission, UserRole } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/components/Providers';
import { PearlButton } from '@/components/ui/pearl-button';
import { NeumorphicLoader } from '@/components/ui/neumorphic-loader';
import { EmptyState, ErrorState } from '@/components/ui/state-views';

export default function CompaniesPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const canWrite = hasPermission(user?.role as UserRole, 'company:write');

  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [selectedCompany, setSelectedCompany] = useState<any>(null);
  const [name, setName] = useState('');
  const [industry, setIndustry] = useState('');
  const [location, setLocation] = useState('');
  const [website, setWebsite] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['companies', user?.organizationId, search],
    queryFn: () => apiFetch(`/companies?search=${encodeURIComponent(search)}`),
  });

  const createMut = useMutation({
    mutationFn: () => apiFetch('/companies', { method: 'POST', body: JSON.stringify({ name, industry: industry || null, location: location || null, website: website || null }) }),
    onSuccess: () => {
      notify.success('Company created');
      setShowCreate(false);
      setName('');
      setIndustry('');
      setLocation('');
      setWebsite('');
      qc.invalidateQueries({ queryKey: ['companies'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (e: any) => notify.error(e.message),
  });

  const companies = data?.data || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Companies</h1>
          <p className="text-sm text-[var(--cs-text-muted)]">Customer accounts, associated contacts, and active deals.</p>
        </div>
        {canWrite && (
          <PearlButton onClick={() => setShowCreate(true)} variant="violet"><Plus className="h-4 w-4" /> New Company</PearlButton>
        )}
      </div>

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--cs-text-muted)]" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search companies..." className="cs-input !pl-10" />
      </div>

      {isLoading ? (
        <div className="cs-card rounded-2xl py-16 flex justify-center"><NeumorphicLoader label="Loading companies..." /></div>
      ) : isError ? (
        <ErrorState message="Unable to load customer companies." onRetry={refetch} />
      ) : companies.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No companies yet."
          description="Customer companies will appear when leads are converted or added."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {companies.map((c: any) => {
            const contactCount = c._count?.contactLinks ?? 0;
            const oppCount = c._count?.opportunities ?? 0;
            return (
              <div
                key={c.id}
                onClick={() => setSelectedCompany(c)}
                className="cs-card rounded-2xl p-5 cursor-pointer hover:border-[var(--cs-accent)]/40"
              >
                <div className="font-bold">{c.name}</div>
                <div className="text-xs text-[var(--cs-text-muted)] mt-1">
                  {c.industry || 'Industry not specified'} · {c.location || 'Location not specified'}
                </div>
                <div className="mt-4 flex gap-3 text-xs font-medium">
                  <span className="cs-inset rounded-full px-2.5 py-0.5">
                    {contactCount} {contactCount === 1 ? 'Contact' : 'Contacts'}
                  </span>
                  <span className="cs-inset rounded-full px-2.5 py-0.5">
                    {oppCount} {oppCount === 1 ? 'Opportunity' : 'Opportunities'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selectedCompany && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="cs-card w-full max-w-md rounded-3xl p-6 space-y-4">
            <h3 className="text-lg font-bold">{selectedCompany.name}</h3>
            <div className="text-xs text-[var(--cs-text-muted)] space-y-1">
              <div>Industry: {selectedCompany.industry || 'Not specified'}</div>
              <div>Location: {selectedCompany.location || 'Not specified'}</div>
              {selectedCompany.website && <div>Website: {selectedCompany.website}</div>}
            </div>
            <div className="space-y-2">
              <div className="text-xs font-bold">Related Opportunities</div>
              {(selectedCompany.opportunities || []).length === 0 ? (
                <p className="text-xs text-[var(--cs-text-muted)]">No opportunities linked yet.</p>
              ) : (
                selectedCompany.opportunities.map((o: any) => (
                  <div key={o.id} className="cs-inset rounded-xl px-3 py-2 text-xs flex justify-between">
                    <span className="font-semibold">{o.title}</span>
                    <span>{o.expectedValuePaise !== null ? formatINRFromPaise(o.expectedValuePaise) : 'Budget Unknown'}</span>
                  </div>
                ))
              )}
            </div>
            <button onClick={() => setSelectedCompany(null)} className="cs-btn-secondary w-full">Close</button>
          </div>
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="cs-card w-full max-w-md rounded-3xl p-6 space-y-4">
            <h3 className="text-lg font-bold">New Company</h3>
            <div>
              <label className="block text-xs font-semibold mb-1">Company Name *</label>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme Pvt Ltd" className="cs-input" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Industry</label>
              <input value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder="Retail / SaaS / Services" className="cs-input" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Location</label>
              <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Bengaluru, India" className="cs-input" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Website</label>
              <input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://example.com" className="cs-input" />
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="cs-btn-secondary">Cancel</button>
              <PearlButton onClick={() => createMut.mutate()} disabled={!name} loading={createMut.isPending} variant="violet">Save</PearlButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
