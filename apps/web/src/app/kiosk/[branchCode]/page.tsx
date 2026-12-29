'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Clock, ShieldCheck, Wifi, WifiOff } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { useSocket, useSocketEvent } from '@/providers/socket-provider';
import { CareGridLogo } from '@/components/brand-mark';

export default function WaitingRoomKioskPage() {
  const params = useParams();
  const branchCode = String(params?.branchCode || 'DHK-01').toUpperCase();
  const { socket, status: wsStatus } = useSocket();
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

  return (
    <div className="min-h-screen bg-[#071A34] text-white flex flex-col">
      {/* Mayo Deep Institutional Navy Display Header */}
      <header className="border-b border-white/15 bg-[#012D61] px-6 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-5">
          <Link href="/">
            <CareGridLogo inverted subtitle={feed?.branch?.name || `Campus ${branchCode}`} />
          </Link>
          <div className="hidden md:block border-l border-white/20 pl-5">
            <p className="text-xs font-medium text-blue-100 flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-300" />
              Privacy-Protected Waiting-Room Board
            </p>
            <p className="text-[11px] text-blue-200/80">
              Patient identities are never shown on public displays — watch your serial token below.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            {['DHK-01', 'CTG-01', 'SYL-01'].map((code) => (
              <Link
                key={code}
                href={`/kiosk/${code}`}
                className={`px-3 py-1 rounded-full text-xs font-mono border transition-colors ${
                  code === branchCode
                    ? 'bg-white text-[#012D61] border-white font-semibold'
                    : 'bg-white/10 border-white/20 text-blue-100 hover:bg-white/20'
                }`}
              >
                {code}
              </Link>
            ))}
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            {wsStatus === 'connected' ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-300 font-semibold">
                <Wifi className="h-3.5 w-3.5" /> LIVE
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[#FFC845] font-semibold">
                <WifiOff className="h-3.5 w-3.5" /> SYNCING
              </span>
            )}
          </div>

          <div className="font-mono text-xl font-semibold tabular-nums text-white bg-[#071A34] border border-white/20 px-4 py-1.5 rounded-xl">
            {nowStr}
          </div>
        </div>
      </header>

      {/* Main Boards */}
      <main className="flex-1 p-6 sm:p-8 max-w-7xl w-full mx-auto">
        {!feed || feed.boards?.length === 0 ? (
          <div className="border border-white/15 bg-[#0B2347] rounded-2xl p-14 text-center space-y-2.5">
            <Clock className="h-9 w-9 text-[#8CC5FF] mx-auto" />
            <p className="font-serif text-2xl font-medium text-white">
              No active consultation queues at {branchCode} right now.
            </p>
            <p className="text-sm text-blue-200/80">
              Tokens appear here automatically as patients check in at Front Desk Reception.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {feed.boards.map((board: any) => (
              <div
                key={board.doctorId}
                className="rounded-2xl border border-white/15 bg-[#0B2347] overflow-hidden shadow-popover"
              >
                <div className="px-6 py-4 border-b border-white/15 flex items-center justify-between gap-4 bg-[#012D61]">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#8CC5FF]">
                      {board.specialty}
                    </p>
                    <h2 className="font-serif text-2xl font-medium text-white mt-0.5">
                      {board.doctorName}
                    </h2>
                  </div>
                  <div className="text-right">
                    <span className="inline-block font-mono text-sm font-semibold px-4 py-1.5 rounded-full bg-[#0057B8] text-white">
                      {board.roomNumber}
                    </span>
                    {board.delayMinutes > 0 && (
                      <p className="text-xs text-[#FFC845] font-semibold mt-1">
                        Schedule Delay: +{board.delayMinutes} min
                      </p>
                    )}
                  </div>
                </div>

                {/* Now Serving & Called */}
                <div className="grid grid-cols-2 divide-x divide-white/15 border-b border-white/15">
                  <div className="p-6">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-200/80">
                      In Consultation
                    </p>
                    <p className="font-mono text-5xl font-bold tabular-nums text-emerald-300 mt-2">
                      {board.nowServingToken || '—'}
                    </p>
                  </div>
                  <div className="p-6 bg-[#0057B8]/25">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#FFC845]">
                      Please Proceed to {board.roomNumber}
                    </p>
                    <p className="font-mono text-5xl font-bold tabular-nums text-[#FFC845] mt-2">
                      {board.calledToken || '—'}
                    </p>
                  </div>
                </div>

                {/* Upcoming Queue Strip */}
                <div className="px-6 py-5">
                  <div className="flex items-center justify-between text-xs text-blue-200/80 mb-3">
                    <span className="uppercase tracking-wider font-semibold">
                      Up Next ({board.waitingCount} Waiting)
                    </span>
                    <span className="font-mono">
                      Avg Consult: ~{board.avgConsultMinutes} min
                    </span>
                  </div>
                  {board.nextTokens.length === 0 ? (
                    <p className="text-sm text-blue-200/60">No waiting tokens.</p>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                      {board.nextTokens.map((t: any) => (
                        <div
                          key={t.tokenLabel}
                          className="rounded-xl border border-white/15 bg-[#071A34] px-3 py-2.5 text-center"
                        >
                          <p className="font-mono text-lg font-semibold text-white tabular-nums">
                            {t.tokenLabel}
                          </p>
                          <p className="font-mono text-[11px] text-blue-200/75">
                            ~{t.estimatedWaitMinutes}m
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
