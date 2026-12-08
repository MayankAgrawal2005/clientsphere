'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { Layers, Loader2, Lock, Mail } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/components/Providers';

const DEMO_ACCOUNTS = [
  { label: 'CRM Admin (Admin)', email: 'admin@demo.clientsphere.test' },
  { label: 'Sales Manager (Rahul)', email: 'manager@demo.clientsphere.test' },
  { label: 'Sales Rep (Amit)', email: 'sales@demo.clientsphere.test' },
  { label: 'Sales Rep (Neha)', email: 'sales2@demo.clientsphere.test' },
  { label: 'Marketing (Priya)', email: 'marketing@demo.clientsphere.test' },
  { label: 'Support (Riya)', email: 'support@demo.clientsphere.test' },
];

export default function LoginPage() {
  const router = useRouter();
  const { refetch } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      await refetch();
      toast.success('Signed in to ClientSphere');
      router.push('/dashboard');
    } catch (err: any) {
      toast.error(err.message || 'Sign in failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-obsidian px-4 py-12">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="w-full max-w-md cs-card rounded-2xl p-8"
      >
        <div className="flex items-center gap-2.5 mb-6">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-500/30">
            <Layers className="h-5 w-5 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-white">Sign in to ClientSphere</h1>
            <p className="text-xs text-slate-400">Enterprise CRM Workspace</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Work Email</label>
            <div className="relative">
              <Mail className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="cs-input pl-9"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-300">Password</label>
              <Link href="/forgot-password" className="text-xs text-emerald-400 hover:underline">
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="cs-input pl-9"
              />
            </div>
          </div>

          <button type="submit" disabled={loading} className="cs-btn-primary w-full py-2.5">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Sign In'}
          </button>
        </form>

        <div className="mt-6 border-t border-white/10 pt-5">
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 mb-2.5">
            Synthetic Demo Accounts (Password: 12345678)
          </p>
          <div className="grid grid-cols-2 gap-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => {
                  setEmail(acc.email);
                  setPassword('12345678');
                }}
                className="rounded-lg border border-white/5 bg-white/[0.03] px-2.5 py-1.5 text-left text-[11px] text-slate-300 hover:border-emerald-500/40 hover:bg-emerald-500/10 transition-colors"
              >
                {acc.label}
              </button>
            ))}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
