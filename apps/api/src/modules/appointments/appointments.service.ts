import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AppointmentStatus,
  InvoiceStatus,
  LineItemType,
  NotificationChannel,
  OverrideType,
  Prisma,
  UserRole,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/services/audit.service';
import { AuthenticatedUser } from '../../common/middleware/correlation-id.middleware';
import {
  BookAppointmentDto,
  CancelAppointmentDto,
  RescheduleAppointmentDto,
  SaveClinicalNotesDto,
} from './dto/appointment.dto';

function makeCode(prefix: string): string {
  const now = new Date();
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate(),
  ).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${ymd}-${rand}-${String(Date.now()).slice(-3)}`;
}

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async list(
    actor: AuthenticatedUser,
    filters: { branchId?: string; doctorId?: string; status?: AppointmentStatus; date?: string },
  ) {
    const where: Prisma.AppointmentWhereInput = {};

    if (actor.role === UserRole.PATIENT) {
      if (!actor.patientId) return [];
      where.patientId = actor.patientId;
    } else if (actor.role === UserRole.DOCTOR) {
      if (!actor.doctorProfileId) return [];
      where.doctorId = actor.doctorProfileId;
    } else if (actor.role === UserRole.RECEPTIONIST && !filters.branchId && actor.branchId) {
      where.branchId = actor.branchId;
    }

    if (filters.branchId && actor.role !== UserRole.PATIENT) {
      where.branchId = filters.branchId;
    }
    if (filters.doctorId && actor.role !== UserRole.DOCTOR) {
      where.doctorId = filters.doctorId;
    }
    if (filters.status) {
      where.status = filters.status;
    }
    if (filters.date) {
      const [y, m, d] = filters.date.split('-').map(Number);
      if (y && m && d) {
        const start = new Date(y, m - 1, d, 0, 0, 0, 0);
        const end = new Date(y, m - 1, d, 23, 59, 59, 999);
        where.slotStart = { gte: start, lte: end };
      }
    }

    return this.prisma.appointment.findMany({
      where,
      include: {
        patient: { select: { id: true, mrn: true, fullName: true, phone: true, gender: true } },
        doctor: {
          include: { user: { select: { fullName: true } } },
        },
        branch: { select: { id: true, code: true, name: true, city: true } },
        queueEntry: true,
        invoices: {
          select: { id: true, invoiceNumber: true, netTotal: true, balanceDue: true, status: true },
        },
      },
      orderBy: { slotStart: 'asc' },
      take: 100,
    });
  }

  /**
   * Concurrency-safe appointment booking:
   * 1. PostgreSQL pg_advisory_xact_lock serializes competing requests for the exact same doctor/branch/slot.
   * 2. PostgreSQL partial unique index uniq_active_doctor_slot provides engine-level enforcement.
   * 3. Automatically creates consultation Invoice + NotificationOutbox + AuditLog in one ACID transaction.
   */
  async book(
    dto: BookAppointmentDto,
    actor: AuthenticatedUser,
    correlationId?: string,
  ) {
    let patientId = dto.patientId;
    if (actor.role === UserRole.PATIENT) {
      if (!actor.patientId) {
        throw new ForbiddenException('Patient profile not linked to this account.');
      }
      if (patientId && patientId !== actor.patientId) {
        throw new ForbiddenException('Patients may only book appointments for themselves.');
      }
      patientId = actor.patientId;
    }
    if (!patientId) {
      throw new BadRequestException('patientId is required.');
    }

    const slotStart = new Date(dto.slotStart);
    if (Number.isNaN(slotStart.getTime())) {
      throw new BadRequestException('Invalid slotStart timestamp.');
    }
    const slotEnd = dto.slotEnd
      ? new Date(dto.slotEnd)
      : new Date(slotStart.getTime() + 20 * 60 * 1000);
    if (slotEnd <= slotStart) {
      throw new BadRequestException('slotEnd must be after slotStart.');
    }

    return this.prisma.$transaction(async (tx) => {
      // Acquire deterministic transaction-scoped PostgreSQL advisory lock on the slot key
      const lockKey = `slot:${dto.doctorId}:${dto.branchId}:${slotStart.toISOString()}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

      const [doctor, branch, patient] = await Promise.all([
        tx.doctorProfile.findUnique({
          where: { id: dto.doctorId },
          include: { user: { select: { fullName: true } } },
        }),
        tx.branch.findUnique({ where: { id: dto.branchId } }),
        tx.patient.findUnique({ where: { id: patientId } }),
      ]);

      if (!doctor || !doctor.isActive) {
        throw new NotFoundException('Doctor not found or inactive.');
      }
      if (!branch || !branch.isActive) {
        throw new NotFoundException('Clinic branch not found or inactive.');
      }
      if (!patient) {
        throw new NotFoundException('Patient record not found.');
      }

      // Check doctor emergency unavailability override
      const blockingOverride = await tx.scheduleOverride.findFirst({
        where: {
          doctorId: dto.doctorId,
          overrideType: OverrideType.UNAVAILABLE,
          OR: [{ branchId: null }, { branchId: dto.branchId }],
          startTime: { lt: slotEnd },
          endTime: { gt: slotStart },
        },
      });
      if (blockingOverride) {
        throw new ConflictException({
          errorCode: 'DOCTOR_UNAVAILABLE_OVERRIDE',
          message: `Doctor is unavailable during this time: ${blockingOverride.reason}`,
        });
      }

      // Check existing active booking in the same slot (backed by partial unique index uniq_active_doctor_slot)
      const conflicting = await tx.appointment.findFirst({
        where: {
          doctorId: dto.doctorId,
          branchId: dto.branchId,
          slotStart,
          status: {
            in: [
              AppointmentStatus.BOOKED,
              AppointmentStatus.CHECKED_IN,
              AppointmentStatus.IN_CONSULTATION,
            ],
          },
        },
      });

      if (conflicting) {
        throw new ConflictException({
          errorCode: 'SLOT_ALREADY_BOOKED',
          message: 'This time slot has already been booked. Please select another available slot.',
        });
      }

      const appointment = await tx.appointment.create({
        data: {
          appointmentCode: makeCode('APT'),
          patientId: patient.id,
          doctorId: doctor.id,
          branchId: branch.id,
          slotStart,
          slotEnd,
          status: AppointmentStatus.BOOKED,
          visitReason: dto.visitReason?.trim() || 'General clinical consultation',
          createdById: actor.id,
        },
        include: {
          patient: { select: { id: true, mrn: true, fullName: true, phone: true } },
          doctor: { include: { user: { select: { fullName: true } } } },
          branch: { select: { id: true, code: true, name: true } },
        },
      });

      // Automatically generate consultation Invoice atomically in the same transaction
      const fee = Number(doctor.consultationFee);
      const invoice = await tx.invoice.create({
        data: {
          invoiceNumber: makeCode('INV'),
          patientId: patient.id,
          branchId: branch.id,
          appointmentId: appointment.id,
          subtotal: fee,
          discountAmount: 0,
          netTotal: fee,
          paidAmount: 0,
          refundedAmount: 0,
          balanceDue: fee,
          status: InvoiceStatus.UNPAID,
          createdById: actor.id,
          lineItems: {
            create: [
              {
                itemType: LineItemType.CONSULTATION,
                description: `${doctor.specialty} Consultation — ${doctor.user.fullName}`,
                referenceId: appointment.id,
                quantity: 1,
                unitPrice: fee,
                lineTotal: fee,
              },
            ],
          },
        },
      });

      // Transactional Outbox confirmation
      await tx.notificationOutbox.create({
        data: {
          recipientUserId: patient.userId,
          patientId: patient.id,
          branchId: branch.id,
          channel: NotificationChannel.IN_APP,
          eventType: 'APPOINTMENT_BOOKED',
          title: `Appointment Confirmed — ${appointment.appointmentCode}`,
          body: `Confirmed with ${doctor.user.fullName} at ${branch.name} on ${slotStart.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}. Consultation fee: BDT ${fee}.`,
          payload: {
            appointmentId: appointment.id,
            invoiceId: invoice.id,
          },
        },
      });

      await this.auditService.record(tx, {
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        branchId: branch.id,
        entityType: 'Appointment',
        entityId: appointment.id,
        action: 'APPOINTMENT_BOOKED',
        afterJson: {
          appointmentCode: appointment.appointmentCode,
          patientMrn: patient.mrn,
          doctorName: doctor.user.fullName,
          slotStart: slotStart.toISOString(),
          invoiceNumber: invoice.invoiceNumber,
        },
        correlationId,
      });

      return { ...appointment, invoice };
    });
  }

  async reschedule(
    id: string,
    dto: RescheduleAppointmentDto,
    actor: AuthenticatedUser,
    correlationId?: string,
  ) {
    const newStart = new Date(dto.newSlotStart);
    if (Number.isNaN(newStart.getTime())) {
      throw new BadRequestException('Invalid newSlotStart.');
    }
    const newEnd = dto.newSlotEnd
      ? new Date(dto.newSlotEnd)
      : new Date(newStart.getTime() + 20 * 60 * 1000);

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.appointment.findUnique({
        where: { id },
        include: {
          patient: true,
          doctor: { include: { user: { select: { fullName: true } } } },
          branch: true,
        },
      });
      if (!existing) {
        throw new NotFoundException('Appointment not found.');
      }
      if (actor.role === UserRole.PATIENT && existing.patientId !== actor.patientId) {
        throw new ForbiddenException('You can only reschedule your own appointments.');
      }
      if (
        ![AppointmentStatus.BOOKED, AppointmentStatus.DISRUPTED].includes(
          existing.status as any,
        )
      ) {
        throw new BadRequestException(
          `Cannot reschedule an appointment in "${existing.status}" status.`,
        );
      }

      const targetBranchId = dto.newBranchId || existing.branchId;
      const lockKey = `slot:${existing.doctorId}:${targetBranchId}:${newStart.toISOString()}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

      const blockingOverride = await tx.scheduleOverride.findFirst({
        where: {
          doctorId: existing.doctorId,
          overrideType: OverrideType.UNAVAILABLE,
          OR: [{ branchId: null }, { branchId: targetBranchId }],
          startTime: { lt: newEnd },
          endTime: { gt: newStart },
        },
      });
      if (blockingOverride) {
        throw new ConflictException({
          errorCode: 'DOCTOR_UNAVAILABLE_OVERRIDE',
          message: `Selected slot is blocked: ${blockingOverride.reason}`,
        });
      }

      const taken = await tx.appointment.findFirst({
        where: {
          id: { not: id },
          doctorId: existing.doctorId,
          branchId: targetBranchId,
          slotStart: newStart,
          status: {
            in: [
              AppointmentStatus.BOOKED,
              AppointmentStatus.CHECKED_IN,
              AppointmentStatus.IN_CONSULTATION,
            ],
          },
        },
      });
      if (taken) {
        throw new ConflictException({
          errorCode: 'SLOT_ALREADY_BOOKED',
          message: 'Target reschedule slot is already taken.',
        });
      }

      const updated = await tx.appointment.updateMany({
        where: { id, version: dto.expectedVersion },
        data: {
          branchId: targetBranchId,
          slotStart: newStart,
          slotEnd: newEnd,
          status: AppointmentStatus.BOOKED,
          disruptedReason: null,
          suggestedRescheduleSlots: Prisma.JsonNull,
          version: { increment: 1 },
        },
      });

      if (updated.count === 0) {
        const latest = await tx.appointment.findUnique({ where: { id } });
        throw new ConflictException({
          errorCode: 'OPTIMISTIC_LOCK_CONFLICT',
          message: 'Appointment was modified concurrently. Please refresh and try again.',
          currentVersion: latest?.version,
          latestRecord: latest,
        });
      }

      const fresh = await tx.appointment.findUniqueOrThrow({
        where: { id },
        include: {
          patient: { select: { id: true, mrn: true, fullName: true } },
          doctor: { include: { user: { select: { fullName: true } } } },
          branch: { select: { id: true, code: true, name: true } },
        },
      });

      await tx.notificationOutbox.create({
        data: {
          recipientUserId: existing.patient.userId,
          patientId: existing.patientId,
          branchId: targetBranchId,
          channel: NotificationChannel.IN_APP,
          eventType: 'APPOINTMENT_RESCHEDULED',
          title: `Appointment Rescheduled — ${existing.appointmentCode}`,
          body: `Your visit with ${existing.doctor.user.fullName} is now confirmed for ${newStart.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}.`,
        },
      });

      await this.auditService.record(tx, {
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        branchId: targetBranchId,
        entityType: 'Appointment',
        entityId: id,
        action: 'APPOINTMENT_RESCHEDULED',
        reason: dto.reason || 'Appointment slot rescheduled',
        beforeJson: {
          status: existing.status,
          slotStart: existing.slotStart.toISOString(),
          version: existing.version,
        },
        afterJson: {
          status: fresh.status,
          slotStart: fresh.slotStart.toISOString(),
          version: fresh.version,
        },
        correlationId,
      });

      return fresh;
    });
  }

  async cancel(
    id: string,
    dto: CancelAppointmentDto,
    actor: AuthenticatedUser,
    correlationId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.appointment.findUnique({
        where: { id },
        include: { patient: true },
      });
      if (!existing) {
        throw new NotFoundException('Appointment not found.');
      }
      if (actor.role === UserRole.PATIENT && existing.patientId !== actor.patientId) {
        throw new ForbiddenException('You can only cancel your own appointments.');
      }
      if (
        [AppointmentStatus.COMPLETED, AppointmentStatus.CANCELLED].includes(
          existing.status as any,
        )
      ) {
        throw new BadRequestException(
          `Appointment is already ${existing.status}.`,
        );
      }

      const updated = await tx.appointment.updateMany({
        where: { id, version: dto.expectedVersion },
        data: {
          status: AppointmentStatus.CANCELLED,
          notes: dto.reason || existing.notes,
          version: { increment: 1 },
        },
      });

      if (updated.count === 0) {
        const latest = await tx.appointment.findUnique({ where: { id } });
        throw new ConflictException({
          errorCode: 'OPTIMISTIC_LOCK_CONFLICT',
          message: 'Appointment was modified concurrently. Please refresh.',
          currentVersion: latest?.version,
          latestRecord: latest,
        });
      }

      const fresh = await tx.appointment.findUniqueOrThrow({ where: { id } });

      await this.auditService.record(tx, {
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        branchId: existing.branchId,
        entityType: 'Appointment',
        entityId: id,
        action: 'APPOINTMENT_CANCELLED',
        reason: dto.reason || 'Cancelled by user',
        beforeJson: { status: existing.status, version: existing.version },
        afterJson: { status: fresh.status, version: fresh.version },
        correlationId,
      });

      return fresh;
    });
  }

  async saveClinicalNotes(
    id: string,
    dto: SaveClinicalNotesDto,
    actor: AuthenticatedUser,
    correlationId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.appointment.findUnique({
        where: { id },
        include: {
          patient: true,
          doctor: { include: { user: { select: { fullName: true } } } },
        },
      });
      if (!existing) throw new NotFoundException('Appointment not found.');
      if (
        actor.role === UserRole.DOCTOR &&
        existing.doctorId !== actor.doctorProfileId
      ) {
        throw new ForbiddenException(
          'Doctors may only record clinical notes for their own consultations.',
        );
      }

      const formattedNote = dto.followUpDate
        ? `${dto.clinicalSummary.trim()}\n[Recommended Follow-Up: ${dto.followUpDate.slice(0, 10)}]`
        : dto.clinicalSummary.trim();

      const updated = await tx.appointment.update({
        where: { id },
        data: {
          notes: formattedNote,
          version: { increment: 1 },
        },
        include: {
          patient: { select: { id: true, mrn: true, fullName: true } },
          doctor: { include: { user: { select: { fullName: true } } } },
          branch: { select: { id: true, code: true, name: true } },
        },
      });

      await tx.notificationOutbox.create({
        data: {
          recipientUserId: existing.patient.userId,
          patientId: existing.patientId,
          branchId: existing.branchId,
          channel: NotificationChannel.IN_APP,
          eventType: 'CONSULTATION_SUMMARY_READY',
          title: `Consultation & Follow-Up Summary — ${existing.appointmentCode}`,
          body: `${existing.doctor.user.fullName} updated your consultation notes and follow-up instructions. View them anytime in your CareGrid Patient Portal.`,
          payload: { appointmentId: existing.id, followUpDate: dto.followUpDate || null },
        },
      });

      await this.auditService.record(tx, {
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        branchId: existing.branchId,
        entityType: 'Appointment',
        entityId: id,
        action: 'CLINICAL_FOLLOWUP_NOTES_RECORDED',
        reason: dto.followUpDate
          ? `Follow-up scheduled for ${dto.followUpDate.slice(0, 10)}`
          : 'Consultation summary documented',
        beforeJson: { notes: existing.notes, version: existing.version },
        afterJson: { notes: updated.notes, version: updated.version },
        correlationId,
      });

      return updated;
    });
  }
}
