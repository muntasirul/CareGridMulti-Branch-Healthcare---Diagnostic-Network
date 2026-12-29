import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PrismaService, resolveRuntimeDatabaseUrl } from '../../prisma/prisma.service';
import { Public } from '../../common/decorators/auth.decorators';

@ApiTags('System Health')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Health & PostgreSQL readiness check endpoint' })
  async health() {
    if (!resolveRuntimeDatabaseUrl()) {
      return {
        status: 'degraded',
        service: 'caregrid-api',
        database: 'not_configured',
        message: 'Connect a PostgreSQL database (DATABASE_URL) to enable persistence and login.',
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
      };
    }

    const start = Date.now();
    await this.prisma.$queryRaw`SELECT 1`;
    const dbLatencyMs = Date.now() - start;

    return {
      status: 'ok',
      service: 'caregrid-api',
      database: 'connected',
      dbLatencyMs,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }
}
