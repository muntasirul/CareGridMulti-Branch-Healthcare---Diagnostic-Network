import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  InvoiceStatus,
  NotificationChannel,
  PaymentTransactionType,
  Prisma,
  UserRole,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/services/audit.service';
import { AuthenticatedUser } from '../../common/middleware/correlation-id.middleware';
import { ApplyDiscountDto, IssueRefundDto, RecordPaymentDto } from './dto/billing.dto';

function makeReceiptNumber(): string {
  const now = new Date();
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate(),
  ).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `RCP-${ymd}-${rand}-${String(Date.now()).slice(-3)}`;
}

function roundMoney(v: number): number {
  return Math.round(v * 100) / 100;
}

@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listInvoices(
    actor: AuthenticatedUser,
    filters: { branchId?: string; status?: InvoiceStatus; q?: string },
  ) {
    const where: Prisma.InvoiceWhereInput = {};

    if (actor.role === UserRole.PATIENT) {
      if (!actor.patientId) return [];
      where.patientId = actor.patientId;
    } else if (actor.role === UserRole.RECEPTIONIST && !filters.branchId && actor.branchId) {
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
        { invoiceNumber: { contains: q, mode: 'insensitive' } },
        { patient: { fullName: { contains: q, mode: 'insensitive' } } },
        { patient: { mrn: { contains: q, mode: 'insensitive' } } },
      ];
    }

    return this.prisma.invoice.findMany({
      where,
      include: {
        patient: { select: { id: true, mrn: true, fullName: true, phone: true } },
        branch: { select: { id: true, code: true, name: true } },
        lineItems: true,
        transactions: {
          include: { recordedBy: { select: { fullName: true, role: true } } },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async getInvoice(id: string, actor: AuthenticatedUser) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id },
      include: {
        patient: true,
        branch: true,
        lineItems: true,
        transactions: {
          include: { recordedBy: { select: { fullName: true, role: true } } },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!invoice) throw new NotFoundException('Invoice not found.');
    if (actor.role === UserRole.PATIENT && invoice.patientId !== actor.patientId) {
      throw new ForbiddenException({
        errorCode: 'PATIENT_PRIVACY_VIOLATION',
        message: 'Patients may only view their own invoices.',
      });
    }
    return invoice;
  }

  /**
   * Row-locked ACID payment ledger posting (`SELECT ... FOR UPDATE`).
   * Guarantees partial/full payments cannot race into negative balances or double-post.
   */
  async recordPayment(
    invoiceId: string,
    dto: RecordPaymentDto,
    actor: AuthenticatedUser,
    idempotencyKey?: string,
    correlationId?: string,
  ) {
    const paymentAmount = roundMoney(dto.amount);

    return this.prisma.$transaction(async (tx) => {
      // Lock the invoice row exclusively for this transaction
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM invoices WHERE id = ${invoiceId} FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundException('Invoice not found.');
      }

      if (idempotencyKey) {
        const existingTx = await tx.paymentTransaction.findUnique({
          where: { idempotencyKey },
        });
        if (existingTx) {
          const inv = await tx.invoice.findUniqueOrThrow({
            where: { id: invoiceId },
            include: { lineItems: true, transactions: { orderBy: { createdAt: 'desc' } } },
          });
          return { invoice: inv, transaction: existingTx, idempotentReplay: true };
        }
      }

      const invoice = await tx.invoice.findUniqueOrThrow({
        where: { id: invoiceId },
        include: { patient: true, branch: true },
      });

      if (invoice.status === InvoiceStatus.VOID) {
        throw new BadRequestException('Cannot record a payment against a VOID invoice.');
      }

      const currentBalance = roundMoney(Number(invoice.balanceDue));
      if (currentBalance <= 0) {
        throw new BadRequestException({
          errorCode: 'INVOICE_ALREADY_SETTLED',
          message: 'This invoice has no remaining balance due.',
        });
      }

      if (paymentAmount > currentBalance) {
        throw new BadRequestException({
          errorCode: 'OVERPAYMENT_REJECTED',
          message: `Payment amount (${paymentAmount}) exceeds remaining balance due (${currentBalance}).`,
        });
      }

      const newPaid = roundMoney(Number(invoice.paidAmount) + paymentAmount);
      const newBalance = roundMoney(Math.max(0, Number(invoice.netTotal) - newPaid));
      const newStatus =
        newBalance === 0 ? InvoiceStatus.PAID : InvoiceStatus.PARTIALLY_PAID;

      const paymentTx = await tx.paymentTransaction.create({
        data: {
          receiptNumber: makeReceiptNumber(),
          invoiceId: invoice.id,
          branchId: invoice.branchId,
          type: PaymentTransactionType.PAYMENT,
          method: dto.method,
          amount: paymentAmount,
          externalRef: dto.externalRef?.trim() || null,
          reason: dto.reason?.trim() || null,
          idempotencyKey: idempotencyKey || null,
          recordedById: actor.id,
        },
      });

      const updatedInvoice = await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          paidAmount: newPaid,
          balanceDue: newBalance,
          status: newStatus,
          version: { increment: 1 },
        },
        include: {
          patient: { select: { id: true, mrn: true, fullName: true } },
          branch: { select: { id: true, code: true, name: true } },
          lineItems: true,
          transactions: {
            include: { recordedBy: { select: { fullName: true, role: true } } },
            orderBy: { createdAt: 'desc' },
          },
        },
      });

      await tx.notificationOutbox.create({
        data: {
          recipientUserId: invoice.patient.userId,
          patientId: invoice.patientId,
          branchId: invoice.branchId,
          channel: NotificationChannel.IN_APP,
          eventType: 'PAYMENT_RECEIVED',
          title: `Payment Receipt — ${paymentTx.receiptNumber}`,
          body: `Received BDT ${paymentAmount.toLocaleString()} via ${dto.method} for ${invoice.invoiceNumber}. Remaining balance: BDT ${newBalance.toLocaleString()}.`,
          payload: { invoiceId: invoice.id, receiptNumber: paymentTx.receiptNumber },
        },
      });

      await this.auditService.record(tx, {
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        branchId: invoice.branchId,
        entityType: 'Invoice',
        entityId: invoice.id,
        action: 'PAYMENT_RECORDED',
        reason: dto.reason || `Payment via ${dto.method}`,
        beforeJson: {
          paidAmount: Number(invoice.paidAmount),
          balanceDue: currentBalance,
          status: invoice.status,
        },
        afterJson: {
          paidAmount: newPaid,
          balanceDue: newBalance,
          status: newStatus,
          receiptNumber: paymentTx.receiptNumber,
          paymentAmount,
        },
        correlationId,
      });

      return { invoice: updatedInvoice, transaction: paymentTx };
    });
  }

  /**
   * Role-capped Discount Application with OCC & Mandatory Audit Reason.
   * Receptionists are capped at 15% of subtotal; Super Admins may approve up to 100%.
   */
  async applyDiscount(
    invoiceId: string,
    dto: ApplyDiscountDto,
    actor: AuthenticatedUser,
    correlationId?: string,
  ) {
    const discount = roundMoney(dto.discountAmount);

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.invoice.findUnique({ where: { id: invoiceId } });
      if (!existing) throw new NotFoundException('Invoice not found.');

      const subtotal = roundMoney(Number(existing.subtotal));
      if (discount > subtotal) {
        throw new BadRequestException('Discount cannot exceed invoice subtotal.');
      }
      if (actor.role === UserRole.RECEPTIONIST && discount > roundMoney(subtotal * 0.15)) {
        throw new ForbiddenException({
          errorCode: 'DISCOUNT_APPROVAL_LIMIT_EXCEEDED',
          message:
            'Front-desk staff may apply discounts up to 15%. Higher discounts require Super Admin approval.',
        });
      }

      const newNetTotal = roundMoney(subtotal - discount);
      const alreadyPaid = roundMoney(Number(existing.paidAmount));
      if (newNetTotal < alreadyPaid) {
        throw new BadRequestException(
          `Discounted total (${newNetTotal}) cannot be less than amount already paid (${alreadyPaid}). Issue a refund instead.`,
        );
      }

      const newBalance = roundMoney(newNetTotal - alreadyPaid);
      const newStatus =
        newBalance === 0
          ? InvoiceStatus.PAID
          : alreadyPaid > 0
            ? InvoiceStatus.PARTIALLY_PAID
            : InvoiceStatus.UNPAID;

      const updated = await tx.invoice.updateMany({
        where: { id: invoiceId, version: dto.expectedVersion },
        data: {
          discountAmount: discount,
          discountReason: dto.reason.trim(),
          discountApprovedById: actor.id,
          netTotal: newNetTotal,
          balanceDue: newBalance,
          status: newStatus,
          version: { increment: 1 },
        },
      });

      if (updated.count === 0) {
        const latest = await tx.invoice.findUnique({ where: { id: invoiceId } });
        throw new ConflictException({
          errorCode: 'OPTIMISTIC_LOCK_CONFLICT',
          message: 'Invoice was modified concurrently. Please refresh before applying discount.',
          currentVersion: latest?.version,
          latestRecord: latest,
        });
      }

      const fresh = await tx.invoice.findUniqueOrThrow({
        where: { id: invoiceId },
        include: { lineItems: true, transactions: { orderBy: { createdAt: 'desc' } } },
      });

      await this.auditService.record(tx, {
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        branchId: existing.branchId,
        entityType: 'Invoice',
        entityId: invoiceId,
        action: 'DISCOUNT_APPLIED',
        reason: dto.reason.trim(),
        beforeJson: {
          discountAmount: Number(existing.discountAmount),
          netTotal: Number(existing.netTotal),
          balanceDue: Number(existing.balanceDue),
        },
        afterJson: {
          discountAmount: discount,
          netTotal: newNetTotal,
          balanceDue: newBalance,
        },
        correlationId,
      });

      return fresh;
    });
  }

  /**
   * Row-locked ACID Refund Ledger Posting (`SELECT ... FOR UPDATE`).
   * Strictly verifies refundable net-paid amount and logs mandatory reason.
   */
  async issueRefund(
    invoiceId: string,
    dto: IssueRefundDto,
    actor: AuthenticatedUser,
    idempotencyKey?: string,
    correlationId?: string,
  ) {
    const refundAmount = roundMoney(dto.amount);

    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM invoices WHERE id = ${invoiceId} FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundException('Invoice not found.');
      }

      if (idempotencyKey) {
        const existingTx = await tx.paymentTransaction.findUnique({
          where: { idempotencyKey },
        });
        if (existingTx) {
          const inv = await tx.invoice.findUniqueOrThrow({
            where: { id: invoiceId },
            include: { lineItems: true, transactions: { orderBy: { createdAt: 'desc' } } },
          });
          return { invoice: inv, transaction: existingTx, idempotentReplay: true };
        }
      }

      const invoice = await tx.invoice.findUniqueOrThrow({
        where: { id: invoiceId },
        include: { patient: true },
      });

      const paid = roundMoney(Number(invoice.paidAmount));
      const alreadyRefunded = roundMoney(Number(invoice.refundedAmount));
      const refundable = roundMoney(paid - alreadyRefunded);

      if (refundable <= 0) {
        throw new BadRequestException({
          errorCode: 'NOTHING_TO_REFUND',
          message: 'No refundable paid amount remains on this invoice.',
        });
      }

      if (refundAmount > refundable) {
        throw new BadRequestException({
          errorCode: 'REFUND_EXCEEDS_NET_PAID',
          message: `Refund amount (${refundAmount}) exceeds refundable net-paid amount (${refundable}).`,
        });
      }

      const newRefunded = roundMoney(alreadyRefunded + refundAmount);
      const newStatus =
        newRefunded >= paid
          ? InvoiceStatus.REFUNDED
          : InvoiceStatus.PARTIALLY_REFUNDED;

      const refundTx = await tx.paymentTransaction.create({
        data: {
          receiptNumber: makeReceiptNumber(),
          invoiceId: invoice.id,
          branchId: invoice.branchId,
          type: PaymentTransactionType.REFUND,
          method: dto.method,
          amount: refundAmount,
          externalRef: dto.externalRef?.trim() || null,
          reason: dto.reason.trim(),
          idempotencyKey: idempotencyKey || null,
          recordedById: actor.id,
        },
      });

      const updatedInvoice = await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          refundedAmount: newRefunded,
          status: newStatus,
          version: { increment: 1 },
        },
        include: {
          patient: { select: { id: true, mrn: true, fullName: true } },
          branch: { select: { id: true, code: true, name: true } },
          lineItems: true,
          transactions: {
            include: { recordedBy: { select: { fullName: true, role: true } } },
            orderBy: { createdAt: 'desc' },
          },
        },
      });

      await tx.notificationOutbox.create({
        data: {
          recipientUserId: invoice.patient.userId,
          patientId: invoice.patientId,
          branchId: invoice.branchId,
          channel: NotificationChannel.IN_APP,
          eventType: 'REFUND_ISSUED',
          title: `Refund Processed — ${refundTx.receiptNumber}`,
          body: `A refund of BDT ${refundAmount.toLocaleString()} (${dto.method}) has been processed for ${invoice.invoiceNumber}. Reason: ${dto.reason.trim()}.`,
          payload: { invoiceId: invoice.id, receiptNumber: refundTx.receiptNumber },
        },
      });

      await this.auditService.record(tx, {
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        branchId: invoice.branchId,
        entityType: 'Invoice',
        entityId: invoice.id,
        action: 'REFUND_ISSUED',
        reason: dto.reason.trim(),
        beforeJson: {
          refundedAmount: alreadyRefunded,
          status: invoice.status,
        },
        afterJson: {
          refundedAmount: newRefunded,
          status: newStatus,
          receiptNumber: refundTx.receiptNumber,
          refundAmount,
        },
        correlationId,
      });

      return { invoice: updatedInvoice, transaction: refundTx };
    });
  }
}
