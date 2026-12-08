'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';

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
    },
    onError: (e: any) => toast.error(e.message),
  });

  const companies = data?.data || [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-white">Companies</h1>
          <p className="text-sm text-slate-400">Enterprise accounts, associated contacts, and active deals.</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="cs-btn-primary"><Plus className="h-4 w-4" /> New Company</button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {companies.map((c: any) => (
          <div key={c.id} className="cs-card rounded-xl p-5">
            <div className="font-semibold text-white">{c.name}</div>
            <div className="text-xs text-slate-400 mt-1">{c.industry || 'General'} · {c.location || 'India'}</div>
            <div className="mt-4 flex gap-4 text-xs text-slate-300">
              <span>{c._count?.contactLinks ?? 0} Contacts</span>
              <span>{c._count?.opportunities ?? 0} Opportunities</span>
            </div>
          </div>
        ))}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="cs-card w-full max-w-md rounded-2xl p-6 space-y-4">
            <h3 className="text-lg font-semibold text-white">New Company</h3>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Company Name *" className="cs-input" />
            <input value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder="Industry" className="cs-input" />
            <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Location" className="cs-input" />
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="cs-btn-secondary">Cancel</button>
              <button onClick={() => createMut.mutate()} disabled={!name} className="cs-btn-primary">Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
