import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

export function resolveRuntimeDatabaseUrl(): string | undefined {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    undefined
  );
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    const dbUrl = resolveRuntimeDatabaseUrl();
    super({
      ...(dbUrl ? { datasources: { db: { url: dbUrl } } } : {}),
      log:
        process.env.NODE_ENV === 'development'
          ? ['warn', 'error']
          : ['error'],
    });
  }

  async onModuleInit() {
    const dbUrl = resolveRuntimeDatabaseUrl();
    if (!dbUrl) {
      this.logger.warn(
        'Database URL is not configured yet. Prisma will connect lazily once PostgreSQL is linked.',
      );
      return;
    }
    try {
      await this.$connect();
    } catch (err) {
      this.logger.error(
        `Initial PostgreSQL connection failed: ${err instanceof Error ? err.message : String(err)}`,
      );
      if (process.env.VERCEL !== '1') {
        throw err;
      }
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
