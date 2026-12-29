'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  ChevronDown,
  LayoutDashboard,
  LogOut,
  UserCircle2,
} from 'lucide-react';
import { useAuth } from '@/providers/auth-provider';
import { formatRoleLabel, getDefaultRouteForRole } from '@/lib/format';

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

export function PortalCtaLink({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const { user } = useAuth();
  const href = user ? getDefaultRouteForRole(user.role) : '/login';
  return (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}

export function HomeHeaderActions() {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  if (loading) {
    return (
      <div className="flex items-center gap-3">
        <div className="h-9 w-24 rounded-full bg-canvas animate-pulse" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex items-center gap-3">
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-clinical-800 hover:text-clinical-600 px-3 py-2"
        >
          <UserCircle2 className="h-4 w-4 text-clinical-600" />
          <span>Log in</span>
        </Link>
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 rounded-full bg-clinical-600 hover:bg-clinical-700 text-white text-xs sm:text-sm font-semibold px-5 py-2.5 transition-colors shadow-sm"
        >
          Request appointment
        </Link>
      </div>
    );
  }

  const portalHref = getDefaultRouteForRole(user.role);
  const initials = getInitials(user.fullName);
  const identityCode = user.patientProfile?.mrn || user.branch?.code || formatRoleLabel(user.role);

  return (
    <div className="flex items-center gap-2.5 sm:gap-3" ref={menuRef}>
      <Link
        href={portalHref}
        className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-clinical-600 hover:bg-clinical-700 text-white text-xs sm:text-sm font-semibold px-4 sm:px-5 py-2.5 transition-colors shadow-sm"
      >
        <LayoutDashboard className="h-3.5 w-3.5" />
        My Portal
      </Link>

      <div className="relative">
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          className="inline-flex items-center gap-2.5 rounded-full border border-line-strong bg-white hover:bg-clinical-50/70 pl-1.5 pr-3 py-1 transition-colors"
        >
          <span className="h-8 w-8 rounded-full bg-clinical-800 text-white text-xs font-semibold flex items-center justify-center shrink-0">
            {initials || 'CG'}
          </span>
          <div className="hidden md:block text-left leading-tight">
            <p className="text-xs font-semibold text-clinical-800 max-w-[140px] truncate">
              {user.fullName}
            </p>
            <p className="text-[10.5px] font-mono text-clinical-600">{identityCode}</p>
          </div>
          <ChevronDown className="h-3.5 w-3.5 text-ink-muted shrink-0" />
        </button>

        {menuOpen && (
          <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-line bg-surface shadow-popover overflow-hidden z-50">
            <div className="px-4 py-3.5 bg-clinical-800 text-white">
              <p className="text-sm font-semibold truncate">{user.fullName}</p>
              <p className="text-[11px] text-blue-200 truncate mt-0.5">{user.email}</p>
              <div className="flex items-center gap-2 mt-2 flex-wrap">
                <span className="text-[10px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white/15 text-white">
                  {formatRoleLabel(user.role)}
                </span>
                {user.patientProfile?.mrn && (
                  <span className="text-[10.5px] font-mono text-[#8CC5FF]">
                    {user.patientProfile.mrn}
                  </span>
                )}
                {user.branch?.code && (
                  <span className="text-[10.5px] font-mono text-[#8CC5FF]">
                    {user.branch.code} • {user.branch.city}
                  </span>
                )}
              </div>
            </div>

            <div className="p-2 space-y-1">
              <Link
                href={portalHref}
                onClick={() => setMenuOpen(false)}
                className="flex items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold text-clinical-800 hover:bg-clinical-50 transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <LayoutDashboard className="h-4 w-4 text-clinical-600" />
                  Open My Workspace
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-clinical-600" />
              </Link>

              <button
                type="button"
                onClick={async () => {
                  setMenuOpen(false);
                  await logout();
                  router.refresh();
                }}
                className="w-full flex items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-medium text-[#B42318] hover:bg-red-50 transition-colors text-left"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
