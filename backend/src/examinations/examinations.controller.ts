import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { ExaminationsService } from './examinations.service';
import { CreateExamDto, MarkAttemptDto } from './dto';

@Controller('examinations')
@UseGuards(AuthGuard('jwt'))
export class ExaminationsController {
  constructor(private readonly examinations: ExaminationsService) {}
  @Get('creation-options') creationOptions(@CurrentUser() user: AuthenticatedUser) { return this.examinations.creationOptions(user); }
  @Post() create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateExamDto) { return this.examinations.create(user, dto); }
  @Get('marking') markingExams(@CurrentUser() user: AuthenticatedUser) { return this.examinations.listMarkingExams(user); }
  @Get(':examId/submissions') submissions(@CurrentUser() user: AuthenticatedUser, @Param('examId') examId: string) { return this.examinations.getSubmissions(user, examId); }
  @Patch(':examId/submissions/:attemptId/mark') mark(@CurrentUser() user: AuthenticatedUser, @Param('examId') examId: string, @Param('attemptId') attemptId: string, @Body() dto: MarkAttemptDto) { return this.examinations.markSubmission(user, examId, attemptId, dto); }
  @Get() list(@CurrentUser() user: AuthenticatedUser) { return this.examinations.listForLecturer(user); }
  @Get(':examId') one(@CurrentUser() user: AuthenticatedUser, @Param('examId') examId: string) { return this.examinations.findOne(user, examId); }
  @Patch(':examId/release') release(@CurrentUser() user: AuthenticatedUser, @Param('examId') examId: string) { return this.examinations.release(user, examId); }
  @Post(':examId/share-passcode') sharePasscode(@CurrentUser() user: AuthenticatedUser, @Param('examId') examId: string) { return this.examinations.sharePasscode(user, examId); }
}
