import { Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { NotificationStatus, UserRole } from '@prisma/client';
import { NotificationsService } from './notifications.service';
import { CorrelationId, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../../common/middleware/correlation-id.middleware';

@ApiTags('Notifications & Transactional Outbox')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get('my')
  @ApiOperation({ summary: 'Retrieve notifications for the authenticated user or patient' })
  async myNotifications(@CurrentUser() actor: AuthenticatedUser) {
    return this.notificationsService.getMyNotifications(actor);
  }

  @Get('outbox')
  @Roles(UserRole.SUPER_ADMIN, UserRole.RECEPTIONIST)
  @ApiOperation({ summary: 'Inspect the Transactional Outbox queue (PENDING, SENT, FAILED dead-letters)' })
  @ApiQuery({ name: 'status', required: false, enum: NotificationStatus })
  @ApiQuery({ name: 'branchId', required: false })
  async listOutbox(
    @Query('status') status?: NotificationStatus,
    @Query('branchId') branchId?: string,
  ) {
    return this.notificationsService.listOutbox({ status, branchId });
  }

  @Post('outbox/:id/retry')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Retry a dead-letter FAILED notification outbox entry immediately' })
  async retry(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @CorrelationId() correlationId: string,
  ) {
    return this.notificationsService.retryOutboxItem(id, actor, correlationId);
  }

  @Post('outbox/simulate-failure')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Enqueue a simulated failing SMS to demonstrate outbox retry & dead-letter recovery' })
  async simulateFailure(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('branchId') branchId?: string,
  ) {
    return this.notificationsService.enqueueSimulatedFailure(actor, branchId);
  }
}
