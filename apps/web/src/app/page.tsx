'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BarChart3,
  Bot,
  CheckCircle2,
  GitBranch,
  Layers,
  ShieldCheck,
  Sparkles,
  Workflow,
  Zap,
} from 'lucide-react';

const fadeUp = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.45, ease: 'easeOut' },
};

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-obsidian text-slate-100 selection:bg-emerald-500/30">
      {/* Navbar */}
      <header className="sticky top-0 z-40 border-b border-white/5 bg-obsidian/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-500/30">
              <Layers className="h-4 w-4 text-emerald-400" />
            </div>
            <span className="text-lg font-semibold tracking-tight text-white">ClientSphere</span>
          </Link>

          <nav className="hidden md:flex items-center gap-8 text-sm text-slate-400">
            <a href="#features" className="hover:text-white transition-colors">Platform</a>
            <a href="#roles" className="hover:text-white transition-colors">Role Workspaces</a>
            <a href="#ai" className="hover:text-white transition-colors">Grounded AI</a>
            <a href="#security" className="hover:text-white transition-colors">Security</a>
          </nav>

          <div className="flex items-center gap-3">
            <Link href="/login" className="cs-btn-secondary text-xs sm:text-sm">
              Sign in
            </Link>
            <Link href="/login" className="cs-btn-primary text-xs sm:text-sm">
              Launch Workspace
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden pt-20 pb-24">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 -top-40 -z-10 h-[500px] bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.12),transparent_65%)]"
        />
        <div className="mx-auto max-w-7xl px-6">
          <motion.div {...fadeUp} className="mx-auto max-w-3xl text-center">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1 text-xs font-medium text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" />
              Enterprise Revenue Operations &amp; Grounded AI CRM
            </div>
            <h1 className="text-4xl font-semibold tracking-tight text-white sm:text-6xl leading-[1.1]">
              One unified workspace from{' '}
              <span className="bg-gradient-to-r from-emerald-400 via-cyan-300 to-violet-400 bg-clip-text text-transparent">
                first enquiry to customer success
              </span>
            </h1>
            <p className="mt-6 text-base sm:text-lg text-slate-400 leading-relaxed">
              ClientSphere connects multi-channel lead capture, explainable lead scoring, collaborative sales pipelines,
              quotations, workflow automation, and approval-gated AI agents inside a multi-tenant enterprise CRM.
            </p>
            <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
              <Link href="/login" className="cs-btn-primary px-6 py-3 text-sm font-semibold">
                Explore Live Workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a href="#features" className="cs-btn-secondary px-6 py-3 text-sm">
                View Platform Capabilities
              </a>
            </div>
          </motion.div>

          {/* Product Preview Frame */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.12 }}
            className="mt-16 rounded-2xl border border-white/10 bg-[#0b0f17] p-3 shadow-2xl"
          >
            <div className="rounded-xl border border-white/5 bg-charcoal p-6">
              <div className="flex items-center justify-between border-b border-white/5 pb-4">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-500/70" />
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500/70" />
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/70" />
                  <span className="ml-3 text-xs text-slate-500">DemoTech Solutions — Revenue Pipeline</span>
                </div>
                <span className="rounded-md bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-400">
                  Weighted Forecast: ₹3,12,500
                </span>
              </div>

              <div className="mt-6 grid gap-4 sm:grid-cols-4">
                {[
                  { stage: 'Discovery', count: '1 Deal', total: '₹75,000', color: 'border-slate-700' },
                  { stage: 'Proposal', count: '1 Deal', total: '₹1,50,000', color: 'border-cyan-500/40' },
                  { stage: 'Negotiation', count: '1 Deal', total: '₹2,00,000', color: 'border-violet-500/40' },
                  { stage: 'Closed Won', count: '1 Deal', total: '₹60,000', color: 'border-emerald-500/50' },
                ].map((col) => (
                  <div key={col.stage} className={`rounded-xl border ${col.color} bg-[#0b0f17] p-4`}>
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>{col.stage}</span>
                      <span>{col.count}</span>
                    </div>
                    <div className="mt-2 text-lg font-semibold text-white">{col.total}</div>
                    <div className="mt-3 h-1.5 w-full rounded-full bg-white/5 overflow-hidden">
                      <div className="h-full w-2/3 rounded-full bg-emerald-500/70" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="border-t border-white/5 py-20">
        <div className="mx-auto max-w-7xl px-6">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-semibold text-white sm:text-3xl">Built for real B2B revenue teams</h2>
            <p className="mt-3 text-slate-400">
              Every module enforces tenant isolation, transactional integrity, and role-based access control.
            </p>
          </div>
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                icon: Zap,
                title: 'Lead Capture & Explainable Scoring',
                desc: 'Deduplicate CSV imports, normalize phone/email records, and inspect exact scoring factors.',
              },
              {
                icon: GitBranch,
                title: 'Collaborative Sales Pipelines',
                desc: 'Drag-and-drop Kanban stages with optimistic concurrency, win/loss tracking, and multi-rep collaboration.',
              },
              {
                icon: BarChart3,
                title: 'Decimal Sales Intelligence',
                desc: 'Weighted pipeline forecasts, sales velocity, and conversion analytics computed with precision.',
              },
              {
                icon: Workflow,
                title: 'Durable Workflow Automation',
                desc: 'Trigger-condition-action rules with loop prevention, step logs, and automatic onboarding.',
              },
              {
                icon: Bot,
                title: 'Approval-Gated AI Copilot',
                desc: 'Grounded RAG answers and a stateful follow-up agent that never writes without human approval.',
              },
              {
                icon: ShieldCheck,
                title: 'Enterprise Tenant Isolation',
                desc: 'Strict organization scoping, HTTP-only JWT rotation, CSRF protection, and immutable audit trails.',
              },
            ].map((f) => (
              <div key={f.title} className="cs-card rounded-xl p-6 transition-colors hover:border-white/15">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
                  <f.icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-white">{f.title}</h3>
                <p className="mt-2 text-sm text-slate-400 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Role Workspaces */}
      <section id="roles" className="border-t border-white/5 py-20 bg-[#090c14]">
        <div className="mx-auto max-w-7xl px-6">
          <h2 className="text-2xl font-semibold text-white sm:text-3xl">Five purpose-built role workspaces</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              { role: 'CRM Admin', items: ['Staff Invitations', 'Pipeline Config', 'Audit & Jobs', 'AI Governance'] },
              { role: 'Sales Manager', items: ['Team Forecast', 'Lead Assignment', 'Deal Approvals', 'Overdue Alerts'] },
              { role: 'Sales Rep', items: ['Lead Conversion', 'Kanban Deals', 'Quotations', 'AI Follow-ups'] },
              { role: 'Marketing User', items: ['Campaigns', 'CSV Import Wizard', 'Duplicate Merge', 'Consent Tracking'] },
              { role: 'Support User', items: ['Onboarding', 'Support Tickets', 'SLA History', 'Customer Summaries'] },
            ].map((r) => (
              <div key={r.role} className="cs-card rounded-xl p-5">
                <div className="text-sm font-semibold text-emerald-400">{r.role}</div>
                <ul className="mt-3 space-y-2 text-xs text-slate-300">
                  {r.items.map((item) => (
                    <li key={item} className="flex items-center gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500/70 shrink-0" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer id="security" className="border-t border-white/5 py-10 text-center text-xs text-slate-500">
        <div className="mx-auto max-w-7xl px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <span>ClientSphere Enterprise CRM Platform</span>
          <div className="flex items-center gap-6">
            <Link href="/login" className="hover:text-slate-300">Sign In</Link>
            <Link href="/forgot-password" className="hover:text-slate-300">Reset Password</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
