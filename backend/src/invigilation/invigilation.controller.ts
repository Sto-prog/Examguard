import { Body, Controller, Get, Headers, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { InvigilationService } from './invigilation.service';
import { MuteParticipantDto, TerminateAttemptDto, TerminateExamDto } from './dto';

@Controller('invigilation')
@UseGuards(AuthGuard('jwt'))
export class InvigilationController {
  constructor(private readonly invigilation: InvigilationService) {}
  @Post('exams/:examId/token') token(@CurrentUser() user: AuthenticatedUser, @Param('examId') examId: string, @Headers('origin') origin?: string) { return this.invigilation.token(user, examId, origin); }
  @Get('exams/:examId/participants') participants(@CurrentUser() user: AuthenticatedUser, @Param('examId') examId: string) { return this.invigilation.participants(user, examId); }
  @Get('exams/:examId/attempts') attempts(@CurrentUser() user: AuthenticatedUser, @Param('examId') examId: string) { return this.invigilation.attempts(user, examId); }
  @Patch('exams/:examId/terminate') terminateExam(@CurrentUser() user: AuthenticatedUser, @Param('examId') examId: string, @Body() dto: TerminateExamDto) { return this.invigilation.terminateExam(user, examId, dto.reason); }
  @Patch('exams/:examId/students/:studentUserId/terminate') terminate(@CurrentUser() user: AuthenticatedUser, @Param('examId') examId: string, @Param('studentUserId') studentUserId: string, @Body() dto: TerminateAttemptDto) { return this.invigilation.terminateAttempt(user, examId, studentUserId, dto.reason); }
  @Patch('exams/:examId/participants/:identity/mute') mute(@CurrentUser() user: AuthenticatedUser, @Param('examId') examId: string, @Param('identity') identity: string, @Body() dto: MuteParticipantDto) { return this.invigilation.muteParticipant(user, examId, identity, dto.muted); }
}
