import { EventSeverity } from '@prisma/client';
import { IsEnum, IsNumber, IsObject, IsOptional, IsString, IsUUID, Max, Min, MaxLength } from 'class-validator';

export class CreateProctoringEventDto {
  @IsUUID() attemptId!: string;
  @IsString() @MaxLength(60) eventType!: string;
  @IsEnum(EventSeverity) severity!: EventSeverity;
  @IsOptional() @IsNumber() @Min(0) @Max(1) confidence?: number;
  @IsString() @MaxLength(1000) message!: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
