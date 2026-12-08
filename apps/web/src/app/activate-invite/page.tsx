'use client';

import React, { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';

function ActivateForm() {
  const params = useSearchParams();
  const router = useRouter();
  const [token, setToken] = useState(params.get('token') || '');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/auth/activate-invitation', {
        method: 'POST',
        body: JSON.stringify({ token, password, ...(fullName ? { fullName } : {}) }),
      });
      toast.success('Account activated! You can now sign in.');
      router.push('/login');
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-4">
      <input value={token} onChange={(e) => setToken(e.target.value)} placeholder="Invitation token" className="cs-input" required />
      <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full name (optional)" className="cs-input" />
      <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Set password (min 8 chars)" className="cs-input" minLength={8} required />
      <button type="submit" className="cs-btn-primary w-full">Activate Account</button>
    </form>
  );
}

export default function ActivateInvitePage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-obsidian px-4">
      <div className="w-full max-w-md cs-card rounded-2xl p-8">
        <h1 className="text-xl font-semibold text-white">Activate Staff Account</h1>
        <p className="mt-1 text-xs text-slate-400">Complete your ClientSphere onboarding by setting your password.</p>
        <Suspense fallback={<div className="mt-4 text-xs text-slate-400">Loading...</div>}>
          <ActivateForm />
        </Suspense>
      </div>
    </div>
  );
}
