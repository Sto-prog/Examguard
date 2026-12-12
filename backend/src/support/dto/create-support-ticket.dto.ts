import {
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  SupportCategory,
  SupportDestination,
  SupportTicketPriority,
} from '@prisma/client';

export class CreateSupportTicketDto {
  @IsEnum(SupportDestination)
  destination!: SupportDestination;

  @IsEnum(SupportCategory)
  category!: SupportCategory;

  @IsString()
  @MinLength(5)
  @MaxLength(160)
  subject!: string;

  @IsString()
  @MinLength(15)
  @MaxLength(5000)
  description!: string;

  @IsOptional()
  @IsEnum(SupportTicketPriority)
  priority?: SupportTicketPriority;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  examReference?: string;
}
