'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
      setSent(true);
      toast.success('If the account exists, a reset link has been queued.');
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-obsidian px-4">
      <div className="w-full max-w-md cs-card rounded-2xl p-8">
        <h1 className="text-xl font-semibold text-white">Reset your password</h1>
        <p className="mt-1 text-xs text-slate-400">Enter your email to receive a single-use reset link.</p>
        {sent ? (
          <div className="mt-6 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-300">
            Reset request processed. Check your inbox (or local preview logs).
          </div>
        ) : (
          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="cs-input"
            />
            <button type="submit" className="cs-btn-primary w-full">Send Reset Link</button>
          </form>
        )}
        <div className="mt-6 text-center text-xs text-slate-400">
          <Link href="/login" className="text-emerald-400 hover:underline">Back to Sign In</Link>
        </div>
      </div>
    </div>
  );
}
