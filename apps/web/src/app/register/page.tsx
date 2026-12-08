'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowLeft, Building2, CheckCircle2, Eye, EyeOff, Layers, Lock, Mail, Phone, User } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { PearlButton } from '@/components/ui/pearl-button';
import { NeumorphicLoader } from '@/components/ui/neumorphic-loader';
import { ThemeToggle } from '@/components/ThemeToggle';

function passwordStrength(pw: string) {
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  return score;
}

export default function RegisterPage() {
  const [organizationName, setOrganizationName] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [registered, setRegistered] = useState<{ orgName: string; email: string; verificationToken?: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const strength = passwordStrength(password);
  const strengthLabel = ['Too short', 'Weak', 'Fair', 'Good', 'Strong'][strength];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    if (!acceptTerms) {
      setErrorMsg('Please accept the terms and privacy policy.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ organizationName, fullName, email, phone: phone || null, password, acceptTerms }),
      });
      setRegistered({
        orgName: res.organizationName,
        email,
        verificationToken: res.verificationToken,
      });
      toast.success('Organization registered! Please verify your email.');
    } catch (err: any) {
      setErrorMsg(err.message || 'Unable to register organization.');
      toast.error(err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--cs-bg)] text-[var(--cs-text)] flex flex-col justify-between p-4 sm:p-8">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]">
          <ArrowLeft className="h-4 w-4" /> Return to homepage
        </Link>
        <ThemeToggle />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="mx-auto my-8 w-full max-w-lg cs-card rounded-3xl p-8"
      >
        <div className="flex items-center gap-3 mb-6">
          <div className="cs-card-sm flex h-11 w-11 items-center justify-center rounded-2xl text-[var(--cs-accent)]">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold">Register your organization</h1>
            <p className="text-xs text-[var(--cs-text-muted)]">Create an independent ClientSphere CRM workspace</p>
          </div>
        </div>

        {loading ? (
          <div className="py-12 flex justify-center">
            <NeumorphicLoader label="Creating your workspace..." />
          </div>
        ) : registered ? (
          <div className="space-y-4">
            <div className="cs-inset rounded-2xl p-5 text-center space-y-2">
              <CheckCircle2 className="h-10 w-10 text-emerald-500 mx-auto" />
              <h2 className="text-base font-bold">{registered.orgName} is created!</h2>
              <p className="text-xs text-[var(--cs-text-muted)]">
                We have sent a verification link to <strong>{registered.email}</strong>. Please verify your email before signing in.
              </p>
            </div>
            {registered.verificationToken && (
              <Link href={`/verify-email?token=${registered.verificationToken}`} className="block">
                <PearlButton fullWidth variant="emerald">Verify Email Now</PearlButton>
              </Link>
            )}
            <Link href="/login" className="cs-btn-secondary w-full">Go to Sign In</Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {errorMsg && (
              <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-600 dark:text-rose-400">
                {errorMsg}
              </div>
            )}

            <div>
              <label htmlFor="reg-org" className="block text-xs font-semibold mb-1.5">Organization Name *</label>
              <div className="relative">
                <Building2 className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--cs-text-muted)]" />
                <input id="reg-org" required value={organizationName} onChange={(e) => setOrganizationName(e.target.value)} placeholder="Acme Enterprise Pvt Ltd" className="cs-input !pl-11" />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="reg-name" className="block text-xs font-semibold mb-1.5">Full Name *</label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--cs-text-muted)]" />
                  <input id="reg-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your full name" className="cs-input !pl-11" />
                </div>
              </div>
              <div>
                <label htmlFor="reg-phone" className="block text-xs font-semibold mb-1.5">Phone (Optional)</label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--cs-text-muted)]" />
                  <input id="reg-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" className="cs-input !pl-11" />
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="reg-email" className="block text-xs font-semibold mb-1.5">Work Email *</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--cs-text-muted)]" />
                <input id="reg-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" className="cs-input !pl-11" />
              </div>
            </div>

            <div>
              <label htmlFor="reg-pw" className="block text-xs font-semibold mb-1.5">Password *</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--cs-text-muted)]" />
                <input
                  id="reg-pw"
                  type={showPw ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="cs-input !pl-11 !pr-11"
                />
                <button type="button" onClick={() => setShowPw((s) => !s)} aria-label="Toggle password" className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[var(--cs-text-muted)]">
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {password && (
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-[var(--cs-text-muted)]">
                  <div className="flex gap-1 flex-1 mr-3">
                    {[1, 2, 3, 4].map((i) => (
                      <div key={i} className={`h-1.5 flex-1 rounded-full ${strength >= i ? 'bg-emerald-500' : 'bg-[var(--cs-divider)]'}`} />
                    ))}
                  </div>
                  <span>{strengthLabel}</span>
                </div>
              )}
            </div>

            <div>
              <label htmlFor="reg-confirm" className="block text-xs font-semibold mb-1.5">Confirm Password *</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--cs-text-muted)]" />
                <input id="reg-confirm" type={showPw ? 'text' : 'password'} required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Repeat password" className="cs-input !pl-11" />
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[var(--cs-text-muted)] cursor-pointer">
              <input type="checkbox" checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#6D5DF6]" />
              <span>I agree to the ClientSphere Educational Terms of Use and Privacy Policy.</span>
            </label>

            <PearlButton type="submit" fullWidth variant="violet" loading={loading}>
              Create Organization Workspace
            </PearlButton>
          </form>
        )}

        <div className="mt-6 border-t border-[var(--cs-divider)] pt-4 text-center text-xs text-[var(--cs-text-muted)]">
          Already have an account? <Link href="/login" className="font-semibold text-[var(--cs-accent)] hover:underline">Sign In</Link>
        </div>
      </motion.div>

      <div className="text-center text-xs text-[var(--cs-text-muted)]">ClientSphere Enterprise CRM</div>
    </div>
  );
}
