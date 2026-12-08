'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { notify } from '@/lib/notify';
import { Mail } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { PearlButton } from '@/components/ui/pearl-button';
import { ThemeToggle } from '@/components/ThemeToggle';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await apiFetch('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
      setSent(true);
      notify.success('If an account exists, a password reset link has been sent.');
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--cs-bg)] p-4">
      <div className="mb-4 flex w-full max-w-md justify-end">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-md cs-card rounded-3xl p-8">
        <h1 className="text-xl font-bold">Reset your password</h1>
        <p className="mt-1 text-xs text-[var(--cs-text-muted)]">Enter your work email to receive a single-use reset link.</p>
        {sent ? (
          <div className="mt-6 cs-inset rounded-2xl p-4 text-sm text-emerald-600 dark:text-emerald-400">
            Reset request processed. Please check your inbox.
          </div>
        ) : (
          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--cs-text-muted)]" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="cs-input !pl-11"
              />
            </div>
            <PearlButton type="submit" fullWidth variant="violet" loading={loading}>
              Send Reset Link
            </PearlButton>
          </form>
        )}
        <div className="mt-6 text-center text-xs text-[var(--cs-text-muted)]">
          <Link href="/login" className="font-semibold text-[var(--cs-accent)] hover:underline">Back to Sign In</Link>
        </div>
      </div>
    </div>
  );
}
