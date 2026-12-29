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
import { formatCurrency, formatDateTime, todayYMD } from '@/lib/format';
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

  const loadData = useCallback(async () => {
    try {
      const [cat, docs] = await Promise.all([
        apiRequest<any[]>('/diagnostics/catalog'),
        apiRequest<any[]>(`/doctors?date=${todayYMD()}`),
      ]);
      setCatalog(cat);
      setDoctors(docs);

      const resolvedDocId =
        user?.doctorProfile?.id || selectedDoctorId || docs[0]?.id || '';
      if (!selectedDoctorId && resolvedDocId) setSelectedDoctorId(resolvedDocId);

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
                value={activeDoctorId}
                onChange={(e) => setSelectedDoctorId(e.target.value)}
                className="rounded-md border border-line-strong bg-white px-3 py-2 text-xs font-medium"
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
          <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Today&rsquo;s Active Chamber Queue
          </h2>
          {queues.length === 0 ? (
            <Panel className="p-6 text-sm text-ink-muted">
              No patients checked into your chamber queue yet today.
            </Panel>
          ) : (
            queues.map((q) => (
              <Panel key={q.id} className="overflow-hidden">
                <div className="px-5 py-3.5 bg-slate-50/80 border-b border-line flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-ink">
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
                      className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-sm font-bold text-clinical-700 bg-clinical-50 border border-clinical-200 px-2.5 py-1 rounded">
                          {entry.tokenLabel}
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-ink">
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
          <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Upcoming & Disrupted Appointments ({appointments.length})
          </h2>
          <Panel className="divide-y divide-line overflow-hidden">
            {appointments.map((apt) => (
              <div key={apt.id} className="px-4 py-3 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink text-sm">
                    {apt.patient?.fullName}
                  </span>
                  <StatusBadge status={apt.status} />
                </div>
                <p className="font-mono text-ink-muted">
                  {formatDateTime(apt.slotStart)} • {apt.branch?.code} • {apt.appointmentCode}
                </p>
                {apt.visitReason && <p className="text-ink-secondary">{apt.visitReason}</p>}
                {apt.disruptedReason && (
                  <p className="text-red-700 font-medium">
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
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-md border border-line bg-slate-50 p-3">
              <div>
                <p className="text-ink-muted">Blood Group</p>
                <p className="font-semibold text-ink mt-0.5">{patientRecord.bloodGroup || '—'}</p>
              </div>
              <div>
                <p className="text-ink-muted">Allergies</p>
                <p className="font-semibold text-red-700 mt-0.5">
                  {patientRecord.allergies || 'None known'}
                </p>
              </div>
              <div className="col-span-2">
                <p className="text-ink-muted">Chronic Conditions</p>
                <p className="font-semibold text-ink mt-0.5">
                  {patientRecord.chronicConditions || 'None recorded'}
                </p>
              </div>
            </div>

            <div>
              <h3 className="font-semibold uppercase tracking-wider text-[11px] text-ink-muted mb-2">
                Cross-Branch Diagnostic Reports ({patientRecord.diagnosticOrders?.length || 0})
              </h3>
              <div className="space-y-2">
                {patientRecord.diagnosticOrders?.map((ord: any) => (
                  <div key={ord.id} className="border border-line rounded-md p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-ink">
                        {ord.orderCode} • {ord.branch?.name}
                      </span>
                      <StatusBadge status={ord.status} />
                    </div>
                    {ord.items?.map((it: any) => (
                      <div key={it.id} className="mt-2">
                        <p className="font-medium text-clinical-700">{it.test?.name}</p>
                        <div className="mt-1 grid grid-cols-2 gap-1.5">
                          {it.results?.map((r: any) => (
                            <div
                              key={r.id}
                              className="flex items-center justify-between bg-slate-50 px-2 py-1 rounded border border-line"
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
          <div className="space-y-2 max-h-64 overflow-y-auto border border-line rounded-md divide-y divide-line">
            {catalog.map((t) => {
              const checked = selectedTestIds.includes(t.id);
              return (
                <label
                  key={t.id}
                  className="flex items-center justify-between px-3.5 py-2.5 text-xs hover:bg-slate-50 cursor-pointer"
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
                      <p className="font-semibold text-ink">
                        {t.name} <span className="font-mono text-ink-muted">({t.code})</span>
                      </p>
                      <p className="text-ink-muted">
                        {t.category} • {t.sampleType} • TAT {t.turnaroundHours}h
                      </p>
                    </div>
                  </div>
                  <span className="font-mono font-semibold text-ink tabular-nums">
                    {formatCurrency(t.price)}
                  </span>
                </label>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Priority</label>
              <select
                value={orderPriority}
                onChange={(e) => setOrderPriority(e.target.value as any)}
                className="w-full rounded-md border border-line-strong px-3 py-2 text-xs bg-white"
              >
                <option value="ROUTINE">Routine</option>
                <option value="URGENT">Urgent (STAT)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Clinical Notes
              </label>
              <input
                value={clinicalNotes}
                onChange={(e) => setClinicalNotes(e.target.value)}
                placeholder="Fasting required, suspected..."
                className="w-full rounded-md border border-line-strong px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-line">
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
            <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950 space-y-1">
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
            <label className="block text-xs font-medium text-ink-secondary mb-1">Override Type</label>
            <select
              value={overrideType}
              onChange={(e) => setOverrideType(e.target.value as any)}
              className="w-full rounded-md border border-line-strong px-3 py-2 text-sm bg-white"
            >
              <option value="UNAVAILABLE">
                Unavailable (Block window & cascade disruption + reschedule offers)
              </option>
              <option value="DELAYED">
                Running Late (Propagate live delay minutes to queue ETAs & kiosk)
              </option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Start Time</label>
              <input
                type="datetime-local"
                required
                value={overrideStart}
                onChange={(e) => setOverrideStart(e.target.value)}
                className="w-full rounded-md border border-line-strong px-3 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">End Time</label>
              <input
                type="datetime-local"
                required
                value={overrideEnd}
                onChange={(e) => setOverrideEnd(e.target.value)}
                className="w-full rounded-md border border-line-strong px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>

          {overrideType === 'DELAYED' && (
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Delay (Minutes)
              </label>
              <input
                type="number"
                min={5}
                max={240}
                value={delayMinutes}
                onChange={(e) => setDelayMinutes(Number(e.target.value))}
                className="w-full rounded-md border border-line-strong px-3 py-2 text-sm font-mono"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">
              Mandatory Clinical / Operational Reason
            </label>
            <textarea
              required
              minLength={5}
              rows={2}
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              className="w-full rounded-md border border-line-strong px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-line">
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
            <label className="block text-xs font-semibold text-ink-secondary mb-1">
              Diagnosis, Prescription &amp; Care Instructions
            </label>
            <textarea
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
            <label className="block text-xs font-semibold text-ink-secondary mb-1">
              Recommended Follow-Up Date (Optional)
            </label>
            <input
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
