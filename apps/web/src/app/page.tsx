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
  Lock,
  ShieldCheck,
  Sparkles,
  Users,
  Workflow,
  Zap,
} from 'lucide-react';
import { PearlButton } from '@/components/ui/pearl-button';
import { ThemeToggle } from '@/components/ThemeToggle';

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[var(--cs-bg)] text-[var(--cs-text)]">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-[var(--cs-divider)] bg-[var(--cs-bg)]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="cs-card-sm flex h-9 w-9 items-center justify-center rounded-xl text-[var(--cs-accent)]">
              <Layers className="h-4 w-4" />
            </div>
            <span className="text-lg font-bold tracking-tight">ClientSphere</span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[var(--cs-text-muted)]">
            <a href="#home" className="hover:text-[var(--cs-text)] transition-colors">Home</a>
            <a href="#features" className="hover:text-[var(--cs-text)] transition-colors">Features</a>
            <a href="#how-it-works" className="hover:text-[var(--cs-text)] transition-colors">How It Works</a>
            <a href="#about" className="hover:text-[var(--cs-text)] transition-colors">About</a>
          </nav>

          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link href="/login" className="cs-btn-secondary text-xs sm:text-sm">
              Sign In
            </Link>
            <Link href="/register">
              <PearlButton size="sm" variant="violet">Register Organization</PearlButton>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section id="home" className="pt-16 pb-20">
        <div className="mx-auto max-w-7xl px-6">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="mx-auto max-w-3xl text-center"
          >
            <div className="cs-card-sm mb-6 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold text-[var(--cs-accent)]">
              <Sparkles className="h-3.5 w-3.5" />
              Enterprise CRM &amp; Intelligent Revenue Workspace
            </div>
            <h1 className="text-4xl font-bold tracking-tight sm:text-6xl leading-[1.1]">
              Stronger relationships.{' '}
              <span className="text-[var(--cs-accent)]">Smarter sales.</span>
            </h1>
            <p className="mt-5 text-base sm:text-lg text-[var(--cs-text-muted)] leading-relaxed">
              Manage leads, close opportunities, automate workflows and build lasting customer relationships — all in one intelligent workspace.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <Link href="/register">
                <PearlButton size="lg" variant="violet">
                  Register Organization
                </PearlButton>
              </Link>
              <Link href="/login" className="cs-btn-secondary px-6 py-3.5 text-sm font-semibold rounded-full">
                Sign In <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </motion.div>

          {/* Neumorphic CRM Workspace Preview */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="mt-14 cs-card rounded-3xl p-6 sm:p-8"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--cs-divider)] pb-4">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-[var(--cs-text-muted)]">
                  Revenue Pipeline Overview
                </div>
                <div className="mt-0.5 text-lg font-bold">Unified Sales &amp; Customer Lifecycle</div>
              </div>
              <span className="cs-inset rounded-full px-4 py-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                Real-Time Stage Tracking
              </span>
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { stage: 'Discovery', desc: 'Initial qualification & needs review', tone: 'text-indigo-600 dark:text-indigo-400' },
                { stage: 'Proposal', desc: 'Custom quotations & scope alignment', tone: 'text-violet-600 dark:text-violet-400' },
                { stage: 'Negotiation', desc: 'Team collaboration & terms', tone: 'text-amber-600 dark:text-amber-400' },
                { stage: 'Closed Won', desc: 'Automatic customer onboarding handoff', tone: 'text-emerald-600 dark:text-emerald-400' },
              ].map((item) => (
                <div key={item.stage} className="cs-card-sm rounded-2xl p-4">
                  <div className={`text-sm font-bold ${item.tone}`}>{item.stage}</div>
                  <p className="mt-1.5 text-xs text-[var(--cs-text-muted)]">{item.desc}</p>
                  <div className="mt-3 cs-inset h-2 w-full rounded-full overflow-hidden">
                    <div className="h-full w-3/4 rounded-full bg-[var(--cs-accent)] opacity-80" />
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="border-t border-[var(--cs-divider)] py-20">
        <div className="mx-auto max-w-7xl px-6">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold sm:text-3xl">Everything your revenue team needs</h2>
            <p className="mt-2.5 text-sm sm:text-base text-[var(--cs-text-muted)]">
              Designed for marketing, sales, customer support, and leadership teams working in sync.
            </p>
          </div>
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: GitBranch, title: 'Sales Pipeline Management', desc: 'Visual Kanban stages with drag-and-drop progression, probability weighting, and win/loss tracking.' },
              { icon: Zap, title: 'Intelligent Lead Scoring', desc: 'Transparent lead qualification scores and automated duplicate prevention across imports.' },
              { icon: Workflow, title: 'Workflow Automation', desc: 'Trigger-condition-action rules that assign leads, schedule tasks, and launch onboarding.' },
              { icon: Bot, title: 'AI-Powered Assistance', desc: 'Contextual Copilot summaries and approval-gated follow-up recommendations.' },
              { icon: Users, title: 'Team Collaboration', desc: 'Multi-representative opportunity sharing, unified activity timelines, and role workspaces.' },
              { icon: BarChart3, title: 'Revenue Forecasting', desc: 'Live weighted forecasts, win-rate tracking, and team performance insights.' },
              { icon: CheckCircle2, title: 'Customer Support', desc: 'Post-sale onboarding checklists and structured support ticket resolution.' },
              { icon: ShieldCheck, title: 'Data Security', desc: 'Strict organization isolation, role-based access control, and full audit trails.' },
            ].map((f) => (
              <div key={f.title} className="cs-card rounded-2xl p-6">
                <div className="cs-card-sm flex h-10 w-10 items-center justify-center rounded-xl text-[var(--cs-accent)]">
                  <f.icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-bold">{f.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-[var(--cs-text-muted)]">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="border-t border-[var(--cs-divider)] py-20 bg-[var(--cs-bg-secondary)]">
        <div className="mx-auto max-w-7xl px-6">
          <h2 className="text-2xl font-bold sm:text-3xl text-center">How ClientSphere Works</h2>
          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {[
              { step: '01', title: 'Register & Configure Workspace', desc: 'Create your organization, verify your work email, and invite your sales, marketing, and support teams.' },
              { step: '02', title: 'Capture & Convert Leads', desc: 'Import or capture leads, review explainable qualification scores, and convert qualified prospects into deals.' },
              { step: '03', title: 'Close & Support Customers', desc: 'Collaborate on pipeline stages, send quotations, automate onboarding, and resolve customer tickets.' },
            ].map((s) => (
              <div key={s.step} className="cs-card rounded-2xl p-6">
                <span className="cs-inset inline-block rounded-xl px-3 py-1 text-xs font-bold text-[var(--cs-accent)]">
                  Step {s.step}
                </span>
                <h3 className="mt-4 text-lg font-bold">{s.title}</h3>
                <p className="mt-2 text-sm text-[var(--cs-text-muted)] leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* About & CTA */}
      <section id="about" className="border-t border-[var(--cs-divider)] py-20">
        <div className="mx-auto max-w-4xl px-6 text-center">
          <div className="cs-card rounded-3xl p-8 sm:p-12">
            <div className="cs-card-sm mx-auto flex h-12 w-12 items-center justify-center rounded-2xl text-[var(--cs-accent)]">
              <Lock className="h-5 w-5" />
            </div>
            <h2 className="mt-5 text-2xl font-bold sm:text-3xl">Ready to unify your customer operations?</h2>
            <p className="mt-3 text-sm sm:text-base text-[var(--cs-text-muted)]">
              Launch your isolated organization workspace in minutes with role-based dashboards and human-approved AI workflows.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-4">
              <Link href="/register">
                <PearlButton size="lg" variant="violet">Get Started</PearlButton>
              </Link>
              <Link href="/login" className="cs-btn-secondary px-6 py-3.5 text-sm font-semibold rounded-full">
                Sign In
              </Link>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-[var(--cs-divider)] py-8 text-xs text-[var(--cs-text-muted)]">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-4 px-6">
          <span className="font-medium">© {new Date().getFullYear()} ClientSphere. Enterprise CRM Platform.</span>
          <div className="flex items-center gap-6">
            <Link href="/login" className="hover:text-[var(--cs-text)]">Sign In</Link>
            <Link href="/register" className="hover:text-[var(--cs-text)]">Register Organization</Link>
            <Link href="/forgot-password" className="hover:text-[var(--cs-text)]">Reset Password</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
