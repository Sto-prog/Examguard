import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsEnum, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { QuestionType } from '@prisma/client';

export class QuestionBankOptionDto {
  @IsString() @MinLength(1) @MaxLength(1000) text!: string;
  @IsBoolean() isCorrect!: boolean;
}

export class SaveQuestionBankItemDto {
  @IsString() @MinLength(5) @MaxLength(10000) statement!: string;
  @IsEnum(QuestionType) type!: QuestionType;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.5) @Max(1000) marks!: number;
  @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => QuestionBankOptionDto) options!: QuestionBankOptionDto[];
}

export class CreateExamFromBankDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(100) questionCount!: number;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.5) @Max(10000) totalMarks!: number;
  @IsString() @MinLength(3) @MaxLength(200) title!: string;
  @IsOptional() @IsString() @MaxLength(5000) instructions?: string;
  @IsDateString() startsAt!: string;
  @IsDateString() endsAt!: string;
}
