'use client';

import React, { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';

function ResetForm() {
  const params = useSearchParams();
  const router = useRouter();
  const [token, setToken] = useState(params.get('token') || '');
  const [newPassword, setNewPassword] = useState('');

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, newPassword }) });
      toast.success('Password updated! Please sign in.');
      router.push('/login');
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-4">
      <input value={token} onChange={(e) => setToken(e.target.value)} placeholder="Reset token" className="cs-input" required />
      <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New password (min 8 chars)" className="cs-input" minLength={8} required />
      <button type="submit" className="cs-btn-primary w-full">Update Password</button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-obsidian px-4">
      <div className="w-full max-w-md cs-card rounded-2xl p-8">
        <h1 className="text-xl font-semibold text-white">Set New Password</h1>
        <Suspense fallback={<div className="mt-4 text-xs text-slate-400">Loading...</div>}>
          <ResetForm />
        </Suspense>
      </div>
    </div>
  );
}
