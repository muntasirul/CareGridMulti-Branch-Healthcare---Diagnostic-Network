import {
  IsDateString,
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class LoginDto {
  @ApiProperty({ example: 'admin@caregrid.health' })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'CareGrid@2026' })
  @IsString()
  @MinLength(6)
  @MaxLength(128)
  password!: string;
}

export class RegisterPatientDto {
  @ApiProperty({ example: 'Farhan Hossain' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @ApiProperty({ example: 'farhan.patient@example.com' })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'SecurePass@2026' })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).{8,128}$/, {
    message:
      'Password must be 8-128 characters and include uppercase, lowercase, number, and special character.',
  })
  password!: string;

  @ApiProperty({ example: '+8801799112233' })
  @IsString()
  @MinLength(7)
  @MaxLength(30)
  phone!: string;

  @ApiProperty({ example: '1993-05-14' })
  @IsDateString()
  dateOfBirth!: string;

  @ApiProperty({ example: 'Male' })
  @IsString()
  @MaxLength(32)
  gender!: string;

  @ApiPropertyOptional({ example: 'O+' })
  @IsOptional()
  @IsString()
  @MaxLength(8)
  bloodGroup?: string;

  @ApiPropertyOptional({ example: 'House 12, Banani, Dhaka' })
  @IsOptional()
  @IsString()
  @MaxLength(250)
  address?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  registeredBranchId?: string;
}
