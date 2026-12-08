'use client';

import React, { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { PearlButton } from '@/components/ui/pearl-button';
import { NeumorphicLoader } from '@/components/ui/neumorphic-loader';

function ActivateForm() {
  const params = useSearchParams();
  const router = useRouter();
  const [token, setToken] = useState(params.get('token') || '');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await apiFetch('/auth/activate-invitation', {
        method: 'POST',
        body: JSON.stringify({ token, password, ...(fullName.trim() ? { fullName: fullName.trim() } : {}) }),
      });
      toast.success('Account activated! You can now sign in.');
      router.push('/login');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-4">
      <div>
        <label className="block text-xs font-semibold mb-1.5">Invitation Token</label>
        <input value={token} onChange={(e) => setToken(e.target.value)} placeholder="Invitation token" className="cs-input" required />
      </div>
      <div>
        <label className="block text-xs font-semibold mb-1.5">Full Name (leave blank to keep invited name)</label>
        <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your full name" className="cs-input" />
      </div>
      <div>
        <label className="block text-xs font-semibold mb-1.5">Password</label>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Set password (min 8 chars)" className="cs-input" minLength={8} required />
      </div>
      <PearlButton type="submit" fullWidth variant="emerald" loading={loading}>Activate Account</PearlButton>
    </form>
  );
}

export default function ActivateInvitePage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--cs-bg)] p-4">
      <div className="w-full max-w-md cs-card rounded-3xl p-8">
        <h1 className="text-xl font-bold">Activate Team Account</h1>
        <p className="mt-1 text-xs text-[var(--cs-text-muted)]">Complete your ClientSphere onboarding by setting your password.</p>
        <Suspense fallback={<NeumorphicLoader label="Loading..." />}>
          <ActivateForm />
        </Suspense>
      </div>
    </div>
  );
}
