import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DiagnosticStatus, OrderPriority } from '@prisma/client';

export class CreateDiagnosticOrderDto {
  @ApiProperty()
  @IsUUID()
  patientId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  appointmentId?: string;

  @ApiProperty({ type: [String], description: 'Array of DiagnosticTestCatalog IDs' })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  testIds!: string[];

  @ApiPropertyOptional({ enum: OrderPriority, default: OrderPriority.ROUTINE })
  @IsOptional()
  @IsEnum(OrderPriority)
  priority?: OrderPriority;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  clinicalNotes?: string;
}

export class AnalyteValueInputDto {
  @ApiProperty({ example: 'tsh' })
  @IsString()
  analyteKey!: string;

  @ApiProperty({ example: '3.2' })
  @IsString()
  valueText!: string;
}

export class OrderItemResultsInputDto {
  @ApiProperty()
  @IsUUID()
  orderItemId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  technicianNotes?: string;

  @ApiProperty({ type: [AnalyteValueInputDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AnalyteValueInputDto)
  values!: AnalyteValueInputDto[];
}

export class SaveDiagnosticResultsDto {
  @ApiProperty({ description: 'Optimistic Concurrency Control version expected by client' })
  @IsInt()
  @Min(1)
  expectedVersion!: number;

  @ApiProperty({ type: [OrderItemResultsInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OrderItemResultsInputDto)
  items!: OrderItemResultsInputDto[];

  @ApiPropertyOptional({ description: 'Optional audit reason for updating results' })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class TransitionDiagnosticOrderDto {
  @ApiProperty({ enum: DiagnosticStatus })
  @IsEnum(DiagnosticStatus)
  targetStatus!: DiagnosticStatus;

  @ApiProperty({ description: 'Optimistic Concurrency Control version expected by client' })
  @IsInt()
  @Min(1)
  expectedVersion!: number;

  @ApiPropertyOptional({ description: 'Mandatory for REJECTED_RETEST or CANCELLED; optional for approval notes' })
  @IsOptional()
  @IsString()
  reason?: string;
}
