import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AppointmentStatus,
  NotificationChannel,
  Prisma,
  QueueStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/services/audit.service';
import { AuthenticatedUser } from '../../common/middleware/correlation-id.middleware';
import { QueueGateway } from './queue.gateway';
import { CallNextDto, CheckInDto, UpdateQueueStatusDto } from './dto/queue.dto';

function formatYMD(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

@Injectable()
export class QueueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly queueGateway: QueueGateway,
  ) {}

  private computeQueueMetrics(dailyQueue: {
    id: string;
    doctorId: string;
    branchId: string;
    queueDate: string;
    roomNumber: string;
    avgConsultMinutes: number;
    delayMinutes: number;
    completedCount: number;
    status: string;
    doctor: { id: string; specialty: string; user: { fullName: string } };
    branch: { id: string; code: string; name: string };
    entries: Array<{
      id: string;
      appointmentId: string | null;
      patientId: string;
      tokenNumber: number;
      tokenLabel: string;
      priorityOrder: number;
      status: QueueStatus;
      checkedInAt: Date;
      calledAt: Date | null;
      consultationStartedAt: Date | null;
      completedAt: Date | null;
      skippedAt: Date | null;
      skipCount: number;
      notes: string | null;
      patient: { id: string; mrn: string; fullName: string; phone: string };
    }>;
  }) {
    const activeOrdered = dailyQueue.entries
      .filter((e) => e.status === QueueStatus.WAITING || e.status === QueueStatus.CALLED)
      .sort((a, b) => a.priorityOrder - b.priorityOrder);

    const inConsultation =
      dailyQueue.entries.find((e) => e.status === QueueStatus.IN_CONSULTATION) || null;
    const currentlyCalled =
      dailyQueue.entries.find((e) => e.status === QueueStatus.CALLED) || null;

    const avgMins = Math.max(5, dailyQueue.avgConsultMinutes || 15);
    const baseDelay = Math.max(0, dailyQueue.delayMinutes || 0);
    const activeInRoomOffset = inConsultation ? Math.ceil(avgMins * 0.5) : 0;

    const enrichedEntries = dailyQueue.entries.map((entry) => {
      let patientsAhead = 0;
      let estimatedWaitMinutes = 0;

      if (entry.status === QueueStatus.WAITING) {
        const idx = activeOrdered.findIndex((x) => x.id === entry.id);
        patientsAhead = Math.max(0, idx) + (inConsultation ? 1 : 0);
        estimatedWaitMinutes =
          Math.max(0, idx) * avgMins + activeInRoomOffset + baseDelay;
      } else if (entry.status === QueueStatus.CALLED) {
        patientsAhead = inConsultation ? 1 : 0;
        estimatedWaitMinutes = inConsultation ? Math.min(5, activeInRoomOffset) : 0;
      }

      return {
        ...entry,
        patientsAhead,
        estimatedWaitMinutes,
        isNext:
          entry.status === QueueStatus.CALLED ||
          (entry.status === QueueStatus.WAITING && patientsAhead <= 1),
      };
    });

    return {
      id: dailyQueue.id,
      doctorId: dailyQueue.doctorId,
      doctorName: dailyQueue.doctor.user.fullName,
      specialty: dailyQueue.doctor.specialty,
      branchId: dailyQueue.branchId,
      branchCode: dailyQueue.branch.code,
      branchName: dailyQueue.branch.name,
      queueDate: dailyQueue.queueDate,
      roomNumber: dailyQueue.roomNumber,
      avgConsultMinutes: avgMins,
      delayMinutes: baseDelay,
      completedCount: dailyQueue.completedCount,
      status: dailyQueue.status,
      currentlyServingToken: inConsultation?.tokenLabel ?? null,
      currentlyCalledToken: currentlyCalled?.tokenLabel ?? null,
      waitingCount: dailyQueue.entries.filter((e) => e.status === QueueStatus.WAITING).length,
      entries: enrichedEntries,
    };
  }

  async getLiveQueues(filters: { branchId?: string; doctorId?: string; date?: string }) {
    const queueDate = filters.date || formatYMD(new Date());
    const queues = await this.prisma.doctorDailyQueue.findMany({
      where: {
        queueDate,
        ...(filters.branchId ? { branchId: filters.branchId } : {}),
        ...(filters.doctorId ? { doctorId: filters.doctorId } : {}),
      },
      include: {
        doctor: { include: { user: { select: { fullName: true } } } },
        branch: { select: { id: true, code: true, name: true } },
        entries: {
          include: {
            patient: { select: { id: true, mrn: true, fullName: true, phone: true } },
          },
          orderBy: [{ priorityOrder: 'asc' }, { tokenNumber: 'asc' }],
        },
      },
      orderBy: { roomNumber: 'asc' },
    });

    return queues.map((q) => this.computeQueueMetrics(q));
  }

  /**
   * Public Privacy-Safe Waiting-Room Kiosk Feed:
   * Strictly strips ALL patient names, MRNs, and phone numbers — displays only Token Numbers & Room.
   */
  async getKioskFeed(branchCode: string) {
    const branch = await this.prisma.branch.findUnique({
      where: { code: branchCode.toUpperCase() },
    });
    if (!branch) {
      throw new NotFoundException(`Branch ${branchCode} not found.`);
    }

    const live = await this.getLiveQueues({ branchId: branch.id });
    return {
      branch: {
        id: branch.id,
        code: branch.code,
        name: branch.name,
        city: branch.city,
      },
      generatedAt: new Date().toISOString(),
      boards: live.map((q) => ({
        doctorId: q.doctorId,
        doctorName: q.doctorName,
        specialty: q.specialty,
        roomNumber: q.roomNumber,
        avgConsultMinutes: q.avgConsultMinutes,
        delayMinutes: q.delayMinutes,
        nowServingToken: q.currentlyServingToken,
        calledToken: q.currentlyCalledToken,
        waitingCount: q.waitingCount,
        nextTokens: q.entries
          .filter((e) => e.status === QueueStatus.WAITING)
          .slice(0, 6)
          .map((e) => ({
            tokenLabel: e.tokenLabel,
            estimatedWaitMinutes: e.estimatedWaitMinutes,
          })),
      })),
    };
  }

  async getMyQueueStatus(patientId: string) {
    const today = formatYMD(new Date());
    const myEntries = await this.prisma.queueEntry.findMany({
      where: {
        patientId,
        dailyQueue: { queueDate: today },
        status: {
          in: [
            QueueStatus.WAITING,
            QueueStatus.CALLED,
            QueueStatus.IN_CONSULTATION,
            QueueStatus.SKIPPED,
          ],
        },
      },
      select: { id: true, branchId: true, doctorId: true },
    });

    if (myEntries.length === 0) return [];

    const results: Array<Record<string, unknown>> = [];
    for (const item of myEntries) {
      const [queue] = await this.getLiveQueues({
        branchId: item.branchId,
        doctorId: item.doctorId,
        date: today,
      });
      if (!queue) continue;
      const mine = queue.entries.find((e) => e.id === item.id);
      if (!mine) continue;
      results.push({
        entryId: mine.id,
        tokenLabel: mine.tokenLabel,
        status: mine.status,
        patientsAhead: mine.patientsAhead,
        estimatedWaitMinutes: mine.estimatedWaitMinutes,
        isNext: mine.isNext,
        doctorId: queue.doctorId,
        doctorName: queue.doctorName,
        specialty: queue.specialty,
        branchId: queue.branchId,
        branchCode: queue.branchCode,
        branchName: queue.branchName,
        roomNumber: queue.roomNumber,
        currentlyServingToken: queue.currentlyServingToken,
        currentlyCalledToken: queue.currentlyCalledToken,
        delayMinutes: queue.delayMinutes,
      });
    }
    return results;
  }

  private async broadcastQueueChange(branchId: string, branchCode: string, doctorId: string) {
    const [queueSnapshot] = await this.getLiveQueues({ branchId, doctorId });
    const kioskSnapshot = await this.getKioskFeed(branchCode);
    const affectedPatientIds = queueSnapshot
      ? queueSnapshot.entries
          .filter((e) =>
            [QueueStatus.WAITING, QueueStatus.CALLED, QueueStatus.IN_CONSULTATION].includes(
              e.status as any,
            ),
          )
          .map((e) => e.patientId)
      : [];

    this.queueGateway.emitQueueUpdate({
      branchId,
      branchCode,
      doctorId,
      queueSnapshot,
      kioskSnapshot,
      affectedPatientIds,
    });
  }

  /**
   * Atomic Check-In with Row-Level Lock (`SELECT ... FOR UPDATE`) on DoctorDailyQueue
   * guarantees strictly monotonic, collision-free serial tokens even under concurrent check-ins.
   */
  async checkIn(dto: CheckInDto, actor: AuthenticatedUser, correlationId?: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      let patientId = dto.patientId;
      let doctorId = dto.doctorId;
      let branchId = dto.branchId || actor.branchId || undefined;
      let appointmentId: string | null = dto.appointmentId || null;

      if (appointmentId) {
        const apt = await tx.appointment.findUnique({
          where: { id: appointmentId },
          include: { queueEntry: true },
        });
        if (!apt) throw new NotFoundException('Appointment not found.');
        if (apt.queueEntry) {
          throw new ConflictException({
            errorCode: 'ALREADY_CHECKED_IN',
            message: `Appointment is already checked in with token ${apt.queueEntry.tokenLabel}.`,
          });
        }
        if (apt.status !== AppointmentStatus.BOOKED) {
          throw new BadRequestException(
            `Cannot check in an appointment in "${apt.status}" state.`,
          );
        }
        patientId = apt.patientId;
        doctorId = apt.doctorId;
        branchId = apt.branchId;
      }

      if (!patientId || !doctorId || !branchId) {
        throw new BadRequestException(
          'Provide either appointmentId OR (patientId, doctorId, branchId) for walk-in check-in.',
        );
      }

      const [patient, doctor, branch] = await Promise.all([
        tx.patient.findUnique({ where: { id: patientId } }),
        tx.doctorProfile.findUnique({
          where: { id: doctorId },
          include: {
            user: { select: { fullName: true } },
            schedules: { where: { branchId, isActive: true }, take: 1 },
          },
        }),
        tx.branch.findUnique({ where: { id: branchId } }),
      ]);

      if (!patient || !doctor || !branch) {
        throw new NotFoundException('Patient, doctor, or branch not found.');
      }

      const queueDate = formatYMD(new Date());
      const roomNumber = doctor.schedules[0]?.roomNumber || 'Room 101';

      // Serialize daily queue creation & token counter increment using advisory + row lock
      const queueLockKey = `queue:${doctorId}:${branchId}:${queueDate}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${queueLockKey}))`;

      let dailyQueue = await tx.doctorDailyQueue.findUnique({
        where: {
          doctorId_branchId_queueDate: { doctorId, branchId, queueDate },
        },
      });

      if (!dailyQueue) {
        dailyQueue = await tx.doctorDailyQueue.create({
          data: {
            doctorId,
            branchId,
            queueDate,
            roomNumber,
            avgConsultMinutes: doctor.avgConsultMinutes,
            lastTokenNumber: 0,
          },
        });
      }

      // Row-level lock on daily queue counter
      const locked = await tx.$queryRaw<Array<{ last_token_number: number }>>`
        SELECT last_token_number FROM doctor_daily_queues WHERE id = ${dailyQueue.id} FOR UPDATE
      `;
      const nextTokenNumber = (locked[0]?.last_token_number ?? dailyQueue.lastTokenNumber) + 1;
      const prefix = branch.code.startsWith('DHK')
        ? 'A'
        : branch.code.startsWith('CTG')
          ? 'B'
          : 'C';
      const tokenLabel = `${prefix}-${String(nextTokenNumber).padStart(3, '0')}`;

      await tx.doctorDailyQueue.update({
        where: { id: dailyQueue.id },
        data: { lastTokenNumber: nextTokenNumber },
      });

      const entry = await tx.queueEntry.create({
        data: {
          dailyQueueId: dailyQueue.id,
          appointmentId,
          patientId: patient.id,
          branchId: branch.id,
          doctorId: doctor.id,
          tokenNumber: nextTokenNumber,
          tokenLabel,
          priorityOrder: nextTokenNumber * 100,
          status: QueueStatus.WAITING,
          notes: dto.notes || null,
        },
        include: {
          patient: { select: { id: true, mrn: true, fullName: true } },
        },
      });

      if (appointmentId) {
        await tx.appointment.update({
          where: { id: appointmentId },
          data: { status: AppointmentStatus.CHECKED_IN, version: { increment: 1 } },
        });
      }

      await tx.notificationOutbox.create({
        data: {
          recipientUserId: patient.userId,
          patientId: patient.id,
          branchId: branch.id,
          channel: NotificationChannel.IN_APP,
          eventType: 'QUEUE_CHECKED_IN',
          title: `Queue Token Issued — ${tokenLabel} (${roomNumber})`,
          body: `Checked in for ${doctor.user.fullName} at ${branch.name}. Follow live progress in your CareGrid Patient Portal.`,
          payload: { queueEntryId: entry.id, tokenLabel, roomNumber },
        },
      });

      await this.auditService.record(tx, {
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        branchId: branch.id,
        entityType: 'QueueEntry',
        entityId: entry.id,
        action: 'QUEUE_CHECK_IN',
        afterJson: {
          tokenLabel,
          patientMrn: patient.mrn,
          doctorName: doctor.user.fullName,
          roomNumber,
        },
        correlationId,
      });

      return { entry, branchId: branch.id, branchCode: branch.code, doctorId: doctor.id };
    });

    await this.broadcastQueueChange(result.branchId, result.branchCode, result.doctorId);
    return result.entry;
  }

  async callNext(dto: CallNextDto, actor: AuthenticatedUser, correlationId?: string) {
    const queueDate = formatYMD(new Date());
    const result = await this.prisma.$transaction(async (tx) => {
      const dailyQueue = await tx.doctorDailyQueue.findUnique({
        where: {
          doctorId_branchId_queueDate: {
            doctorId: dto.doctorId,
            branchId: dto.branchId,
            queueDate,
          },
        },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          doctor: { include: { user: { select: { fullName: true } } } },
        },
      });
      if (!dailyQueue) {
        throw new NotFoundException('No active queue found for this doctor today.');
      }

      const nextRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM queue_entries
        WHERE daily_queue_id = ${dailyQueue.id} AND status = 'WAITING'
        ORDER BY priority_order ASC, token_number ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      `;

      if (nextRows.length === 0) {
        throw new BadRequestException('No waiting patients remaining in this queue.');
      }

      const nextEntry = await tx.queueEntry.update({
        where: { id: nextRows[0].id },
        data: { status: QueueStatus.CALLED, calledAt: new Date(), version: { increment: 1 } },
        include: { patient: true },
      });

      await tx.notificationOutbox.create({
        data: {
          recipientUserId: nextEntry.patient.userId,
          patientId: nextEntry.patientId,
          branchId: dailyQueue.branchId,
          channel: NotificationChannel.IN_APP,
          eventType: 'QUEUE_CALLED',
          title: `You're Up Next! Token ${nextEntry.tokenLabel} → ${dailyQueue.roomNumber}`,
          body: `${dailyQueue.doctor.user.fullName} is ready to see you in ${dailyQueue.roomNumber}. Please proceed to the consultation room now.`,
          payload: { tokenLabel: nextEntry.tokenLabel, roomNumber: dailyQueue.roomNumber },
        },
      });

      await this.auditService.record(tx, {
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        branchId: dailyQueue.branchId,
        entityType: 'QueueEntry',
        entityId: nextEntry.id,
        action: 'QUEUE_CALLED_NEXT',
        beforeJson: { status: QueueStatus.WAITING },
        afterJson: { status: QueueStatus.CALLED, tokenLabel: nextEntry.tokenLabel },
        correlationId,
      });

      return {
        entry: nextEntry,
        branchId: dailyQueue.branchId,
        branchCode: dailyQueue.branch.code,
        doctorId: dailyQueue.doctorId,
      };
    });

    await this.broadcastQueueChange(result.branchId, result.branchCode, result.doctorId);
    return result.entry;
  }

  async updateEntryStatus(
    entryId: string,
    dto: UpdateQueueStatusDto,
    actor: AuthenticatedUser,
    correlationId?: string,
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      const entry = await tx.queueEntry.findUnique({
        where: { id: entryId },
        include: {
          patient: true,
          dailyQueue: {
            include: {
              branch: { select: { id: true, code: true, name: true } },
              doctor: { include: { user: { select: { fullName: true } } } },
            },
          },
        },
      });
      if (!entry) throw new NotFoundException('Queue entry not found.');

      const now = new Date();
      const updateData: Prisma.QueueEntryUpdateInput = {
        status: dto.status,
        version: { increment: 1 },
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
      };

      if (dto.status === QueueStatus.CALLED) {
        updateData.calledAt = now;
        await tx.notificationOutbox.create({
          data: {
            recipientUserId: entry.patient.userId,
            patientId: entry.patientId,
            branchId: entry.branchId,
            channel: NotificationChannel.IN_APP,
            eventType: 'QUEUE_CALLED',
            title: `Token ${entry.tokenLabel} Called → ${entry.dailyQueue.roomNumber}`,
            body: `Please proceed to ${entry.dailyQueue.roomNumber} to see ${entry.dailyQueue.doctor.user.fullName}.`,
          },
        });
      } else if (dto.status === QueueStatus.IN_CONSULTATION) {
        updateData.consultationStartedAt = now;
        if (entry.appointmentId) {
          await tx.appointment.update({
            where: { id: entry.appointmentId },
            data: { status: AppointmentStatus.IN_CONSULTATION, version: { increment: 1 } },
          });
        }
      } else if (dto.status === QueueStatus.COMPLETED) {
        updateData.completedAt = now;
        if (entry.appointmentId) {
          await tx.appointment.update({
            where: { id: entry.appointmentId },
            data: { status: AppointmentStatus.COMPLETED, version: { increment: 1 } },
          });
        }

        // Update rolling average consultation duration for dynamic ETA accuracy
        const startRef = entry.consultationStartedAt || entry.calledAt || entry.checkedInAt;
        const durationSec = Math.min(
          3600,
          Math.max(180, Math.round((now.getTime() - startRef.getTime()) / 1000)),
        );
        const newCompleted = entry.dailyQueue.completedCount + 1;
        const newTotalSec = entry.dailyQueue.totalConsultSeconds + durationSec;
        const newAvgMins = Math.max(5, Math.round(newTotalSec / newCompleted / 60));

        await tx.doctorDailyQueue.update({
          where: { id: entry.dailyQueueId },
          data: {
            completedCount: newCompleted,
            totalConsultSeconds: newTotalSec,
            avgConsultMinutes: newAvgMins,
          },
        });
      } else if (dto.status === QueueStatus.SKIPPED) {
        updateData.skippedAt = now;
        updateData.skipCount = { increment: 1 };
      } else if (
        dto.status === QueueStatus.WAITING &&
        entry.status === QueueStatus.SKIPPED
      ) {
        // Fair Grace Re-entry: place returning patient right behind the next 1 waiting patient
        const waiting = await tx.queueEntry.findMany({
          where: {
            dailyQueueId: entry.dailyQueueId,
            status: QueueStatus.WAITING,
          },
          orderBy: { priorityOrder: 'asc' },
          take: 2,
        });
        if (waiting.length >= 2) {
          updateData.priorityOrder = Math.floor(
            (waiting[0].priorityOrder + waiting[1].priorityOrder) / 2,
          );
        } else if (waiting.length === 1) {
          updateData.priorityOrder = waiting[0].priorityOrder + 50;
        }
      } else if (dto.status === QueueStatus.NO_SHOW) {
        if (entry.appointmentId) {
          await tx.appointment.update({
            where: { id: entry.appointmentId },
            data: { status: AppointmentStatus.NO_SHOW, version: { increment: 1 } },
          });
        }
      }

      const updated = await tx.queueEntry.update({
        where: { id: entryId },
        data: updateData,
        include: { patient: { select: { id: true, mrn: true, fullName: true } } },
      });

      await this.auditService.record(tx, {
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        branchId: entry.branchId,
        entityType: 'QueueEntry',
        entityId: entryId,
        action: `QUEUE_STATUS_${dto.status}`,
        reason: dto.notes || null,
        beforeJson: { status: entry.status, priorityOrder: entry.priorityOrder },
        afterJson: { status: updated.status, priorityOrder: updated.priorityOrder },
        correlationId,
      });

      return {
        entry: updated,
        branchId: entry.branchId,
        branchCode: entry.dailyQueue.branch.code,
        doctorId: entry.doctorId,
      };
    });

    await this.broadcastQueueChange(result.branchId, result.branchCode, result.doctorId);
    return result.entry;
  }
}
