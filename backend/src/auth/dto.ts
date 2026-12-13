import {
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { StudentLeadershipRole } from '@prisma/client';

export class RegisterStudentDto {
  @IsEmail() email!: string;
  @IsString() @MinLength(3) @MaxLength(120) fullName!: string;
  @IsString() @MinLength(7) @MaxLength(20) phoneNumber!: string;
  @IsString()
  @MinLength(12)
  @MaxLength(15)
  @Matches(/^[A-Za-z]{2}\d{3}\/\d{6}\/\d{2}$/, {
    message:
      'Invalid MUST registration number. Expected format: COURSE/6-DIGITS/YY (e.g., CT206/119916/24).',
  })
  registrationNumber!: string;
  @IsUUID() schoolId!: string;
  @IsUUID() programmeId!: string;
  @IsInt() @Min(1) @Max(4) yearOfStudy!: number;
  @IsInt() @Min(2000) @Max(2100) academicYear!: number;
  @IsInt() @Min(1) @Max(2) semester!: number;
  @IsOptional() @IsEnum(StudentLeadershipRole) leadershipRole?: StudentLeadershipRole | null;
  @IsString() @MinLength(10) @MaxLength(72) password!: string;
}

export class RegisterLecturerDto {
  @IsEmail() email!: string;
  @IsString() @MinLength(3) @MaxLength(120) fullName!: string;
  @IsString() @MinLength(7) @MaxLength(20) phoneNumber!: string;
  @IsString() @MinLength(2) @MaxLength(40) staffNumber!: string;
  @IsUUID() schoolId!: string;
  @IsString() @MinLength(10) @MaxLength(72) password!: string;
}

export class RegisterCODDto {
  @IsEmail() email!: string;
  @IsString() @MinLength(3) @MaxLength(120) fullName!: string;
  @IsString() @MinLength(7) @MaxLength(20) phoneNumber!: string;
  @IsString() @MinLength(2) @MaxLength(40) staffNumber!: string;
  @IsUUID() schoolId!: string;
  @IsString() @MinLength(10) @MaxLength(72) password!: string;
}

export class LoginDto {
  @IsString() @MinLength(2) @MaxLength(120) identifier!: string;
  @IsString() @MinLength(1) @MaxLength(72) password!: string;
}

export class VerifyEmailDto {
  @IsString() @MinLength(32) @MaxLength(200) token!: string;
}

export class ResendVerificationDto {
  @IsEmail() email!: string;
}

export class ForgotPasswordDto {
  @IsEmail() email!: string;
}

export class ResetPasswordDto {
  @IsString() @MinLength(32) @MaxLength(200) token!: string;
  @IsString() @MinLength(10) @MaxLength(72) password!: string;
}
