'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  ClipboardList,
  FilePenLine,
  FlaskConical,
  Megaphone,
  Play,
} from 'lucide-react';
import { useAuth } from '@/providers/auth-provider';
import { useSocketEvent } from '@/providers/socket-provider';
import { useToast } from '@/providers/toast-provider';
import { apiRequest } from '@/lib/api';
import { formatCurrency, formatDateTime, formatTestTitle, todayYMD } from '@/lib/format';
import {
  Button,
  Modal,
  PageHeader,
  Panel,
  StatusBadge,
} from '@/components/ui/primitives';

export default function DoctorConsolePage() {
  const { user } = useAuth();
  const { pushToast } = useToast();

  const [queues, setQueues] = useState<any[]>([]);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [catalog, setCatalog] = useState<any[]>([]);
  const [doctors, setDoctors] = useState<any[]>([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('');

  // Cross-branch patient clinical summary modal
  const [patientRecord, setPatientRecord] = useState<any | null>(null);

  // Order diagnostic tests modal
  const [orderingFor, setOrderingFor] = useState<{
    patientId: string;
    patientName: string;
    branchId: string;
    appointmentId?: string;
  } | null>(null);
  const [selectedTestIds, setSelectedTestIds] = useState<string[]>([]);
  const [orderPriority, setOrderPriority] = useState<'ROUTINE' | 'URGENT'>('ROUTINE');
  const [clinicalNotes, setClinicalNotes] = useState('');

  // Emergency Schedule Override Modal
  const [overrideOpen, setOverrideOpen] = useState(false);

  // Consultation Clinical Notes & Follow-Up Modal
  const [notesTarget, setNotesTarget] = useState<{
    appointmentId: string;
    patientName: string;
    existingNotes?: string | null;
  } | null>(null);
  const [clinicalSummary, setClinicalSummary] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [overrideType, setOverrideType] = useState<'UNAVAILABLE' | 'DELAYED'>('UNAVAILABLE');
  const [overrideStart, setOverrideStart] = useState(`${todayYMD()}T13:30`);
  const [overrideEnd, setOverrideEnd] = useState(`${todayYMD()}T17:30`);
  const [delayMinutes, setDelayMinutes] = useState(30);
  const [overrideReason, setOverrideReason] = useState(
    'Emergency cardiac ICU consultation — rescheduling afternoon chamber',
  );
  const [cascadeResult, setCascadeResult] = useState<any | null>(null);

  useEffect(() => {
    Promise.all([
      apiRequest<any[]>('/diagnostics/catalog'),
      apiRequest<any[]>(`/doctors?date=${todayYMD()}`),
    ])
      .then(([cat, docs]) => {
        setCatalog(cat);
        setDoctors(docs);
        const resolvedDocId = user?.doctorProfile?.id || docs[0]?.id || '';
        if (resolvedDocId) setSelectedDoctorId((prev) => prev || resolvedDocId);
      })
      .catch(() => {});
  }, [user?.doctorProfile?.id]);

  const loadData = useCallback(async () => {
    try {
      const resolvedDocId = user?.doctorProfile?.id || selectedDoctorId || '';
      const qQuery = resolvedDocId ? `?doctorId=${resolvedDocId}` : '';
      const [qData, aptData] = await Promise.all([
        apiRequest<any[]>(`/queue/live${qQuery}`),
        apiRequest<any[]>(`/appointments${qQuery}`),
      ]);
      setQueues(qData);
      setAppointments(aptData);
    } catch {
      // ignore
    }
  }, [user?.doctorProfile?.id, selectedDoctorId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useSocketEvent('queue.updated', () => void loadData());
  useSocketEvent('schedule.disrupted', () => void loadData());

  async function handleCallNext(doctorId: string, branchId: string) {
    try {
      const entry = await apiRequest('/queue/call-next', {
        method: 'POST',
        body: { doctorId, branchId },
      });
      pushToast({
        tone: 'info',
        title: `Called Token ${entry.tokenLabel}`,
        description: 'Patient and waiting-room kiosk updated live.',
      });
      await loadData();
    } catch (err: any) {
      pushToast({ tone: 'warning', title: 'Queue notice', description: err?.message });
    }
  }

  async function handleQueueTransition(entryId: string, status: string) {
    try {
      await apiRequest(`/queue/${entryId}/status`, {
        method: 'PATCH',
        body: { status },
      });
      pushToast({ tone: 'success', title: `Updated consultation to ${status}` });
      await loadData();
    } catch (err: any) {
      pushToast({ tone: 'error', title: 'Transition failed', description: err?.message });
    }
  }

  async function openPatientHistory(patientId: string) {
    try {
      const data = await apiRequest(`/patients/${patientId}`);
      setPatientRecord(data);
    } catch (err: any) {
      pushToast({ tone: 'error', title: 'Unable to load chart', description: err?.message });
    }
  }

  async function submitDiagnosticOrder() {
    if (!orderingFor || selectedTestIds.length === 0) return;
    try {
      const created = await apiRequest('/diagnostics/orders', {
        method: 'POST',
        body: {
          patientId: orderingFor.patientId,
          branchId: orderingFor.branchId,
          appointmentId: orderingFor.appointmentId,
          testIds: selectedTestIds,
          priority: orderPriority,
          clinicalNotes,
        },
      });
      pushToast({
        tone: 'success',
        title: `Lab Order Created — ${created.orderCode}`,
        description: `Sent to Diagnostics Workbench & Invoice ${created.invoice?.invoiceNumber} generated.`,
      });
      setOrderingFor(null);
      setSelectedTestIds([]);
      setClinicalNotes('');
    } catch (err: any) {
      pushToast({ tone: 'error', title: 'Order failed', description: err?.message });
    }
  }

  async function submitClinicalNotes(e: React.FormEvent) {
    e.preventDefault();
    if (!notesTarget) return;
    try {
      await apiRequest(`/appointments/${notesTarget.appointmentId}/clinical-notes`, {
        method: 'PATCH',
        body: {
          clinicalSummary,
          ...(followUpDate ? { followUpDate } : {}),
        },
      });
      pushToast({
        tone: 'success',
        title: 'Consultation & Follow-Up Saved',
        description: `${notesTarget.patientName} was notified and can view instructions in their portal.`,
      });
      setNotesTarget(null);
      setClinicalSummary('');
      setFollowUpDate('');
      await loadData();
    } catch (err: any) {
      pushToast({ tone: 'error', title: 'Unable to save notes', description: err?.message });
    }
  }

  async function submitEmergencyOverride(e: React.FormEvent) {
    e.preventDefault();
    const docId = user?.doctorProfile?.id || selectedDoctorId;
    if (!docId) return;
    try {
      const res = await apiRequest(`/doctors/${docId}/schedule-overrides`, {
        method: 'POST',
        body: {
          startTime: new Date(overrideStart).toISOString(),
          endTime: new Date(overrideEnd).toISOString(),
          overrideType,
          delayMinutes: overrideType === 'DELAYED' ? Number(delayMinutes) : 0,
          reason: overrideReason,
        },
      });
      setCascadeResult(res);
      pushToast({
        tone: 'warning',
        title: `Disruption Cascade Executed (${res.affectedAppointments?.length || 0} impacted)`,
        description:
          'Affected bookings flagged, next slots calculated, and patient alerts queued via outbox.',
      });
      await loadData();
    } catch (err: any) {
      pushToast({ tone: 'error', title: 'Override failed', description: err?.message });
    }
  }

  const activeDoctorId = user?.doctorProfile?.id || selectedDoctorId;

  return (
    <div>
      <PageHeader
        title="Doctor Consultation Console"
        subtitle="Real-time chamber queue, cross-branch patient chart inspection, lab ordering, and emergency disruption cascade."
        actions={
          <>
            {user?.role === 'SUPER_ADMIN' && (
              <select
                id="doctor-select"
                name="doctorId"
                aria-label="Select physician console"
                value={activeDoctorId}
                onChange={(e) => setSelectedDoctorId(e.target.value)}
                className="cg-select-pill"
              >
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.fullName} ({d.specialty})
                  </option>
                ))}
              </select>
            )}
            <Button
              variant="danger"
              onClick={() => {
                setCascadeResult(null);
                setOverrideOpen(true);
              }}
            >
              <AlertOctagon className="h-4 w-4" />
              Emergency Schedule Override
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Live Chamber Queue */}
        <div className="lg:col-span-7 space-y-4">
          <h2 className="cg-section-title">Today&rsquo;s Active Chamber Queue</h2>
          {queues.length === 0 ? (
            <Panel className="p-6 text-sm text-ink-muted">
              No patients checked into your chamber queue yet today.
            </Panel>
          ) : (
            queues.map((q) => (
              <Panel key={q.id} className="overflow-hidden">
                <div className="cg-panel-header flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-serif text-base font-semibold text-clinical-800">
                      {q.branchName} • {q.roomNumber}
                    </p>
                    <p className="text-xs font-mono text-ink-muted mt-0.5">
                      Waiting: {q.waitingCount} • Completed: {q.completedCount} • Rolling Avg:{' '}
                      {q.avgConsultMinutes}m
                    </p>
                  </div>
                  <Button size="sm" onClick={() => void handleCallNext(q.doctorId, q.branchId)}>
                    <Megaphone className="h-3.5 w-3.5" />
                    Call Next Patient
                  </Button>
                </div>

                <div className="divide-y divide-line">
                  {q.entries.map((entry: any) => (
                    <div
                      key={entry.id}
                      className="px-5 py-4 flex flex-wrap items-center justify-between gap-3 cg-table-row"
                    >
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-sm font-bold text-clinical-800 bg-clinical-50 border border-clinical-200 px-3 py-1 rounded-full">
                          {entry.tokenLabel}
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-clinical-800">
                            {entry.patient?.fullName}
                          </p>
                          <p className="text-xs font-mono text-ink-muted">
                            {entry.patient?.mrn} • {entry.patient?.phone}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <StatusBadge status={entry.status} />
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void openPatientHistory(entry.patientId)}
                        >
                          <ClipboardList className="h-3.5 w-3.5" />
                          Chart
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            setOrderingFor({
                              patientId: entry.patientId,
                              patientName: entry.patient?.fullName,
                              branchId: q.branchId,
                              appointmentId: entry.appointmentId || undefined,
                            })
                          }
                        >
                          <FlaskConical className="h-3.5 w-3.5" />
                          Order Lab
                        </Button>
                        {entry.appointmentId && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setNotesTarget({
                                appointmentId: entry.appointmentId,
                                patientName: entry.patient?.fullName,
                              });
                              setClinicalSummary('');
                              setFollowUpDate('');
                            }}
                          >
                            <FilePenLine className="h-3.5 w-3.5" />
                            Notes
                          </Button>
                        )}
                        {entry.status === 'CALLED' && (
                          <Button
                            size="sm"
                            onClick={() =>
                              void handleQueueTransition(entry.id, 'IN_CONSULTATION')
                            }
                          >
                            <Play className="h-3.5 w-3.5" />
                            Start Consult
                          </Button>
                        )}
                        {entry.status === 'IN_CONSULTATION' && (
                          <Button
                            size="sm"
                            onClick={() => void handleQueueTransition(entry.id, 'COMPLETED')}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Complete
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </Panel>
            ))
          )}
        </div>

        {/* Upcoming Booked Appointments */}
        <div className="lg:col-span-5 space-y-4">
          <h2 className="cg-section-title">
            Upcoming &amp; Disrupted Appointments ({appointments.length})
          </h2>
          <Panel className="divide-y divide-line overflow-hidden">
            {appointments.map((apt) => (
              <div key={apt.id} className="px-5 py-3.5 text-xs space-y-1 cg-table-row">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-clinical-800 text-sm">
                    {apt.patient?.fullName}
                  </span>
                  <StatusBadge status={apt.status} />
                </div>
                <p className="font-mono text-ink-muted">
                  {formatDateTime(apt.slotStart)} • {apt.branch?.code} • {apt.appointmentCode}
                </p>
                {apt.visitReason && <p className="text-ink-secondary">{apt.visitReason}</p>}
                {apt.disruptedReason && (
                  <p className="text-[#B42318] font-medium">
                    Disrupted: {apt.disruptedReason}
                  </p>
                )}
              </div>
            ))}
          </Panel>
        </div>
      </div>

      {/* Longitudinal Cross-Branch Patient Chart Modal */}
      <Modal
        open={Boolean(patientRecord)}
        onClose={() => setPatientRecord(null)}
        title={
          patientRecord
            ? `${patientRecord.fullName} — Unified Clinical Record (${patientRecord.mrn})`
            : ''
        }
        subtitle="Longitudinal history aggregated across all CareGrid branches."
        maxWidth="max-w-2xl"
      >
        {patientRecord && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl border border-line bg-canvas p-4">
              <div>
                <p className="text-ink-muted">Blood Group</p>
                <p className="font-semibold text-clinical-800 mt-0.5">
                  {patientRecord.bloodGroup || '—'}
                </p>
              </div>
              <div>
                <p className="text-ink-muted">Allergies</p>
                <p className="font-semibold text-[#B42318] mt-0.5">
                  {patientRecord.allergies || 'None known'}
                </p>
              </div>
              <div className="col-span-2">
                <p className="text-ink-muted">Chronic Conditions</p>
                <p className="font-semibold text-clinical-800 mt-0.5">
                  {patientRecord.chronicConditions || 'None recorded'}
                </p>
              </div>
            </div>

            <div>
              <h3 className="cg-kicker mb-2.5">
                Cross-Branch Diagnostic Reports ({patientRecord.diagnosticOrders?.length || 0})
              </h3>
              <div className="space-y-2.5">
                {patientRecord.diagnosticOrders?.map((ord: any) => (
                  <div key={ord.id} className="border border-line rounded-xl p-4">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-clinical-800">
                        {ord.orderCode} • {ord.branch?.name}
                      </span>
                      <StatusBadge status={ord.status} />
                    </div>
                    {ord.items?.map((it: any) => (
                      <div key={it.id} className="mt-2.5">
                        <p className="font-semibold text-clinical-600">{it.test?.name}</p>
                        <div className="mt-1.5 grid grid-cols-2 gap-2">
                          {it.results?.map((r: any) => (
                            <div
                              key={r.id}
                              className="flex items-center justify-between bg-canvas px-3 py-1.5 rounded-lg border border-line"
                            >
                              <span>{r.analyteLabel}</span>
                              <span className="font-mono font-semibold">
                                {r.valueText} {r.unit} ({r.flag})
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Order Diagnostic Tests Modal */}
      <Modal
        open={Boolean(orderingFor)}
        onClose={() => setOrderingFor(null)}
        title="Order Diagnostic Tests"
        subtitle={
          orderingFor
            ? `Patient: ${orderingFor.patientName} • Automatically routes to Lab Worklist & Billing Ledger.`
            : ''
        }
      >
        <div className="space-y-4">
          <div className="space-y-0 max-h-64 overflow-y-auto border border-line rounded-xl divide-y divide-line">
            {catalog.map((t) => {
              const checked = selectedTestIds.includes(t.id);
              return (
                <label
                  key={t.id}
                  className="flex items-center justify-between px-4 py-3 text-xs hover:bg-clinical-50/40 cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedTestIds((prev) =>
                          checked ? prev.filter((id) => id !== t.id) : [...prev, t.id],
                        )
                      }
                    />
                    <div>
                      <p className="font-semibold text-clinical-800">
                        {formatTestTitle(t.name, t.code)}
                      </p>
                      <p className="text-ink-muted">
                        {t.category} • {t.sampleType} • TAT {t.turnaroundHours}h
                      </p>
                    </div>
                  </div>
                  <span className="font-mono font-semibold text-clinical-800 tabular-nums">
                    {formatCurrency(t.price)}
                  </span>
                </label>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="doc-order-priority" className="cg-label">
                Priority
              </label>
              <select
                id="doc-order-priority"
                name="priority"
                value={orderPriority}
                onChange={(e) => setOrderPriority(e.target.value as any)}
                className="cg-input-sm w-full"
              >
                <option value="ROUTINE">Routine</option>
                <option value="URGENT">Urgent (STAT)</option>
              </select>
            </div>
            <div>
              <label htmlFor="doc-clinical-notes" className="cg-label">
                Clinical Notes
              </label>
              <input
                id="doc-clinical-notes"
                name="clinicalNotes"
                value={clinicalNotes}
                onChange={(e) => setClinicalNotes(e.target.value)}
                placeholder="Fasting required, suspected..."
                className="cg-input-sm w-full"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-line">
            <Button variant="secondary" onClick={() => setOrderingFor(null)}>
              Cancel
            </Button>
            <Button
              disabled={selectedTestIds.length === 0}
              onClick={() => void submitDiagnosticOrder()}
            >
              Submit Order ({selectedTestIds.length} tests)
            </Button>
          </div>
        </div>
      </Modal>

      {/* Emergency Schedule Disruption Cascade Modal */}
      <Modal
        open={overrideOpen}
        onClose={() => setOverrideOpen(false)}
        title="Emergency Schedule Override & Automated Disruption Cascade"
        subtitle="Atomically blocks slots, flags overlapping bookings, calculates next available slots, and queues patient SMS/In-App alerts."
      >
        <form onSubmit={submitEmergencyOverride} className="space-y-4">
          {cascadeResult && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950 space-y-1">
              <p className="font-semibold">
                Cascade Complete — {cascadeResult.affectedAppointments?.length || 0} Patient(s) Automatically Notified
              </p>
              <p>
                Affected appointments transitioned to DISRUPTED with pre-computed alternative slots,
                reception alerts pushed via WebSocket, and audit log recorded.
              </p>
            </div>
          )}

          <div>
            <label htmlFor="override-type" className="cg-label">
              Override Type
            </label>
            <select
              id="override-type"
              name="overrideType"
              value={overrideType}
              onChange={(e) => setOverrideType(e.target.value as any)}
              className="cg-select w-full"
            >
              <option value="UNAVAILABLE">
                Unavailable (Block window &amp; cascade disruption + reschedule offers)
              </option>
              <option value="DELAYED">
                Running Late (Propagate live delay minutes to queue ETAs &amp; kiosk)
              </option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="override-start" className="cg-label">
                Start Time
              </label>
              <input
                id="override-start"
                name="overrideStart"
                type="datetime-local"
                required
                value={overrideStart}
                onChange={(e) => setOverrideStart(e.target.value)}
                className="cg-input-sm w-full font-mono"
              />
            </div>
            <div>
              <label htmlFor="override-end" className="cg-label">
                End Time
              </label>
              <input
                id="override-end"
                name="overrideEnd"
                type="datetime-local"
                required
                value={overrideEnd}
                onChange={(e) => setOverrideEnd(e.target.value)}
                className="cg-input-sm w-full font-mono"
              />
            </div>
          </div>

          {overrideType === 'DELAYED' && (
            <div>
              <label htmlFor="override-delay" className="cg-label">
                Delay (Minutes)
              </label>
              <input
                id="override-delay"
                name="delayMinutes"
                type="number"
                min={5}
                max={240}
                value={delayMinutes}
                onChange={(e) => setDelayMinutes(Number(e.target.value))}
                className="cg-input font-mono"
              />
            </div>
          )}

          <div>
            <label htmlFor="override-reason" className="cg-label">
              Mandatory Clinical / Operational Reason
            </label>
            <textarea
              id="override-reason"
              name="overrideReason"
              required
              minLength={5}
              rows={2}
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              className="cg-input"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-line">
            <Button type="button" variant="secondary" onClick={() => setOverrideOpen(false)}>
              Close
            </Button>
            <Button type="submit" variant="danger">
              Execute Override Cascade
            </Button>
          </div>
        </form>
      </Modal>

      {/* Consultation Summary & Follow-Up Plan Modal */}
      <Modal
        open={Boolean(notesTarget)}
        onClose={() => setNotesTarget(null)}
        title="Consultation Summary & Follow-Up Plan"
        subtitle={
          notesTarget
            ? `Patient: ${notesTarget.patientName} • Automatically audited and delivered to the Patient Portal.`
            : ''
        }
      >
        <form onSubmit={submitClinicalNotes} className="space-y-4">
          <div>
            <label htmlFor="doc-summary-notes" className="block text-xs font-semibold text-ink-secondary mb-1">
              Diagnosis, Prescription &amp; Care Instructions
            </label>
            <textarea
              id="doc-summary-notes"
              name="clinicalSummary"
              required
              minLength={5}
              rows={4}
              value={clinicalSummary}
              onChange={(e) => setClinicalSummary(e.target.value)}
              placeholder="e.g. Diagnosis: Mild dyslipidemia. Rx: Lifestyle modification + Atorvastatin 10mg nightly. Repeat Lipid Panel prior to follow-up."
              className="w-full rounded-xl border border-line-strong px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="doc-followup-date" className="block text-xs font-semibold text-ink-secondary mb-1">
              Recommended Follow-Up Date (Optional)
            </label>
            <input
              id="doc-followup-date"
              name="followUpDate"
              type="date"
              value={followUpDate}
              onChange={(e) => setFollowUpDate(e.target.value)}
              className="w-full rounded-xl border border-line-strong px-3.5 py-2 text-xs font-mono"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <Button type="button" variant="secondary" onClick={() => setNotesTarget(null)}>
              Cancel
            </Button>
            <Button type="submit">Save &amp; Notify Patient</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
