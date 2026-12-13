import { IsArray, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class SaveAnswerDto {
  @IsUUID() questionId!: string;
  @IsOptional() @IsString() @MaxLength(30000) answerText?: string;
  @IsOptional() @IsArray() @IsUUID('4', { each: true }) selectedOptionIds?: string[];
}

export class ExamPasscodeDto {
  @IsOptional() @IsString() @MaxLength(64) passcode?: string;
}
