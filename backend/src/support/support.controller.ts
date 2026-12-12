import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { CreateSupportTicketDto } from './dto/create-support-ticket.dto';
import { CreateTicketMessageDto } from './dto/create-ticket-message.dto';
import { ListInboxTicketsDto } from './dto/list-inbox-tickets.dto';
import { UpdateTicketStatusDto } from './dto/update-ticket-status.dto';
import { SupportService } from './support.service';

@Controller('support')
@UseGuards(AuthGuard('jwt'))
export class SupportController {
  constructor(private readonly support: SupportService) {}

  @Post('tickets')
  createTicket(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSupportTicketDto,
  ) {
    return this.support.createTicket(user, dto);
  }

  @Get('tickets/my')
  listMyTickets(@CurrentUser() user: AuthenticatedUser) {
    return this.support.listMyTickets(user);
  }

  @Get('tickets/inbox')
  listInboxTickets(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListInboxTicketsDto,
  ) {
    return this.support.listInboxTickets(user, query);
  }

  @Get('tickets/:id')
  getTicket(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.support.getTicket(user, id);
  }

  @Get('tickets/:id/messages')
  listMessages(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.support.listMessages(user, id);
  }

  @Post('tickets/:id/messages')
  addMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateTicketMessageDto,
  ) {
    return this.support.addMessage(user, id, dto);
  }

  @Patch('tickets/:id/status')
  updateStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTicketStatusDto,
  ) {
    return this.support.updateStatus(user, id, dto);
  }
}
