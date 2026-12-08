'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { ArrowLeft, Eye, EyeOff, Layers, Lock, Mail } from 'lucide-react';
import { notify } from '@/lib/notify';
import { useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';
import { PearlButton } from '@/components/ui/pearl-button';
import { NeumorphicLoader } from '@/components/ui/neumorphic-loader';
import { ThemeToggle } from '@/components/ThemeToggle';

export default function LoginPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [invalidField, setInvalidField] = useState<'email' | 'password' | 'both' | null>(null);

  useEffect(() => {
    setHydrated(true);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setInvalidField(null);
    const trimmedEmail = email.trim();
    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail);
    if (!emailValid) {
      setInvalidField('email');
      notify.error('Please enter a valid work email address.');
      return;
    }
    if (password.length < 6) {
      setInvalidField('password');
      notify.error('Please enter your password (at least 6 characters).');
      return;
    }
    setLoading(true);
    try {
      const loginRes = await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: trimmedEmail, password, rememberMe }),
      });
      await qc.cancelQueries();
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
      const me = await apiFetch('/auth/me');
      if (
        !me?.user ||
        me.user.id !== loginRes?.user?.id ||
        me.user.role !== loginRes?.user?.role ||
        me.user.organizationId !== loginRes?.user?.organizationId
      ) {
        qc.setQueryData(['auth', 'me'], null);
        throw new Error('Session verification mismatch. Please try signing in again.');
      }
      qc.setQueryData(['auth', 'me'], { user: me.user, organizations: me.organizations || [] });
      notify.success(`Welcome back, ${me.user?.fullName?.split(' ')[0] || 'there'}`);
      if (me.user?.isSuperAdmin || me.user?.role === 'SUPER_ADMIN') {
        router.replace('/super-admin/dashboard');
      } else {
        router.replace('/dashboard');
      }
    } catch (err: any) {
      setInvalidField('both');
      notify.error(err.message || 'Incorrect email or password. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--cs-bg)] text-[var(--cs-text)] flex flex-col justify-between p-4 sm:p-8">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]">
          <ArrowLeft className="h-4 w-4" />
          Return to homepage
        </Link>
        <ThemeToggle />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="mx-auto my-8 w-full max-w-md cs-card rounded-3xl p-8"
      >
        <div className="flex items-center gap-3 mb-6">
          <div className="cs-card-sm flex h-11 w-11 items-center justify-center rounded-2xl text-[var(--cs-accent)]">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold">Welcome back</h1>
            <p className="text-xs text-[var(--cs-text-muted)]">Sign in to your ClientSphere workspace</p>
          </div>
        </div>

        {loading ? (
          <div className="py-12 flex justify-center">
            <NeumorphicLoader label="Signing in..." />
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold mb-1.5">
                Work Email
              </label>
              <div className="relative">
                <Mail
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--cs-text-muted)]"
                />
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  aria-invalid={invalidField === 'email' || invalidField === 'both'}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (invalidField) setInvalidField(null);
                  }}
                  placeholder="name@company.com"
                  className={`cs-input !pl-11 !pr-4 ${
                    invalidField === 'email' || invalidField === 'both' ? 'ring-1 ring-rose-500/70' : ''
                  }`}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="login-password" className="text-xs font-semibold">
                  Password
                </label>
                <Link href="/forgot-password" className="text-xs font-medium text-[var(--cs-accent)] hover:underline">
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--cs-text-muted)]"
                />
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  aria-invalid={invalidField === 'password' || invalidField === 'both'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (invalidField) setInvalidField(null);
                  }}
                  placeholder="Enter your password"
                  className={`cs-input !pl-11 !pr-11 ${
                    invalidField === 'password' || invalidField === 'both' ? 'ring-1 ring-rose-500/70' : ''
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-[var(--cs-text-muted)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded border-slate-400 accent-[#6D5DF6]"
              />
              Keep me signed in on this device
            </label>

            <PearlButton type="submit" fullWidth size="md" variant="violet" loading={loading} disabled={!hydrated}>
              Sign In
            </PearlButton>
          </form>
        )}

        <div className="mt-6 border-t border-[var(--cs-divider)] pt-5 text-center text-xs text-[var(--cs-text-muted)]">
          New to ClientSphere?{' '}
          <Link href="/register" className="font-semibold text-[var(--cs-accent)] hover:underline">
            Register your organization
          </Link>
        </div>
      </motion.div>

      <div className="text-center text-xs text-[var(--cs-text-muted)]">
        ClientSphere Enterprise CRM
      </div>
    </div>
  );
}
