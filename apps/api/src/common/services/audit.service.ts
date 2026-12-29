import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface AuditRecordInput {
  actorId?: string | null;
  actorName: string;
  actorRole: string;
  branchId?: string | null;
  entityType: string;
  entityId: string;
  action: string;
  reason?: string | null;
  beforeJson?: unknown;
  afterJson?: unknown;
  ipAddress?: string | null;
  correlationId?: string | null;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(
    client: Prisma.TransactionClient | PrismaService,
    input: AuditRecordInput,
  ) {
    return client.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        actorName: input.actorName,
        actorRole: input.actorRole,
        branchId: input.branchId ?? null,
        entityType: input.entityType,
        entityId: input.entityId,
        action: input.action,
        reason: input.reason ?? null,
        beforeJson:
          input.beforeJson !== undefined
            ? (JSON.parse(JSON.stringify(input.beforeJson)) as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        afterJson:
          input.afterJson !== undefined
            ? (JSON.parse(JSON.stringify(input.afterJson)) as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        ipAddress: input.ipAddress ?? null,
        correlationId: input.correlationId ?? null,
      },
    });
  }
}
