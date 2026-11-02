import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { CreateProctoringEventDto } from './dto';
import { ProctoringService } from './proctoring.service';

@Controller('proctoring')
@UseGuards(AuthGuard('jwt'))
export class ProctoringController {
  constructor(private readonly proctoring: ProctoringService) {}
  @Post('events') create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateProctoringEventDto) { return this.proctoring.create(user, dto); }
  @Get('attempts/:attemptId/events') list(@CurrentUser() user: AuthenticatedUser, @Param('attemptId') attemptId: string) { return this.proctoring.listForAttempt(user, attemptId); }
}
