'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Plus, Search, Users } from 'lucide-react';
import { notify } from '@/lib/notify';
import { formatStatusLabel, hasPermission, UserRole } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/components/Providers';
import { PearlButton } from '@/components/ui/pearl-button';
import { NeumorphicLoader } from '@/components/ui/neumorphic-loader';
import { EmptyState, ErrorState } from '@/components/ui/state-views';

export default function ContactsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const canWrite = hasPermission(user?.role as UserRole, 'contact:write');

  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['contacts', user?.organizationId, search],
    queryFn: () => apiFetch(`/contacts?search=${encodeURIComponent(search)}`),
  });

  const createMut = useMutation({
    mutationFn: () => apiFetch('/contacts', { method: 'POST', body: JSON.stringify({ fullName, email: email || null, phone: phone || null }) }),
    onSuccess: () => {
      notify.success('Contact created');
      setShowCreate(false);
      setFullName('');
      setEmail('');
      setPhone('');
      qc.invalidateQueries({ queryKey: ['contacts'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (e: any) => notify.error(e.message),
  });

  const contacts = data?.data || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Contacts</h1>
          <p className="text-sm text-[var(--cs-text-muted)]">Manage customer contacts and their company relationships.</p>
        </div>
        {canWrite && (
          <PearlButton onClick={() => setShowCreate(true)} variant="violet"><Plus className="h-4 w-4" /> New Contact</PearlButton>
        )}
      </div>

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--cs-text-muted)]" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search contacts..." className="cs-input !pl-10" />
      </div>

      {isLoading ? (
        <div className="cs-card rounded-2xl py-16 flex justify-center"><NeumorphicLoader label="Loading contacts..." /></div>
      ) : isError ? (
        <ErrorState message="Unable to load contacts." onRetry={refetch} />
      ) : contacts.length === 0 ? (
        <EmptyState icon={Users} title="No contacts found." description="Contacts appear when leads are converted or added." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {contacts.map((c: any) => (
            <div key={c.id} className="cs-card rounded-2xl p-5">
              <div className="font-bold">{c.fullName}</div>
              <div className="text-xs text-[var(--cs-text-muted)] mt-0.5">{c.email || 'No email'} · {c.phone || 'No phone'}</div>
              <div className="mt-3 space-y-1.5">
                {(c.companyLinks || []).map((link: any) => (
                  <div key={link.id} className="cs-inset flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs">
                    <Building2 className="h-3.5 w-3.5 text-[var(--cs-accent)] shrink-0" />
                    <span className="font-semibold">{link.company?.name}</span>
                    <span className="text-[var(--cs-text-muted)]">
                      · {link.jobTitle || formatStatusLabel(link.relationshipType)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="cs-card w-full max-w-md rounded-3xl p-6 space-y-4">
            <h3 className="text-lg font-bold">New Contact</h3>
            <div>
              <label className="block text-xs font-semibold mb-1">Full Name *</label>
              <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Contact Name" className="cs-input" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Email</label>
              <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@company.com" className="cs-input" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Phone</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" className="cs-input" />
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="cs-btn-secondary">Cancel</button>
              <PearlButton onClick={() => createMut.mutate()} disabled={!fullName} loading={createMut.isPending} variant="violet">Save</PearlButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
