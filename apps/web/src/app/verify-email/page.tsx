'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, XCircle } from 'lucide-react';
import { notify } from '@/lib/notify';
import { apiFetch } from '@/lib/api';
import { NeumorphicLoader } from '@/components/ui/neumorphic-loader';
import { PearlButton } from '@/components/ui/pearl-button';

function VerifyContent() {
  const params = useSearchParams();
  const token = params.get('token') || '';
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(token ? 'loading' : 'error');
  const [message, setMessage] = useState('');
  const [resendEmail, setResendEmail] = useState('');

  useEffect(() => {
    if (!token) {
      setMessage('Verification token is missing.');
      return;
    }
    apiFetch('/auth/verify-email', { method: 'POST', body: JSON.stringify({ token }) })
      .then((res) => {
        setStatus('success');
        setMessage(res.message || 'Your email has been verified and your workspace is active.');
      })
      .catch((err: any) => {
        setStatus('error');
        setMessage(err.message || 'Verification link is invalid or has expired.');
      });
  }, [token]);

  async function handleResend(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch('/auth/resend-verification', { method: 'POST', body: JSON.stringify({ email: resendEmail }) });
      notify.success(res.message);
    } catch (err: any) {
      notify.error(err.message);
    }
  }

  if (status === 'loading') {
    return (
      <div className="py-10 flex justify-center">
        <NeumorphicLoader label="Verifying your email..." />
      </div>
    );
  }

  if (status === 'success') {
    return (
      <div className="text-center space-y-4">
        <CheckCircle2 className="h-12 w-12 text-emerald-500 mx-auto" />
        <h1 className="text-xl font-bold">Workspace Activated</h1>
        <p className="text-sm text-[var(--cs-text-muted)]">{message}</p>
        <Link href="/login" className="block pt-2">
          <PearlButton fullWidth variant="violet">Sign In to Your Workspace</PearlButton>
        </Link>
      </div>
    );
  }

  return (
    <div className="text-center space-y-4">
      <XCircle className="h-12 w-12 text-rose-500 mx-auto" />
      <h1 className="text-xl font-bold">Verification Unsuccessful</h1>
      <p className="text-sm text-[var(--cs-text-muted)]">{message}</p>
      <form onSubmit={handleResend} className="pt-4 space-y-3 text-left">
        <label className="block text-xs font-semibold">Resend Verification Link</label>
        <input type="email" required value={resendEmail} onChange={(e) => setResendEmail(e.target.value)} placeholder="you@company.com" className="cs-input" />
        <PearlButton type="submit" fullWidth variant="indigo">Resend Email</PearlButton>
      </form>
      <Link href="/login" className="cs-btn-secondary w-full">Back to Sign In</Link>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--cs-bg)] p-4">
      <div className="w-full max-w-md cs-card rounded-3xl p-8">
        <Suspense fallback={<NeumorphicLoader label="Loading..." />}>
          <VerifyContent />
        </Suspense>
      </div>
    </div>
  );
}
