'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  Bell,
  Building2,
  ClipboardList,
  FlaskConical,
  LogOut,
  MonitorPlay,
  Receipt,
  Stethoscope,
  UserCheck,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '@/providers/auth-provider';
import { useSocket, useSocketEvent } from '@/providers/socket-provider';
import { apiRequest } from '@/lib/api';
import { formatDateTime, formatRoleLabel } from '@/lib/format';
import { CareGridLogo } from './brand-mark';
import { StatusBadge } from './ui/primitives';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: string[];
}

const NAV_ITEMS: NavItem[] = [
  { href: '/patient', label: 'Patient Portal', icon: UserCheck, roles: ['PATIENT'] },
  {
    href: '/reception',
    label: 'Reception & Queue',
    icon: ClipboardList,
    roles: ['RECEPTIONIST', 'SUPER_ADMIN'],
  },
  { href: '/doctor', label: 'Doctor Console', icon: Stethoscope, roles: ['DOCTOR', 'SUPER_ADMIN'] },
  {
    href: '/lab',
    label: 'Diagnostics & Lab',
    icon: FlaskConical,
    roles: ['LAB_TECH', 'PATHOLOGIST', 'DOCTOR', 'SUPER_ADMIN'],
  },
  {
    href: '/billing',
    label: 'Billing & Ledger',
    icon: Receipt,
    roles: ['RECEPTIONIST', 'SUPER_ADMIN'],
  },
  {
    href: '/admin',
    label: 'Executive & Audit',
    icon: BarChart3,
    roles: ['SUPER_ADMIN', 'PATHOLOGIST', 'DOCTOR'],
  },
];

export function PortalShell({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const { status: wsStatus } = useSocket();
  const pathname = usePathname();
  const router = useRouter();
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const items = await apiRequest<any[]>('/notifications/my');
      setNotifications(items);
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useSocketEvent('notification.created', () => void loadNotifications());
  useSocketEvent('schedule.disrupted', () => void loadNotifications());

  if (loading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas">
        <div className="text-sm text-ink-muted font-medium">
          Verifying CareGrid clinical session…
        </div>
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  const branchCode = user.branch?.code || 'DHK-01';

  return (
    <div className="min-h-screen flex bg-canvas text-ink">
      {/* Mayo Clinic–Inspired Institutional Navigation Rail */}
      <aside className="hidden md:flex md:flex-col w-68 shrink-0 border-r border-line bg-surface">
        <div className="h-[68px] px-5 flex items-center border-b border-line">
          <Link href="/">
            <CareGridLogo subtitle="Clinical & Diagnostics" />
          </Link>
        </div>

        <nav className="flex-1 px-3.5 py-5 space-y-1 overflow-y-auto">
          <p className="px-3 pb-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
            Care Workspaces
          </p>
          {visibleNav.map((item) => {
            const active = pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-clinical-50 text-clinical-600 font-semibold'
                    : 'text-ink-secondary hover:bg-canvas hover:text-clinical-800'
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${active ? 'text-clinical-600' : 'text-ink-muted'}`}
                />
                {item.label}
              </Link>
            );
          })}

          <div className="pt-6 mt-4 border-t border-line/80">
            <p className="px-3 pb-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
              Campus Displays & API
            </p>
            <Link
              href={`/kiosk/${branchCode}`}
              target="_blank"
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-ink-secondary hover:bg-canvas hover:text-clinical-800"
            >
              <MonitorPlay className="h-4 w-4 text-ink-muted" />
              Waiting-Room Board ({branchCode})
            </Link>
            <a
              href="http://localhost:4000/api/docs"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-ink-secondary hover:bg-canvas hover:text-clinical-800"
            >
              <Building2 className="h-4 w-4 text-ink-muted" />
              OpenAPI Swagger Docs
            </a>
          </div>
        </nav>

        {/* Signed-in Identity Card */}
        <div className="p-4 border-t border-line bg-clinical-800 text-white">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{user.fullName}</p>
              <p className="text-[11px] text-blue-200 truncate mt-0.5">
                {formatRoleLabel(user.role)}
              </p>
              {user.branch && (
                <p className="text-[11px] font-mono text-[#8CC5FF] mt-1 truncate">
                  {user.branch.code} • {user.branch.city}
                </p>
              )}
              {user.patientProfile && (
                <p className="text-[11px] font-mono text-[#8CC5FF] mt-1">
                  {user.patientProfile.mrn}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={async () => {
                await logout();
                router.push('/login');
              }}
              className="p-1.5 rounded-full text-blue-200 hover:text-white hover:bg-white/10 transition-colors"
              title="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean White Top Clinical Bar */}
        <header className="h-[68px] shrink-0 bg-surface border-b border-line px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/" className="md:hidden">
              <CareGridLogo />
            </Link>
            <div className="hidden sm:flex items-center gap-2.5 text-xs">
              <span className="font-semibold text-clinical-800">
                {user.branch ? user.branch.name : 'CareGrid Multi-Branch Medical Network'}
              </span>
              <span className="text-line-strong">|</span>
              <span className="text-ink-muted">{formatRoleLabel(user.role)}</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium ${
                wsStatus === 'connected'
                  ? 'border-emerald-200 bg-emerald-50 text-[#1B7F55]'
                  : 'border-amber-200 bg-amber-50 text-[#8A5A00]'
              }`}
            >
              {wsStatus === 'connected' ? (
                <Wifi className="h-3 w-3" />
              ) : (
                <WifiOff className="h-3 w-3" />
              )}
              <span>{wsStatus === 'connected' ? 'Live Sync Active' : 'Reconnecting'}</span>
            </div>

            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              className="relative inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-white px-3.5 py-1.5 text-xs font-medium text-clinical-800 hover:bg-clinical-50 transition-colors"
            >
              <Bell className="h-3.5 w-3.5 text-clinical-600" />
              <span className="hidden sm:inline">Alerts</span>
              {notifications.length > 0 && (
                <span className="ml-0.5 rounded-full bg-clinical-600 px-1.5 py-0.2 text-[10px] font-mono text-white">
                  {Math.min(notifications.length, 99)}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={async () => {
                await logout();
                router.push('/login');
              }}
              className="md:hidden inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1.5 text-xs text-ink-secondary"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        {/* Mobile Nav Strip */}
        <div className="md:hidden flex items-center gap-1.5 overflow-x-auto border-b border-line bg-surface px-4 py-2.5">
          {visibleNav.map((item) => {
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap ${
                  active ? 'bg-clinical-600 text-white' : 'text-ink-secondary bg-canvas'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </div>

        <main className="flex-1 p-5 sm:p-8 lg:p-10 max-w-[1380px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Notification Outbox Slide-Over */}
      {notifOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#012D61]/35">
          <div className="w-full max-w-md bg-surface h-full border-l border-line shadow-popover flex flex-col">
            <div className="px-6 py-5 border-b border-line flex items-center justify-between bg-canvas/70">
              <div>
                <h2 className="font-serif text-base font-semibold text-clinical-800">
                  Patient & Clinical Alerts
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Delivered reliably via PostgreSQL Transactional Outbox
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNotifOpen(false)}
                className="p-1.5 rounded-full text-ink-muted hover:text-ink hover:bg-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-line">
              {notifications.length === 0 ? (
                <p className="p-6 text-sm text-ink-muted">No alerts recorded yet.</p>
              ) : (
                notifications.map((n) => (
                  <div key={n.id} className="p-5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-clinical-800">{n.title}</span>
                      <StatusBadge status={n.status} />
                    </div>
                    <p className="text-xs text-ink-secondary leading-relaxed">{n.body}</p>
                    <p className="text-[11px] font-mono text-ink-muted">
                      {n.channel} • {formatDateTime(n.createdAt)}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
