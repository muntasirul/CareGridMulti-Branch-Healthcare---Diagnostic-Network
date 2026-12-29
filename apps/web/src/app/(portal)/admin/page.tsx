'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  BellRing,
  Download,
  FileClock,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '@/providers/auth-provider';
import { useToast } from '@/providers/toast-provider';
import { apiRequest } from '@/lib/api';
import { formatCurrency, formatDateTime } from '@/lib/format';
import {
  Button,
  MetricCard,
  Modal,
  PageHeader,
  Panel,
  StatusBadge,
} from '@/components/ui/primitives';

export default function AdminExecutivePage() {
  const { user } = useAuth();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<'analytics' | 'audit' | 'outbox'>('analytics');
  const [branches, setBranches] = useState<any[]>([]);
  const [branchId, setBranchId] = useState('');
  const [range, setRange] = useState<'all' | '30d' | '7d' | 'today'>('all');
  const [overview, setOverview] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [selectedAudit, setSelectedAudit] = useState<any | null>(null);
  const [outboxData, setOutboxData] = useState<{ summary: any; items: any[] }>({
    summary: { SENT: 0, PENDING: 0, FAILED: 0 },
    items: [],
  });

  const loadAnalytics = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (branchId) params.set('branchId', branchId);
      if (range !== 'all') params.set('range', range);
      const qStr = params.toString() ? `?${params.toString()}` : '';
      const [brs, ov] = await Promise.all([
        apiRequest<any[]>('/branches'),
        apiRequest(`/analytics/overview${qStr}`),
      ]);
      setBranches(brs);
      setOverview(ov);
    } catch {
      // ignore
    }
  }, [branchId, range]);

  const loadAudit = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (branchId) params.set('branchId', branchId);
      if (auditSearch.trim()) params.set('q', auditSearch.trim());
      const rows = await apiRequest<any[]>(`/audit?${params.toString()}`);
      setAuditLogs(rows);
    } catch {
      // ignore
    }
  }, [branchId, auditSearch]);

  const loadOutbox = useCallback(async () => {
    if (user?.role !== 'SUPER_ADMIN' && user?.role !== 'RECEPTIONIST') return;
    try {
      const data = await apiRequest<{ summary: any; items: any[] }>(
        `/notifications/outbox${branchId ? `?branchId=${branchId}` : ''}`,
      );
      setOutboxData(data);
    } catch {
      // ignore
    }
  }, [branchId, user?.role]);

  useEffect(() => {
    void loadAnalytics();
    void loadAudit();
    void loadOutbox();
  }, [loadAnalytics, loadAudit, loadOutbox]);

  async function handleRetryOutbox(id: string) {
    try {
      await apiRequest(`/notifications/outbox/${id}/retry`, { method: 'POST' });
      pushToast({
        tone: 'success',
        title: 'Notification Redelivered',
        description: 'Outbox item retried and delivered cleanly.',
      });
      await Promise.all([loadOutbox(), loadAudit()]);
    } catch (err: any) {
      pushToast({ tone: 'error', title: 'Retry failed', description: err?.message });
    }
  }

  async function handleSimulateOutage() {
    try {
      await apiRequest('/notifications/outbox/simulate-failure', { method: 'POST' });
      pushToast({
        tone: 'warning',
        title: 'Simulated Gateway Failure Enqueued',
        description:
          'Outbox worker will attempt backoff retries and move it to FAILED (dead-letter) for 1-click recovery.',
      });
      await loadOutbox();
    } catch (err: any) {
      pushToast({ tone: 'error', title: 'Simulation failed', description: err?.message });
    }
  }

  function handleExportCsv() {
    if (!overview?.branchBreakdown) return;
    const headers = [
      'Branch Code',
      'Branch Name',
      'City',
      'Appointments',
      'Disrupted',
      'Live Queue Active',
      'Pending Labs',
      'Published Labs',
      'Net Billed (BDT)',
      'Net Collected (BDT)',
      'Outstanding Receivables (BDT)',
      'Refunds (BDT)',
    ];
    const rows = overview.branchBreakdown.map((b: any) =>
      [
        b.branchCode,
        `"${b.branchName}"`,
        `"${b.city}"`,
        b.appointmentsTotal,
        b.appointmentsDisrupted,
        b.liveQueueActive,
        b.labPending,
        b.labPublished,
        b.netBilled,
        b.netCollected,
        b.outstandingReceivables,
        b.refunds,
      ].join(','),
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `caregrid-branch-report-${range}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    pushToast({ tone: 'success', title: 'Branch Financial & Ops CSV Exported' });
  }

  const kpis = overview?.kpis;

  return (
    <div>
      <PageHeader
        title="Executive Operations, Audit & Outbox Governance"
        subtitle="Real-time multi-branch performance aggregations, immutable before/after change diffs, and delivery resilience."
        actions={
          <>
            <select
              id="admin-range-filter"
              name="range"
              aria-label="Analytics date range"
              value={range}
              onChange={(e) => setRange(e.target.value as any)}
              className="rounded-full border border-line-strong bg-white px-3.5 py-2 text-xs font-medium"
            >
              <option value="all">All Time</option>
              <option value="30d">Last 30 Days</option>
              <option value="7d">Last 7 Days</option>
              <option value="today">Today</option>
            </select>
            <select
              id="admin-branch-filter"
              name="branchId"
              aria-label="Filter by campus branch"
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="rounded-full border border-line-strong bg-white px-3.5 py-2 text-xs font-medium"
            >
              <option value="">All Branches (Network-Wide)</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
            <Button variant="secondary" size="sm" onClick={handleExportCsv}>
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                void loadAnalytics();
                void loadAudit();
                void loadOutbox();
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          </>
        }
      />

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-line mb-6 overflow-x-auto">
        <button
          type="button"
          onClick={() => setTab('analytics')}
          className={tab === 'analytics' ? 'cg-tab-active' : 'cg-tab'}
        >
          <BarChart3 className="h-4 w-4" />
          Branch Analytics
        </button>
        <button
          type="button"
          onClick={() => setTab('audit')}
          className={tab === 'audit' ? 'cg-tab-active' : 'cg-tab'}
        >
          <FileClock className="h-4 w-4" />
          Immutable Audit Trail ({auditLogs.length})
        </button>
        {user?.role === 'SUPER_ADMIN' && (
          <button
            type="button"
            onClick={() => setTab('outbox')}
            className={tab === 'outbox' ? 'cg-tab-active' : 'cg-tab'}
          >
            <BellRing className="h-4 w-4" />
            Notification Outbox ({outboxData.summary.FAILED} Failed)
          </button>
        )}
      </div>

      {/* TAB 1: Multi-Branch Analytics */}
      {tab === 'analytics' && kpis && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              label="Unified Global Patients"
              value={kpis.totalUnifiedPatients}
              meta={`${kpis.activeQueueCount} currently in live queues`}
              tone="clinical"
            />
            <MetricCard
              label="Net Collected Revenue"
              value={formatCurrency(kpis.netCollected)}
              meta={`${kpis.collectionRatePct}% collection rate • Refunds: ${formatCurrency(kpis.totalRefunds)}`}
              tone="success"
            />
            <MetricCard
              label="Outstanding Receivables"
              value={formatCurrency(kpis.outstandingReceivables)}
              meta={`Net Billed: ${formatCurrency(kpis.netBilled)}`}
              tone="warning"
            />
            <MetricCard
              label="Lab Turnaround & SLA"
              value={`${kpis.avgLabTurnaroundHours}h TAT`}
              meta={`${kpis.pendingLabReview} awaiting review • ${kpis.overdueLabSlaCount || 0} SLA overdue • ${kpis.disruptionRatePct}% disrupted`}
              tone={(kpis.overdueLabSlaCount || 0) > 0 || kpis.pendingLabReview > 0 ? 'danger' : 'default'}
            />
          </div>

          {/* Branch Financial Comparison Chart */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Panel className="lg:col-span-7 p-6">
              <h2 className="font-serif text-lg font-semibold text-clinical-800 mb-1">
                Branch-Wise Financial Performance (BDT)
              </h2>
              <p className="text-xs text-ink-muted mb-5">
                Live SQL aggregation of net billed charges, net cash/card collections, and unpaid receivables.
              </p>
              <div className="h-[270px] w-full">
                <ResponsiveContainer width="100%" height={270}>
                  <BarChart
                    data={(overview.branchBreakdown || []).map((b: any) => ({
                      branchCode: b.branchCode,
                      netBilled: Number(b.netBilled || 0),
                      netCollected: Number(b.netCollected || 0),
                      outstandingReceivables: Number(b.outstandingReceivables || 0),
                    }))}
                    barGap={6}
                    margin={{ top: 8, right: 12, left: 4, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="branchCode" tick={{ fontSize: 12, fill: '#012D61' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#5B6775' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#E1E6EC',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar
                      dataKey="netBilled"
                      name="Net Billed"
                      fill="#0057B8"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={36}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="netCollected"
                      name="Net Collected"
                      fill="#1B7F55"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={36}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="outstandingReceivables"
                      name="Receivables"
                      fill="#D97706"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={36}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            {/* Doctor Utilization */}
            <Panel className="lg:col-span-5 overflow-hidden">
              <div className="cg-panel-header">
                <h2 className="font-serif text-base font-semibold text-clinical-800">
                  Doctor Utilization
                </h2>
              </div>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="cg-table-head">
                    <th className="px-5 py-3">Physician</th>
                    <th className="px-4 py-3 text-right">Bookings</th>
                    <th className="px-4 py-3 text-right">Done</th>
                    <th className="px-4 py-3 text-right">Disrupted</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {overview.doctorUtilization.map((d: any) => (
                    <tr key={d.doctorId} className="cg-table-row">
                      <td className="px-5 py-3">
                        <p className="font-semibold text-clinical-800">{d.doctorName}</p>
                        <p className="text-[11px] text-ink-muted">{d.specialty}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {d.totalBookings}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#1B7F55]">
                        {d.completed}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#B42318]">
                        {d.disrupted}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          </div>

          {/* Branch Operational Matrix */}
          <Panel className="overflow-hidden">
            <div className="cg-panel-header">
              <h2 className="font-serif text-base font-semibold text-clinical-800">
                Branch-Wise Operational Scorecard
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="cg-table-head">
                    <th className="px-5 py-3.5">Branch</th>
                    <th className="px-4 py-3.5 text-right">Appointments</th>
                    <th className="px-4 py-3.5 text-right">Live Queue</th>
                    <th className="px-4 py-3.5 text-right">Pending Labs</th>
                    <th className="px-4 py-3.5 text-right">Published Labs</th>
                    <th className="px-4 py-3.5 text-right">Net Billed</th>
                    <th className="px-4 py-3.5 text-right">Net Collected</th>
                    <th className="px-5 py-3.5 text-right">Receivables</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {overview.branchBreakdown.map((b: any) => (
                    <tr key={b.branchId} className="cg-table-row">
                      <td className="px-5 py-3.5">
                        <span className="font-mono font-semibold text-clinical-600 mr-1.5">
                          {b.branchCode}
                        </span>
                        <span className="font-semibold text-clinical-800">{b.branchName}</span>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                        {b.appointmentsTotal}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                        {b.liveQueueActive}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[#8A5A00]">
                        {b.labPending}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[#1B7F55]">
                        {b.labPublished}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatCurrency(b.netBilled)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[#1B7F55] font-semibold whitespace-nowrap">
                        {formatCurrency(b.netCollected)}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono tabular-nums text-[#8A5A00] whitespace-nowrap">
                        {formatCurrency(b.outstandingReceivables)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}

      {/* TAB 2: Immutable Audit Log Inspector */}
      {tab === 'audit' && (
        <div className="space-y-4">
          <Panel className="p-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-muted">
              Append-only compliance record capturing actor, role, reason, correlation ID, and exact
              Before/After JSON state.
            </p>
            <input
              id="admin-audit-search"
              name="auditSearch"
              aria-label="Filter audit logs by actor, action, or reason"
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Filter actor, action, reason…"
              className="rounded-full border border-line-strong px-4 py-2 text-xs bg-white w-full sm:w-64 focus:border-clinical-600 focus:outline-none"
            />
          </Panel>

          <Panel className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="cg-table-head">
                    <th className="px-5 py-3.5">Timestamp</th>
                    <th className="px-5 py-3.5">Actor &amp; Role</th>
                    <th className="px-5 py-3.5">Action</th>
                    <th className="px-5 py-3.5">Entity</th>
                    <th className="px-5 py-3.5">Reason / Notes</th>
                    <th className="px-5 py-3.5 text-right">Diff</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="cg-table-row">
                      <td className="px-5 py-3.5 font-mono whitespace-nowrap text-ink-muted">
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-clinical-800">{log.actorName}</p>
                        <p className="font-mono text-[10px] text-ink-muted">{log.actorRole}</p>
                      </td>
                      <td className="px-5 py-3.5 font-mono font-semibold text-clinical-600">
                        {log.action}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-ink-secondary">
                        {log.entityType}
                      </td>
                      <td className="px-5 py-3.5 text-ink-secondary max-w-xs truncate">
                        {log.reason || '—'}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setSelectedAudit(log)}
                        >
                          Inspect Diff
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}

      {/* TAB 3: Transactional Outbox Monitor */}
      {tab === 'outbox' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <MetricCard label="Delivered (SENT)" value={outboxData.summary.SENT} tone="success" />
            <MetricCard label="Queued (PENDING)" value={outboxData.summary.PENDING} tone="warning" />
            <MetricCard
              label="Dead-Letter (FAILED)"
              value={outboxData.summary.FAILED}
              tone="danger"
            />
          </div>

          <Panel className="p-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-secondary">
              Notifications commit atomically inside domain transactions and dispatch via{' '}
              <code className="font-mono">FOR UPDATE SKIP LOCKED</code> with exponential backoff.
            </p>
            <Button size="sm" variant="secondary" onClick={() => void handleSimulateOutage()}>
              <ShieldAlert className="h-3.5 w-3.5 text-[#8A5A00]" />
              Simulate SMS Gateway Failure
            </Button>
          </Panel>

          <Panel className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="cg-table-head">
                    <th className="px-5 py-3.5">Channel / Event</th>
                    <th className="px-5 py-3.5">Title &amp; Message</th>
                    <th className="px-5 py-3.5">Status</th>
                    <th className="px-5 py-3.5">Attempts / Error</th>
                    <th className="px-5 py-3.5 text-right">Recovery</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {outboxData.items.map((item) => (
                    <tr key={item.id} className="cg-table-row align-top">
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <span className="font-mono font-semibold text-clinical-600">
                          {item.channel}
                        </span>
                        <p className="font-mono text-[10px] text-ink-muted">{item.eventType}</p>
                      </td>
                      <td className="px-5 py-3.5 max-w-md">
                        <p className="font-semibold text-clinical-800">{item.title}</p>
                        <p className="text-ink-secondary mt-0.5">{item.body}</p>
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="px-5 py-3.5 font-mono text-[11px]">
                        <p>
                          {item.attempts} / {item.maxAttempts} attempts
                        </p>
                        {item.lastError && (
                          <p className="text-[#B42318] mt-0.5 max-w-xs">{item.lastError}</p>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {item.status === 'FAILED' && (
                          <Button size="sm" onClick={() => void handleRetryOutbox(item.id)}>
                            <RefreshCw className="h-3.5 w-3.5" />
                            Retry Now
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}

      {/* Audit Before/After JSON Diff Modal */}
      <Modal
        open={Boolean(selectedAudit)}
        onClose={() => setSelectedAudit(null)}
        title={selectedAudit ? `Audit Event — ${selectedAudit.action}` : ''}
        subtitle={
          selectedAudit
            ? `${selectedAudit.actorName} (${selectedAudit.actorRole}) • Correlation: ${selectedAudit.correlationId || 'N/A'}`
            : ''
        }
        maxWidth="max-w-3xl"
      >
        {selectedAudit && (
          <div className="space-y-4 text-xs">
            {selectedAudit.reason && (
              <div className="rounded-xl border border-line bg-canvas px-4 py-2.5">
                <span className="font-semibold text-ink-muted uppercase text-[10px]">Reason: </span>
                <span className="text-ink">{selectedAudit.reason}</span>
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <p className="cg-kicker mb-1.5">Before State</p>
                <pre className="rounded-xl border border-line bg-canvas p-3.5 font-mono text-[11px] overflow-x-auto max-h-72">
                  {JSON.stringify(selectedAudit.beforeJson ?? null, null, 2)}
                </pre>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-clinical-600 mb-1.5">
                  After State
                </p>
                <pre className="rounded-xl border border-clinical-200 bg-clinical-50/40 p-3.5 font-mono text-[11px] overflow-x-auto max-h-72">
                  {JSON.stringify(selectedAudit.afterJson ?? null, null, 2)}
                </pre>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
