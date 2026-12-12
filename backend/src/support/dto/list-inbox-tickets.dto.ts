import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import {
  SupportCategory,
  SupportDestination,
  SupportTicketStatus,
} from '@prisma/client';

export class ListInboxTicketsDto {
  @IsOptional()
  @IsEnum(SupportDestination)
  destination?: SupportDestination;

  @IsOptional()
  @IsEnum(SupportCategory)
  category?: SupportCategory;

  @IsOptional()
  @IsEnum(SupportTicketStatus)
  status?: SupportTicketStatus;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;
}
