import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Role } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { HmacExamGuard } from '../security/hmac-request.guard';
import { AttemptsService } from './attempts.service';
import { ExamPasscodeDto, SaveAnswerDto } from './dto';

@Controller('attempts')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles(Role.STUDENT)
export class AttemptsController {
  constructor(private readonly attempts: AttemptsService) {}

  @Post('exams/:examId/start')
  start(
    @CurrentUser() user: AuthenticatedUser,
    @Param('examId') examId: string,
    @Body() dto?: ExamPasscodeDto,
  ) {
    return this.attempts.start(user, examId, dto?.passcode);
  }

  @Post(':attemptId/session-keys')
  releaseSessionKeys(
    @CurrentUser() user: AuthenticatedUser,
    @Param('attemptId') attemptId: string,
    @Body() dto?: ExamPasscodeDto,
  ) {
    return this.attempts.releaseSessionKeys(user, attemptId, dto?.passcode);
  }

  @Get(':attemptId')
  get(@CurrentUser() user: AuthenticatedUser, @Param('attemptId') attemptId: string) {
    return this.attempts.get(user, attemptId);
  }

  @Get(':attemptId/questions/:index')
  @UseGuards(HmacExamGuard)
  getEncryptedQuestion(
    @CurrentUser() user: AuthenticatedUser,
    @Param('attemptId') attemptId: string,
    @Param('index', ParseIntPipe) index: number,
  ) {
    return this.attempts.getEncryptedQuestionAtIndex(user, attemptId, index);
  }

  @Patch(':attemptId/answers')
  @UseGuards(HmacExamGuard)
  answer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('attemptId') attemptId: string,
    @Body() dto: SaveAnswerDto,
  ) {
    return this.attempts.saveAnswer(user, attemptId, dto);
  }

  @Post(':attemptId/submit')
  @UseGuards(HmacExamGuard)
  submit(@CurrentUser() user: AuthenticatedUser, @Param('attemptId') attemptId: string) {
    return this.attempts.submit(user, attemptId);
  }
}
