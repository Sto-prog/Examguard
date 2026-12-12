import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsDateString, IsEnum, IsInt, IsOptional, IsString, IsUUID, Min, MinLength, ValidateNested, MaxLength, ArrayMinSize, IsNumber } from 'class-validator';
import { QuestionType } from '@prisma/client';

export class CreateOptionDto {
  @IsString() @MinLength(1) @MaxLength(1000) text!: string;
  @IsBoolean() isCorrect!: boolean;
}

export class CreateQuestionDto {
  @IsString() @MinLength(1) @MaxLength(10000) statement!: string;
  @IsEnum(QuestionType) type!: QuestionType;
  @Type(() => Number) @IsInt() @Min(1) marks!: number;
  @IsArray() @ValidateNested({ each: true }) @Type(() => CreateOptionDto) options!: CreateOptionDto[];
}

export class CreateExamDto {
  @IsUUID() unitId!: string;
  @IsArray() @ArrayMinSize(1) @IsUUID('4', { each: true }) programmeIds!: string[];
  @IsString() @MinLength(3) @MaxLength(200) title!: string;
  @IsOptional() @IsString() @MaxLength(5000) instructions?: string;
  @Type(() => Number) @IsInt() @Min(1) durationMinutes!: number;
  @IsDateString() startsAt!: string;
  @IsDateString() endsAt!: string;
  @IsArray() @ValidateNested({ each: true }) @Type(() => CreateQuestionDto) questions!: CreateQuestionDto[];
}


export class MarkAnswerDto {
  @IsUUID() questionId!: string;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) awardedMarks!: number;
  @IsOptional() @IsString() @MaxLength(5000) feedback?: string;
}

export class MarkAttemptDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => MarkAnswerDto) answers!: MarkAnswerDto[];
}
