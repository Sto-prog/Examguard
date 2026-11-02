import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Role } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { AttemptsService } from './attempts.service';
import { SaveAnswerDto } from './dto';

@Controller('attempts')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles(Role.STUDENT)
export class AttemptsController {
  constructor(private readonly attempts: AttemptsService) {}
  @Post('exams/:examId/start') start(@CurrentUser() user: AuthenticatedUser, @Param('examId') examId: string) { return this.attempts.start(user, examId); }
  @Get(':attemptId') get(@CurrentUser() user: AuthenticatedUser, @Param('attemptId') attemptId: string) { return this.attempts.get(user, attemptId); }
  @Patch(':attemptId/answers') answer(@CurrentUser() user: AuthenticatedUser, @Param('attemptId') attemptId: string, @Body() dto: SaveAnswerDto) { return this.attempts.saveAnswer(user, attemptId, dto); }
  @Post(':attemptId/submit') submit(@CurrentUser() user: AuthenticatedUser, @Param('attemptId') attemptId: string) { return this.attempts.submit(user, attemptId); }
}
