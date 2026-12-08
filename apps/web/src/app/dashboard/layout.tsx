'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bot,
  Building2,
  FileSpreadsheet,
  FileText,
  GitBranch,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  Send,
  Sparkles,
  Users,
  UserPlus,
  Workflow,
  X,
} from 'lucide-react';
import { hasPermission, Permission, ROLE_LABELS, UserRole } from '@clientsphere/shared';
import { toast } from 'sonner';
import { useAuth } from '@/components/Providers';
import { apiFetch } from '@/lib/api';

interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
  permission?: Permission;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Overview', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Leads', href: '/dashboard/leads', icon: UserPlus, permission: 'lead:read' },
  { label: 'Pipeline', href: '/dashboard/pipeline', icon: GitBranch, permission: 'opportunity:read' },
  { label: 'Contacts', href: '/dashboard/contacts', icon: Users, permission: 'contact:read' },
  { label: 'Companies', href: '/dashboard/companies', icon: Building2, permission: 'company:read' },
  { label: 'Quotations', href: '/dashboard/quotations', icon: FileText, permission: 'quotation:read' },
  { label: 'CSV Imports', href: '/dashboard/imports', icon: FileSpreadsheet, permission: 'lead:import' },
  { label: 'Support & Onboarding', href: '/dashboard/support', icon: LifeBuoy, permission: 'support:read' },
  { label: 'Automations', href: '/dashboard/automations', icon: Workflow, permission: 'automation:manage' },
  { label: 'AI & Agent', href: '/dashboard/ai', icon: Bot, permission: 'ai:use' },
  { label: 'Staff & Admin', href: '/dashboard/staff', icon: Layers, permission: 'staff:manage' },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, organizations, isLoading, refetch } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotMsg, setCopilotMsg] = useState('');
  const [copilotHistory, setCopilotHistory] = useState<Array<{ role: string; content: string; isDemoOutput?: boolean }>>([]);
  const [copilotBusy, setCopilotBusy] = useState(false);

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace('/login');
    }
  }, [isLoading, user, router]);

  if (isLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-obsidian">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
      </div>
    );
  }

  const allowedNav = NAV_ITEMS.filter(
    (item) => !item.permission || hasPermission(user.role as UserRole, item.permission)
  );

  async function handleLogout() {
    await apiFetch('/auth/logout', { method: 'POST' }).catch(() => {});
    router.push('/login');
  }

  async function handleSwitchOrg(orgId: string) {
    try {
      await apiFetch('/auth/switch-org', { method: 'POST', body: JSON.stringify({ organizationId: orgId }) });
      await refetch();
      toast.success('Switched organization');
    } catch (err: any) {
      toast.error(err.message);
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
      toast.error(err.message || 'Copilot error');
    } finally {
      setCopilotBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen bg-obsidian text-slate-100">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 transform border-r border-white/5 bg-[#090c14] transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/5 px-5">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-500/30">
              <Layers className="h-4 w-4 text-emerald-400" />
            </div>
            <span className="font-semibold tracking-tight text-white">ClientSphere</span>
          </Link>
          <button onClick={() => setMobileOpen(false)} className="lg:hidden text-slate-400 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="space-y-1 p-3">
          {allowedNav.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
                  active
                    ? 'bg-emerald-500/15 text-emerald-300 font-medium border border-emerald-500/20'
                    : 'text-slate-400 hover:bg-white/5 hover:text-slate-100'
                }`}
              >
                <item.icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="absolute bottom-0 inset-x-0 border-t border-white/5 p-4">
          <div className="text-xs font-medium text-white truncate">{user.fullName}</div>
          <div className="text-[11px] text-emerald-400">{ROLE_LABELS[user.role as UserRole] || user.role}</div>
          <button
            onClick={handleLogout}
            className="mt-3 flex w-full items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/10"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-white/5 bg-obsidian/85 px-6 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileOpen(true)} className="lg:hidden text-slate-400 hover:text-white">
              <Menu className="h-5 w-5" />
            </button>
            <div className="text-sm font-medium text-slate-300">{user.organizationName}</div>
            {organizations.length > 1 && (
              <select
                value={user.organizationId}
                onChange={(e) => handleSwitchOrg(e.target.value)}
                className="rounded-md border border-white/10 bg-[#0b0f17] px-2 py-1 text-xs text-slate-300"
              >
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => setCopilotOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-violet-500/30 bg-violet-500/10 px-3 py-1.5 text-xs font-medium text-violet-300 hover:bg-violet-500/20 transition-colors"
            >
              <Sparkles className="h-3.5 w-3.5" />
              AI Copilot
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>

      {/* Contextual AI Copilot Drawer */}
      {copilotOpen && (
        <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-white/10 bg-[#0b0f17] shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
            <div className="flex items-center gap-2">
              <Bot className="h-5 w-5 text-violet-400" />
              <div>
                <h2 className="text-sm font-semibold text-white">ClientSphere AI Copilot</h2>
                <p className="text-[11px] text-slate-400">Tenant-isolated &amp; Role-scoped</p>
              </div>
            </div>
            <button onClick={() => setCopilotOpen(false)} className="text-slate-400 hover:text-white">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {copilotHistory.length === 0 && (
              <div className="rounded-xl border border-white/5 bg-white/[0.02] p-4 text-xs text-slate-400">
                Ask about your open pipeline, overdue follow-ups, or pricing playbooks.
              </div>
            )}
            {copilotHistory.map((m, idx) => (
              <div
                key={idx}
                className={`rounded-xl p-3.5 text-xs leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'ml-8 bg-emerald-500/15 border border-emerald-500/25 text-slate-100'
                    : 'mr-4 bg-white/5 border border-white/10 text-slate-200'
                }`}
              >
                {m.isDemoOutput && (
                  <div className="mb-1.5 inline-block rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                    Demo / Deterministic AI Output
                  </div>
                )}
                <div>{m.content}</div>
              </div>
            ))}
          </div>

          <form onSubmit={sendCopilot} className="border-t border-white/10 p-4 flex gap-2">
            <input
              value={copilotMsg}
              onChange={(e) => setCopilotMsg(e.target.value)}
              placeholder="Ask CRM Copilot..."
              className="cs-input flex-1"
            />
            <button type="submit" disabled={copilotBusy} className="cs-btn-primary px-3">
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
