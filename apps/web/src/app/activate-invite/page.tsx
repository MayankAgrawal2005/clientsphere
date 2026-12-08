'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Eye, EyeOff, CheckCircle2, XCircle } from 'lucide-react';
import { notify } from '@/lib/notify';
import { ROLE_LABELS, UserRole } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';
import { PearlButton } from '@/components/ui/pearl-button';
import { NeumorphicLoader } from '@/components/ui/neumorphic-loader';

function ActivateForm() {
  const params = useSearchParams();
  const router = useRouter();
  const token = params.get('token') || '';
  const [preview, setPreview] = useState<any>(null);
  const [previewError, setPreviewError] = useState('');
  const [checking, setChecking] = useState(true);
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token) {
      setPreviewError('Invitation link is missing or invalid.');
      setChecking(false);
      return;
    }
    apiFetch(`/auth/invitation-preview?token=${encodeURIComponent(token)}`)
      .then((res) => {
        setPreview(res);
        setFullName(res.fullName || '');
      })
      .catch((err: any) => {
        setPreviewError(err.message || 'This invitation link is invalid or has expired.');
      })
      .finally(() => setChecking(false));
  }, [token]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirmPassword) {
      notify.error('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await apiFetch('/auth/activate-invitation', {
        method: 'POST',
        body: JSON.stringify({ token, password, fullName: fullName.trim() }),
      });
      notify.success('Account activated! Please sign in.');
      router.push('/login');
    } catch (err: any) {
      notify.error(err.message || 'Unable to activate account.');
    } finally {
      setLoading(false);
    }
  }

  if (checking) {
    return (
      <div className="py-10 flex justify-center">
        <NeumorphicLoader label="Validating invitation..." />
      </div>
    );
  }

  if (previewError) {
    return (
      <div className="text-center space-y-4">
        <XCircle className="h-11 w-11 text-rose-500 mx-auto" />
        <h2 className="text-lg font-bold">Invitation Unavailable</h2>
        <p className="text-xs text-[var(--cs-text-muted)]">{previewError}</p>
        <Link href="/login" className="cs-btn-secondary w-full">Go to Sign In</Link>
      </div>
    );
  }

  if (preview?.status === 'ACCEPTED') {
    return (
      <div className="text-center space-y-4">
        <CheckCircle2 className="h-11 w-11 text-emerald-500 mx-auto" />
        <h2 className="text-lg font-bold">Account Already Activated</h2>
        <p className="text-xs text-[var(--cs-text-muted)]">
          Your account for <strong>{preview.organizationName}</strong> is already active.
        </p>
        <Link href="/login" className="block">
          <PearlButton fullWidth variant="violet">Sign In</PearlButton>
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="mt-5 space-y-4">
      <div className="cs-inset rounded-2xl p-4 text-xs space-y-1.5">
        <div className="flex justify-between">
          <span className="text-[var(--cs-text-muted)]">Organization</span>
          <span className="font-bold">{preview?.organizationName}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[var(--cs-text-muted)]">Work Email</span>
          <span className="font-semibold">{preview?.email}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[var(--cs-text-muted)]">Assigned Role</span>
          <span className="font-semibold text-[var(--cs-accent)]">
            {ROLE_LABELS[preview?.role as UserRole] || preview?.role}
          </span>
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1.5">Full Name</label>
        <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="cs-input" required />
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1.5">Password (min 8 characters)</label>
        <div className="relative">
          <input
            type={showPw ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Create a strong password"
            className="cs-input !pr-11"
            minLength={8}
            required
          />
          <button type="button" onClick={() => setShowPw((s) => !s)} aria-label="Toggle password" className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--cs-text-muted)]">
            {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1.5">Confirm Password</label>
        <input
          type={showPw ? 'text' : 'password'}
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="Confirm password"
          className="cs-input"
          minLength={8}
          required
        />
      </div>

      <PearlButton type="submit" fullWidth variant="emerald" loading={loading}>
        Activate Account
      </PearlButton>
    </form>
  );
}

export default function ActivateInvitePage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--cs-bg)] p-4">
      <div className="w-full max-w-md cs-card rounded-3xl p-8">
        <h1 className="text-xl font-bold">Activate Team Account</h1>
        <p className="mt-1 text-xs text-[var(--cs-text-muted)]">Set your password to join your ClientSphere workspace.</p>
        <Suspense fallback={<NeumorphicLoader label="Loading..." />}>
          <ActivateForm />
        </Suspense>
      </div>
    </div>
  );
}
