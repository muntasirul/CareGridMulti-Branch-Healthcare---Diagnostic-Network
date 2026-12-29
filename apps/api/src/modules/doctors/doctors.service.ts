import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AppointmentStatus,
  NotificationChannel,
  OverrideType,
  Prisma,
  UserRole,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/services/audit.service';
import { QueueGateway } from '../queue/queue.gateway';
import { AuthenticatedUser } from '../../common/middleware/correlation-id.middleware';
import { CreateScheduleOverrideDto } from './dto/doctor.dto';

export interface ComputedSlot {
  start: string;
  end: string;
  roomNumber: string;
  branchId: string;
  branchCode: string;
  branchName: string;
  available: boolean;
  unavailableReason?: string;
}

@Injectable()
export class DoctorsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly queueGateway: QueueGateway,
  ) {}

  private parseLocalDate(dateStr?: string): Date {
    if (!dateStr) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      return d;
    }
    const [y, m, day] = dateStr.split('-').map(Number);
    if (!y || !m || !day) {
      throw new BadRequestException('Invalid date format. Expected YYYY-MM-DD.');
    }
    return new Date(y, m - 1, day, 0, 0, 0, 0);
  }

  private formatYMD(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate(),
    ).padStart(2, '0')}`;
  }

  async computeSlotsForDoctorOnDate(
    client: Prisma.TransactionClient | PrismaService,
    doctorId: string,
    targetDate: Date,
    branchIdFilter?: string,
  ): Promise<ComputedSlot[]> {
    const dayOfWeek = targetDate.getDay();
    const dayStart = new Date(targetDate);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(targetDate);
    dayEnd.setHours(23, 59, 59, 999);

    const [schedules, activeBookings, overrides] = await Promise.all([
      client.doctorSchedule.findMany({
        where: {
          doctorId,
          dayOfWeek,
          isActive: true,
          ...(branchIdFilter ? { branchId: branchIdFilter } : {}),
        },
        include: { branch: { select: { id: true, code: true, name: true } } },
        orderBy: { startTime: 'asc' },
      }),
      client.appointment.findMany({
        where: {
          doctorId,
          ...(branchIdFilter ? { branchId: branchIdFilter } : {}),
          slotStart: { gte: dayStart, lte: dayEnd },
          status: {
            in: [
              AppointmentStatus.BOOKED,
              AppointmentStatus.CHECKED_IN,
              AppointmentStatus.IN_CONSULTATION,
            ],
          },
        },
        select: { branchId: true, slotStart: true },
      }),
      client.scheduleOverride.findMany({
        where: {
          doctorId,
          overrideType: OverrideType.UNAVAILABLE,
          startTime: { lte: dayEnd },
          endTime: { gte: dayStart },
        },
      }),
    ]);

    const bookedSet = new Set(
      activeBookings.map((b) => `${b.branchId}:${b.slotStart.toISOString()}`),
    );

    const slots: ComputedSlot[] = [];
    for (const sched of schedules) {
      const [sh, sm] = sched.startTime.split(':').map(Number);
      const [eh, em] = sched.endTime.split(':').map(Number);

      let cursor = new Date(targetDate);
      cursor.setHours(sh, sm, 0, 0);
      const endLimit = new Date(targetDate);
      endLimit.setHours(eh, em, 0, 0);

      while (cursor.getTime() + sched.slotDurationMinutes * 60000 <= endLimit.getTime()) {
        const slotStart = new Date(cursor);
        const slotEnd = new Date(cursor.getTime() + sched.slotDurationMinutes * 60000);
        const key = `${sched.branchId}:${slotStart.toISOString()}`;

        const matchingOverride = overrides.find(
          (ov) =>
            (!ov.branchId || ov.branchId === sched.branchId) &&
            ov.startTime < slotEnd &&
            ov.endTime > slotStart,
        );

        let available = true;
        let unavailableReason: string | undefined;

        if (matchingOverride) {
          available = false;
          unavailableReason = `Doctor unavailable: ${matchingOverride.reason}`;
        } else if (bookedSet.has(key)) {
          available = false;
          unavailableReason = 'Slot already booked';
        }

        slots.push({
          start: slotStart.toISOString(),
          end: slotEnd.toISOString(),
          roomNumber: sched.roomNumber,
          branchId: sched.branch.id,
          branchCode: sched.branch.code,
          branchName: sched.branch.name,
          available,
          ...(unavailableReason ? { unavailableReason } : {}),
        });

        cursor = slotEnd;
      }
    }

    return slots;
  }

  async listDoctors(params: {
    branchId?: string;
    specialty?: string;
    q?: string;
    date?: string;
  }) {
    const targetDate = this.parseLocalDate(params.date);

    const doctors = await this.prisma.doctorProfile.findMany({
      where: {
        isActive: true,
        ...(params.specialty
          ? { specialty: { contains: params.specialty, mode: 'insensitive' } }
          : {}),
        ...(params.q
          ? {
              OR: [
                { specialty: { contains: params.q, mode: 'insensitive' } },
                { user: { fullName: { contains: params.q, mode: 'insensitive' } } },
              ],
            }
          : {}),
        ...(params.branchId
          ? { schedules: { some: { branchId: params.branchId, isActive: true } } }
          : {}),
      },
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true } },
        schedules: {
          where: { isActive: true },
          include: { branch: { select: { id: true, code: true, name: true, city: true } } },
        },
        scheduleOverrides: {
          where: { endTime: { gte: new Date() } },
          orderBy: { startTime: 'asc' },
          take: 5,
        },
      },
      orderBy: { specialty: 'asc' },
    });

    return Promise.all(
      doctors.map(async (doc) => {
        const slots = await this.computeSlotsForDoctorOnDate(
          this.prisma,
          doc.id,
          targetDate,
          params.branchId,
        );
        const branchMap = new Map<string, { id: string; code: string; name: string; city: string }>();
        for (const s of doc.schedules) {
          branchMap.set(s.branch.id, s.branch);
        }

        return {
          id: doc.id,
          userId: doc.userId,
          fullName: doc.user.fullName,
          bmdcNumber: doc.bmdcNumber,
          specialty: doc.specialty,
          qualifications: doc.qualifications,
          consultationFee: Number(doc.consultationFee),
          avgConsultMinutes: doc.avgConsultMinutes,
          bio: doc.bio,
          branches: Array.from(branchMap.values()),
          activeOverrides: doc.scheduleOverrides,
          date: this.formatYMD(targetDate),
          slots,
          availableSlotCount: slots.filter((s) => s.available).length,
        };
      }),
    );
  }

  async findSuggestedAlternativeSlots(
    tx: Prisma.TransactionClient,
    doctorId: string,
    branchId: string,
    afterDate: Date,
    count = 3,
  ) {
    const suggestions: Array<{ start: string; end: string; roomNumber: string; branchId: string }> =
      [];
    for (let offset = 0; offset <= 7 && suggestions.length < count; offset++) {
      const candidateDay = new Date(afterDate);
      candidateDay.setDate(candidateDay.getDate() + offset);
      candidateDay.setHours(0, 0, 0, 0);

      const daySlots = await this.computeSlotsForDoctorOnDate(
        tx,
        doctorId,
        candidateDay,
        branchId,
      );
      for (const slot of daySlots) {
        if (slot.available && new Date(slot.start) > afterDate) {
          suggestions.push({
            start: slot.start,
            end: slot.end,
            roomNumber: slot.roomNumber,
            branchId: slot.branchId,
          });
          if (suggestions.length >= count) break;
        }
      }
    }
    return suggestions;
  }

  /**
   * Emergency Schedule Disruption Cascade:
   * Atomically creates override -> flags overlapping bookings DISRUPTED -> computes next slots
   * -> queues NotificationOutbox alerts -> updates today's queue delay if applicable -> AuditLog -> WS broadcast.
   */
  async createScheduleOverride(
    doctorId: string,
    dto: CreateScheduleOverrideDto,
    actor: AuthenticatedUser,
    correlationId?: string,
  ) {
    if (actor.role === UserRole.DOCTOR && actor.doctorProfileId !== doctorId) {
      throw new ForbiddenException({
        errorCode: 'CANNOT_MODIFY_OTHER_DOCTOR_SCHEDULE',
        message: 'Doctors may only update their own schedule.',
      });
    }

    const startTime = new Date(dto.startTime);
    const endTime = new Date(dto.endTime);
    if (Number.isNaN(startTime.getTime()) || Number.isNaN(endTime.getTime()) || endTime <= startTime) {
      throw new BadRequestException('endTime must be strictly after startTime.');
    }

    const overrideType = dto.overrideType || OverrideType.UNAVAILABLE;

    const result = await this.prisma.$transaction(async (tx) => {
      const doctor = await tx.doctorProfile.findUnique({
        where: { id: doctorId },
        include: { user: { select: { fullName: true } } },
      });
      if (!doctor) {
        throw new NotFoundException('Doctor profile not found.');
      }

      const override = await tx.scheduleOverride.create({
        data: {
          doctorId,
          branchId: dto.branchId || null,
          startTime,
          endTime,
          overrideType,
          delayMinutes: overrideType === OverrideType.DELAYED ? dto.delayMinutes || 20 : 0,
          reason: dto.reason.trim(),
          createdById: actor.id,
        },
      });

      let affectedAppointments: Array<{
        id: string;
        appointmentCode: string;
        patientId: string;
        branchId: string;
        slotStart: Date;
        patient: { id: string; userId: string | null; fullName: string; phone: string };
        branch: { id: string; name: string };
      }> = [];

      if (overrideType === OverrideType.UNAVAILABLE) {
        affectedAppointments = await tx.appointment.findMany({
          where: {
            doctorId,
            ...(dto.branchId ? { branchId: dto.branchId } : {}),
            status: AppointmentStatus.BOOKED,
            slotStart: { lt: endTime },
            slotEnd: { gt: startTime },
          },
          include: {
            patient: { select: { id: true, userId: true, fullName: true, phone: true } },
            branch: { select: { id: true, name: true } },
          },
          orderBy: { slotStart: 'asc' },
        });

        // Compute alternative slots once per branch so patients receive 1-click rebooking suggestions
        const branchSuggestionsCache = new Map<string, Array<{ start: string; end: string; roomNumber: string; branchId: string }>>();

        for (const apt of affectedAppointments) {
          let suggestions = branchSuggestionsCache.get(apt.branchId);
          if (!suggestions) {
            suggestions = await this.findSuggestedAlternativeSlots(
              tx,
              doctorId,
              apt.branchId,
              endTime,
              3,
            );
            branchSuggestionsCache.set(apt.branchId, suggestions);
          }

          await tx.appointment.update({
            where: { id: apt.id },
            data: {
              status: AppointmentStatus.DISRUPTED,
              disruptedReason: dto.reason.trim(),
              suggestedRescheduleSlots: suggestions as unknown as Prisma.InputJsonValue,
              version: { increment: 1 },
            },
          });

          const firstSuggestion = suggestions[0]
            ? new Date(suggestions[0].start).toLocaleString('en-GB', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })
            : 'contact reception for next opening';

          const notifBody = `Your appointment ${apt.appointmentCode} with ${doctor.user.fullName} at ${apt.branch.name} has been impacted due to: "${dto.reason.trim()}". Next suggested slot: ${firstSuggestion}. Open your CareGrid portal for 1-click rescheduling.`;

          await tx.notificationOutbox.createMany({
            data: [
              {
                recipientUserId: apt.patient.userId,
                patientId: apt.patient.id,
                branchId: apt.branchId,
                channel: NotificationChannel.IN_APP,
                eventType: 'SCHEDULE_DISRUPTED',
                title: `Schedule Change Alert — ${doctor.user.fullName}`,
                body: notifBody,
                payload: {
                  appointmentId: apt.id,
                  appointmentCode: apt.appointmentCode,
                  overrideId: override.id,
                  suggestedRescheduleSlots: suggestions,
                } as unknown as Prisma.InputJsonValue,
              },
              {
                recipientUserId: apt.patient.userId,
                patientId: apt.patient.id,
                branchId: apt.branchId,
                channel: NotificationChannel.SMS,
                eventType: 'SCHEDULE_DISRUPTED',
                title: `SMS Disruption Notice — ${apt.appointmentCode}`,
                body: notifBody,
                payload: {
                  phone: apt.patient.phone,
                  appointmentId: apt.id,
                } as unknown as Prisma.InputJsonValue,
              },
            ],
          });
        }

        await tx.scheduleOverride.update({
          where: { id: override.id },
          data: { affectedCount: affectedAppointments.length },
        });
      } else if (overrideType === OverrideType.DELAYED) {
        // Propagate delay directly into active daily queue(s) for live ETA recalculation
        const dateStr = this.formatYMD(startTime);
        await tx.doctorDailyQueue.updateMany({
          where: {
            doctorId,
            queueDate: dateStr,
            ...(dto.branchId ? { branchId: dto.branchId } : {}),
          },
          data: { delayMinutes: dto.delayMinutes || 20 },
        });
      }

      await this.auditService.record(tx, {
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        branchId: dto.branchId || actor.branchId,
        entityType: 'ScheduleOverride',
        entityId: override.id,
        action: 'DOCTOR_SCHEDULE_DISRUPTION_CASCADE',
        reason: dto.reason.trim(),
        afterJson: {
          doctorId,
          doctorName: doctor.user.fullName,
          overrideType,
          startTime: startTime.toISOString(),
          endTime: endTime.toISOString(),
          affectedCount: affectedAppointments.length,
          affectedAppointmentCodes: affectedAppointments.map((a) => a.appointmentCode),
        },
        correlationId,
      });

      return {
        override: { ...override, affectedCount: affectedAppointments.length },
        doctorName: doctor.user.fullName,
        affectedAppointments: affectedAppointments.map((a) => ({
          id: a.id,
          appointmentCode: a.appointmentCode,
          patientId: a.patientId,
          patientName: a.patient.fullName,
          branchId: a.branchId,
          slotStart: a.slotStart,
        })),
      };
    });

    // Real-time WebSocket alert after commit
    const affectedPatientIds = Array.from(
      new Set(result.affectedAppointments.map((a) => a.patientId)),
    );
    const affectedBranches = Array.from(
      new Set(
        [dto.branchId, ...result.affectedAppointments.map((a) => a.branchId)].filter(Boolean),
      ),
    ) as string[];

    for (const bId of affectedBranches.length ? affectedBranches : [null]) {
      this.queueGateway.emitDisruption({
        branchId: bId,
        doctorId,
        affectedPatientIds,
        payload: {
          overrideId: result.override.id,
          doctorId,
          doctorName: result.doctorName,
          reason: dto.reason.trim(),
          overrideType,
          affectedCount: result.affectedAppointments.length,
          timestamp: new Date().toISOString(),
        },
      });
    }

    return result;
  }
}
