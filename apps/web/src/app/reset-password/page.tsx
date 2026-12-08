'use client';

import React, { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { notify } from '@/lib/notify';
import { apiFetch } from '@/lib/api';
import { PearlButton } from '@/components/ui/pearl-button';
import { NeumorphicLoader } from '@/components/ui/neumorphic-loader';

function ResetForm() {
  const params = useSearchParams();
  const router = useRouter();
  const [token, setToken] = useState(params.get('token') || '');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await apiFetch('/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, newPassword }) });
      notify.success('Password updated! Please sign in.');
      router.push('/login');
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-4">
      <div>
        <label className="block text-xs font-semibold mb-1.5">Reset Token</label>
        <input value={token} onChange={(e) => setToken(e.target.value)} placeholder="Paste reset token" className="cs-input" required />
      </div>
      <div>
        <label className="block text-xs font-semibold mb-1.5">New Password</label>
        <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Minimum 8 characters" className="cs-input" minLength={8} required />
      </div>
      <PearlButton type="submit" fullWidth variant="violet" loading={loading}>Update Password</PearlButton>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--cs-bg)] p-4">
      <div className="w-full max-w-md cs-card rounded-3xl p-8">
        <h1 className="text-xl font-bold">Set New Password</h1>
        <Suspense fallback={<NeumorphicLoader label="Loading..." />}>
          <ResetForm />
        </Suspense>
      </div>
    </div>
  );
}
