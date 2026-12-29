import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      log:
        process.env.NODE_ENV === 'development'
          ? ['warn', 'error']
          : ['error'],
    });
  }

  async onModuleInit() {
    if (!process.env.DATABASE_URL) {
      this.logger.warn(
        'DATABASE_URL is not configured yet. Prisma will connect lazily once PostgreSQL is linked.',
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
