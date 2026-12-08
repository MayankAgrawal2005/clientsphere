'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { PearlButton } from '@/components/ui/pearl-button';

export default function CompaniesPage() {
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [industry, setIndustry] = useState('');
  const [location, setLocation] = useState('');

  const { data } = useQuery({ queryKey: ['companies'], queryFn: () => apiFetch('/companies') });
  const createMut = useMutation({
    mutationFn: () => apiFetch('/companies', { method: 'POST', body: JSON.stringify({ name, industry, location }) }),
    onSuccess: () => {
      toast.success('Company created');
      setShowCreate(false);
      setName('');
      setIndustry('');
      setLocation('');
      qc.invalidateQueries({ queryKey: ['companies'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const companies = data?.data || [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Companies</h1>
          <p className="text-sm text-[var(--cs-text-muted)]">Customer accounts, associated contacts, and active deals.</p>
        </div>
        <PearlButton onClick={() => setShowCreate(true)} variant="violet"><Plus className="h-4 w-4" /> New Company</PearlButton>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {companies.map((c: any) => (
          <div key={c.id} className="cs-card rounded-2xl p-5">
            <div className="font-bold">{c.name}</div>
            <div className="text-xs text-[var(--cs-text-muted)] mt-1">{c.industry || 'General'} · {c.location || 'India'}</div>
            <div className="mt-4 flex gap-3 text-xs font-medium">
              <span className="cs-inset rounded-full px-2.5 py-0.5">{c._count?.contactLinks ?? 0} Contacts</span>
              <span className="cs-inset rounded-full px-2.5 py-0.5">{c._count?.opportunities ?? 0} Opportunities</span>
            </div>
          </div>
        ))}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="cs-card w-full max-w-md rounded-3xl p-6 space-y-4">
            <h3 className="text-lg font-bold">New Company</h3>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Company Name *" className="cs-input" />
            <input value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder="Industry" className="cs-input" />
            <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Location" className="cs-input" />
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
