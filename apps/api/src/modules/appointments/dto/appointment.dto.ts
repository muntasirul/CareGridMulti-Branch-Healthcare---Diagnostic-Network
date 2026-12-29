import {
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class BookAppointmentDto {
  @ApiPropertyOptional({ description: 'Required for staff; automatically inferred for logged-in patients' })
  @IsOptional()
  @IsUUID()
  patientId?: string;

  @ApiProperty()
  @IsUUID()
  doctorId!: string;

  @ApiProperty()
  @IsUUID()
  branchId!: string;

  @ApiProperty({ example: '2026-12-30T04:00:00.000Z' })
  @IsDateString()
  slotStart!: string;

  @ApiPropertyOptional({ example: '2026-12-30T04:20:00.000Z' })
  @IsOptional()
  @IsDateString()
  slotEnd?: string;

  @ApiPropertyOptional({ example: 'Blood pressure follow-up & chest check' })
  @IsOptional()
  @IsString()
  visitReason?: string;
}

export class RescheduleAppointmentDto {
  @ApiProperty({ description: 'Current record version for optimistic concurrency control' })
  @IsInt()
  @Min(1)
  expectedVersion!: number;

  @ApiProperty()
  @IsDateString()
  newSlotStart!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  newSlotEnd?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  newBranchId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;
}

export class CancelAppointmentDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  expectedVersion!: number;

  @ApiPropertyOptional({ example: 'Patient requested cancellation due to travel' })
  @IsOptional()
  @IsString()
  reason?: string;
}
