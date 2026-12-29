import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AppointmentStatus, UserRole } from '@prisma/client';
import { AppointmentsService } from './appointments.service';
import {
  BookAppointmentDto,
  CancelAppointmentDto,
  RescheduleAppointmentDto,
  SaveClinicalNotesDto,
} from './dto/appointment.dto';
import { CorrelationId, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../../common/middleware/correlation-id.middleware';
import { IdempotencyInterceptor } from '../../common/interceptors/idempotency.interceptor';

@ApiTags('Appointments (Concurrency-Safe Booking)')
@ApiBearerAuth()
@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @Get()
  @ApiOperation({ summary: 'List appointments (automatically scoped by role & ownership)' })
  @ApiQuery({ name: 'branchId', required: false })
  @ApiQuery({ name: 'doctorId', required: false })
  @ApiQuery({ name: 'status', required: false, enum: AppointmentStatus })
  @ApiQuery({ name: 'date', required: false })
  async list(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('branchId') branchId?: string,
    @Query('doctorId') doctorId?: string,
    @Query('status') status?: AppointmentStatus,
    @Query('date') date?: string,
  ) {
    return this.appointmentsService.list(actor, { branchId, doctorId, status, date });
  }

  @Post()
  @UseInterceptors(IdempotencyInterceptor)
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'Optional idempotency key preventing duplicate bookings on double-click/network retries',
  })
  @ApiOperation({
    summary:
      'Book an appointment with advisory lock + partial unique index preventing double-booking, auto-generating consultation invoice',
  })
  async book(
    @Body() dto: BookAppointmentDto,
    @CurrentUser() actor: AuthenticatedUser,
    @CorrelationId() correlationId: string,
  ) {
    return this.appointmentsService.book(dto, actor, correlationId);
  }

  @Patch(':id/reschedule')
  @ApiOperation({ summary: 'Reschedule an appointment (supports recovering DISRUPTED bookings with OCC check)' })
  async reschedule(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RescheduleAppointmentDto,
    @CurrentUser() actor: AuthenticatedUser,
    @CorrelationId() correlationId: string,
  ) {
    return this.appointmentsService.reschedule(id, dto, actor, correlationId);
  }

  @Patch(':id/cancel')
  @ApiOperation({ summary: 'Cancel an appointment and immediately release slot availability (OCC guarded)' })
  async cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelAppointmentDto,
    @CurrentUser() actor: AuthenticatedUser,
    @CorrelationId() correlationId: string,
  ) {
    return this.appointmentsService.cancel(id, dto, actor, correlationId);
  }

  @Patch(':id/clinical-notes')
  @Roles(UserRole.DOCTOR, UserRole.SUPER_ADMIN)
  @ApiOperation({
    summary:
      'Record physician consultation diagnosis, prescription summary, and follow-up date (notifies patient)',
  })
  async saveClinicalNotes(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveClinicalNotesDto,
    @CurrentUser() actor: AuthenticatedUser,
    @CorrelationId() correlationId: string,
  ) {
    return this.appointmentsService.saveClinicalNotes(id, dto, actor, correlationId);
  }
}
