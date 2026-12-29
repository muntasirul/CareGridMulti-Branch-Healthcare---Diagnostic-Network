import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { PatientsService } from './patients.service';
import { CreatePatientDto, UpdatePatientDto } from './dto/patient.dto';
import { CorrelationId, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../../common/middleware/correlation-id.middleware';

@ApiTags('Unified Patients (Global MRN)')
@ApiBearerAuth()
@Controller('patients')
export class PatientsController {
  constructor(private readonly patientsService: PatientsService) {}

  @Get()
  @Roles(
    UserRole.RECEPTIONIST,
    UserRole.DOCTOR,
    UserRole.LAB_TECH,
    UserRole.PATHOLOGIST,
    UserRole.SUPER_ADMIN,
  )
  @ApiOperation({ summary: 'Search unified global patient registry across all branches (by MRN, phone, NID, or name)' })
  @ApiQuery({ name: 'q', required: false })
  async search(@Query('q') q?: string) {
    return this.patientsService.searchGlobal(q);
  }

  @Post()
  @Roles(UserRole.RECEPTIONIST, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Register a new unified patient with global MRN (rejects duplicates across branches)' })
  async create(
    @Body() dto: CreatePatientDto,
    @CurrentUser() actor: AuthenticatedUser,
    @CorrelationId() correlationId: string,
  ) {
    return this.patientsService.createGlobalPatient(dto, actor, correlationId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Retrieve cross-branch longitudinal patient record (ownership enforced for patients)' })
  async getOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.patientsService.getLongitudinalRecord(id, actor);
  }

  @Patch(':id')
  @Roles(UserRole.RECEPTIONIST, UserRole.DOCTOR, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update patient profile with Optimistic Concurrency Control (409 on stale version)' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePatientDto,
    @CurrentUser() actor: AuthenticatedUser,
    @CorrelationId() correlationId: string,
  ) {
    return this.patientsService.updateWithOptimisticLock(id, dto, actor, correlationId);
  }
}
