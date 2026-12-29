'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Clock,
  Download,
  FileText,
  MapPin,
  Receipt,
  Search,
  Stethoscope,
} from 'lucide-react';
import { useAuth } from '@/providers/auth-provider';
import { useSocketEvent } from '@/providers/socket-provider';
import { useToast } from '@/providers/toast-provider';
import {
  apiRequest,
  downloadProtectedPdf,
  generateIdempotencyKey,
} from '@/lib/api';
import {
  formatCurrency,
  formatDateTime,
  formatTime,
  todayYMD,
} from '@/lib/format';
import {
  Button,
  Modal,
  PageHeader,
  Panel,
  StatusBadge,
} from '@/components/ui/primitives';

export default function PatientPortalPage() {
  const { user } = useAuth();
  const { pushToast } = useToast();

  const [activeTab, setActiveTab] = useState<'overview' | 'book' | 'reports' | 'billing'>('overview');
  const [branches, setBranches] = useState<any[]>([]);
  const [doctors, setDoctors] = useState<any[]>([]);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [myQueues, setMyQueues] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);

  // Doctor search filters
  const [branchFilter, setBranchFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [slotDate, setSlotDate] = useState(todayYMD());
  const [loadingDoctors, setLoadingDoctors] = useState(false);

  // Booking confirmation modal
  const [selectedBooking, setSelectedBooking] = useState<{
    doctor: any;
    slot: any;
  } | null>(null);
  const [visitReason, setVisitReason] = useState('');
  const [bookingBusy, setBookingBusy] = useState(false);

  // Report viewer modal
  const [viewingOrder, setViewingOrder] = useState<any | null>(null);

  const loadCoreData = useCallback(async () => {
    try {
      const [br, apts, qs, diags, invs] = await Promise.all([
        apiRequest<any[]>('/branches'),
        apiRequest<any[]>('/appointments'),
        apiRequest<any[]>('/queue/my-status'),
        apiRequest<any[]>('/diagnostics/orders'),
        apiRequest<any[]>('/billing/invoices'),
      ]);
      setBranches(br);
      setAppointments(apts);
      setMyQueues(qs);
      setOrders(diags);
      setInvoices(invs);
    } catch {
      // ignore
    }
  }, []);

  const loadDoctors = useCallback(async () => {
    setLoadingDoctors(true);
    try {
      const params = new URLSearchParams();
      if (branchFilter) params.set('branchId', branchFilter);
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (slotDate) params.set('date', slotDate);
      const data = await apiRequest<any[]>(`/doctors?${params.toString()}`);
      setDoctors(data);
    } catch {
      // ignore
    } finally {
      setLoadingDoctors(false);
    }
  }, [branchFilter, searchQuery, slotDate]);

  useEffect(() => {
    void loadCoreData();
  }, [loadCoreData]);

  useEffect(() => {
    void loadDoctors();
  }, [loadDoctors]);

  // Real-time Socket.IO updates without page refresh
  useSocketEvent('queue.updated', () => {
    void loadCoreData();
  });
  useSocketEvent('schedule.disrupted', (payload) => {
    pushToast({
      tone: 'warning',
      title: `Schedule Update: ${payload.doctorName || 'Doctor'}`,
      description: payload.reason || 'An appointment was impacted. 1-click reschedule options are ready.',
    });
    void loadCoreData();
  });
  useSocketEvent('diagnostic.updated', (payload) => {
    if (payload.status === 'APPROVED_PUBLISHED') {
      pushToast({
        tone: 'success',
        title: 'Verified Lab Report Ready',
        description: 'Your pathologist-approved diagnostic report is now available for PDF download.',
      });
    }
    void loadCoreData();
  });

  async function confirmBooking() {
    if (!selectedBooking) return;
    setBookingBusy(true);
    try {
      const res = await apiRequest('/appointments', {
        method: 'POST',
        idempotencyKey: generateIdempotencyKey('book'),
        body: {
          doctorId: selectedBooking.doctor.id,
          branchId: selectedBooking.slot.branchId,
          slotStart: selectedBooking.slot.start,
          slotEnd: selectedBooking.slot.end,
          visitReason: visitReason.trim() || 'Clinical consultation',
        },
      });
      pushToast({
        tone: 'success',
        title: `Appointment Confirmed (${res.appointmentCode})`,
        description: `Booked with ${selectedBooking.doctor.fullName} at ${selectedBooking.slot.branchName}.`,
      });
      setSelectedBooking(null);
      setVisitReason('');
      setActiveTab('overview');
      await Promise.all([loadCoreData(), loadDoctors()]);
    } catch (err: any) {
      pushToast({
        tone: 'error',
        title: 'Booking Failed',
        description: err?.message || 'Unable to book this slot.',
      });
      void loadDoctors();
    } finally {
      setBookingBusy(false);
    }
  }

  async function handleOneClickReschedule(apt: any, suggested: any) {
    try {
      await apiRequest(`/appointments/${apt.id}/reschedule`, {
        method: 'PATCH',
        body: {
          expectedVersion: apt.version,
          newSlotStart: suggested.start,
          newSlotEnd: suggested.end,
          newBranchId: suggested.branchId,
          reason: 'Patient accepted automated disruption reschedule suggestion',
        },
      });
      pushToast({
        tone: 'success',
        title: 'Appointment Rescheduled',
        description: `Moved ${apt.appointmentCode} to ${formatDateTime(suggested.start)}.`,
      });
      await Promise.all([loadCoreData(), loadDoctors()]);
    } catch (err: any) {
      pushToast({ tone: 'error', title: 'Reschedule failed', description: err?.message });
    }
  }

  async function handleCancelAppointment(apt: any) {
    try {
      await apiRequest(`/appointments/${apt.id}/cancel`, {
        method: 'PATCH',
        body: { expectedVersion: apt.version, reason: 'Cancelled via Patient Portal' },
      });
      pushToast({ tone: 'info', title: `Cancelled ${apt.appointmentCode}` });
      await Promise.all([loadCoreData(), loadDoctors()]);
    } catch (err: any) {
      pushToast({ tone: 'error', title: 'Cancellation failed', description: err?.message });
    }
  }

  async function handleDownloadPdf(order: any) {
    try {
      await downloadProtectedPdf(
        `/diagnostics/orders/${order.id}/report.pdf`,
        `CareGrid-Report-${order.orderCode}.pdf`,
      );
      pushToast({ tone: 'success', title: `Downloaded ${order.orderCode}.pdf` });
    } catch (err: any) {
      pushToast({ tone: 'error', title: 'PDF unavailable', description: err?.message });
    }
  }

  const disruptedApts = appointments.filter((a) => a.status === 'DISRUPTED');

  return (
    <div>
      <PageHeader
        title={`Welcome, ${user?.fullName}`}
        subtitle={
          user?.patientProfile
            ? `Unified Global Patient ID: ${user.patientProfile.mrn} • Valid across Dhaka, Chattogram & Sylhet branches`
            : 'Personal Healthcare & Diagnostic Portal'
        }
        actions={
          <Button onClick={() => setActiveTab('book')}>
            <Calendar className="h-4 w-4" />
            Book Appointment
          </Button>
        }
      />

      {/* Disrupted Appointments Urgent Action Banner */}
      {disruptedApts.length > 0 && (
        <div className="mb-6 rounded-lg border border-red-200 bg-red-50/90 p-4 space-y-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-red-700 mt-0.5 shrink-0" />
            <div className="flex-1">
              <h2 className="text-sm font-semibold text-red-950">
                Action Required: Doctor Schedule Disruption ({disruptedApts.length})
              </h2>
              <p className="text-xs text-red-900 mt-0.5">
                Your doctor updated their schedule unexpectedly. Select any suggested alternative slot
                below for instant 1-click rebooking—no phone call needed.
              </p>
            </div>
          </div>

          {disruptedApts.map((apt) => (
            <div
              key={apt.id}
              className="rounded-md bg-white border border-red-200 p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
            >
              <div>
                <p className="text-sm font-semibold text-ink">
                  {apt.doctor?.user?.fullName} • {apt.branch?.name}
                </p>
                <p className="text-xs text-ink-muted mt-0.5">
                  Original slot: <span className="font-mono">{formatDateTime(apt.slotStart)}</span> •
                  Reason: <span className="text-red-800 font-medium">{apt.disruptedReason}</span>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {Array.isArray(apt.suggestedRescheduleSlots) &&
                  apt.suggestedRescheduleSlots.map((sug: any, idx: number) => (
                    <Button
                      key={idx}
                      size="sm"
                      onClick={() => void handleOneClickReschedule(apt, sug)}
                    >
                      Move to {formatDateTime(sug.start)}
                    </Button>
                  ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Live Personal Queue Card(s) */}
      {myQueues.length > 0 && (
        <div className="mb-6 grid grid-cols-1 gap-4">
          {myQueues.map((q) => (
            <div
              key={q.entryId}
              className={`rounded-lg border p-5 shadow-panel ${
                q.status === 'CALLED'
                  ? 'border-clinical-600 bg-clinical-50'
                  : 'border-line bg-surface'
              }`}
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start gap-4">
                  <div className="rounded-2xl bg-clinical-800 text-white px-5 py-3.5 text-center min-w-[112px]">
                    <p className="text-[10px] uppercase tracking-wider text-blue-200">
                      Your Token
                    </p>
                    <p className="font-mono text-2xl font-bold tabular-nums mt-0.5">
                      {q.tokenLabel}
                    </p>
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={q.status} />
                      <span className="text-xs font-mono text-clinical-700 font-medium">
                        {q.roomNumber} • {q.branchName}
                      </span>
                    </div>
                    <h2 className="text-base font-semibold text-ink mt-1">
                      {q.doctorName}{' '}
                      <span className="text-xs font-normal text-ink-muted">({q.specialty})</span>
                    </h2>
                    {q.status === 'CALLED' ? (
                      <p className="text-sm font-semibold text-clinical-800 mt-1">
                        You are being called now — please proceed to {q.roomNumber}.
                      </p>
                    ) : (
                      <p className="text-xs text-ink-secondary mt-1">
                        Currently consulting:{' '}
                        <strong className="font-mono">{q.currentlyServingToken || 'None'}</strong> •
                        Updates automatically in real time (no refresh required).
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:min-w-[240px]">
                  <div className="rounded-md border border-line bg-white px-3.5 py-2.5">
                    <p className="text-[10px] uppercase tracking-wider text-ink-muted font-medium">
                      Patients Ahead
                    </p>
                    <p className="font-mono text-2xl font-semibold text-ink tabular-nums mt-0.5">
                      {q.patientsAhead}
                    </p>
                  </div>
                  <div className="rounded-md border border-line bg-white px-3.5 py-2.5">
                    <p className="text-[10px] uppercase tracking-wider text-ink-muted font-medium">
                      Estimated Wait
                    </p>
                    <p className="font-mono text-2xl font-semibold text-clinical-700 tabular-nums mt-0.5">
                      ~{q.estimatedWaitMinutes}m
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Clean Section Tabs */}
      <div className="flex items-center gap-1 border-b border-line mb-6 overflow-x-auto">
        {[
          { id: 'overview', label: `Appointments (${appointments.length})`, icon: Calendar },
          { id: 'book', label: 'Find Doctors & Book', icon: Stethoscope },
          { id: 'reports', label: `Lab Reports Vault (${orders.length})`, icon: FileText },
          { id: 'billing', label: `Invoices & Receipts (${invoices.length})`, icon: Receipt },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${
                active
                  ? 'border-clinical-600 text-clinical-700'
                  : 'border-transparent text-ink-muted hover:text-ink'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: My Appointments */}
      {activeTab === 'overview' && (
        <Panel className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-line bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Doctor & Specialty</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Slot Time</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {appointments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-ink-muted">
                      No appointments scheduled yet. Click &ldquo;Book Appointment&rdquo; to find a specialist.
                    </td>
                  </tr>
                ) : (
                  appointments.map((apt) => (
                    <tr key={apt.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3 font-mono text-xs font-medium text-ink">
                        {apt.appointmentCode}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-ink">{apt.doctor?.user?.fullName}</p>
                        <p className="text-xs text-ink-muted">{apt.doctor?.specialty}</p>
                        {apt.notes && (
                          <div className="mt-2 rounded-lg border border-clinical-200 bg-clinical-50/70 px-2.5 py-1.5 text-[11px] text-clinical-800 whitespace-pre-line">
                            <span className="font-semibold block text-[10px] uppercase tracking-wider text-clinical-600 mb-0.5">
                              Physician Summary &amp; Follow-Up
                            </span>
                            {apt.notes}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-ink-secondary">
                        <span className="font-mono text-clinical-700 mr-1.5">
                          {apt.branch?.code}
                        </span>
                        {apt.branch?.name}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums">
                        {formatDateTime(apt.slotStart)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={apt.status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        {apt.status === 'BOOKED' && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => void handleCancelAppointment(apt)}
                          >
                            Cancel
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {/* Tab 2: Find Doctors & Concurrency-Safe Slot Booking */}
      {activeTab === 'book' && (
        <div className="space-y-5">
          <Panel className="p-4 flex flex-col sm:flex-row gap-3">
            <div className="flex-1 relative">
              <Search className="h-4 w-4 text-ink-muted absolute left-3 top-2.5" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search doctor name or specialty (e.g., Cardiology, Pediatrics)…"
                className="w-full rounded-md border border-line-strong pl-9 pr-3 py-2 text-sm bg-white"
              />
            </div>
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="rounded-md border border-line-strong px-3 py-2 text-sm bg-white"
            >
              <option value="">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={slotDate}
              onChange={(e) => setSlotDate(e.target.value)}
              className="rounded-md border border-line-strong px-3 py-2 text-sm font-mono bg-white"
            />
          </Panel>

          {loadingDoctors ? (
            <p className="text-sm text-ink-muted">Loading real-time slot availability…</p>
          ) : (
            <div className="space-y-4">
              {doctors.map((doc) => (
                <Panel key={doc.id} className="p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-semibold text-ink">{doc.fullName}</h3>
                        <span className="text-xs px-2 py-0.5 rounded bg-clinical-50 text-clinical-800 border border-clinical-200 font-medium">
                          {doc.specialty}
                        </span>
                      </div>
                      <p className="text-xs text-ink-muted mt-0.5">
                        {doc.qualifications} • {doc.bmdcNumber}
                      </p>
                      <p className="text-xs text-ink-secondary mt-1.5 flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-ink-muted" />
                        {doc.branches.map((b: any) => `${b.name} (${b.code})`).join(' • ')}
                      </p>
                    </div>
                    <div className="sm:text-right">
                      <p className="font-mono text-base font-semibold text-ink tabular-nums">
                        {formatCurrency(doc.consultationFee)}
                      </p>
                      <p className="text-xs text-ink-muted">
                        Avg consult: {doc.avgConsultMinutes} min • {doc.availableSlotCount} slots open
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-line">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-2.5 flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" />
                      Live Slots for {doc.date}
                    </p>
                    {doc.slots.length === 0 ? (
                      <p className="text-xs text-ink-muted">
                        No scheduled chambers on this date for the selected branch.
                      </p>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
                        {doc.slots.slice(0, 18).map((slot: any) => (
                          <button
                            key={`${slot.branchId}-${slot.start}`}
                            type="button"
                            disabled={!slot.available}
                            title={slot.unavailableReason || `${slot.branchName} • ${slot.roomNumber}`}
                            onClick={() => setSelectedBooking({ doctor: doc, slot })}
                            className={`rounded-md border px-2.5 py-2 text-left transition-colors ${
                              slot.available
                                ? 'border-line-strong bg-white hover:border-clinical-600 hover:bg-clinical-50'
                                : 'border-line bg-slate-100 text-ink-muted opacity-60 cursor-not-allowed line-through'
                            }`}
                          >
                            <p className="font-mono text-xs font-semibold tabular-nums">
                              {formatTime(slot.start)}
                            </p>
                            <p className="text-[10px] text-ink-muted truncate">
                              {slot.branchCode} • {slot.roomNumber}
                            </p>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </Panel>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Cross-Branch Diagnostic Reports Vault */}
      {activeTab === 'reports' && (
        <Panel className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-line bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <th className="px-4 py-3">Order / Accession</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Tests</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Verified By</th>
                  <th className="px-4 py-3 text-right">Official Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-ink-muted">
                      No diagnostic reports on file.
                    </td>
                  </tr>
                ) : (
                  orders.map((ord) => (
                    <tr key={ord.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <p className="font-mono text-xs font-semibold text-ink">{ord.orderCode}</p>
                        <p className="font-mono text-[11px] text-ink-muted">
                          {ord.accessionNumber || 'Awaiting sample'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-ink-secondary">
                        <span className="font-mono text-clinical-700 mr-1.5">{ord.branch?.code}</span>
                        {ord.branch?.name}
                      </td>
                      <td className="px-4 py-3 text-xs text-ink">
                        {ord.items?.map((i: any) => i.test?.name).join(', ')}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={ord.status} />
                      </td>
                      <td className="px-4 py-3 text-xs text-ink-secondary">
                        {ord.reviewedBy?.fullName || 'Pending pathologist'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {ord.status === 'APPROVED_PUBLISHED' ? (
                          <div className="inline-flex items-center gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => setViewingOrder(ord)}
                            >
                              View Values
                            </Button>
                            <Button size="sm" onClick={() => void handleDownloadPdf(ord)}>
                              <Download className="h-3.5 w-3.5" />
                              PDF
                            </Button>
                          </div>
                        ) : (
                          <span className="text-xs text-ink-muted">
                            Available after pathologist approval
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {/* Tab 4: Invoices & Receipts */}
      {activeTab === 'billing' && (
        <Panel className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-line bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <th className="px-4 py-3">Invoice</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3 text-right">Net Total</th>
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-right">Balance Due</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-ink">
                      {inv.invoiceNumber}
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-secondary">{inv.branch?.name}</td>
                    <td className="px-4 py-3 text-xs text-ink">
                      {inv.lineItems?.map((l: any) => l.description).join('; ')}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                      {formatCurrency(inv.netTotal)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-emerald-700">
                      {formatCurrency(inv.paidAmount)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums font-semibold">
                      {formatCurrency(inv.balanceDue)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={inv.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {/* Booking Confirmation Modal */}
      <Modal
        open={Boolean(selectedBooking)}
        onClose={() => setSelectedBooking(null)}
        title="Confirm Appointment Booking"
        subtitle="Protected by advisory slot lock & idempotency key to prevent double-booking."
      >
        {selectedBooking && (
          <div className="space-y-4">
            <div className="rounded-md border border-line bg-slate-50 p-3.5 text-xs space-y-1">
              <p className="font-semibold text-sm text-ink">{selectedBooking.doctor.fullName}</p>
              <p className="text-ink-secondary">{selectedBooking.doctor.specialty}</p>
              <p className="font-mono text-clinical-700">
                {selectedBooking.slot.branchName} • {selectedBooking.slot.roomNumber}
              </p>
              <p className="font-mono text-ink">
                {formatDateTime(selectedBooking.slot.start)} –{' '}
                {formatTime(selectedBooking.slot.end)}
              </p>
              <p className="font-mono font-semibold text-ink pt-1">
                Consultation Fee: {formatCurrency(selectedBooking.doctor.consultationFee)}
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Reason for Visit (Optional)
              </label>
              <input
                value={visitReason}
                onChange={(e) => setVisitReason(e.target.value)}
                placeholder="e.g. Follow-up blood pressure & lab review"
                className="w-full rounded-md border border-line-strong px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-line">
              <Button variant="secondary" onClick={() => setSelectedBooking(null)}>
                Cancel
              </Button>
              <Button disabled={bookingBusy} onClick={() => void confirmBooking()}>
                {bookingBusy ? 'Confirming…' : 'Confirm Slot'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Verified Report Preview Modal */}
      <Modal
        open={Boolean(viewingOrder)}
        onClose={() => setViewingOrder(null)}
        title={viewingOrder ? `Verified Report — ${viewingOrder.orderCode}` : ''}
        subtitle={
          viewingOrder
            ? `${viewingOrder.branch?.name} • Accession ${viewingOrder.accessionNumber} • Approved by ${viewingOrder.reviewedBy?.fullName}`
            : ''
        }
        maxWidth="max-w-2xl"
      >
        {viewingOrder && (
          <div className="space-y-4">
            {viewingOrder.items?.map((item: any) => (
              <div key={item.id} className="border border-line rounded-md overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-line flex items-center justify-between">
                  <span className="text-xs font-semibold text-ink">
                    {item.test?.name} ({item.test?.code})
                  </span>
                  <span className="text-[11px] text-ink-muted">{item.test?.sampleType}</span>
                </div>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-line text-[10px] uppercase text-ink-muted">
                      <th className="px-4 py-2">Analyte</th>
                      <th className="px-4 py-2">Result</th>
                      <th className="px-4 py-2">Flag</th>
                      <th className="px-4 py-2">Reference Range</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {item.results?.map((r: any) => (
                      <tr key={r.id}>
                        <td className="px-4 py-2 font-medium text-ink">{r.analyteLabel}</td>
                        <td className="px-4 py-2 font-mono font-semibold tabular-nums">
                          {r.valueText} {r.unit}
                        </td>
                        <td className="px-4 py-2">
                          <StatusBadge status={r.flag} />
                        </td>
                        <td className="px-4 py-2 font-mono text-ink-muted">{r.referenceRange}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}

            <div className="flex justify-end gap-2 pt-2 border-t border-line">
              <Button variant="secondary" onClick={() => setViewingOrder(null)}>
                Close
              </Button>
              <Button onClick={() => void handleDownloadPdf(viewingOrder)}>
                <Download className="h-3.5 w-3.5" />
                Download Official PDF
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
