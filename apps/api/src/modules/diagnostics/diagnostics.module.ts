import { Module } from '@nestjs/common';
import { DiagnosticsService } from './diagnostics.service';
import { DiagnosticsController } from './diagnostics.controller';
import { PdfReportService } from './pdf-report.service';

@Module({
  controllers: [DiagnosticsController],
  providers: [DiagnosticsService, PdfReportService],
  exports: [DiagnosticsService],
})
export class DiagnosticsModule {}
