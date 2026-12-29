import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { DoctorsService } from './doctors.service';
import { CreateScheduleOverrideDto } from './dto/doctor.dto';
import { CorrelationId, CurrentUser, Public, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../../common/middleware/correlation-id.middleware';

@ApiTags('Doctors & Schedule Disruption Cascade')
@Controller('doctors')
export class DoctorsController {
  constructor(private readonly doctorsService: DoctorsService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Browse doctors across branches with real-time computed slot availability' })
  @ApiQuery({ name: 'branchId', required: false })
  @ApiQuery({ name: 'specialty', required: false })
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({ name: 'date', required: false, example: '2026-12-29' })
  async listDoctors(
    @Query('branchId') branchId?: string,
    @Query('specialty') specialty?: string,
    @Query('q') q?: string,
    @Query('date') date?: string,
  ) {
    return this.doctorsService.listDoctors({ branchId, specialty, q, date });
  }

  @ApiBearerAuth()
  @Post(':id/schedule-overrides')
  @Roles(UserRole.DOCTOR, UserRole.RECEPTIONIST, UserRole.SUPER_ADMIN)
  @ApiOperation({
    summary:
      'Create emergency doctor schedule override and atomically cascade disruption alerts + reschedule suggestions to affected patients',
  })
  async createOverride(
    @Param('id', ParseUUIDPipe) doctorId: string,
    @Body() dto: CreateScheduleOverrideDto,
    @CurrentUser() actor: AuthenticatedUser,
    @CorrelationId() correlationId: string,
  ) {
    return this.doctorsService.createScheduleOverride(doctorId, dto, actor, correlationId);
  }
}
