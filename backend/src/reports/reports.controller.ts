import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { ReportsService } from './reports.service';
@Controller('reports')
@UseGuards(AuthGuard('jwt'))
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}
  @Get('exams/:examId') exam(@CurrentUser() user: AuthenticatedUser, @Param('examId') examId: string) { return this.reports.examReport(user, examId); }
}
