import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { QuestionsService } from './questions.service';
@Controller('examinations/:examId/questions')
@UseGuards(AuthGuard('jwt'))
export class QuestionsController {
  constructor(private readonly questions: QuestionsService) {}
  @Get() list(@CurrentUser() user: AuthenticatedUser, @Param('examId') examId: string) { return this.questions.list(user, examId); }
}
