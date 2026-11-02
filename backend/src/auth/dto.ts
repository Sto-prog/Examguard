import { IsEmail, IsInt, IsString, IsUUID, Max, Min, MinLength, MaxLength } from 'class-validator';

export class RegisterStudentDto {
  @IsEmail() email!: string;
  @IsString() @MinLength(3) @MaxLength(120) fullName!: string;
  @IsString() @MinLength(3) @MaxLength(40) registrationNumber!: string;
  @IsUUID() schoolId!: string;
  @IsUUID() programmeId!: string;
  @IsInt() @Min(1) @Max(8) yearOfStudy!: number;
  @IsString() @MinLength(10) @MaxLength(72) password!: string;
}

export class RegisterLecturerDto {
  @IsEmail() email!: string;
  @IsString() @MinLength(3) @MaxLength(120) fullName!: string;
  @IsString() @MinLength(2) @MaxLength(40) staffNumber!: string;
  @IsString() @MinLength(10) @MaxLength(72) password!: string;
}

export class LoginDto {
  @IsString() @MinLength(2) @MaxLength(80) identifier!: string;
  @IsString() @MinLength(1) @MaxLength(72) password!: string;
}
