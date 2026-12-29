import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OverrideType } from '@prisma/client';

export class CreateScheduleOverrideDto {
  @ApiPropertyOptional({ description: 'Optional specific branch ID; omit to block across all branches' })
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiProperty({ example: '2026-12-29T13:30:00.000Z' })
  @IsDateString()
  startTime!: string;

  @ApiProperty({ example: '2026-12-29T17:00:00.000Z' })
  @IsDateString()
  endTime!: string;

  @ApiPropertyOptional({ enum: OverrideType, default: OverrideType.UNAVAILABLE })
  @IsOptional()
  @IsEnum(OverrideType)
  overrideType?: OverrideType;

  @ApiPropertyOptional({ example: 30, description: 'Delay in minutes if overrideType is DELAYED' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(240)
  delayMinutes?: number;

  @ApiProperty({ example: 'Emergency cath-lab procedure at Dhaka Medical ICU' })
  @IsString()
  @MinLength(5)
  reason!: string;
}
