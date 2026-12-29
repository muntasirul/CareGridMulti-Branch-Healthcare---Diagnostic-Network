import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { DiagnosticStatus, UserRole } from '@prisma/client';
import { Response } from 'express';
import { DiagnosticsService } from './diagnostics.service';
import {
  CreateDiagnosticOrderDto,
  SaveDiagnosticResultsDto,
  TransitionDiagnosticOrderDto,
} from './dto/diagnostic.dto';
import { CorrelationId, CurrentUser, Public, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../../common/middleware/correlation-id.middleware';

@ApiTags('Diagnostics, Sample Lifecycle & PDF Reports')
@Controller('diagnostics')
export class DiagnosticsController {
  constructor(private readonly diagnosticsService: DiagnosticsService) {}

  @Public()
  @Get('catalog')
  @ApiOperation({ summary: 'List diagnostic test catalog with reference ranges and fees' })
  async catalog() {
    return this.diagnosticsService.listCatalog();
  }

  @ApiBearerAuth()
  @Get('orders')
  @ApiOperation({
    summary:
      'List diagnostic orders (patients only see their own cross-branch orders with unapproved values redacted)',
  })
  @ApiQuery({ name: 'branchId', required: false })
  @ApiQuery({ name: 'status', required: false, enum: DiagnosticStatus })
  @ApiQuery({ name: 'q', required: false })
  async listOrders(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('branchId') branchId?: string,
    @Query('status') status?: DiagnosticStatus,
    @Query('q') q?: string,
  ) {
    return this.diagnosticsService.listOrders(actor, { branchId, status, q });
  }

  @ApiBearerAuth()
  @Post('orders')
  @Roles(UserRole.DOCTOR, UserRole.RECEPTIONIST, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Order diagnostic lab tests for a patient (atomically creates diagnostic invoice)' })
  async createOrder(
    @Body() dto: CreateDiagnosticOrderDto,
    @CurrentUser() actor: AuthenticatedUser,
    @CorrelationId() correlationId: string,
  ) {
    return this.diagnosticsService.createOrder(dto, actor, correlationId);
  }

  @ApiBearerAuth()
  @Get('orders/:id')
  @ApiOperation({ summary: 'Get single diagnostic order details (enforces ownership and approval gate)' })
  async getOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.diagnosticsService.getOrderById(id, actor);
  }

  @ApiBearerAuth()
  @Patch('orders/:id/results')
  @Roles(UserRole.LAB_TECH, UserRole.SUPER_ADMIN)
  @ApiOperation({
    summary:
      'Enter structured lab test results with automatic abnormal flagging and Optimistic Concurrency Control (409 on concurrent edit)',
  })
  async saveResults(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveDiagnosticResultsDto,
    @CurrentUser() actor: AuthenticatedUser,
    @CorrelationId() correlationId: string,
  ) {
    return this.diagnosticsService.saveResults(id, dto, actor, correlationId);
  }

  @ApiBearerAuth()
  @Patch('orders/:id/transition')
  @Roles(UserRole.LAB_TECH, UserRole.PATHOLOGIST, UserRole.RECEPTIONIST, UserRole.SUPER_ADMIN)
  @ApiOperation({
    summary:
      'Advance diagnostic order state machine with OCC version lock and Pathologist separation-of-duties enforcement',
  })
  async transition(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransitionDiagnosticOrderDto,
    @CurrentUser() actor: AuthenticatedUser,
    @CorrelationId() correlationId: string,
  ) {
    return this.diagnosticsService.transitionOrder(id, dto, actor, correlationId);
  }

  @ApiBearerAuth()
  @Get('orders/:id/report.pdf')
  @ApiOperation({
    summary:
      'Download official verified clinical PDF lab report (blocked with 403 until Pathologist approval)',
  })
  async downloadPdf(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.diagnosticsService.generateVerifiedPdf(id, actor);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${filename}"`,
      'Content-Length': buffer.length,
    });
    res.send(buffer);
  }
}
