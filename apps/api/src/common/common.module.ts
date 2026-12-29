import { Global, Module } from '@nestjs/common';
import { AuditService } from './services/audit.service';
import { IdempotencyInterceptor } from './interceptors/idempotency.interceptor';

@Global()
@Module({
  providers: [AuditService, IdempotencyInterceptor],
  exports: [AuditService, IdempotencyInterceptor],
})
export class CommonModule {}
