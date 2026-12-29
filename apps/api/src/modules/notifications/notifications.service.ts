import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron, CronExpression, Interval } from '@nestjs/schedule';
import { NotificationChannel, NotificationStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/services/audit.service';
import { QueueGateway } from '../queue/queue.gateway';
import { AuthenticatedUser } from '../../common/middleware/correlation-id.middleware';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private processing = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly queueGateway: QueueGateway,
  ) {}

  /**
   * Transactional Outbox Dispatcher:
   * Polls pending notifications using PostgreSQL `FOR UPDATE SKIP LOCKED`
   * so horizontal API replicas never double-send the same message.
   */
  @Interval(3000)
  async processOutboxBatch(): Promise<number> {
    if (process.env.DISABLE_OUTBOX_WORKER === 'true' || this.processing) {
      return 0;
    }
    this.processing = true;
    let processedCount = 0;

    try {
      const itemsToProcess = await this.prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM notification_outbox
          WHERE status = 'PENDING' AND next_attempt_at <= NOW()
          ORDER BY created_at ASC
          LIMIT 20
          FOR UPDATE SKIP LOCKED
        `;
        if (rows.length === 0) return [];
        return tx.notificationOutbox.findMany({
          where: { id: { in: rows.map((r) => r.id) } },
        });
      });

      for (const item of itemsToProcess) {
        processedCount += 1;
        try {
          if (item.simulateFailure) {
            throw new Error(
              'Simulated External SMS/SMTP Gateway HTTP 503 Unavailable (Outbox Failure Simulation)',
            );
          }

          const updated = await this.prisma.notificationOutbox.update({
            where: { id: item.id },
            data: {
              status: NotificationStatus.SENT,
              attempts: { increment: 1 },
              sentAt: new Date(),
              lastError: null,
            },
          });

          this.queueGateway.emitNotification({
            recipientUserId: updated.recipientUserId,
            patientId: updated.patientId,
            branchId: updated.branchId,
            notification: updated,
          });
        } catch (err: unknown) {
          const nextAttempts = item.attempts + 1;
          const isDeadLetter = nextAttempts >= item.maxAttempts;
          const backoffSeconds = Math.pow(3, nextAttempts) * 2;
          const errMessage = err instanceof Error ? err.message : String(err);

          await this.prisma.notificationOutbox.update({
            where: { id: item.id },
            data: {
              attempts: nextAttempts,
              status: isDeadLetter
                ? NotificationStatus.FAILED
                : NotificationStatus.PENDING,
              nextAttemptAt: new Date(Date.now() + backoffSeconds * 1000),
              lastError: errMessage,
            },
          });
        }
      }
    } catch (err) {
      this.logger.warn(
        `Outbox polling skipped: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      this.processing = false;
    }

    return processedCount;
  }

  /**
   * Automated hourly hygiene job purging expired IdempotencyKey and old revoked RefreshToken rows
   * so security and concurrency tables stay lean at multi-branch scale.
   */
  @Cron(CronExpression.EVERY_HOUR)
  async cleanupExpiredSecurityRecords() {
    if (process.env.DISABLE_OUTBOX_WORKER === 'true') return;
    try {
      const now = new Date();
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 3600000);
      const [idemDel, tokDel] = await Promise.all([
        this.prisma.idempotencyKey.deleteMany({ where: { expiresAt: { lt: now } } }),
        this.prisma.refreshToken.deleteMany({
          where: { OR: [{ expiresAt: { lt: now } }, { revokedAt: { lt: sevenDaysAgo } }] },
        }),
      ]);
      if (idemDel.count > 0 || tokDel.count > 0) {
        this.logger.log(
          `Hygiene cleanup purged ${idemDel.count} expired idempotency keys and ${tokDel.count} stale refresh tokens.`,
        );
      }
    } catch {
      // non-fatal background hygiene
    }
  }

  async getMyNotifications(actor: AuthenticatedUser) {
    // Ensure pending outbox entries flush promptly in serverless environments as well as long-lived processes
    await this.processOutboxBatch();
    if (actor.role === UserRole.PATIENT && actor.patientId) {
      return this.prisma.notificationOutbox.findMany({
        where: {
          OR: [{ recipientUserId: actor.id }, { patientId: actor.patientId }],
          channel: NotificationChannel.IN_APP,
        },
        orderBy: { createdAt: 'desc' },
        take: 40,
      });
    }
    return this.prisma.notificationOutbox.findMany({
      where: actor.branchId ? { branchId: actor.branchId } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 40,
    });
  }

  async listOutbox(filters: { status?: NotificationStatus; branchId?: string }) {
    await this.processOutboxBatch();
    const [items, counts] = await Promise.all([
      this.prisma.notificationOutbox.findMany({
        where: {
          ...(filters.status ? { status: filters.status } : {}),
          ...(filters.branchId ? { branchId: filters.branchId } : {}),
        },
        include: {
          patient: { select: { mrn: true, fullName: true, phone: true } },
          branch: { select: { code: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 80,
      }),
      this.prisma.notificationOutbox.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
    ]);

    const summary = { PENDING: 0, SENT: 0, FAILED: 0 };
    for (const c of counts) {
      summary[c.status] = c._count._all;
    }

    return { summary, items };
  }

  async retryOutboxItem(id: string, actor: AuthenticatedUser, correlationId?: string) {
    const existing = await this.prisma.notificationOutbox.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Outbox item not found.');

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.notificationOutbox.update({
        where: { id },
        data: {
          status: NotificationStatus.PENDING,
          attempts: 0,
          simulateFailure: false,
          nextAttemptAt: new Date(),
          lastError: null,
        },
      });

      await this.auditService.record(tx, {
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        branchId: existing.branchId,
        entityType: 'NotificationOutbox',
        entityId: id,
        action: 'OUTBOX_RETRY_TRIGGERED',
        reason: 'Admin retried failed notification delivery',
        beforeJson: { status: existing.status, attempts: existing.attempts, lastError: existing.lastError },
        afterJson: { status: row.status, attempts: row.attempts },
        correlationId,
      });

      return row;
    });

    await this.processOutboxBatch();
    return this.prisma.notificationOutbox.findUnique({ where: { id: updated.id } });
  }

  async enqueueSimulatedFailure(actor: AuthenticatedUser, branchId?: string) {
    return this.prisma.notificationOutbox.create({
      data: {
        branchId: branchId || actor.branchId || null,
        channel: NotificationChannel.SMS,
        eventType: 'GATEWAY_RESILIENCE_TEST',
        title: 'Simulated Outage Test — SMS Delivery Retry Demo',
        body: 'This message intentionally simulates an external SMS provider outage to demonstrate CareGrid transactional outbox retry and dead-letter recovery.',
        status: NotificationStatus.PENDING,
        maxAttempts: 2,
        simulateFailure: true,
      },
    });
  }
}
