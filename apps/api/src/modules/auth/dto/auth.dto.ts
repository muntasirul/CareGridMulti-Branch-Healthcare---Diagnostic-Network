import { IsEmail, IsOptional, IsString, MinLength, IsDateString, IsUUID } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class LoginDto {
  @ApiProperty({ example: 'admin@caregrid.health' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'CareGrid@2026' })
  @IsString()
  @MinLength(6)
  password!: string;
}

export class RegisterPatientDto {
  @ApiProperty({ example: 'Farhan Hossain' })
  @IsString()
  @MinLength(2)
  fullName!: string;

  @ApiProperty({ example: 'farhan.patient@example.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'SecurePass@2026' })
  @IsString()
  @MinLength(8)
  password!: string;

  @ApiProperty({ example: '+8801799112233' })
  @IsString()
  @MinLength(7)
  phone!: string;

  @ApiProperty({ example: '1993-05-14' })
  @IsDateString()
  dateOfBirth!: string;

  @ApiProperty({ example: 'Male' })
  @IsString()
  gender!: string;

  @ApiPropertyOptional({ example: 'O+' })
  @IsOptional()
  @IsString()
  bloodGroup?: string;

  @ApiPropertyOptional({ example: 'House 12, Banani, Dhaka' })
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  registeredBranchId?: string;
}
