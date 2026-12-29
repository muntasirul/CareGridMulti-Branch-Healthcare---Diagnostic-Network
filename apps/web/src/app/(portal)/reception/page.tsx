'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightCircle,
  CheckCircle2,
  Edit3,
  Megaphone,
  RotateCcw,
  Search,
  SkipForward,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '@/providers/auth-provider';
import { useSocketEvent } from '@/providers/socket-provider';
import { useToast } from '@/providers/toast-provider';
import { apiRequest, ApiClientError } from '@/lib/api';
import { formatDateOnly, formatDateTime, todayYMD } from '@/lib/format';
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

export default function ReceptionDeskPage() {
  const { user } = useAuth();
  const { pushToast } = useToast();

  const [branches, setBranches] = useState<any[]>([]);
  const [branchId, setBranchId] = useState<string>('');
  const [doctors, setDoctors] = useState<any[]>([]);
  const [queues, setQueues] = useState<any[]>([]);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [patients, setPatients] = useState<any[]>([]);
  const [patientQuery, setPatientQuery] = useState('');

  // Register Global Patient Modal
  const [regOpen, setRegOpen] = useState(false);
  const [regForm, setRegForm] = useState({
    fullName: '',
    phone: '',
    dateOfBirth: '1990-01-15',
    gender: 'Male',
    bloodGroup: 'B+',
    email: '',
    address: '',
  });
  const [duplicateAlert, setDuplicateAlert] = useState<any | null>(null);

  // Walk-in Check-in Modal
  const [walkInPatient, setWalkInPatient] = useState<any | null>(null);
  const [walkInDoctorId, setWalkInDoctorId] = useState('');

  // OCC-Guarded Patient Profile Editor
  const [editingPatient, setEditingPatient] = useState<any | null>(null);
  const [editForm, setEditForm] = useState({
    fullName: '',
    phone: '',
    address: '',
    allergies: '',
    chronicConditions: '',
    reason: '',
  });
  const [patientOccConflict, setPatientOccConflict] = useState<OccConflictState | null>(null);

  const loadStatic = useCallback(async () => {
    try {
      const [brs, docs] = await Promise.all([
        apiRequest<any[]>('/branches'),
        apiRequest<any[]>(`/doctors?date=${todayYMD()}`),
      ]);
      setBranches(brs);
      setDoctors(docs);
      const initialBranch = user?.branchId || brs[0]?.id || '';
      setBranchId((prev) => prev || initialBranch);
      if (docs[0]?.id) setWalkInDoctorId((prev) => prev || docs[0].id);
    } catch {
      // ignore
    }
  }, [user?.branchId]);

  const loadOperational = useCallback(async () => {
    const bParam = branchId ? `?branchId=${branchId}` : '';
    try {
      const [qData, aptData] = await Promise.all([
        apiRequest<any[]>(`/queue/live${bParam}`),
        apiRequest<any[]>(`/appointments${bParam}`),
      ]);
      setQueues(qData);
      setAppointments(aptData);
    } catch {
      // ignore
    }
  }, [branchId]);

  const searchPatients = useCallback(async (q: string) => {
    try {
      const data = await apiRequest<any[]>(
        `/patients${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`,
      );
      setPatients(data);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadStatic();
  }, [loadStatic]);

  useEffect(() => {
    if (branchId || user?.role === 'SUPER_ADMIN') {
      void loadOperational();
    }
  }, [branchId, user?.role, loadOperational]);

  useEffect(() => {
    const t = setTimeout(() => void searchPatients(patientQuery), 200);
    return () => clearTimeout(t);
  }, [patientQuery, searchPatients]);

  useSocketEvent('queue.updated', () => void loadOperational());
  useSocketEvent('schedule.disrupted', () => {
    pushToast({
      tone: 'warning',
      title: 'Schedule Disruption Alert',
      description: 'Affected appointments have been flagged for fast recovery.',
    });
    void loadOperational();
  });

  async function handleCheckInAppointment(appointmentId: string) {
    try {
      const entry = await apiRequest('/queue/check-in', {
        method: 'POST',
        body: { appointmentId },
      });
      pushToast({
        tone: 'success',
        title: `Checked In — Token ${entry.tokenLabel}`,
        description: 'Live waiting room display and patient tracker updated.',
      });
      await loadOperational();
    } catch (err: any) {
      pushToast({ tone: 'error', title: 'Check-in failed', description: err?.message });
    }
  }

  async function handleWalkInCheckIn() {
    if (!walkInPatient || !walkInDoctorId || !branchId) return;
    try {
      const entry = await apiRequest('/queue/check-in', {
        method: 'POST',
        body: {
          patientId: walkInPatient.id,
          doctorId: walkInDoctorId,
          branchId,
          notes: 'Walk-in check-in at front desk',
        },
      });
      pushToast({
        tone: 'success',
        title: `Walk-In Token Issued — ${entry.tokenLabel}`,
        description: `${walkInPatient.fullName} added to live queue.`,
      });
      setWalkInPatient(null);
      await loadOperational();
    } catch (err: any) {
      pushToast({ tone: 'error', title: 'Walk-in failed', description: err?.message });
    }
  }

  async function handleCallNext(doctorId: string, qBranchId: string) {
    try {
      const entry = await apiRequest('/queue/call-next', {
        method: 'POST',
        body: { doctorId, branchId: qBranchId },
      });
      pushToast({
        tone: 'info',
        title: `Called Token ${entry.tokenLabel}`,
        description: 'Patient and public waiting room display notified.',
      });
      await loadOperational();
    } catch (err: any) {
      pushToast({ tone: 'warning', title: 'Unable to call next', description: err?.message });
    }
  }

  async function handleQueueStatus(entryId: string, status: string, notes?: string) {
    try {
      await apiRequest(`/queue/${entryId}/status`, {
        method: 'PATCH',
        body: { status, ...(notes ? { notes } : {}) },
      });
      await loadOperational();
    } catch (err: any) {
      pushToast({ tone: 'error', title: 'Queue update failed', description: err?.message });
    }
  }

  async function handleRebookDisrupted(apt: any, sug: any) {
    try {
      await apiRequest(`/appointments/${apt.id}/reschedule`, {
        method: 'PATCH',
        body: {
          expectedVersion: apt.version,
          newSlotStart: sug.start,
          newSlotEnd: sug.end,
          newBranchId: sug.branchId,
          reason: 'Rebooked by reception desk after emergency disruption',
        },
      });
      pushToast({
        tone: 'success',
        title: `Rebooked ${apt.appointmentCode}`,
        description: `Patient automatically notified of new slot ${formatDateTime(sug.start)}.`,
      });
      await loadOperational();
    } catch (err: any) {
      pushToast({ tone: 'error', title: 'Rebook failed', description: err?.message });
    }
  }

  function openPatientEditor(p: any) {
    setEditingPatient(p);
    setEditForm({
      fullName: p.fullName || '',
      phone: p.phone || '',
      address: p.address || '',
      allergies: p.allergies || '',
      chronicConditions: p.chronicConditions || '',
      reason: 'Updated clinical/contact record at front desk',
    });
  }

  async function submitPatientEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPatient) return;
    try {
      const updated = await apiRequest(`/patients/${editingPatient.id}`, {
        method: 'PATCH',
        body: {
          expectedVersion: editingPatient.version,
          fullName: editForm.fullName,
          phone: editForm.phone,
          address: editForm.address,
          allergies: editForm.allergies,
          chronicConditions: editForm.chronicConditions,
          reason: editForm.reason,
        },
      });
      pushToast({
        tone: 'success',
        title: `Patient Updated (v${updated.version})`,
        description: `${updated.mrn} saved and recorded in the immutable audit trail.`,
      });
      setEditingPatient(null);
      void searchPatients(patientQuery);
    } catch (err: any) {
      if (
        err instanceof ApiClientError &&
        err.statusCode === 409 &&
        err.errorCode === 'OPTIMISTIC_LOCK_CONFLICT'
      ) {
        const latest = err.details?.latestRecord;
        setPatientOccConflict({
          message: err.message,
          expectedVersion: editingPatient.version,
          currentVersion: err.details?.currentVersion || editingPatient.version + 1,
          localDraftSummary: [
            { label: 'Full Name', value: editForm.fullName },
            { label: 'Phone', value: editForm.phone },
            { label: 'Allergies', value: editForm.allergies || '—' },
            { label: 'Address', value: editForm.address || '—' },
          ],
          serverLatestSummary: [
            { label: 'Full Name', value: latest?.fullName || '—' },
            { label: 'Phone', value: latest?.phone || '—' },
            { label: 'Allergies', value: latest?.allergies || '—' },
            { label: 'Address', value: latest?.address || '—' },
          ],
          latestRecord: latest,
        });
      } else {
        pushToast({ tone: 'error', title: 'Update failed', description: err?.message });
      }
    }
  }

  async function handleRegisterGlobalPatient(e: React.FormEvent) {
    e.preventDefault();
    setDuplicateAlert(null);
    try {
      const created = await apiRequest('/patients', {
        method: 'POST',
        body: {
          ...regForm,
          email: regForm.email.trim() || undefined,
          registeredBranchId: branchId || undefined,
        },
      });
      pushToast({
        tone: 'success',
        title: `Global MRN Issued — ${created.mrn}`,
        description: `${created.fullName} is now accessible at all CareGrid branches.`,
      });
      setRegOpen(false);
      setRegForm({
        fullName: '',
        phone: '',
        dateOfBirth: '1990-01-15',
        gender: 'Male',
        bloodGroup: 'B+',
        email: '',
        address: '',
      });
      void searchPatients(patientQuery);
    } catch (err: any) {
      if (err?.errorCode === 'PATIENT_ALREADY_REGISTERED_GLOBALLY') {
        setDuplicateAlert(err);
      } else {
        pushToast({ tone: 'error', title: 'Registration error', description: err?.message });
      }
    }
  }

  const disruptedApts = appointments.filter((a) => a.status === 'DISRUPTED');
  const bookedApts = appointments.filter((a) => a.status === 'BOOKED');

  return (
    <div>
      <PageHeader
        title="Reception & Live Queue Control"
        subtitle="Unified cross-branch patient lookup, atomic check-in tokens, queue management, and disruption recovery."
        actions={
          <>
            <select
              id="reception-branch-select"
              name="branchId"
              aria-label="Filter reception queues by branch"
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="cg-select-pill"
            >
              {user?.role === 'SUPER_ADMIN' && <option value="">All Branches</option>}
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
            <Button onClick={() => setRegOpen(true)}>
              <UserPlus className="h-4 w-4" />
              Register Global Patient
            </Button>
          </>
        }
      />

      {/* Disruption Recovery Panel */}
      {disruptedApts.length > 0 && (
        <Panel className="mb-6 border-red-200 bg-red-50/75 p-5 space-y-3">
          <div className="flex items-center gap-2 text-red-950">
            <AlertTriangle className="h-4 w-4 text-[#B42318]" />
            <h2 className="font-serif text-base font-semibold">
              Disruption Recovery Queue ({disruptedApts.length} impacted patients — already notified automatically)
            </h2>
          </div>
          <div className="space-y-2.5">
            {disruptedApts.map((apt) => (
              <div
                key={apt.id}
                className="rounded-xl bg-white border border-red-200 px-4 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="text-xs">
                  <p className="font-semibold text-clinical-800 text-sm">
                    {apt.patient?.fullName}{' '}
                    <span className="font-mono text-xs text-clinical-600">
                      ({apt.patient?.mrn})
                    </span>{' '}
                    • {apt.patient?.phone}
                  </p>
                  <p className="text-ink-muted mt-0.5">
                    {apt.doctor?.user?.fullName} • Original:{' '}
                    <span className="font-mono">{formatDateTime(apt.slotStart)}</span> • Reason:{' '}
                    <span className="text-[#B42318]">{apt.disruptedReason}</span>
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {Array.isArray(apt.suggestedRescheduleSlots) &&
                    apt.suggestedRescheduleSlots.slice(0, 2).map((sug: any, idx: number) => (
                      <Button
                        key={idx}
                        size="sm"
                        onClick={() => void handleRebookDisrupted(apt, sug)}
                      >
                        Rebook → {formatDateTime(sug.start)}
                      </Button>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left 7 cols: Live Doctor Queues + Check-in List */}
        <div className="xl:col-span-7 space-y-6">
          <div className="space-y-4">
            <h2 className="cg-section-title">
              Active Branch Queues (Live Sync)
            </h2>
            {queues.length === 0 ? (
              <Panel className="p-6 text-sm text-ink-muted">
                No active daily queues open for this branch today. Check in a patient below to start
                a doctor&rsquo;s live queue.
              </Panel>
            ) : (
              queues.map((q) => (
                <Panel key={q.id} className="overflow-hidden">
                  <div className="cg-panel-header flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-serif text-base font-semibold text-clinical-800">
                        {q.doctorName}{' '}
                        <span className="font-sans text-xs font-normal text-ink-muted">
                          • {q.specialty} • {q.roomNumber}
                        </span>
                      </p>
                      <p className="text-[11px] font-mono text-ink-muted mt-0.5">
                        Now Serving: {q.currentlyServingToken || '—'} • Waiting: {q.waitingCount} •
                        Rolling Avg: {q.avgConsultMinutes}m
                        {q.delayMinutes > 0 ? ` • Delay +${q.delayMinutes}m` : ''}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => void handleCallNext(q.doctorId, q.branchId)}
                    >
                      <Megaphone className="h-3.5 w-3.5" />
                      Call Next
                    </Button>
                  </div>

                  <div className="divide-y divide-line">
                    {q.entries.map((entry: any) => (
                      <div
                        key={entry.id}
                        className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs cg-table-row"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="font-mono text-sm font-bold text-clinical-800 bg-clinical-50 border border-clinical-200 px-2.5 py-0.5 rounded-full tabular-nums">
                            {entry.tokenLabel}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-clinical-800 truncate">
                              {entry.patient?.fullName}
                            </p>
                            <p className="font-mono text-[11px] text-ink-muted">
                              {entry.patient?.mrn}
                              {entry.status === 'WAITING'
                                ? ` • ${entry.patientsAhead} ahead • ~${entry.estimatedWaitMinutes}m ETA`
                                : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          <StatusBadge status={entry.status} />
                          {entry.status === 'CALLED' && (
                            <Button
                              size="sm"
                              onClick={() => void handleQueueStatus(entry.id, 'IN_CONSULTATION')}
                            >
                              Start
                            </Button>
                          )}
                          {entry.status === 'IN_CONSULTATION' && (
                            <Button
                              size="sm"
                              onClick={() => void handleQueueStatus(entry.id, 'COMPLETED')}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Complete
                            </Button>
                          )}
                          {(entry.status === 'WAITING' || entry.status === 'CALLED') && (
                            <Button
                              size="sm"
                              variant="secondary"
                              title="Patient stepped out temporarily"
                              onClick={() =>
                                void handleQueueStatus(
                                  entry.id,
                                  'SKIPPED',
                                  'Temporarily away from waiting area',
                                )
                              }
                            >
                              <SkipForward className="h-3.5 w-3.5" />
                              Skip
                            </Button>
                          )}
                          {entry.status === 'SKIPPED' && (
                            <Button
                              size="sm"
                              variant="secondary"
                              title="Fair grace re-entry right behind next patient"
                              onClick={() =>
                                void handleQueueStatus(
                                  entry.id,
                                  'WAITING',
                                  'Patient returned — grace re-entry applied',
                                )
                              }
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Grace Re-Queue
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

          {/* Pending Check-ins (Booked Appointments) */}
          <Panel className="overflow-hidden">
            <div className="cg-panel-header flex items-center justify-between">
              <h2 className="font-serif text-base font-semibold text-clinical-800">
                Scheduled Appointments Awaiting Check-In ({bookedApts.length})
              </h2>
            </div>
            <div className="divide-y divide-line">
              {bookedApts.length === 0 ? (
                <p className="p-5 text-xs text-ink-muted">
                  All booked appointments are checked in.
                </p>
              ) : (
                bookedApts.map((apt) => (
                  <div
                    key={apt.id}
                    className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs cg-table-row"
                  >
                    <div>
                      <p className="font-semibold text-clinical-800">
                        {apt.patient?.fullName}{' '}
                        <span className="font-mono text-clinical-600">({apt.patient?.mrn})</span>
                      </p>
                      <p className="text-ink-muted mt-0.5">
                        {apt.doctor?.user?.fullName} •{' '}
                        <span className="font-mono">{formatDateTime(apt.slotStart)}</span> •{' '}
                        {apt.appointmentCode}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => void handleCheckInAppointment(apt.id)}
                    >
                      <ArrowRightCircle className="h-3.5 w-3.5" />
                      Check In &amp; Issue Token
                    </Button>
                  </div>
                ))
              )}
            </div>
          </Panel>
        </div>

        {/* Right 5 cols: Unified Global Patient Search (Cross-Branch Zero-Duplicate Lookup) */}
        <div className="xl:col-span-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="cg-section-title flex items-center gap-2">
              <Users className="h-4 w-4 text-clinical-600" />
              Unified Global Patient Registry
            </h2>
          </div>

          <Panel className="overflow-hidden">
            <div className="p-4 border-b border-line bg-canvas">
              <div className="relative">
                <Search className="h-4 w-4 text-clinical-600 absolute left-3.5 top-2.5" />
                <input
                  id="reception-patient-search"
                  name="patientQuery"
                  aria-label="Lookup patient by MRN, phone, NID, or name"
                  value={patientQuery}
                  onChange={(e) => setPatientQuery(e.target.value)}
                  placeholder="Lookup by MRN, mobile phone, NID, or name across all branches…"
                  className="w-full rounded-full border border-line-strong bg-white pl-10 pr-4 py-2 text-xs focus:border-clinical-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="divide-y divide-line max-h-[600px] overflow-y-auto">
              {patients.map((p) => (
                <div
                  key={p.id}
                  className="px-5 py-3.5 flex items-start justify-between gap-3 cg-table-row"
                >
                  <div className="min-w-0 text-xs">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-clinical-800 text-sm">{p.fullName}</span>
                      <span className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-clinical-50 text-clinical-700 border border-clinical-200">
                        {p.mrn}
                      </span>
                    </div>
                    <p className="font-mono text-ink-muted mt-0.5">
                      {p.phone} • {p.gender} • DOB {formatDateOnly(p.dateOfBirth)}
                    </p>
                    <p className="text-[11px] text-ink-secondary mt-0.5">
                      Origin Branch:{' '}
                      <strong className="font-mono text-clinical-800">{p.registeredBranch?.code}</strong> (
                      {p.registeredBranch?.city}) • {p._count?.appointments || 0} visits •{' '}
                      {p._count?.diagnosticOrders || 0} lab orders
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="ghost"
                      title={`Edit Global Profile (OCC v${p.version})`}
                      onClick={() => openPatientEditor(p)}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setWalkInPatient(p)}
                    >
                      Walk-In
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>

      {/* Register Unified Global Patient Modal */}
      <Modal
        open={regOpen}
        onClose={() => {
          setRegOpen(false);
          setDuplicateAlert(null);
        }}
        title="Register Unified Global Patient"
        subtitle="Creates a single CareGrid MRN recognized across Dhaka, Chattogram, and Sylhet."
      >
        <form onSubmit={handleRegisterGlobalPatient} className="space-y-4">
          {duplicateAlert && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
              <p className="font-semibold">Cross-Branch Duplicate Prevented</p>
              <p className="mt-1">{duplicateAlert.message}</p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="rec-reg-name" className="cg-label">
                Full Name
              </label>
              <input
                id="rec-reg-name"
                name="fullName"
                required
                value={regForm.fullName}
                onChange={(e) => setRegForm({ ...regForm, fullName: e.target.value })}
                className="cg-input"
              />
            </div>
            <div>
              <label htmlFor="rec-reg-phone" className="cg-label">
                Mobile Phone (Global Unique Key)
              </label>
              <input
                id="rec-reg-phone"
                name="phone"
                required
                value={regForm.phone}
                onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })}
                placeholder="+88017..."
                className="cg-input font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="rec-reg-dob" className="cg-label">
                DOB
              </label>
              <input
                id="rec-reg-dob"
                name="dateOfBirth"
                type="date"
                required
                value={regForm.dateOfBirth}
                onChange={(e) => setRegForm({ ...regForm, dateOfBirth: e.target.value })}
                className="cg-input-sm w-full font-mono"
              />
            </div>
            <div>
              <label htmlFor="rec-reg-gender" className="cg-label">
                Gender
              </label>
              <select
                id="rec-reg-gender"
                name="gender"
                value={regForm.gender}
                onChange={(e) => setRegForm({ ...regForm, gender: e.target.value })}
                className="cg-input-sm w-full"
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label htmlFor="rec-reg-blood" className="cg-label">
                Blood
              </label>
              <input
                id="rec-reg-blood"
                name="bloodGroup"
                value={regForm.bloodGroup}
                onChange={(e) => setRegForm({ ...regForm, bloodGroup: e.target.value })}
                className="cg-input-sm w-full"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="rec-reg-email" className="cg-label">
                Email (Optional)
              </label>
              <input
                id="rec-reg-email"
                name="email"
                type="email"
                value={regForm.email}
                onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                className="cg-input"
              />
            </div>
            <div>
              <label htmlFor="rec-reg-address" className="cg-label">
                Address
              </label>
              <input
                id="rec-reg-address"
                name="address"
                value={regForm.address}
                onChange={(e) => setRegForm({ ...regForm, address: e.target.value })}
                className="cg-input"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-line">
            <Button type="button" variant="secondary" onClick={() => setRegOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Issue Unified MRN</Button>
          </div>
        </form>
      </Modal>

      {/* Walk-In Queue Check-in Modal */}
      <Modal
        open={Boolean(walkInPatient)}
        onClose={() => setWalkInPatient(null)}
        title="Walk-In Live Queue Check-In"
        subtitle={
          walkInPatient
            ? `Patient: ${walkInPatient.fullName} (${walkInPatient.mrn}) — Zero duplicate re-registration.`
            : ''
        }
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="walkin-doctor-select" className="cg-label">
              Assign Doctor
            </label>
            <select
              id="walkin-doctor-select"
              name="walkInDoctorId"
              value={walkInDoctorId}
              onChange={(e) => setWalkInDoctorId(e.target.value)}
              className="cg-select w-full"
            >
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.fullName} ({d.specialty})
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-line">
            <Button variant="secondary" onClick={() => setWalkInPatient(null)}>
              Cancel
            </Button>
            <Button onClick={() => void handleWalkInCheckIn()}>Issue Walk-In Token</Button>
          </div>
        </div>
      </Modal>

      {/* OCC-Protected Global Patient Edit Modal */}
      <Modal
        open={Boolean(editingPatient)}
        onClose={() => setEditingPatient(null)}
        title={editingPatient ? `Edit Unified Record — ${editingPatient.mrn}` : ''}
        subtitle={
          editingPatient
            ? `Locking Version: v${editingPatient.version} • Prevents accidental simultaneous overwrites across branches.`
            : ''
        }
      >
        <form onSubmit={submitPatientEdit} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="edit-patient-name" className="block text-xs font-semibold text-ink-secondary mb-1">
                Full Name
              </label>
              <input
                id="edit-patient-name"
                name="fullName"
                required
                value={editForm.fullName}
                onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                className="w-full rounded-xl border border-line-strong px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-patient-phone" className="block text-xs font-semibold text-ink-secondary mb-1">
                Phone
              </label>
              <input
                id="edit-patient-phone"
                name="phone"
                required
                value={editForm.phone}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                className="w-full rounded-xl border border-line-strong px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>
          <div>
            <label htmlFor="edit-patient-address" className="block text-xs font-semibold text-ink-secondary mb-1">
              Address
            </label>
            <input
              id="edit-patient-address"
              name="address"
              value={editForm.address}
              onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
              className="w-full rounded-xl border border-line-strong px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="edit-patient-allergies" className="block text-xs font-semibold text-ink-secondary mb-1">
                Allergies
              </label>
              <input
                id="edit-patient-allergies"
                name="allergies"
                value={editForm.allergies}
                onChange={(e) => setEditForm({ ...editForm, allergies: e.target.value })}
                className="w-full rounded-xl border border-line-strong px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-patient-chronic" className="block text-xs font-semibold text-ink-secondary mb-1">
                Chronic Conditions
              </label>
              <input
                id="edit-patient-chronic"
                name="chronicConditions"
                value={editForm.chronicConditions}
                onChange={(e) => setEditForm({ ...editForm, chronicConditions: e.target.value })}
                className="w-full rounded-xl border border-line-strong px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label htmlFor="edit-patient-reason" className="block text-xs font-semibold text-ink-secondary mb-1">
              Audit Reason for Change
            </label>
            <input
              id="edit-patient-reason"
              name="reason"
              required
              value={editForm.reason}
              onChange={(e) => setEditForm({ ...editForm, reason: e.target.value })}
              className="w-full rounded-xl border border-line-strong px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <Button type="button" variant="secondary" onClick={() => setEditingPatient(null)}>
              Cancel
            </Button>
            <Button type="submit">Save Changes (v{editingPatient?.version})</Button>
          </div>
        </form>
      </Modal>

      <OccConflictModal
        conflict={patientOccConflict}
        onClose={() => setPatientOccConflict(null)}
        onReloadLatest={(latestRecord) => {
          setPatientOccConflict(null);
          if (latestRecord) openPatientEditor(latestRecord);
          void searchPatients(patientQuery);
        }}
      />
    </div>
  );
}
