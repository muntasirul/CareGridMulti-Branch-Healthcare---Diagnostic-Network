import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { Roles } from '../../common/decorators/auth.decorators';

@ApiTags('Immutable Audit Trail')
@ApiBearerAuth()
@Controller('audit')
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.PATHOLOGIST, UserRole.DOCTOR)
  @ApiOperation({
    summary:
      'Inspect append-only accountability trail with actor, role, reason, correlation ID, and before/after JSON diffs',
  })
  @ApiQuery({ name: 'entityType', required: false })
  @ApiQuery({ name: 'entityId', required: false })
  @ApiQuery({ name: 'branchId', required: false })
  @ApiQuery({ name: 'action', required: false })
  @ApiQuery({ name: 'q', required: false })
  async listAuditLogs(
    @Query('entityType') entityType?: string,
    @Query('entityId') entityId?: string,
    @Query('branchId') branchId?: string,
    @Query('action') action?: string,
    @Query('q') q?: string,
  ) {
    const where: Prisma.AuditLogWhereInput = {
      ...(entityType ? { entityType } : {}),
      ...(entityId ? { entityId } : {}),
      ...(branchId ? { branchId } : {}),
      ...(action ? { action: { contains: action, mode: 'insensitive' } } : {}),
      ...(q?.trim()
        ? {
            OR: [
              { actorName: { contains: q.trim(), mode: 'insensitive' } },
              { action: { contains: q.trim(), mode: 'insensitive' } },
              { entityType: { contains: q.trim(), mode: 'insensitive' } },
              { reason: { contains: q.trim(), mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    return this.prisma.auditLog.findMany({
      where,
      include: {
        branch: { select: { code: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
}
