'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Clock,
  ShieldCheck,
  UserCircle2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { useSocket, useSocketEvent } from '@/providers/socket-provider';
import { useAuth } from '@/providers/auth-provider';
import { getDefaultRouteForRole } from '@/lib/format';
import { CareGridLogo } from '@/components/brand-mark';
import { Panel } from '@/components/ui/primitives';

const BRANCH_CODES = [
  { code: 'DHK-01', label: 'Dhaka Central' },
  { code: 'CTG-01', label: 'Chattogram Bay' },
  { code: 'SYL-01', label: 'Sylhet Green' },
];

export default function WaitingRoomKioskPage() {
  const params = useParams();
  const branchCode = String(params?.branchCode || 'DHK-01').toUpperCase();
  const { socket, status: wsStatus } = useSocket();
  const { user } = useAuth();
  const [feed, setFeed] = useState<any>(null);
  const [nowStr, setNowStr] = useState('');

  const loadFeed = useCallback(async () => {
    try {
      const data = await apiRequest(`/queue/kiosk/${branchCode}`, {
        skipAuthRefresh: true,
      });
      setFeed(data);
    } catch {
      // ignore
    }
  }, [branchCode]);

  useEffect(() => {
    void loadFeed();
    const poll = setInterval(() => void loadFeed(), 15000);
    return () => clearInterval(poll);
  }, [loadFeed]);

  useEffect(() => {
    const tick = () =>
      setNowStr(
        new Date().toLocaleTimeString('en-GB', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        }),
      );
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (socket) {
      socket.emit('join:kiosk', { branchCode });
    }
  }, [socket, branchCode, wsStatus]);

  useSocketEvent('queue.updated', (payload) => {
    if (payload?.boards) {
      setFeed(payload);
    } else {
      void loadFeed();
    }
  });

  const activeCampus =
    BRANCH_CODES.find((b) => b.code === branchCode)?.label || branchCode;

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      {/* Unified Mayo Clinic Top Clinical Header (matches Home & Login) */}
      <header className="bg-surface border-b border-line sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-[76px] flex items-center justify-between gap-4">
          <Link href="/">
            <CareGridLogo subtitle="Live Queue Boards" />
          </Link>

          <div className="flex items-center gap-3">
            <div
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium ${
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

            <div className="font-mono text-sm font-semibold tabular-nums text-clinical-800 bg-canvas border border-line rounded-full px-3.5 py-1.5">
              {nowStr || '--:--:--'}
            </div>

            <Link
              href={user ? getDefaultRouteForRole(user.role) : '/login'}
              className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-white hover:bg-clinical-50 text-clinical-800 text-xs font-medium px-4 py-2 transition-colors"
            >
              <UserCircle2 className="h-3.5 w-3.5 text-clinical-600" />
              {user ? user.fullName : 'Portal Log In'}
            </Link>

            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-clinical-600 hover:text-clinical-700"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Home</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-7">
        {/* Page Header + Campus Switcher Bar (matches Portal PageHeader pattern) */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-line">
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-clinical-600">
              {feed?.branch?.name || `CareGrid ${activeCampus}`} • {branchCode}
            </p>
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-clinical-800 leading-tight">
              Live Waiting-Room Queue Board
            </h1>
            <p className="text-xs sm:text-sm text-ink-muted flex items-center gap-1.5 leading-relaxed">
              <ShieldCheck className="h-4 w-4 text-[#1B7F55] shrink-0" />
              <span>
                Privacy-protected display: patient names and personal details are never shown — watch
                your serial token below.
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap lg:flex-nowrap shrink-0">
            {BRANCH_CODES.map((b) => {
              const active = b.code === branchCode;
              return (
                <Link
                  key={b.code}
                  href={`/kiosk/${b.code}`}
                  className={`${active ? 'cg-pill-chip-active' : 'cg-pill-chip'} whitespace-nowrap shrink-0`}
                >
                  <span className="font-mono mr-1.5">{b.code}</span>
                  <span>{b.label}</span>
                </Link>
              );
            })}
          </div>
        </div>

        {/* Queue Boards Grid */}
        {!feed || feed.boards?.length === 0 ? (
          <Panel className="p-12 sm:p-16 text-center space-y-3">
            <div className="mx-auto h-12 w-12 rounded-full bg-clinical-50 border border-clinical-200 flex items-center justify-center">
              <Clock className="h-6 w-6 text-clinical-600" />
            </div>
            <h2 className="font-serif text-2xl font-semibold text-clinical-800">
              No active consultation queues at {branchCode} right now
            </h2>
            <p className="text-sm text-ink-muted max-w-lg mx-auto leading-relaxed">
              Live serial tokens appear here automatically as patients check in at Front Desk
              Reception.
            </p>
          </Panel>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {feed.boards.map((board: any) => (
              <Panel
                key={board.doctorId}
                className="overflow-hidden border-t-[3px] border-t-clinical-600"
              >
                {/* Chamber Header */}
                <div className="cg-panel-header flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-clinical-600">
                      {board.specialty}
                    </p>
                    <h2 className="font-serif text-xl sm:text-2xl font-semibold text-clinical-800 mt-0.5 truncate">
                      {board.doctorName}
                    </h2>
                  </div>
                  <div className="text-right shrink-0 space-y-1.5">
                    <span className="inline-block font-mono text-xs font-semibold px-3.5 py-1.5 rounded-full bg-clinical-800 text-white">
                      {board.roomNumber}
                    </span>
                    {board.delayMinutes > 0 && (
                      <p className="text-[11px] font-semibold text-[#8A5A00] bg-amber-50 border border-amber-200 rounded-full px-2.5 py-0.5">
                        Delay +{board.delayMinutes} min
                      </p>
                    )}
                  </div>
                </div>

                {/* Now Serving & Called Spotlight */}
                <div className="grid grid-cols-2 divide-x divide-line border-b border-line">
                  <div className="p-5 sm:p-6 bg-surface">
                    <p className="cg-kicker">In Consultation</p>
                    <p className="font-mono text-4xl sm:text-5xl font-bold tabular-nums text-[#1B7F55] mt-2 leading-none">
                      {board.nowServingToken || '—'}
                    </p>
                    <p className="text-[11px] text-ink-muted mt-2">Currently with physician</p>
                  </div>

                  <div className="p-5 sm:p-6 bg-clinical-50/70">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-clinical-600">
                      Please Proceed to {board.roomNumber}
                    </p>
                    <p className="font-mono text-4xl sm:text-5xl font-bold tabular-nums text-clinical-800 mt-2 leading-none">
                      {board.calledToken || '—'}
                    </p>
                    <p className="text-[11px] text-clinical-700 mt-2">
                      {board.calledToken ? 'Ready at chamber door' : 'Awaiting next call'}
                    </p>
                  </div>
                </div>

                {/* Upcoming Queue Strip */}
                <div className="p-5 sm:p-6 bg-surface">
                  <div className="flex items-center justify-between text-xs text-ink-muted mb-3.5">
                    <span className="cg-kicker">
                      Up Next ({board.waitingCount} Waiting)
                    </span>
                    <span className="font-mono text-[11px] text-ink-secondary">
                      Avg Consult: ~{board.avgConsultMinutes} min
                    </span>
                  </div>
                  {board.nextTokens.length === 0 ? (
                    <p className="text-xs text-ink-muted py-1">No additional waiting tokens.</p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
                      {board.nextTokens.map((t: any) => (
                        <div
                          key={t.tokenLabel}
                          className="rounded-xl border border-line bg-canvas px-3 py-2.5 text-center"
                        >
                          <p className="font-mono text-base font-bold text-clinical-800 tabular-nums whitespace-nowrap">
                            {t.tokenLabel}
                          </p>
                          <p className="font-mono text-[11px] text-ink-muted mt-0.5 whitespace-nowrap">
                            ~{t.estimatedWaitMinutes}m
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </Panel>
            ))}
          </div>
        )}
      </main>

      {/* Matching Deep Mayo Institutional Navy Footer */}
      <footer className="bg-clinical-800 text-blue-100 mt-auto">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-blue-200/85">
          <span>© 2026 CareGrid Clinical &amp; Diagnostic Network • Live Queue Display</span>
          <span>Zero patient names or PHI displayed on waiting-room monitors.</span>
        </div>
      </footer>
    </div>
  );
}
