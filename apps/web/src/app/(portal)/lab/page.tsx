'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Edit3,
  FlaskConical,
  Send,
  ShieldAlert,
  TestTube2,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/providers/auth-provider';
import { useSocketEvent } from '@/providers/socket-provider';
import { useToast } from '@/providers/toast-provider';
import { apiRequest, ApiClientError, downloadProtectedPdf } from '@/lib/api';
import { formatDateTime, formatTestTitle } from '@/lib/format';
import {
  Button,
  Modal,
  PageHeader,
  Panel,
  StatusBadge,
} from '@/components/ui/primitives';
import {
  OccConflictModal,
  OccConflictState,
} from '@/components/occ-conflict-modal';

const STATUS_FILTERS = [
  'ALL',
  'ORDERED',
  'SAMPLE_COLLECTED',
  'IN_TESTING',
  'RESULT_ENTERED',
  'UNDER_REVIEW',
  'REJECTED_RETEST',
  'APPROVED_PUBLISHED',
];

export default function DiagnosticsWorkbenchPage() {
  const { user } = useAuth();
  const { pushToast } = useToast();

  const [orders, setOrders] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQ, setSearchQ] = useState('');

  // Structured result entry modal (OCC protected)
  const [editingOrder, setEditingOrder] = useState<any | null>(null);
  const [draftValues, setDraftValues] = useState<Record<string, Record<string, string>>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [savingResults, setSavingResults] = useState(false);

  // Interactive 409 OCC Conflict state
  const [occConflict, setOccConflict] = useState<OccConflictState | null>(null);

  // Pathologist review / rejection modal
  const [reviewingOrder, setReviewingOrder] = useState<any | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [approvalNotes, setApprovalNotes] = useState('');

  const loadOrders = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (searchQ.trim()) params.set('q', searchQ.trim());
      const data = await apiRequest<any[]>(`/diagnostics/orders?${params.toString()}`);
      setOrders(data);
    } catch {
      // ignore
    }
  }, [statusFilter, searchQ]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  useSocketEvent('diagnostic.updated', () => void loadOrders());

  function openResultEditor(order: any) {
    const valMap: Record<string, Record<string, string>> = {};
    const noteMap: Record<string, string> = {};
    for (const item of order.items || []) {
      valMap[item.id] = {};
      noteMap[item.id] = item.technicianNotes || '';
      const templates = Array.isArray(item.test?.analyteTemplates)
        ? item.test.analyteTemplates
        : [];
      for (const tpl of templates) {
        const existing = item.results?.find((r: any) => r.analyteKey === tpl.key);
        valMap[item.id][tpl.key] = existing?.valueText || '';
      }
    }
    setDraftValues(valMap);
    setDraftNotes(noteMap);
    setEditingOrder(order);
  }

  async function handleSaveResults() {
    if (!editingOrder) return;
    setSavingResults(true);
    try {
      const payloadItems = (editingOrder.items || []).map((item: any) => ({
        orderItemId: item.id,
        technicianNotes: draftNotes[item.id] || undefined,
        values: Object.entries(draftValues[item.id] || {})
          .filter(([, val]) => val.trim() !== '')
          .map(([analyteKey, valueText]) => ({ analyteKey, valueText })),
      }));

      const updated = await apiRequest(`/diagnostics/orders/${editingOrder.id}/results`, {
        method: 'PATCH',
        body: {
          expectedVersion: editingOrder.version,
          items: payloadItems,
          reason: 'Laboratory analyte measurements entered',
        },
      });
      pushToast({
        tone: 'success',
        title: `Results Saved (v${updated.version})`,
        description: `${updated.orderCode} ready to submit for Pathologist verification.`,
      });
      setEditingOrder(null);
      await loadOrders();
    } catch (err: any) {
      if (err instanceof ApiClientError && err.statusCode === 409 && err.errorCode === 'OPTIMISTIC_LOCK_CONFLICT') {
        const latest = err.details?.latestRecord;
        const localSummary: Array<{ label: string; value: string }> = [];
        const serverSummary: Array<{ label: string; value: string }> = [];

        for (const item of editingOrder.items || []) {
          const templates = Array.isArray(item.test?.analyteTemplates)
            ? item.test.analyteTemplates
            : [];
          const serverItem = latest?.items?.find((si: any) => si.id === item.id);
          for (const tpl of templates) {
            localSummary.push({
              label: tpl.label,
              value: draftValues[item.id]?.[tpl.key] || '—',
            });
            const srvVal = serverItem?.results?.find((r: any) => r.analyteKey === tpl.key);
            serverSummary.push({
              label: tpl.label,
              value: srvVal ? `${srvVal.valueText} (${srvVal.flag})` : '—',
            });
          }
        }

        setOccConflict({
          message: err.message,
          expectedVersion: editingOrder.version,
          currentVersion: err.details?.currentVersion || editingOrder.version + 1,
          lastModifiedBy: err.details?.lastModifiedBy,
          localDraftSummary: localSummary,
          serverLatestSummary: serverSummary,
          latestRecord: latest,
        });
      } else {
        pushToast({ tone: 'error', title: 'Unable to save results', description: err?.message });
      }
    } finally {
      setSavingResults(false);
    }
  }

  async function handleTransition(order: any, targetStatus: string, reason?: string) {
    try {
      const updated = await apiRequest(`/diagnostics/orders/${order.id}/transition`, {
        method: 'PATCH',
        body: {
          targetStatus,
          expectedVersion: order.version,
          ...(reason ? { reason } : {}),
        },
      });
      pushToast({
        tone: 'success',
        title: `${updated.orderCode} → ${targetStatus.replace(/_/g, ' ')}`,
        description:
          targetStatus === 'APPROVED_PUBLISHED'
            ? 'Official PDF generated and patient notified automatically.'
            : updated.accessionNumber
              ? `Accession: ${updated.accessionNumber}`
              : undefined,
      });
      setReviewingOrder(null);
      setRejectReason('');
      setApprovalNotes('');
      await loadOrders();
    } catch (err: any) {
      pushToast({
        tone: 'error',
        title: err?.errorCode === 'SEPARATION_OF_DUTIES_VIOLATION' ? 'Access Control Enforced' : 'Transition Failed',
        description: err?.message,
      });
      await loadOrders();
    }
  }

  async function handleDownloadPdf(order: any) {
    try {
      await downloadProtectedPdf(
        `/diagnostics/orders/${order.id}/report.pdf`,
        `CareGrid-Report-${order.orderCode}.pdf`,
      );
    } catch (err: any) {
      pushToast({ tone: 'error', title: 'PDF download failed', description: err?.message });
    }
  }

  const canEnterLab = user?.role === 'LAB_TECH' || user?.role === 'SUPER_ADMIN';
  const canApprove = user?.role === 'PATHOLOGIST' || user?.role === 'SUPER_ADMIN';

  return (
    <div>
      <PageHeader
        title="Diagnostics & Pathology Workbench"
        subtitle="Guarded sample-to-report state machine, dual-control Pathologist approval, Optimistic Locking (OCC), and official PDF generation."
      />

      {/* Filter Bar */}
      <Panel className="p-4 mb-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {STATUS_FILTERS.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={statusFilter === st ? 'cg-pill-chip-active' : 'cg-pill-chip'}
            >
              {st === 'ALL' ? 'All Orders' : st.replace(/_/g, ' ')}
            </button>
          ))}
        </div>
        <input
          id="lab-search-input"
          name="labSearch"
          aria-label="Search order code, accession number, or MRN"
          value={searchQ}
          onChange={(e) => setSearchQ(e.target.value)}
          placeholder="Search order code, accession, MRN…"
          className="rounded-full border border-line-strong px-4 py-2 text-xs bg-white w-full lg:w-72 focus:border-clinical-600 focus:outline-none"
        />
      </Panel>

      {/* Orders Table */}
      <Panel className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="cg-table-head">
                <th className="px-5 py-3.5">Order / Accession</th>
                <th className="px-5 py-3.5">Patient</th>
                <th className="px-5 py-3.5">Panels &amp; Values</th>
                <th className="px-5 py-3.5">Lifecycle State</th>
                <th className="px-5 py-3.5">Version / Audit</th>
                <th className="px-5 py-3.5 text-right">Workflow Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line text-xs">
              {orders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-ink-muted text-sm">
                    No diagnostic orders match the selected filter.
                  </td>
                </tr>
              ) : (
                orders.map((ord) => (
                  <tr key={ord.id} className="cg-table-row align-top">
                    <td className="px-5 py-4 whitespace-nowrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-semibold text-clinical-800 whitespace-nowrap">
                          {ord.orderCode}
                        </span>
                        {ord.priority === 'URGENT' && <StatusBadge status="URGENT" />}
                        {ord.isSlaOverdue && (
                          <span className="inline-flex items-center rounded-full border border-red-300 bg-red-100 px-2.5 py-0.5 text-[10px] font-semibold text-[#B42318]">
                            SLA Overdue ({ord.elapsedHours}h / {ord.slaHours}h)
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-[11px] text-clinical-600 mt-0.5 whitespace-nowrap">
                        {ord.accessionNumber || 'Pending specimen'}
                      </p>
                      <p className="text-[11px] text-ink-muted mt-0.5">{ord.branch?.code}</p>
                    </td>

                    <td className="px-5 py-4 whitespace-nowrap">
                      <p className="font-semibold text-clinical-800 text-sm">
                        {ord.patient?.fullName}
                      </p>
                      <p className="font-mono text-[11px] text-ink-muted whitespace-nowrap">
                        {ord.patient?.mrn}
                      </p>
                    </td>

                    <td className="px-5 py-4 space-y-1.5">
                      {ord.items?.map((it: any) => (
                        <div key={it.id}>
                          <span className="font-semibold text-clinical-800">
                            {formatTestTitle(it.test?.name, it.test?.code)}
                          </span>
                          {it.results?.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {it.results.map((r: any) => (
                                <span
                                  key={r.id}
                                  className={`font-mono text-[10px] px-2 py-0.5 rounded-full border ${
                                    r.flag === 'HIGH' || r.flag === 'CRITICAL'
                                      ? 'bg-red-50 border-red-200 text-[#B42318] font-semibold'
                                      : r.flag === 'LOW'
                                        ? 'bg-amber-50 border-amber-200 text-[#8A5A00] font-semibold'
                                        : 'bg-canvas border-line text-ink-secondary'
                                  }`}
                                >
                                  {r.analyteKey}: {r.valueText} ({r.flag})
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                      {ord.rejectionReason && (
                        <p className="text-[11px] text-[#B42318] font-medium flex items-center gap-1 pt-1">
                          <ShieldAlert className="h-3.5 w-3.5" />
                          Pathologist Rejection: {ord.rejectionReason}
                        </p>
                      )}
                    </td>

                    <td className="px-5 py-4">
                      <StatusBadge status={ord.status} />
                      <p className="text-[11px] text-ink-muted mt-1">
                        {formatDateTime(ord.updatedAt)}
                      </p>
                    </td>

                    <td className="px-5 py-4">
                      <span className="font-mono text-[11px] font-semibold bg-canvas border border-line px-2 py-0.5 rounded-full text-clinical-800">
                        v{ord.version}
                      </span>
                      <p className="text-[11px] text-ink-muted mt-1">
                        {ord.lastModifiedBy?.fullName || 'System'}
                      </p>
                    </td>

                    <td className="px-5 py-4 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        {canEnterLab && ord.status === 'ORDERED' && (
                          <Button
                            size="sm"
                            onClick={() => void handleTransition(ord, 'SAMPLE_COLLECTED')}
                          >
                            <TestTube2 className="h-3.5 w-3.5" />
                            Collect Sample
                          </Button>
                        )}
                        {canEnterLab &&
                          (ord.status === 'SAMPLE_COLLECTED' ||
                            ord.status === 'REJECTED_RETEST') && (
                            <Button
                              size="sm"
                              onClick={() => void handleTransition(ord, 'IN_TESTING')}
                            >
                              <FlaskConical className="h-3.5 w-3.5" />
                              Start Testing
                            </Button>
                          )}
                        {canEnterLab &&
                          ['IN_TESTING', 'RESULT_ENTERED', 'REJECTED_RETEST'].includes(
                            ord.status,
                          ) && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => openResultEditor(ord)}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              Enter Results
                            </Button>
                          )}
                        {canEnterLab && ord.status === 'RESULT_ENTERED' && (
                          <Button
                            size="sm"
                            onClick={() => void handleTransition(ord, 'UNDER_REVIEW')}
                          >
                            <Send className="h-3.5 w-3.5" />
                            Submit for Review
                          </Button>
                        )}
                        {canApprove && ord.status === 'UNDER_REVIEW' && (
                          <Button size="sm" onClick={() => setReviewingOrder(ord)}>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Pathologist Review
                          </Button>
                        )}
                        {ord.status === 'APPROVED_PUBLISHED' && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => void handleDownloadPdf(ord)}
                          >
                            <Download className="h-3.5 w-3.5" />
                            Verified PDF
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Structured Result Entry Modal (OCC Guarded) */}
      <Modal
        open={Boolean(editingOrder)}
        onClose={() => setEditingOrder(null)}
        title={editingOrder ? `Enter Clinical Lab Results — ${editingOrder.orderCode}` : ''}
        subtitle={
          editingOrder
            ? `Locking Version: v${editingOrder.version} • Concurrent edits from another tab/tech trigger HTTP 409 conflict resolution.`
            : ''
        }
        maxWidth="max-w-2xl"
      >
        {editingOrder && (
          <div className="space-y-4">
            {editingOrder.items?.map((item: any) => {
              const templates = Array.isArray(item.test?.analyteTemplates)
                ? item.test.analyteTemplates
                : [];
              return (
                <div key={item.id} className="border border-line rounded-xl overflow-hidden">
                  <div className="px-4 py-3 bg-canvas border-b border-line flex items-center justify-between">
                    <span className="text-xs font-semibold text-clinical-800">
                      {formatTestTitle(item.test?.name, item.test?.code)}
                    </span>
                    <span className="text-[11px] text-ink-muted">{item.test?.sampleType}</span>
                  </div>
                  <div className="p-4 space-y-3">
                    {templates.map((tpl: any) => (
                      <div
                        key={tpl.key}
                        className="grid grid-cols-12 items-center gap-3 text-xs"
                      >
                        <div className="col-span-5">
                          <label
                            htmlFor={`analyte-${item.id}-${tpl.key}`}
                            className="font-medium text-clinical-800 block"
                          >
                            {tpl.label}
                          </label>
                          <p className="font-mono text-[10px] text-ink-muted">
                            Ref: {tpl.referenceText}
                          </p>
                        </div>
                        <div className="col-span-4">
                          <input
                            id={`analyte-${item.id}-${tpl.key}`}
                            name={`analyte-${tpl.key}`}
                            value={draftValues[item.id]?.[tpl.key] ?? ''}
                            onChange={(e) =>
                              setDraftValues((prev) => ({
                                ...prev,
                                [item.id]: {
                                  ...(prev[item.id] || {}),
                                  [tpl.key]: e.target.value,
                                },
                              }))
                            }
                            placeholder="Value"
                            className="cg-input-sm w-full font-mono"
                          />
                        </div>
                        <div className="col-span-3 font-mono text-ink-muted">{tpl.unit}</div>
                      </div>
                    ))}
                    <div className="pt-2">
                      <label htmlFor={`bench-note-${item.id}`} className="cg-label">
                        Technician Bench Note
                      </label>
                      <input
                        id={`bench-note-${item.id}`}
                        name={`benchNote-${item.id}`}
                        value={draftNotes[item.id] || ''}
                        onChange={(e) =>
                          setDraftNotes((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        placeholder="Analyzer ID, hemolysis check, repeat verification..."
                        className="cg-input-sm w-full"
                      />
                    </div>
                  </div>
                </div>
              );
            })}

            <div className="flex justify-end gap-2 pt-3 border-t border-line">
              <Button variant="secondary" onClick={() => setEditingOrder(null)}>
                Cancel
              </Button>
              <Button disabled={savingResults} onClick={() => void handleSaveResults()}>
                {savingResults ? 'Saving…' : `Save Results (Expected v${editingOrder.version})`}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Pathologist Dual-Control Review Modal */}
      <Modal
        open={Boolean(reviewingOrder)}
        onClose={() => setReviewingOrder(null)}
        title={reviewingOrder ? `Pathologist Verification — ${reviewingOrder.orderCode}` : ''}
        subtitle="Approving publishes the verified PDF to the Patient Portal and dispatches notifications via outbox."
        maxWidth="max-w-2xl"
      >
        {reviewingOrder && (
          <div className="space-y-4">
            {reviewingOrder.items?.map((item: any) => (
              <div key={item.id} className="border border-line rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-canvas border-b border-line text-xs font-semibold text-clinical-800">
                  {item.test?.name}
                </div>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="cg-table-head">
                      <th className="px-4 py-2.5">Analyte</th>
                      <th className="px-4 py-2.5">Measured</th>
                      <th className="px-4 py-2.5">Flag</th>
                      <th className="px-4 py-2.5">Reference</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {item.results?.map((r: any) => (
                      <tr key={r.id}>
                        <td className="px-4 py-2.5 font-medium text-clinical-800">
                          {r.analyteLabel}
                        </td>
                        <td className="px-4 py-2.5 font-mono font-semibold">
                          {r.valueText} {r.unit}
                        </td>
                        <td className="px-4 py-2.5">
                          <StatusBadge status={r.flag} />
                        </td>
                        <td className="px-4 py-2.5 font-mono text-ink-muted">{r.referenceRange}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-line">
              <div className="space-y-2.5">
                <label htmlFor="path-approval-note" className="cg-label">
                  Approval Sign-off Note (Optional)
                </label>
                <input
                  id="path-approval-note"
                  name="approvalNotes"
                  value={approvalNotes}
                  onChange={(e) => setApprovalNotes(e.target.value)}
                  placeholder="Values clinically consistent; released."
                  className="cg-input-sm w-full"
                />
                <Button
                  className="w-full"
                  onClick={() =>
                    void handleTransition(
                      reviewingOrder,
                      'APPROVED_PUBLISHED',
                      approvalNotes || 'Verified & clinically approved by Pathologist',
                    )
                  }
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Approve &amp; Publish Official PDF
                </Button>
              </div>

              <div className="space-y-2.5">
                <label
                  htmlFor="path-reject-reason"
                  className="block text-xs font-semibold text-[#B42318] mb-1.5"
                >
                  Reject for Retest Reason (Min 5 chars)
                </label>
                <input
                  id="path-reject-reason"
                  name="rejectReason"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="e.g. Suspected lipemic interference, repeat run"
                  className="w-full rounded-xl border border-red-200 px-3.5 py-2 text-xs focus:border-[#B42318] focus:outline-none"
                />
                <Button
                  variant="danger"
                  className="w-full"
                  disabled={rejectReason.trim().length < 5}
                  onClick={() =>
                    void handleTransition(reviewingOrder, 'REJECTED_RETEST', rejectReason)
                  }
                >
                  <XCircle className="h-4 w-4" />
                  Reject &amp; Return to Lab
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Interactive 409 OCC Conflict Resolution Dialog */}
      <OccConflictModal
        conflict={occConflict}
        onClose={() => setOccConflict(null)}
        onReloadLatest={(latestRecord) => {
          setOccConflict(null);
          if (latestRecord) {
            openResultEditor(latestRecord);
          }
          void loadOrders();
        }}
      />
    </div>
  );
}
