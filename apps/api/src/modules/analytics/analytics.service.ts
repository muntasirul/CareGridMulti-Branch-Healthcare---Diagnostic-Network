import { Injectable } from '@nestjs/common';
import { AppointmentStatus, DiagnosticStatus, QueueStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview(branchId?: string, range?: string) {
    const branchWhere = branchId ? { branchId } : {};

    let since: Date | undefined;
    if (range === 'today') {
      since = new Date();
      since.setHours(0, 0, 0, 0);
    } else if (range === '7d') {
      since = new Date(Date.now() - 7 * 24 * 3600000);
    } else if (range === '30d') {
      since = new Date(Date.now() - 30 * 24 * 3600000);
    }

    const [
      branches,
      totalPatients,
      appointments,
      diagnosticOrders,
      invoices,
      liveQueueEntries,
      doctors,
    ] = await Promise.all([
      this.prisma.branch.findMany({ where: { isActive: true }, orderBy: { code: 'asc' } }),
      this.prisma.patient.count(),
      this.prisma.appointment.findMany({
        where: {
          ...branchWhere,
          ...(since ? { slotStart: { gte: since } } : {}),
        },
        select: {
          id: true,
          branchId: true,
          doctorId: true,
          status: true,
          slotStart: true,
        },
      }),
      this.prisma.diagnosticOrder.findMany({
        where: {
          ...branchWhere,
          ...(since ? { createdAt: { gte: since } } : {}),
        },
        select: {
          id: true,
          branchId: true,
          status: true,
          priority: true,
          createdAt: true,
          sampleCollectedAt: true,
          publishedAt: true,
          items: { select: { test: { select: { turnaroundHours: true } } } },
        },
      }),
      this.prisma.invoice.findMany({
        where: {
          ...branchWhere,
          ...(since ? { createdAt: { gte: since } } : {}),
        },
        select: {
          id: true,
          branchId: true,
          subtotal: true,
          discountAmount: true,
          netTotal: true,
          paidAmount: true,
          refundedAmount: true,
          balanceDue: true,
          status: true,
        },
      }),
      this.prisma.queueEntry.findMany({
        where: {
          ...branchWhere,
          status: { in: [QueueStatus.WAITING, QueueStatus.CALLED, QueueStatus.IN_CONSULTATION] },
        },
        select: { id: true, branchId: true, status: true },
      }),
      this.prisma.doctorProfile.findMany({
        where: { isActive: true },
        include: { user: { select: { fullName: true } } },
      }),
    ]);

    const totalAppointments = appointments.length;
    const completedAppointments = appointments.filter(
      (a) => a.status === AppointmentStatus.COMPLETED,
    ).length;
    const disruptedAppointments = appointments.filter(
      (a) => a.status === AppointmentStatus.DISRUPTED,
    ).length;
    const disruptionRatePct =
      totalAppointments > 0
        ? Math.round((disruptedAppointments / totalAppointments) * 1000) / 10
        : 0;

    // Diagnostic Turnaround Time (TAT) in hours
    const publishedOrders = diagnosticOrders.filter(
      (o) =>
        o.status === DiagnosticStatus.APPROVED_PUBLISHED &&
        o.sampleCollectedAt &&
        o.publishedAt,
    );
    const avgLabTurnaroundHours =
      publishedOrders.length > 0
        ? Math.round(
            (publishedOrders.reduce(
              (acc, o) =>
                acc +
                (o.publishedAt!.getTime() - o.sampleCollectedAt!.getTime()) / 3600000,
              0,
            ) /
              publishedOrders.length) *
              10,
          ) / 10
        : 0;

    const pendingLabReview = diagnosticOrders.filter(
      (o) => o.status === DiagnosticStatus.UNDER_REVIEW,
    ).length;
    const activeLabPipeline = diagnosticOrders.filter(
      (o) =>
        ![DiagnosticStatus.APPROVED_PUBLISHED, DiagnosticStatus.CANCELLED].includes(
          o.status as any,
        ),
    ).length;

    const nowMs = Date.now();
    const overdueLabSlaCount = diagnosticOrders.filter((o) => {
      if (
        [DiagnosticStatus.APPROVED_PUBLISHED, DiagnosticStatus.CANCELLED].includes(o.status as any)
      ) {
        return false;
      }
      const refMs = (o.sampleCollectedAt || o.createdAt).getTime();
      const elapsedHrs = (nowMs - refMs) / 3600000;
      const minSla =
        o.items.length > 0
          ? Math.min(...o.items.map((it) => it.test.turnaroundHours || 6))
          : 6;
      const slaHrs = o.priority === 'URGENT' ? Math.min(2, minSla) : minSla;
      return elapsedHrs > slaHrs;
    }).length;

    // Financial Totals
    const grossBilled = invoices.reduce((s, i) => s + Number(i.subtotal), 0);
    const totalDiscounts = invoices.reduce((s, i) => s + Number(i.discountAmount), 0);
    const netBilled = invoices.reduce((s, i) => s + Number(i.netTotal), 0);
    const grossCollected = invoices.reduce((s, i) => s + Number(i.paidAmount), 0);
    const totalRefunds = invoices.reduce((s, i) => s + Number(i.refundedAmount), 0);
    const netCollected = grossCollected - totalRefunds;
    const outstandingReceivables = invoices.reduce((s, i) => s + Number(i.balanceDue), 0);

    // Branch-wise performance matrix
    const branchBreakdown = branches.map((b) => {
      const bApts = appointments.filter((a) => a.branchId === b.id);
      const bDiag = diagnosticOrders.filter((d) => d.branchId === b.id);
      const bInv = invoices.filter((i) => i.branchId === b.id);
      const bQueue = liveQueueEntries.filter((q) => q.branchId === b.id);

      const bNetBilled = bInv.reduce((s, i) => s + Number(i.netTotal), 0);
      const bCollected = bInv.reduce(
        (s, i) => s + Number(i.paidAmount) - Number(i.refundedAmount),
        0,
      );
      const bOutstanding = bInv.reduce((s, i) => s + Number(i.balanceDue), 0);
      const bRefunds = bInv.reduce((s, i) => s + Number(i.refundedAmount), 0);

      return {
        branchId: b.id,
        branchCode: b.code,
        branchName: b.name,
        city: b.city,
        appointmentsTotal: bApts.length,
        appointmentsDisrupted: bApts.filter((a) => a.status === AppointmentStatus.DISRUPTED).length,
        liveQueueActive: bQueue.length,
        labPending: bDiag.filter(
          (d) =>
            ![DiagnosticStatus.APPROVED_PUBLISHED, DiagnosticStatus.CANCELLED].includes(
              d.status as any,
            ),
        ).length,
        labPublished: bDiag.filter((d) => d.status === DiagnosticStatus.APPROVED_PUBLISHED).length,
        netBilled: bNetBilled,
        netCollected: bCollected,
        outstandingReceivables: bOutstanding,
        refunds: bRefunds,
      };
    });

    // Diagnostic pipeline counts
    const diagnosticByStatus = Object.values(DiagnosticStatus).map((status) => ({
      status,
      count: diagnosticOrders.filter((o) => o.status === status).length,
    }));

    // Doctor utilization
    const doctorUtilization = doctors.map((doc) => {
      const docApts = appointments.filter((a) => a.doctorId === doc.id);
      return {
        doctorId: doc.id,
        doctorName: doc.user.fullName,
        specialty: doc.specialty,
        totalBookings: docApts.length,
        completed: docApts.filter((a) => a.status === AppointmentStatus.COMPLETED).length,
        disrupted: docApts.filter((a) => a.status === AppointmentStatus.DISRUPTED).length,
      };
    });

    return {
      generatedAt: new Date().toISOString(),
      filterBranchId: branchId || null,
      filterRange: range || 'all',
      kpis: {
        totalUnifiedPatients: totalPatients,
        totalAppointments,
        completedAppointments,
        disruptedAppointments,
        disruptionRatePct,
        activeQueueCount: liveQueueEntries.length,
        totalDiagnosticOrders: diagnosticOrders.length,
        activeLabPipeline,
        pendingLabReview,
        overdueLabSlaCount,
        avgLabTurnaroundHours,
        grossBilled,
        totalDiscounts,
        netBilled,
        grossCollected,
        totalRefunds,
        netCollected,
        outstandingReceivables,
        collectionRatePct:
          netBilled > 0 ? Math.round((netCollected / netBilled) * 1000) / 10 : 0,
      },
      branchBreakdown,
      diagnosticByStatus,
      doctorUtilization,
    };
  }
}
