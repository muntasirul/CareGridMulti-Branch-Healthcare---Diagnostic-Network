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
  formatTestTitle,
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

  useEffect(() => {
    apiRequest<any[]>('/branches')
      .then((br) => setBranches(br))
      .catch(() => {});
  }, []);

  const loadCoreData = useCallback(async () => {
    try {
      const [apts, qs, diags, invs] = await Promise.all([
        apiRequest<any[]>('/appointments'),
        apiRequest<any[]>('/queue/my-status'),
        apiRequest<any[]>('/diagnostics/orders'),
        apiRequest<any[]>('/billing/invoices'),
      ]);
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
        <div className="mb-6 rounded-2xl border border-red-200 bg-red-50/90 p-5 space-y-3.5 shadow-panel">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-[#B42318] mt-0.5 shrink-0" />
            <div className="flex-1">
              <h2 className="font-serif text-base font-semibold text-red-950">
                Action Required: Doctor Schedule Disruption ({disruptedApts.length})
              </h2>
              <p className="text-xs text-red-900 mt-0.5 leading-relaxed">
                Your doctor updated their schedule unexpectedly. Select any suggested alternative slot
                below for instant 1-click rebooking—no phone call needed.
              </p>
            </div>
          </div>

          {disruptedApts.map((apt) => (
            <div
              key={apt.id}
              className="rounded-xl bg-white border border-red-200 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
            >
              <div>
                <p className="text-sm font-semibold text-clinical-800">
                  {apt.doctor?.user?.fullName} • {apt.branch?.name}
                </p>
                <p className="text-xs text-ink-muted mt-0.5">
                  Original slot: <span className="font-mono">{formatDateTime(apt.slotStart)}</span> •
                  Reason: <span className="text-[#B42318] font-medium">{apt.disruptedReason}</span>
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
              className={`rounded-2xl border p-5 sm:p-6 shadow-panel ${
                q.status === 'CALLED'
                  ? 'border-clinical-600 bg-clinical-50'
                  : 'border-line bg-surface'
              }`}
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start gap-4">
                  <div className="rounded-2xl bg-clinical-800 text-white px-5 py-3.5 text-center min-w-[116px]">
                    <p className="text-[10px] uppercase tracking-wider text-blue-200">
                      Your Token
                    </p>
                    <p className="font-mono text-2xl font-bold tabular-nums mt-0.5">
                      {q.tokenLabel}
                    </p>
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <StatusBadge status={q.status} />
                      <span className="text-xs font-mono text-clinical-600 font-medium">
                        {q.roomNumber} • {q.branchName}
                      </span>
                    </div>
                    <h2 className="font-serif text-lg font-semibold text-clinical-800 mt-1">
                      {q.doctorName}{' '}
                      <span className="font-sans text-xs font-normal text-ink-muted">
                        ({q.specialty})
                      </span>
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

                <div className="grid grid-cols-2 gap-3 sm:min-w-[250px]">
                  <div className="rounded-xl border border-line bg-canvas px-4 py-3">
                    <p className="text-[10px] uppercase tracking-wider text-ink-muted font-semibold">
                      Patients Ahead
                    </p>
                    <p className="font-mono text-2xl font-semibold text-clinical-800 tabular-nums mt-0.5">
                      {q.patientsAhead}
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-canvas px-4 py-3">
                    <p className="text-[10px] uppercase tracking-wider text-ink-muted font-semibold">
                      Estimated Wait
                    </p>
                    <p className="font-mono text-2xl font-semibold text-clinical-600 tabular-nums mt-0.5">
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
              className={active ? 'cg-tab-active' : 'cg-tab'}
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
                <tr className="cg-table-head">
                  <th className="px-5 py-3.5">Code</th>
                  <th className="px-5 py-3.5">Doctor &amp; Specialty</th>
                  <th className="px-5 py-3.5">Branch</th>
                  <th className="px-5 py-3.5">Slot Time</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {appointments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-ink-muted">
                      No appointments scheduled yet. Click &ldquo;Book Appointment&rdquo; to find a specialist.
                    </td>
                  </tr>
                ) : (
                  appointments.map((apt) => (
                    <tr key={apt.id} className="cg-table-row">
                      <td className="px-5 py-4 font-mono text-xs font-semibold text-clinical-800 whitespace-nowrap">
                        {apt.appointmentCode}
                      </td>
                      <td className="px-5 py-4">
                        <p className="font-semibold text-clinical-800">{apt.doctor?.user?.fullName}</p>
                        <p className="text-xs text-ink-muted">{apt.doctor?.specialty}</p>
                        {apt.notes && (
                          <div className="mt-2 rounded-xl border border-clinical-200 bg-clinical-50/70 px-3 py-2 text-[11px] text-clinical-800 whitespace-pre-line">
                            <span className="font-semibold block text-[10px] uppercase tracking-wider text-clinical-600 mb-0.5">
                              Physician Summary &amp; Follow-Up
                            </span>
                            {apt.notes}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-4 text-xs text-ink-secondary">
                        <span className="font-mono text-clinical-600 font-semibold mr-1.5">
                          {apt.branch?.code}
                        </span>
                        {apt.branch?.name}
                      </td>
                      <td className="px-5 py-4 font-mono text-xs tabular-nums">
                        {formatDateTime(apt.slotStart)}
                      </td>
                      <td className="px-5 py-4">
                        <StatusBadge status={apt.status} />
                      </td>
                      <td className="px-5 py-4 text-right">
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
          <Panel className="p-4 sm:p-5 flex flex-col sm:flex-row gap-3">
            <div className="flex-1 relative">
              <Search className="h-4 w-4 text-clinical-600 absolute left-4 top-3" />
              <input
                id="patient-doctor-search"
                name="doctorSearch"
                aria-label="Search doctor name or specialty"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search doctor name or specialty (e.g., Cardiology, Pediatrics)…"
                className="w-full rounded-full border border-line-strong pl-10 pr-4 py-2.5 text-sm bg-white focus:border-clinical-600 focus:outline-none"
              />
            </div>
            <select
              id="patient-branch-filter"
              name="branchFilter"
              aria-label="Filter doctors by branch"
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="cg-select-pill"
            >
              <option value="">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
            <input
              id="patient-slot-date"
              name="slotDate"
              aria-label="Select appointment date"
              type="date"
              value={slotDate}
              onChange={(e) => setSlotDate(e.target.value)}
              className="cg-select-pill font-mono"
            />
          </Panel>

          {loadingDoctors ? (
            <p className="text-sm text-ink-muted">Loading real-time slot availability…</p>
          ) : (
            <div className="space-y-4">
              {doctors.map((doc) => (
                <Panel key={doc.id} className="p-5 sm:p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h3 className="font-serif text-lg font-semibold text-clinical-800">
                          {doc.fullName}
                        </h3>
                        <span className="text-xs px-2.5 py-0.5 rounded-full bg-clinical-50 text-clinical-700 border border-clinical-200 font-medium">
                          {doc.specialty}
                        </span>
                      </div>
                      <p className="text-xs text-ink-muted mt-0.5">
                        {doc.qualifications} • {doc.bmdcNumber}
                      </p>
                      <p className="text-xs text-ink-secondary mt-1.5 flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-clinical-600 shrink-0" />
                        {doc.branches.map((b: any) => `${b.name} (${b.code})`).join(' • ')}
                      </p>
                    </div>
                    <div className="sm:text-right">
                      <p className="font-mono text-base font-semibold text-clinical-800 tabular-nums">
                        {formatCurrency(doc.consultationFee)}
                      </p>
                      <p className="text-xs text-ink-muted">
                        Avg consult: {doc.avgConsultMinutes} min •{' '}
                        <span className="text-[#1B7F55] font-medium">
                          {doc.availableSlotCount} slots open
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="pt-3.5 border-t border-line">
                    <p className="cg-kicker mb-3 flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-clinical-600" />
                      Live Slots for {doc.date}
                    </p>
                    {doc.slots.length === 0 ? (
                      <p className="text-xs text-ink-muted">
                        No scheduled chambers on this date for the selected branch.
                      </p>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                        {doc.slots.slice(0, 18).map((slot: any) => (
                          <button
                            key={`${slot.branchId}-${slot.start}`}
                            type="button"
                            disabled={!slot.available}
                            title={slot.unavailableReason || `${slot.branchName} • ${slot.roomNumber}`}
                            onClick={() => setSelectedBooking({ doctor: doc, slot })}
                            className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                              slot.available
                                ? 'border-line-strong bg-white hover:border-clinical-600 hover:bg-clinical-50'
                                : 'border-line bg-canvas text-ink-muted opacity-60 cursor-not-allowed line-through'
                            }`}
                          >
                            <p className="font-mono text-xs font-semibold text-clinical-800 tabular-nums">
                              {formatTime(slot.start)}
                            </p>
                            <p className="text-[10px] text-ink-muted truncate mt-0.5">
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
                <tr className="cg-table-head">
                  <th className="px-5 py-3.5">Order / Accession</th>
                  <th className="px-5 py-3.5">Branch</th>
                  <th className="px-5 py-3.5">Tests</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Verified By</th>
                  <th className="px-5 py-3.5 text-right">Official Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-ink-muted">
                      No diagnostic reports on file.
                    </td>
                  </tr>
                ) : (
                  orders.map((ord) => (
                    <tr key={ord.id} className="cg-table-row">
                      <td className="px-5 py-4">
                        <p className="font-mono text-xs font-semibold text-clinical-800">{ord.orderCode}</p>
                        <p className="font-mono text-[11px] text-ink-muted">
                          {ord.accessionNumber || 'Awaiting sample'}
                        </p>
                      </td>
                      <td className="px-5 py-4 text-xs text-ink-secondary">
                        <span className="font-mono text-clinical-600 font-semibold mr-1.5">{ord.branch?.code}</span>
                        {ord.branch?.name}
                      </td>
                      <td className="px-5 py-4 text-xs text-ink">
                        {ord.items?.map((i: any) => i.test?.name).join(', ')}
                      </td>
                      <td className="px-5 py-4">
                        <StatusBadge status={ord.status} />
                      </td>
                      <td className="px-5 py-4 text-xs text-ink-secondary">
                        {ord.reviewedBy?.fullName || 'Pending pathologist'}
                      </td>
                      <td className="px-5 py-4 text-right">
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
                <tr className="cg-table-head">
                  <th className="px-5 py-3.5">Invoice</th>
                  <th className="px-5 py-3.5">Branch</th>
                  <th className="px-5 py-3.5">Items</th>
                  <th className="px-5 py-3.5 text-right">Net Total</th>
                  <th className="px-5 py-3.5 text-right">Paid</th>
                  <th className="px-5 py-3.5 text-right">Balance Due</th>
                  <th className="px-5 py-3.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="cg-table-row">
                    <td className="px-5 py-4 font-mono text-xs font-semibold text-clinical-800">
                      {inv.invoiceNumber}
                    </td>
                    <td className="px-5 py-4 text-xs text-ink-secondary">{inv.branch?.name}</td>
                    <td className="px-5 py-4 text-xs text-ink">
                      {inv.lineItems?.map((l: any) => l.description).join('; ')}
                    </td>
                    <td className="px-5 py-4 text-right font-mono text-xs tabular-nums">
                      {formatCurrency(inv.netTotal)}
                    </td>
                    <td className="px-5 py-4 text-right font-mono text-xs tabular-nums text-[#1B7F55]">
                      {formatCurrency(inv.paidAmount)}
                    </td>
                    <td className="px-5 py-4 text-right font-mono text-xs tabular-nums font-semibold text-clinical-800">
                      {formatCurrency(inv.balanceDue)}
                    </td>
                    <td className="px-5 py-4">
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
            <div className="rounded-xl border border-line bg-canvas p-4 text-xs space-y-1">
              <p className="font-serif font-semibold text-base text-clinical-800">
                {selectedBooking.doctor.fullName}
              </p>
              <p className="text-ink-secondary">{selectedBooking.doctor.specialty}</p>
              <p className="font-mono text-clinical-600">
                {selectedBooking.slot.branchName} • {selectedBooking.slot.roomNumber}
              </p>
              <p className="font-mono text-ink">
                {formatDateTime(selectedBooking.slot.start)} –{' '}
                {formatTime(selectedBooking.slot.end)}
              </p>
              <p className="font-mono font-semibold text-clinical-800 pt-1">
                Consultation Fee: {formatCurrency(selectedBooking.doctor.consultationFee)}
              </p>
            </div>

            <div>
              <label htmlFor="patient-visit-reason" className="cg-label">
                Reason for Visit (Optional)
              </label>
              <input
                id="patient-visit-reason"
                name="visitReason"
                value={visitReason}
                onChange={(e) => setVisitReason(e.target.value)}
                placeholder="e.g. Follow-up blood pressure & lab review"
                className="cg-input"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-line">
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
              <div key={item.id} className="border border-line rounded-xl overflow-hidden">
                <div className="px-4 py-3 bg-canvas border-b border-line flex items-center justify-between">
                  <span className="text-xs font-semibold text-clinical-800">
                    {formatTestTitle(item.test?.name, item.test?.code)}
                  </span>
                  <span className="text-[11px] text-ink-muted">{item.test?.sampleType}</span>
                </div>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="cg-table-head">
                      <th className="px-4 py-2.5">Analyte</th>
                      <th className="px-4 py-2.5">Result</th>
                      <th className="px-4 py-2.5">Flag</th>
                      <th className="px-4 py-2.5">Reference Range</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {item.results?.map((r: any) => (
                      <tr key={r.id}>
                        <td className="px-4 py-2.5 font-medium text-clinical-800">{r.analyteLabel}</td>
                        <td className="px-4 py-2.5 font-mono font-semibold tabular-nums">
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

            <div className="flex justify-end gap-2 pt-3 border-t border-line">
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
