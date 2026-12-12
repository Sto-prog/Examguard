import { IsBoolean, IsString, MinLength, MaxLength } from 'class-validator';
export class MuteParticipantDto { @IsBoolean() muted!: boolean; }

export class TerminateAttemptDto { @IsString() @MinLength(5) @MaxLength(1000) reason!: string; }

export class TerminateExamDto { @IsString() @MinLength(5) @MaxLength(1000) reason!: string; }
