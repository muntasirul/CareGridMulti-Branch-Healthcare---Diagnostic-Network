import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DiagnosticStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/services/audit.service';
import { AuthenticatedUser } from '../../common/middleware/correlation-id.middleware';
import { CreatePatientDto, UpdatePatientDto } from './dto/patient.dto';

@Injectable()
export class PatientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async searchGlobal(query?: string, limit = 30) {
    const q = query?.trim();
    return this.prisma.patient.findMany({
      where: q
        ? {
            OR: [
              { mrn: { contains: q, mode: 'insensitive' } },
              { fullName: { contains: q, mode: 'insensitive' } },
              { phone: { contains: q, mode: 'insensitive' } },
              { nationalId: { contains: q, mode: 'insensitive' } },
            ],
          }
        : undefined,
      include: {
        registeredBranch: { select: { id: true, code: true, name: true, city: true } },
        _count: { select: { appointments: true, diagnosticOrders: true, invoices: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(limit, 100),
    });
  }

  async createGlobalPatient(
    dto: CreatePatientDto,
    actor: AuthenticatedUser,
    correlationId?: string,
  ) {
    const normalizedPhone = dto.phone.trim();
    const existing = await this.prisma.patient.findUnique({
      where: { phone: normalizedPhone },
      include: { registeredBranch: { select: { code: true, name: true } } },
    });

    if (existing) {
      throw new ConflictException({
        errorCode: 'PATIENT_ALREADY_REGISTERED_GLOBALLY',
        message: `Patient already registered across CareGrid under ${existing.mrn} (${existing.registeredBranch.name}). Use the existing unified record instead of re-registering.`,
        existingPatient: {
          id: existing.id,
          mrn: existing.mrn,
          fullName: existing.fullName,
          phone: existing.phone,
          registeredBranch: existing.registeredBranch,
        },
      });
    }

    const branchId = dto.registeredBranchId || actor.branchId;
    if (!branchId) {
      throw new BadRequestException('registeredBranchId is required.');
    }

    const mrn = `MRN-${new Date().getFullYear()}-${String(
      Math.floor(100000 + Math.random() * 899999),
    )}`;

    return this.prisma.$transaction(async (tx) => {
      const patient = await tx.patient.create({
        data: {
          mrn,
          fullName: dto.fullName.trim(),
          dateOfBirth: new Date(dto.dateOfBirth),
          gender: dto.gender,
          phone: normalizedPhone,
          email: dto.email?.trim().toLowerCase() || null,
          bloodGroup: dto.bloodGroup || null,
          nationalId: dto.nationalId?.trim() || null,
          address: dto.address || null,
          emergencyContact: dto.emergencyContact || null,
          allergies: dto.allergies || null,
          chronicConditions: dto.chronicConditions || null,
          registeredBranchId: branchId,
        },
        include: {
          registeredBranch: { select: { id: true, code: true, name: true, city: true } },
        },
      });

      await this.auditService.record(tx, {
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        branchId,
        entityType: 'Patient',
        entityId: patient.id,
        action: 'PATIENT_REGISTERED_GLOBAL_MRN',
        afterJson: { mrn: patient.mrn, fullName: patient.fullName, phone: patient.phone },
        correlationId,
      });

      return patient;
    });
  }

  async getLongitudinalRecord(patientId: string, actor: AuthenticatedUser) {
    // Strict resource ownership enforcement for patients
    if (actor.role === UserRole.PATIENT && actor.patientId !== patientId) {
      throw new ForbiddenException({
        errorCode: 'PATIENT_PRIVACY_VIOLATION',
        message: 'Patients may only access their own medical records.',
      });
    }

    const patient = await this.prisma.patient.findUnique({
      where: { id: patientId },
      include: {
        registeredBranch: true,
        appointments: {
          include: {
            branch: { select: { id: true, code: true, name: true } },
            doctor: {
              include: { user: { select: { fullName: true } } },
            },
            queueEntry: true,
          },
          orderBy: { slotStart: 'desc' },
          take: 25,
        },
        diagnosticOrders: {
          where:
            actor.role === UserRole.PATIENT
              ? { status: DiagnosticStatus.APPROVED_PUBLISHED }
              : undefined,
          include: {
            branch: { select: { id: true, code: true, name: true } },
            reviewedBy: { select: { fullName: true } },
            items: {
              include: {
                test: { select: { code: true, name: true, category: true } },
                results: true,
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 25,
        },
        invoices: {
          include: {
            branch: { select: { id: true, code: true, name: true } },
            lineItems: true,
            transactions: { orderBy: { createdAt: 'desc' } },
          },
          orderBy: { createdAt: 'desc' },
          take: 25,
        },
      },
    });

    if (!patient) {
      throw new NotFoundException('Patient record not found.');
    }

    return patient;
  }

  async updateWithOptimisticLock(
    patientId: string,
    dto: UpdatePatientDto,
    actor: AuthenticatedUser,
    correlationId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.patient.findUnique({ where: { id: patientId } });
      if (!existing) {
        throw new NotFoundException('Patient record not found.');
      }

      const dataToUpdate: Record<string, unknown> = {};
      if (dto.fullName !== undefined) dataToUpdate.fullName = dto.fullName.trim();
      if (dto.phone !== undefined) dataToUpdate.phone = dto.phone.trim();
      if (dto.email !== undefined) dataToUpdate.email = dto.email.trim().toLowerCase();
      if (dto.bloodGroup !== undefined) dataToUpdate.bloodGroup = dto.bloodGroup;
      if (dto.address !== undefined) dataToUpdate.address = dto.address;
      if (dto.emergencyContact !== undefined) dataToUpdate.emergencyContact = dto.emergencyContact;
      if (dto.allergies !== undefined) dataToUpdate.allergies = dto.allergies;
      if (dto.chronicConditions !== undefined) dataToUpdate.chronicConditions = dto.chronicConditions;

      const updated = await tx.patient.updateMany({
        where: { id: patientId, version: dto.expectedVersion },
        data: { ...dataToUpdate, version: { increment: 1 } },
      });

      if (updated.count === 0) {
        const latest = await tx.patient.findUnique({ where: { id: patientId } });
        throw new ConflictException({
          errorCode: 'OPTIMISTIC_LOCK_CONFLICT',
          message:
            'This patient record was updated by another user while you were editing. Review the latest data before saving.',
          currentVersion: latest?.version,
          latestRecord: latest,
        });
      }

      const fresh = await tx.patient.findUniqueOrThrow({ where: { id: patientId } });

      await this.auditService.record(tx, {
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        branchId: actor.branchId || existing.registeredBranchId,
        entityType: 'Patient',
        entityId: patientId,
        action: 'PATIENT_PROFILE_UPDATED',
        reason: dto.reason || 'Demographics/clinical details updated',
        beforeJson: {
          version: existing.version,
          fullName: existing.fullName,
          phone: existing.phone,
          allergies: existing.allergies,
          chronicConditions: existing.chronicConditions,
          address: existing.address,
        },
        afterJson: {
          version: fresh.version,
          fullName: fresh.fullName,
          phone: fresh.phone,
          allergies: fresh.allergies,
          chronicConditions: fresh.chronicConditions,
          address: fresh.address,
        },
        correlationId,
      });

      return fresh;
    });
  }
}
