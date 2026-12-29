import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { AnalyticsService } from './analytics.service';
import { Roles } from '../../common/decorators/auth.decorators';

@ApiTags('Operations & Financial Analytics')
@ApiBearerAuth()
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('overview')
  @Roles(UserRole.SUPER_ADMIN, UserRole.RECEPTIONIST, UserRole.DOCTOR, UserRole.PATHOLOGIST)
  @ApiOperation({
    summary:
      'Real-time multi-branch executive KPIs, diagnostic turnaround performance, SLA alerts, doctor utilization, and financial collection metrics',
  })
  @ApiQuery({ name: 'branchId', required: false })
  @ApiQuery({ name: 'range', required: false, enum: ['today', '7d', '30d', 'all'] })
  async overview(@Query('branchId') branchId?: string, @Query('range') range?: string) {
    return this.analyticsService.getOverview(branchId, range);
  }
}
