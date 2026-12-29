import {
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  MinLength,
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

export class SaveClinicalNotesDto {
  @ApiProperty({
    example:
      'Diagnosis: Borderline hyperlipidemia. Rx: Atorvastatin 10mg nocte, low-saturated-fat diet. Follow-up: Repeat Lipid Profile in 8 weeks.',
  })
  @IsString()
  @MinLength(5)
  clinicalSummary!: string;

  @ApiPropertyOptional({ example: '2027-02-20' })
  @IsOptional()
  @IsDateString()
  followUpDate?: string;
}
