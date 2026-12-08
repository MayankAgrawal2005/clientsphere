'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
  Bot,
  Building2,
  CheckSquare,
  FileSpreadsheet,
  FileText,
  GitBranch,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Send,
  Sparkles,
  User,
  UserPlus,
  Users,
  Workflow,
  X,
} from 'lucide-react';
import { hasPermission, Permission, ROLE_LABELS, UserRole } from '@clientsphere/shared';
import { notify } from '@/lib/notify';
import { useAuth } from '@/components/Providers';
import { apiFetch } from '@/lib/api';
import { ThemeToggle } from '@/components/ThemeToggle';
import { PearlButton } from '@/components/ui/pearl-button';
import { NeumorphicLoader } from '@/components/ui/neumorphic-loader';
import { ErrorState } from '@/components/ui/state-views';

interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
  permission?: Permission;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Leads', href: '/dashboard/leads', icon: UserPlus, permission: 'lead:read' },
  { label: 'Sales Pipeline', href: '/dashboard/pipeline', icon: GitBranch, permission: 'opportunity:read' },
  { label: 'Tasks & Follow-ups', href: '/dashboard/tasks', icon: CheckSquare, permission: 'task:read' },
  { label: 'Contacts', href: '/dashboard/contacts', icon: Users, permission: 'contact:read' },
  { label: 'Companies', href: '/dashboard/companies', icon: Building2, permission: 'company:read' },
  { label: 'Quotations', href: '/dashboard/quotations', icon: FileText, permission: 'quotation:read' },
  { label: 'CSV Imports', href: '/dashboard/imports', icon: FileSpreadsheet, permission: 'lead:import' },
  { label: 'Support & Onboarding', href: '/dashboard/support', icon: LifeBuoy, permission: 'support:read' },
  { label: 'Automations', href: '/dashboard/automations', icon: Workflow, permission: 'automation:manage' },
  { label: 'AI Assistant', href: '/dashboard/ai', icon: Bot, permission: 'ai:use' },
  { label: 'Team & Admin', href: '/dashboard/staff', icon: Layers, permission: 'staff:manage' },
  { label: 'My Profile', href: '/dashboard/profile', icon: User },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, organizations, isLoading, refetch } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotMsg, setCopilotMsg] = useState('');
  const [copilotHistory, setCopilotHistory] = useState<Array<{ role: string; content: string; isDemoOutput?: boolean }>>([]);
  const [copilotBusy, setCopilotBusy] = useState(false);

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace('/login');
    } else if (!isLoading && user?.isSuperAdmin) {
      router.replace('/super-admin/dashboard');
    }
  }, [isLoading, user, router]);

  if (isLoading || !user || user.isSuperAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--cs-bg)]">
        <NeumorphicLoader label="Loading your workspace..." />
      </div>
    );
  }

  const allowedNav = NAV_ITEMS.filter(
    (item) => !item.permission || hasPermission(user.role as UserRole, item.permission)
  );

  const matchedNav = NAV_ITEMS.find((n) => n.href === pathname);
  const routeAllowed = !matchedNav?.permission || hasPermission(user.role as UserRole, matchedNav.permission);
  const currentTitle = matchedNav?.label || 'Workspace';

  async function handleLogout() {
    await qc.cancelQueries();
    await apiFetch('/auth/logout', { method: 'POST' }).catch(() => {});
    qc.setQueryData(['auth', 'me'], null);
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
    notify.success('Signed out successfully.');
    router.replace('/login');
  }

  async function handleSwitchOrg(orgId: string) {
    try {
      await apiFetch('/auth/switch-org', { method: 'POST', body: JSON.stringify({ organizationId: orgId }) });
      qc.clear();
      await refetch();
      notify.success('Workspace switched');
    } catch (err: any) {
      notify.error(err.message);
    }
  }

  async function sendCopilot(e: React.FormEvent) {
    e.preventDefault();
    if (!copilotMsg.trim()) return;
    const text = copilotMsg.trim();
    setCopilotMsg('');
    setCopilotHistory((h) => [...h, { role: 'user', content: text }]);
    setCopilotBusy(true);
    try {
      const res = await apiFetch('/ai/copilot', {
        method: 'POST',
        body: JSON.stringify({ message: text, contextType: 'GENERAL' }),
      });
      setCopilotHistory((h) => [
        ...h,
        { role: 'assistant', content: res.message.content, isDemoOutput: res.message.isDemoOutput },
      ]);
    } catch (err: any) {
      notify.error(err.message || 'The AI assistant is temporarily unavailable.');
    } finally {
      setCopilotBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen bg-[var(--cs-bg)] text-[var(--cs-text)]">
      {/* Sidebar — 100dvh fixed 3-part layout: header, scrollable nav, pinned footer */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex h-[100dvh] max-h-[100dvh] flex-col overflow-hidden border-r border-[var(--cs-divider)] bg-[var(--cs-bg-secondary)] transition-all duration-200 lg:sticky lg:top-0 lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        } ${collapsed ? 'w-20' : 'w-64'}`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-[var(--cs-divider)] px-4">
          <Link href="/dashboard" className="flex items-center gap-2.5 overflow-hidden">
            <div className="cs-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--cs-accent)]">
              <Layers className="h-4 w-4" />
            </div>
            {!collapsed && <span className="font-bold tracking-tight truncate">ClientSphere</span>}
          </Link>
          <button onClick={() => setMobileOpen(false)} className="lg:hidden text-[var(--cs-text-muted)]">
            <X className="h-5 w-5" />
          </button>
          <button
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:inline-flex p-1.5 text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]"
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 min-h-0 space-y-1 p-3 overflow-y-auto">
          {allowedNav.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                title={collapsed ? item.label : undefined}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all ${
                  active
                    ? 'cs-inset font-semibold text-[var(--cs-accent)]'
                    : 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'
                }`}
              >
                <item.icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="shrink-0 border-t border-[var(--cs-divider)] p-4">
          {!collapsed && (
            <div className="mb-3">
              <div className="text-xs font-bold truncate">{user.fullName}</div>
              <div className="text-[11px] font-medium text-[var(--cs-accent)] truncate">
                {ROLE_LABELS[user.role as UserRole] || 'Team Member'}
              </div>
            </div>
          )}
          <button onClick={handleLogout} className="cs-btn-secondary w-full py-2 text-xs">
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[var(--cs-divider)] bg-[var(--cs-bg)]/90 px-4 sm:px-6 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => setMobileOpen(true)} className="lg:hidden cs-btn-secondary p-2">
              <Menu className="h-4 w-4" />
            </button>
            <div className="text-xs sm:text-sm text-[var(--cs-text-muted)] truncate">
              <span className="font-semibold text-[var(--cs-text)]">{user.organizationName}</span>
              <span className="mx-2">/</span>
              <span>{currentTitle}</span>
            </div>
            {organizations.length > 1 && (
              <select
                value={user.organizationId}
                onChange={(e) => handleSwitchOrg(e.target.value)}
                className="cs-input max-w-[160px] py-1 text-xs"
              >
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            {hasPermission(user.role as UserRole, 'ai:use') && (
              <PearlButton size="sm" variant="violet" onClick={() => setCopilotOpen(true)}>
                AI Copilot
              </PearlButton>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {routeAllowed ? (
            children
          ) : (
            <ErrorState
              message="You do not have permission to access this workspace section."
              onRetry={() => router.replace('/dashboard')}
            />
          )}
        </main>
      </div>

      {/* Contextual AI Copilot Drawer */}
      {copilotOpen && (
        <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-[var(--cs-divider)] bg-[var(--cs-bg)] shadow-2xl">
          <div className="flex items-center justify-between border-b border-[var(--cs-divider)] px-5 py-4">
            <div className="flex items-center gap-2.5">
              <div className="cs-card-sm flex h-8 w-8 items-center justify-center rounded-xl text-[var(--cs-accent)]">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold">ClientSphere AI Copilot</h2>
                <p className="text-[11px] text-[var(--cs-text-muted)]">Grounded in your workspace records</p>
              </div>
            </div>
            <button onClick={() => setCopilotOpen(false)} className="cs-btn-secondary p-1.5">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {copilotHistory.length === 0 && (
              <div className="cs-inset rounded-2xl p-4 text-xs text-[var(--cs-text-muted)] space-y-2">
                <p className="font-semibold text-[var(--cs-text)]">Try asking:</p>
                <button
                  type="button"
                  onClick={() => setCopilotMsg('Summarize my overdue follow-ups and open opportunities.')}
                  className="block w-full text-left rounded-lg px-2.5 py-1.5 hover:bg-[var(--cs-surface)]"
                >
                  • Summarize my overdue follow-ups and open deals
                </button>
                <button
                  type="button"
                  onClick={() => setCopilotMsg('Draft a professional follow-up email for our active proposal.')}
                  className="block w-full text-left rounded-lg px-2.5 py-1.5 hover:bg-[var(--cs-surface)]"
                >
                  • Draft a follow-up email for an active proposal
                </button>
              </div>
            )}
            {copilotHistory.map((m, idx) => (
              <div
                key={idx}
                className={`rounded-2xl p-3.5 text-xs leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'ml-8 cs-card-sm border-[var(--cs-accent)]/30'
                    : 'mr-4 cs-inset'
                }`}
              >
                {m.isDemoOutput && (
                  <div className="mb-1.5 inline-block rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                    Simulated Assistant Output
                  </div>
                )}
                <div>{m.content}</div>
              </div>
            ))}
            {copilotBusy && (
              <div className="py-4 flex justify-center">
                <NeumorphicLoader label="Analyzing customer information..." />
              </div>
            )}
          </div>

          <form onSubmit={sendCopilot} className="border-t border-[var(--cs-divider)] p-4 flex gap-2">
            <input
              value={copilotMsg}
              onChange={(e) => setCopilotMsg(e.target.value)}
              placeholder="Ask AI Copilot..."
              className="cs-input flex-1"
            />
            <PearlButton type="submit" size="sm" variant="violet" loading={copilotBusy} showSparkle={false}>
              <Send className="h-3.5 w-3.5" />
            </PearlButton>
          </form>
        </div>
      )}
    </div>
  );
}
