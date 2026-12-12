import { StudentLeadershipRole } from '@prisma/client';
import { IsEnum, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class AssignLecturerDto {
  @IsUUID() programmeUnitId!: string;
  @IsUUID() lecturerId!: string;
}

export class SetStudentLeadershipDto {
  @IsOptional() @IsEnum(StudentLeadershipRole) leadershipRole?: StudentLeadershipRole | null;
}

export const COD_ADVISORY_TYPES = [
  'REASSIGN_WARNING',
  'ACADEMIC_REVIEW',
  'MARKING_REMINDER',
  'INTEGRITY_REVIEW',
  'COMMENDATION',
] as const;

export type CodAdvisoryType = (typeof COD_ADVISORY_TYPES)[number];

export class SendLecturerAdvisoryDto {
  @IsOptional() @IsUUID() programmeUnitId?: string;
  @IsIn(COD_ADVISORY_TYPES) actionType!: CodAdvisoryType;
  @IsString() @MinLength(4) @MaxLength(140) title!: string;
  @IsString() @MinLength(10) @MaxLength(1500) message!: string;
}
