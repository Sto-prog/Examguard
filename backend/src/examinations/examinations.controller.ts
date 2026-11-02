import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { ExaminationsService } from './examinations.service';
import { CreateExamDto } from './dto';

@Controller('examinations')
@UseGuards(AuthGuard('jwt'))
export class ExaminationsController {
  constructor(private readonly examinations: ExaminationsService) {}
  @Post() create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateExamDto) { return this.examinations.create(user, dto); }
  @Get() list(@CurrentUser() user: AuthenticatedUser) { return this.examinations.listForLecturer(user); }
  @Get(':examId') one(@CurrentUser() user: AuthenticatedUser, @Param('examId') examId: string) { return this.examinations.findOne(user, examId); }
  @Patch(':examId/release') release(@CurrentUser() user: AuthenticatedUser, @Param('examId') examId: string) { return this.examinations.release(user, examId); }
}
