'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Activity, Clock, ShieldCheck, Wifi, WifiOff } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { useSocket, useSocketEvent } from '@/providers/socket-provider';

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
    <div className="min-h-screen bg-[#0B1220] text-slate-100 flex flex-col">
      {/* Top Kiosk Banner */}
      <header className="border-b border-slate-800 bg-[#0F172A] px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded bg-clinical-500 text-white flex items-center justify-center">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-lg font-semibold tracking-tight text-white">
                {feed?.branch?.name || `CareGrid Waiting Room (${branchCode})`}
              </h1>
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-800 text-clinical-200 border border-slate-700">
                {branchCode}
              </span>
            </div>
            <p className="text-xs text-slate-400 flex items-center gap-1.5 mt-0.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              Privacy-Protected Token Board • Patient names are never displayed publicly
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            {['DHK-01', 'CTG-01', 'SYL-01'].map((code) => (
              <Link
                key={code}
                href={`/kiosk/${code}`}
                className={`px-2.5 py-1 rounded text-xs font-mono border ${
                  code === branchCode
                    ? 'bg-clinical-600 border-clinical-500 text-white'
                    : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                }`}
              >
                {code}
              </Link>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs">
            {wsStatus === 'connected' ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                <Wifi className="h-3.5 w-3.5" /> LIVE
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-amber-400 font-medium">
                <WifiOff className="h-3.5 w-3.5" /> SYNCING
              </span>
            )}
          </div>

          <div className="font-mono text-xl font-semibold tabular-nums text-white bg-slate-900 border border-slate-700 px-3 py-1 rounded">
            {nowStr}
          </div>
        </div>
      </header>

      {/* Main Boards */}
      <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
        {!feed || feed.boards?.length === 0 ? (
          <div className="border border-slate-800 bg-[#0F172A] rounded-lg p-12 text-center space-y-2">
            <Clock className="h-8 w-8 text-slate-500 mx-auto" />
            <p className="text-lg font-medium text-slate-200">
              No active consultation queues at {branchCode} right now.
            </p>
            <p className="text-sm text-slate-400">
              Tokens will appear here automatically as patients check in at Reception.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {feed.boards.map((board: any) => (
              <div
                key={board.doctorId}
                className="rounded-xl border border-slate-800 bg-[#0F172A] overflow-hidden"
              >
                <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4 bg-slate-900/70">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-clinical-200">
                      {board.specialty}
                    </p>
                    <h2 className="text-xl font-semibold text-white mt-0.5">
                      {board.doctorName}
                    </h2>
                  </div>
                  <div className="text-right">
                    <span className="inline-block font-mono text-sm font-semibold px-3 py-1 rounded bg-clinical-700 text-white">
                      {board.roomNumber}
                    </span>
                    {board.delayMinutes > 0 && (
                      <p className="text-xs text-amber-400 font-medium mt-1">
                        Schedule Delay: +{board.delayMinutes} min
                      </p>
                    )}
                  </div>
                </div>

                {/* Now Serving & Called */}
                <div className="grid grid-cols-2 divide-x divide-slate-800 border-b border-slate-800">
                  <div className="p-6">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      In Consultation
                    </p>
                    <p className="font-mono text-5xl font-bold tabular-nums text-emerald-400 mt-2">
                      {board.nowServingToken || '—'}
                    </p>
                  </div>
                  <div className="p-6 bg-clinical-900/25">
                    <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                      Please Proceed to {board.roomNumber}
                    </p>
                    <p className="font-mono text-5xl font-bold tabular-nums text-amber-300 mt-2">
                      {board.calledToken || '—'}
                    </p>
                  </div>
                </div>

                {/* Upcoming Queue Strip */}
                <div className="px-6 py-4">
                  <div className="flex items-center justify-between text-xs text-slate-400 mb-3">
                    <span className="uppercase tracking-wider font-semibold">
                      Up Next ({board.waitingCount} Waiting)
                    </span>
                    <span className="font-mono">
                      Avg Consult: ~{board.avgConsultMinutes} min
                    </span>
                  </div>
                  {board.nextTokens.length === 0 ? (
                    <p className="text-sm text-slate-500">No waiting tokens.</p>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {board.nextTokens.map((t: any) => (
                        <div
                          key={t.tokenLabel}
                          className="rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-center"
                        >
                          <p className="font-mono text-lg font-semibold text-white tabular-nums">
                            {t.tokenLabel}
                          </p>
                          <p className="font-mono text-[11px] text-slate-400">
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
