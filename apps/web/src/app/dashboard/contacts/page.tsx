'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';

export default function ContactsPage() {
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

  const { data } = useQuery({ queryKey: ['contacts'], queryFn: () => apiFetch('/contacts') });
  const createMut = useMutation({
    mutationFn: () => apiFetch('/contacts', { method: 'POST', body: JSON.stringify({ fullName, email: email || null, phone: phone || null }) }),
    onSuccess: () => {
      toast.success('Contact created');
      setShowCreate(false);
      setFullName('');
      setEmail('');
      setPhone('');
      qc.invalidateQueries({ queryKey: ['contacts'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const contacts = data?.data || [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-white">Contacts</h1>
          <p className="text-sm text-slate-400">Contacts support many-to-many company associations.</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="cs-btn-primary"><Plus className="h-4 w-4" /> New Contact</button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {contacts.map((c: any) => (
          <div key={c.id} className="cs-card rounded-xl p-5">
            <div className="font-semibold text-white">{c.fullName}</div>
            <div className="text-xs text-slate-400 mt-0.5">{c.email || '—'} · {c.phone || '—'}</div>
            <div className="mt-3 space-y-1.5">
              {(c.companyLinks || []).map((link: any) => (
                <div key={link.id} className="flex items-center gap-2 rounded-lg bg-white/5 px-2.5 py-1.5 text-xs">
                  <Building2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                  <span className="text-slate-200 font-medium">{link.company?.name}</span>
                  <span className="text-slate-500">· {link.jobTitle || link.relationshipType}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="cs-card w-full max-w-md rounded-2xl p-6 space-y-4">
            <h3 className="text-lg font-semibold text-white">New Contact</h3>
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full Name *" className="cs-input" />
            <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="cs-input" />
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" className="cs-input" />
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="cs-btn-secondary">Cancel</button>
              <button onClick={() => createMut.mutate()} disabled={!fullName} className="cs-btn-primary">Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
