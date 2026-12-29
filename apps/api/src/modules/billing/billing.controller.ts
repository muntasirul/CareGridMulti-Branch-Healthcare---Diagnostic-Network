import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { InvoiceStatus, UserRole } from '@prisma/client';
import { BillingService } from './billing.service';
import { ApplyDiscountDto, IssueRefundDto, RecordPaymentDto } from './dto/billing.dto';
import { CorrelationId, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../../common/middleware/correlation-id.middleware';
import { IdempotencyInterceptor } from '../../common/interceptors/idempotency.interceptor';

@ApiTags('Billing & Transactional Financial Ledger')
@ApiBearerAuth()
@Controller('billing')
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @Get('invoices')
  @ApiOperation({ summary: 'List invoices with line items and immutable payment/refund ledger history' })
  @ApiQuery({ name: 'branchId', required: false })
  @ApiQuery({ name: 'status', required: false, enum: InvoiceStatus })
  @ApiQuery({ name: 'q', required: false })
  async listInvoices(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('branchId') branchId?: string,
    @Query('status') status?: InvoiceStatus,
    @Query('q') q?: string,
  ) {
    return this.billingService.listInvoices(actor, { branchId, status, q });
  }

  @Get('invoices/:id')
  @ApiOperation({ summary: 'Get single invoice details (patient ownership enforced)' })
  async getInvoice(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.billingService.getInvoice(id, actor);
  }

  @Post('invoices/:id/payments')
  @Roles(UserRole.RECEPTIONIST, UserRole.SUPER_ADMIN)
  @UseInterceptors(IdempotencyInterceptor)
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOperation({
    summary:
      'Post a partial or full payment atomically with row-level lock (SELECT ... FOR UPDATE) and overpayment protection',
  })
  async recordPayment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecordPaymentDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CorrelationId() correlationId: string,
  ) {
    return this.billingService.recordPayment(id, dto, actor, idempotencyKey, correlationId);
  }

  @Post('invoices/:id/discounts')
  @Roles(UserRole.RECEPTIONIST, UserRole.SUPER_ADMIN)
  @ApiOperation({
    summary:
      'Apply role-capped discount with mandatory reason and OCC check (Receptionist <= 15%, Super Admin up to 100%)',
  })
  async applyDiscount(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApplyDiscountDto,
    @CurrentUser() actor: AuthenticatedUser,
    @CorrelationId() correlationId: string,
  ) {
    return this.billingService.applyDiscount(id, dto, actor, correlationId);
  }

  @Post('invoices/:id/refunds')
  @Roles(UserRole.SUPER_ADMIN)
  @UseInterceptors(IdempotencyInterceptor)
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOperation({
    summary:
      'Issue a row-locked ACID refund against net paid balance (Super Admin separation-of-duties control)',
  })
  async issueRefund(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: IssueRefundDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CorrelationId() correlationId: string,
  ) {
    return this.billingService.issueRefund(id, dto, actor, idempotencyKey, correlationId);
  }
}
