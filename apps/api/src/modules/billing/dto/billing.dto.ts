import {
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentMethod } from '@prisma/client';

export class RecordPaymentDto {
  @ApiProperty({ example: 1500, description: 'Partial or full payment amount (strictly > 0 and <= balanceDue)' })
  @IsNumber()
  @Min(1)
  amount!: number;

  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.CARD })
  @IsEnum(PaymentMethod)
  method!: PaymentMethod;

  @ApiPropertyOptional({ example: 'POS-489122' })
  @IsOptional()
  @IsString()
  externalRef?: string;

  @ApiPropertyOptional({ example: 'Partial deposit at reception' })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class ApplyDiscountDto {
  @ApiProperty({ description: 'Optimistic Concurrency Control version expected by client' })
  @IsInt()
  @Min(1)
  expectedVersion!: number;

  @ApiProperty({ example: 200 })
  @IsNumber()
  @Min(0)
  discountAmount!: number;

  @ApiProperty({ example: 'Corporate health screening discount (10%)' })
  @IsString()
  @MinLength(5)
  reason!: string;
}

export class IssueRefundDto {
  @ApiProperty({ example: 500 })
  @IsNumber()
  @Min(1)
  amount!: number;

  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.CASH })
  @IsEnum(PaymentMethod)
  method!: PaymentMethod;

  @ApiProperty({ example: 'Cancelled diagnostic panel prior to specimen collection' })
  @IsString()
  @MinLength(5)
  reason!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  externalRef?: string;
}
