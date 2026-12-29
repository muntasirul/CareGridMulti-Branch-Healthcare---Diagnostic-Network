import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DiagnosticStatus,
  InvoiceStatus,
  LineItemType,
  NotificationChannel,
  OrderPriority,
  Prisma,
  ResultFlag,
  UserRole,
} from '@prisma/client';
import {
  canTransitionDiagnosticStatus,
  DiagnosticStatus as SharedDiagnosticStatus,
} from '@caregrid/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/services/audit.service';
import { QueueGateway } from '../queue/queue.gateway';
import { PdfReportService } from './pdf-report.service';
import { AuthenticatedUser } from '../../common/middleware/correlation-id.middleware';
import {
  CreateDiagnosticOrderDto,
  SaveDiagnosticResultsDto,
  TransitionDiagnosticOrderDto,
} from './dto/diagnostic.dto';

interface AnalyteTemplate {
  key: string;
  label: string;
  unit: string;
  minRef: number;
  maxRef: number;
  referenceText: string;
}

function makeOrderCode(prefix: string): string {
  const now = new Date();
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate(),
  ).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${ymd}-${rand}-${String(Date.now()).slice(-3)}`;
}

function evaluateResultFlag(
  numericValue: number | null,
  minRef: number | null,
  maxRef: number | null,
): ResultFlag {
  if (numericValue === null || Number.isNaN(numericValue)) return ResultFlag.NORMAL;
  if (maxRef !== null && numericValue > maxRef) {
    return numericValue > maxRef * 1.5 && maxRef > 0 ? ResultFlag.CRITICAL : ResultFlag.HIGH;
  }
  if (minRef !== null && numericValue < minRef) {
    return minRef > 0 && numericValue < minRef * 0.6 ? ResultFlag.CRITICAL : ResultFlag.LOW;
  }
  return ResultFlag.NORMAL;
}

@Injectable()
export class DiagnosticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly queueGateway: QueueGateway,
    private readonly pdfReportService: PdfReportService,
  ) {}

  async listCatalog() {
    return this.prisma.diagnosticTestCatalog.findMany({
      where: { isActive: true },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    });
  }

  async listOrders(
    actor: AuthenticatedUser,
    filters: { branchId?: string; status?: DiagnosticStatus; q?: string },
  ) {
    const where: Prisma.DiagnosticOrderWhereInput = {};

    if (actor.role === UserRole.PATIENT) {
      if (!actor.patientId) return [];
      where.patientId = actor.patientId;
    } else if (
      (actor.role === UserRole.LAB_TECH || actor.role === UserRole.RECEPTIONIST) &&
      !filters.branchId &&
      actor.branchId
    ) {
      where.branchId = actor.branchId;
    }

    if (filters.branchId && actor.role !== UserRole.PATIENT) {
      where.branchId = filters.branchId;
    }
    if (filters.status) {
      where.status = filters.status;
    }
    if (filters.q?.trim()) {
      const q = filters.q.trim();
      where.OR = [
        { orderCode: { contains: q, mode: 'insensitive' } },
        { accessionNumber: { contains: q, mode: 'insensitive' } },
        { patient: { fullName: { contains: q, mode: 'insensitive' } } },
        { patient: { mrn: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const orders = await this.prisma.diagnosticOrder.findMany({
      where,
      include: {
        patient: { select: { id: true, mrn: true, fullName: true, phone: true, gender: true, dateOfBirth: true, bloodGroup: true } },
        branch: { select: { id: true, code: true, name: true } },
        orderedBy: { select: { id: true, fullName: true, role: true } },
        reviewedBy: { select: { id: true, fullName: true } },
        lastModifiedBy: { select: { id: true, fullName: true, role: true } },
        items: {
          include: {
            test: true,
            results: { orderBy: { analyteLabel: 'asc' } },
          },
        },
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    });

    const nowMs = Date.now();
    const withSla = orders.map((order) => {
      const active = ![
        DiagnosticStatus.APPROVED_PUBLISHED,
        DiagnosticStatus.CANCELLED,
      ].includes(order.status as any);
      const refTime = (order.sampleCollectedAt || order.createdAt).getTime();
      const elapsedHours = Math.round(((nowMs - refTime) / 3600000) * 10) / 10;
      const minSla =
        order.items.length > 0
          ? Math.min(...order.items.map((it) => it.test.turnaroundHours || 6))
          : 6;
      const slaHours = order.priority === OrderPriority.URGENT ? Math.min(2, minSla) : minSla;
      return {
        ...order,
        elapsedHours,
        slaHours,
        isSlaOverdue: active && elapsedHours > slaHours,
      };
    });

    // Strict patient safety gate: never leak unverified/draft lab values to patients
    if (actor.role === UserRole.PATIENT) {
      return withSla.map((order) => {
        if (order.status !== DiagnosticStatus.APPROVED_PUBLISHED) {
          return {
            ...order,
            items: order.items.map((it) => ({
              ...it,
              technicianNotes: null,
              results: [],
            })),
          };
        }
        return order;
      });
    }

    return withSla;
  }

  async getOrderById(id: string, actor: AuthenticatedUser) {
    const order = await this.prisma.diagnosticOrder.findUnique({
      where: { id },
      include: {
        patient: true,
        branch: true,
        orderedBy: { select: { id: true, fullName: true, role: true } },
        sampleCollectedBy: { select: { id: true, fullName: true } },
        resultEnteredBy: { select: { id: true, fullName: true } },
        reviewedBy: { select: { id: true, fullName: true } },
        lastModifiedBy: { select: { id: true, fullName: true, role: true } },
        items: {
          include: {
            test: true,
            results: { orderBy: { analyteLabel: 'asc' } },
          },
        },
      },
    });

    if (!order) {
      throw new NotFoundException('Diagnostic order not found.');
    }

    if (actor.role === UserRole.PATIENT) {
      if (order.patientId !== actor.patientId) {
        throw new ForbiddenException({
          errorCode: 'PATIENT_PRIVACY_VIOLATION',
          message: 'You are not authorized to view another patient’s diagnostic report.',
        });
      }
      if (order.status !== DiagnosticStatus.APPROVED_PUBLISHED) {
        throw new ForbiddenException({
          errorCode: 'REPORT_NOT_YET_APPROVED',
          message:
            'This diagnostic report is still being processed or reviewed by a pathologist and is not yet released.',
        });
      }
    }

    return order;
  }

  async createOrder(
    dto: CreateDiagnosticOrderDto,
    actor: AuthenticatedUser,
    correlationId?: string,
  ) {
    const branchId = dto.branchId || actor.branchId;
    if (!branchId) {
      throw new BadRequestException('branchId is required when creating a diagnostic order.');
    }

    const order = await this.prisma.$transaction(async (tx) => {
      const [patient, branch, tests] = await Promise.all([
        tx.patient.findUnique({ where: { id: dto.patientId } }),
        tx.branch.findUnique({ where: { id: branchId } }),
        tx.diagnosticTestCatalog.findMany({
          where: { id: { in: dto.testIds }, isActive: true },
        }),
      ]);

      if (!patient) throw new NotFoundException('Patient not found.');
      if (!branch) throw new NotFoundException('Branch not found.');
      if (tests.length !== dto.testIds.length) {
        throw new BadRequestException('One or more selected diagnostic tests are invalid.');
      }

      const createdOrder = await tx.diagnosticOrder.create({
        data: {
          orderCode: makeOrderCode('LAB'),
          patientId: patient.id,
          branchId: branch.id,
          appointmentId: dto.appointmentId || null,
          orderedById: actor.id,
          lastModifiedById: actor.id,
          status: DiagnosticStatus.ORDERED,
          priority: dto.priority || OrderPriority.ROUTINE,
          clinicalNotes: dto.clinicalNotes?.trim() || null,
          items: {
            create: tests.map((t) => ({
              testId: t.id,
              priceSnapshot: t.price,
              status: DiagnosticStatus.ORDERED,
            })),
          },
        },
        include: {
          patient: { select: { id: true, mrn: true, fullName: true } },
          branch: { select: { id: true, code: true, name: true } },
          items: { include: { test: true, results: true } },
        },
      });

      // Generate diagnostic invoice atomically so lab fees are tracked in Finance
      const subtotal = tests.reduce((sum, t) => sum + Number(t.price), 0);
      const invoice = await tx.invoice.create({
        data: {
          invoiceNumber: makeOrderCode('INV'),
          patientId: patient.id,
          branchId: branch.id,
          appointmentId: dto.appointmentId || null,
          diagnosticOrderId: createdOrder.id,
          subtotal,
          discountAmount: 0,
          netTotal: subtotal,
          paidAmount: 0,
          refundedAmount: 0,
          balanceDue: subtotal,
          status: InvoiceStatus.UNPAID,
          createdById: actor.id,
          lineItems: {
            create: tests.map((t) => ({
              itemType: LineItemType.DIAGNOSTIC,
              description: `${t.name} (${t.code})`,
              referenceId: t.id,
              quantity: 1,
              unitPrice: Number(t.price),
              lineTotal: Number(t.price),
            })),
          },
        },
      });

      await this.auditService.record(tx, {
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        branchId: branch.id,
        entityType: 'DiagnosticOrder',
        entityId: createdOrder.id,
        action: 'DIAGNOSTIC_ORDER_CREATED',
        afterJson: {
          orderCode: createdOrder.orderCode,
          patientMrn: patient.mrn,
          tests: tests.map((t) => t.code),
          invoiceNumber: invoice.invoiceNumber,
          subtotal,
        },
        correlationId,
      });

      return { ...createdOrder, invoice };
    });

    this.queueGateway.emitDiagnosticUpdate({
      branchId: order.branchId,
      patientId: order.patientId,
      orderId: order.id,
      status: order.status,
    });

    return order;
  }

  /**
   * Optimistic Concurrency Control (OCC) guarded lab result entry:
   * Prevents two lab staff from silently overwriting each other's test values.
   */
  async saveResults(
    orderId: string,
    dto: SaveDiagnosticResultsDto,
    actor: AuthenticatedUser,
    correlationId?: string,
  ) {
    const updatedOrder = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.diagnosticOrder.findUnique({
        where: { id: orderId },
        include: {
          lastModifiedBy: { select: { id: true, fullName: true, role: true } },
          items: { include: { test: true, results: true } },
        },
      });

      if (!existing) throw new NotFoundException('Diagnostic order not found.');

      if (
        ![
          DiagnosticStatus.IN_TESTING,
          DiagnosticStatus.RESULT_ENTERED,
          DiagnosticStatus.REJECTED_RETEST,
        ].includes(existing.status as any)
      ) {
        throw new BadRequestException(
          `Results can only be entered when order is IN_TESTING, RESULT_ENTERED, or REJECTED_RETEST (current: ${existing.status}).`,
        );
      }

      const beforeSnapshot = {
        version: existing.version,
        status: existing.status,
        results: existing.items.map((i) => ({
          testCode: i.test.code,
          values: i.results.map((r) => ({ key: r.analyteKey, val: r.valueText, flag: r.flag })),
        })),
      };

      // Atomic conditional version check (Optimistic Locking)
      const now = new Date();
      const lockCheck = await tx.diagnosticOrder.updateMany({
        where: { id: orderId, version: dto.expectedVersion },
        data: {
          status: DiagnosticStatus.RESULT_ENTERED,
          resultEnteredAt: now,
          resultEnteredById: actor.id,
          lastModifiedById: actor.id,
          rejectionReason: null,
          version: { increment: 1 },
        },
      });

      if (lockCheck.count === 0) {
        const latest = await tx.diagnosticOrder.findUnique({
          where: { id: orderId },
          include: {
            lastModifiedBy: { select: { id: true, fullName: true, role: true } },
            items: { include: { test: true, results: true } },
          },
        });
        throw new ConflictException({
          errorCode: 'OPTIMISTIC_LOCK_CONFLICT',
          message: `This diagnostic order was modified concurrently by ${
            latest?.lastModifiedBy?.fullName || 'another staff member'
          }. Review the latest saved values before re-submitting.`,
          currentVersion: latest?.version,
          lastModifiedBy: latest?.lastModifiedBy,
          latestRecord: latest,
        });
      }

      // Persist structured values with automatic clinical abnormal flagging
      for (const itemInput of dto.items) {
        const orderItem = existing.items.find((i) => i.id === itemInput.orderItemId);
        if (!orderItem) {
          throw new BadRequestException(`Order item ${itemInput.orderItemId} does not belong to this order.`);
        }
        const templates = (orderItem.test.analyteTemplates as unknown as AnalyteTemplate[]) || [];

        await tx.diagnosticOrderItem.update({
          where: { id: orderItem.id },
          data: {
            status: DiagnosticStatus.RESULT_ENTERED,
            ...(itemInput.technicianNotes !== undefined
              ? { technicianNotes: itemInput.technicianNotes }
              : {}),
            version: { increment: 1 },
          },
        });

        for (const val of itemInput.values) {
          const tpl = templates.find((t) => t.key === val.analyteKey);
          if (!tpl) {
            throw new BadRequestException(
              `Unknown analyte "${val.analyteKey}" for test ${orderItem.test.code}.`,
            );
          }
          const trimmed = val.valueText.trim();
          const parsedNum = trimmed !== '' && !Number.isNaN(Number(trimmed)) ? Number(trimmed) : null;
          const flag = evaluateResultFlag(parsedNum, tpl.minRef ?? null, tpl.maxRef ?? null);

          await tx.diagnosticResultValue.upsert({
            where: {
              orderItemId_analyteKey: {
                orderItemId: orderItem.id,
                analyteKey: tpl.key,
              },
            },
            create: {
              orderItemId: orderItem.id,
              analyteKey: tpl.key,
              analyteLabel: tpl.label,
              valueText: trimmed,
              numericValue: parsedNum,
              unit: tpl.unit,
              referenceRange: tpl.referenceText,
              minRef: tpl.minRef ?? null,
              maxRef: tpl.maxRef ?? null,
              flag,
            },
            update: {
              valueText: trimmed,
              numericValue: parsedNum,
              flag,
            },
          });
        }
      }

      const fresh = await tx.diagnosticOrder.findUniqueOrThrow({
        where: { id: orderId },
        include: {
          patient: { select: { id: true, mrn: true, fullName: true } },
          branch: { select: { id: true, code: true, name: true } },
          lastModifiedBy: { select: { id: true, fullName: true, role: true } },
          items: { include: { test: true, results: { orderBy: { analyteLabel: 'asc' } } } },
        },
      });

      await this.auditService.record(tx, {
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        branchId: existing.branchId,
        entityType: 'DiagnosticOrder',
        entityId: orderId,
        action: 'DIAGNOSTIC_RESULTS_SAVED',
        reason: dto.reason || 'Laboratory test values recorded',
        beforeJson: beforeSnapshot,
        afterJson: {
          version: fresh.version,
          status: fresh.status,
          results: fresh.items.map((i) => ({
            testCode: i.test.code,
            values: i.results.map((r) => ({ key: r.analyteKey, val: r.valueText, flag: r.flag })),
          })),
        },
        correlationId,
      });

      return fresh;
    });

    this.queueGateway.emitDiagnosticUpdate({
      branchId: updatedOrder.branchId,
      patientId: updatedOrder.patientId,
      orderId: updatedOrder.id,
      status: updatedOrder.status,
    });

    return updatedOrder;
  }

  /**
   * State Machine + Separation of Duties + OCC transition handler.
   */
  async transitionOrder(
    orderId: string,
    dto: TransitionDiagnosticOrderDto,
    actor: AuthenticatedUser,
    correlationId?: string,
  ) {
    // Enforce Separation of Duties BEFORE hitting DB writes
    if (
      dto.targetStatus === DiagnosticStatus.APPROVED_PUBLISHED ||
      dto.targetStatus === DiagnosticStatus.REJECTED_RETEST
    ) {
      if (actor.role !== UserRole.PATHOLOGIST && actor.role !== UserRole.SUPER_ADMIN) {
        throw new ForbiddenException({
          errorCode: 'SEPARATION_OF_DUTIES_VIOLATION',
          message:
            'Only an authorized Pathologist (or Clinical Director) can approve, publish, or reject diagnostic reports.',
        });
      }
    }

    if (
      dto.targetStatus === DiagnosticStatus.REJECTED_RETEST &&
      (!dto.reason || dto.reason.trim().length < 5)
    ) {
      throw new BadRequestException(
        'A clinical rejection reason (minimum 5 characters) is mandatory when rejecting a report for re-testing.',
      );
    }

    const updatedOrder = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.diagnosticOrder.findUnique({
        where: { id: orderId },
        include: {
          patient: true,
          branch: true,
          lastModifiedBy: { select: { id: true, fullName: true, role: true } },
          items: { include: { test: true, results: true } },
        },
      });
      if (!existing) throw new NotFoundException('Diagnostic order not found.');

      const allowed = canTransitionDiagnosticStatus(
        existing.status as unknown as SharedDiagnosticStatus,
        dto.targetStatus as unknown as SharedDiagnosticStatus,
      );
      if (!allowed) {
        throw new BadRequestException({
          errorCode: 'INVALID_DIAGNOSTIC_STATE_TRANSITION',
          message: `Cannot transition diagnostic order from ${existing.status} to ${dto.targetStatus}.`,
        });
      }

      if (dto.targetStatus === DiagnosticStatus.UNDER_REVIEW) {
        const hasResults = existing.items.every((i) => i.results.length > 0);
        if (!hasResults) {
          throw new BadRequestException(
            'All tests in this order must have entered result values before submitting for Pathologist review.',
          );
        }
      }

      const now = new Date();
      const updateFields: Prisma.DiagnosticOrderUncheckedUpdateManyInput = {
        status: dto.targetStatus,
        lastModifiedById: actor.id,
        version: { increment: 1 },
      };

      if (dto.targetStatus === DiagnosticStatus.SAMPLE_COLLECTED) {
        updateFields.sampleCollectedAt = now;
        updateFields.sampleCollectedById = actor.id;
        updateFields.accessionNumber =
          existing.accessionNumber ||
          `ACC-${existing.branch.code.split('-')[0]}-${now.getFullYear()}-${String(
            Math.floor(10000 + Math.random() * 89999),
          )}`;
      } else if (dto.targetStatus === DiagnosticStatus.IN_TESTING) {
        updateFields.testingStartedAt = existing.testingStartedAt || now;
      } else if (dto.targetStatus === DiagnosticStatus.UNDER_REVIEW) {
        updateFields.submittedForReviewAt = now;
      } else if (dto.targetStatus === DiagnosticStatus.APPROVED_PUBLISHED) {
        updateFields.reviewedAt = now;
        updateFields.reviewedById = actor.id;
        updateFields.publishedAt = now;
        updateFields.rejectionReason = null;
      } else if (dto.targetStatus === DiagnosticStatus.REJECTED_RETEST) {
        updateFields.reviewedAt = now;
        updateFields.reviewedById = actor.id;
        updateFields.rejectionReason = dto.reason!.trim();
      }

      const lockCheck = await tx.diagnosticOrder.updateMany({
        where: { id: orderId, version: dto.expectedVersion },
        data: updateFields,
      });

      if (lockCheck.count === 0) {
        const latest = await tx.diagnosticOrder.findUnique({
          where: { id: orderId },
          include: {
            lastModifiedBy: { select: { id: true, fullName: true, role: true } },
            items: { include: { test: true, results: true } },
          },
        });
        throw new ConflictException({
          errorCode: 'OPTIMISTIC_LOCK_CONFLICT',
          message: `This diagnostic order was concurrently modified by ${
            latest?.lastModifiedBy?.fullName || 'another user'
          }. Refresh and review before changing status.`,
          currentVersion: latest?.version,
          lastModifiedBy: latest?.lastModifiedBy,
          latestRecord: latest,
        });
      }

      await tx.diagnosticOrderItem.updateMany({
        where: { orderId },
        data: { status: dto.targetStatus },
      });

      // Notify patient automatically via transactional outbox when approved & published
      if (dto.targetStatus === DiagnosticStatus.APPROVED_PUBLISHED) {
        const testNames = existing.items.map((i) => i.test.code).join(', ');
        const msg = `Your verified diagnostic report (${existing.orderCode}: ${testNames}) from ${existing.branch.name} has been approved by ${actor.fullName} and is ready to view or download as PDF.`;

        await tx.notificationOutbox.createMany({
          data: [
            {
              recipientUserId: existing.patient.userId,
              patientId: existing.patientId,
              branchId: existing.branchId,
              channel: NotificationChannel.IN_APP,
              eventType: 'REPORT_PUBLISHED',
              title: `Verified Report Ready — ${existing.orderCode}`,
              body: msg,
              payload: { orderId: existing.id, orderCode: existing.orderCode },
            },
            {
              recipientUserId: existing.patient.userId,
              patientId: existing.patientId,
              branchId: existing.branchId,
              channel: NotificationChannel.SMS,
              eventType: 'REPORT_PUBLISHED',
              title: `SMS Report Ready — ${existing.orderCode}`,
              body: msg,
              payload: { phone: existing.patient.phone, orderId: existing.id },
            },
          ],
        });
      }

      const fresh = await tx.diagnosticOrder.findUniqueOrThrow({
        where: { id: orderId },
        include: {
          patient: { select: { id: true, mrn: true, fullName: true } },
          branch: { select: { id: true, code: true, name: true } },
          reviewedBy: { select: { id: true, fullName: true } },
          lastModifiedBy: { select: { id: true, fullName: true, role: true } },
          items: { include: { test: true, results: { orderBy: { analyteLabel: 'asc' } } } },
        },
      });

      await this.auditService.record(tx, {
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        branchId: existing.branchId,
        entityType: 'DiagnosticOrder',
        entityId: orderId,
        action: `DIAGNOSTIC_${dto.targetStatus}`,
        reason: dto.reason || `Transitioned to ${dto.targetStatus}`,
        beforeJson: {
          status: existing.status,
          version: existing.version,
          accessionNumber: existing.accessionNumber,
        },
        afterJson: {
          status: fresh.status,
          version: fresh.version,
          accessionNumber: fresh.accessionNumber,
          rejectionReason: fresh.rejectionReason,
        },
        correlationId,
      });

      return fresh;
    });

    this.queueGateway.emitDiagnosticUpdate({
      branchId: updatedOrder.branchId,
      patientId: updatedOrder.patientId,
      orderId: updatedOrder.id,
      status: updatedOrder.status,
    });

    return updatedOrder;
  }

  async generateVerifiedPdf(orderId: string, actor: AuthenticatedUser) {
    const order = await this.getOrderById(orderId, actor);
    if (order.status !== DiagnosticStatus.APPROVED_PUBLISHED) {
      throw new ForbiddenException({
        errorCode: 'REPORT_NOT_YET_APPROVED',
        message: 'PDF reports can only be generated after Pathologist approval and publication.',
      });
    }
    const buffer = await this.pdfReportService.generateDiagnosticReportPdf(order);
    return { buffer, filename: `CareGrid-Report-${order.orderCode}.pdf` };
  }
}
