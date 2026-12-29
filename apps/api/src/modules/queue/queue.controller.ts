import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { QueueService } from './queue.service';
import { CallNextDto, CheckInDto, UpdateQueueStatusDto } from './dto/queue.dto';
import { CorrelationId, CurrentUser, Public, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../../common/middleware/correlation-id.middleware';

@ApiTags('Live Queue & Waiting-Room Kiosk')
@Controller('queue')
export class QueueController {
  constructor(private readonly queueService: QueueService) {}

  @Public()
  @Get('kiosk/:branchCode')
  @ApiOperation({
    summary:
      'Public privacy-safe Waiting-Room Display feed (strips all patient PHI, returns token numbers & rooms only)',
  })
  async kiosk(@Param('branchCode') branchCode: string) {
    if (!/^[A-Za-z0-9-]{2,16}$/.test(branchCode)) {
      throw new BadRequestException({
        errorCode: 'INVALID_BRANCH_CODE',
        message: 'Invalid branch code format.',
      });
    }
    return this.queueService.getKioskFeed(branchCode);
  }

  @ApiBearerAuth()
  @Get('live')
  @Roles(UserRole.RECEPTIONIST, UserRole.DOCTOR, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Fetch live doctor queues with dynamic rolling ETA and waiting metrics' })
  @ApiQuery({ name: 'branchId', required: false })
  @ApiQuery({ name: 'doctorId', required: false })
  @ApiQuery({ name: 'date', required: false })
  async live(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('branchId') branchId?: string,
    @Query('doctorId') doctorId?: string,
    @Query('date') date?: string,
  ) {
    const resolvedDoctorId =
      actor.role === UserRole.DOCTOR ? actor.doctorProfileId || doctorId : doctorId;
    const resolvedBranchId =
      actor.role === UserRole.RECEPTIONIST && !branchId ? actor.branchId || undefined : branchId;
    return this.queueService.getLiveQueues({
      branchId: resolvedBranchId,
      doctorId: resolvedDoctorId,
      date,
    });
  }

  @ApiBearerAuth()
  @Get('my-status')
  @Roles(UserRole.PATIENT)
  @ApiOperation({ summary: 'Fetch authenticated patient live serial token, patients ahead, and ETA' })
  async myStatus(@CurrentUser() actor: AuthenticatedUser) {
    if (!actor.patientId) return [];
    return this.queueService.getMyQueueStatus(actor.patientId);
  }

  @ApiBearerAuth()
  @Post('check-in')
  @Roles(UserRole.RECEPTIONIST, UserRole.DOCTOR, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Atomically check in a booked or walk-in patient and issue a collision-free token' })
  async checkIn(
    @Body() dto: CheckInDto,
    @CurrentUser() actor: AuthenticatedUser,
    @CorrelationId() correlationId: string,
  ) {
    return this.queueService.checkIn(dto, actor, correlationId);
  }

  @ApiBearerAuth()
  @Post('call-next')
  @Roles(UserRole.RECEPTIONIST, UserRole.DOCTOR, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Call the next waiting patient atomically using FOR UPDATE SKIP LOCKED' })
  async callNext(
    @Body() dto: CallNextDto,
    @CurrentUser() actor: AuthenticatedUser,
    @CorrelationId() correlationId: string,
  ) {
    return this.queueService.callNext(dto, actor, correlationId);
  }

  @ApiBearerAuth()
  @Patch(':entryId/status')
  @Roles(UserRole.RECEPTIONIST, UserRole.DOCTOR, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Transition queue entry status (supports fair grace re-queue on SKIPPED -> WAITING)' })
  async updateStatus(
    @Param('entryId', ParseUUIDPipe) entryId: string,
    @Body() dto: UpdateQueueStatusDto,
    @CurrentUser() actor: AuthenticatedUser,
    @CorrelationId() correlationId: string,
  ) {
    return this.queueService.updateEntryStatus(entryId, dto, actor, correlationId);
  }
}
