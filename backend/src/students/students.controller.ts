import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ArrayMinSize, IsArray, IsUUID } from 'class-validator';
import { AuthGuard } from '@nestjs/passport';
import { Role } from '@prisma/client';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { RolesGuard } from '../common/guards/roles.guard';
import { StudentsService } from './students.service';

class ConfirmUnitsDto { @IsArray() @ArrayMinSize(1) @IsUUID('4', { each: true }) programmeUnitIds!: string[]; }
@Controller('students')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles(Role.STUDENT)
export class StudentsController {
  constructor(private readonly students: StudentsService) {}
  @Get('me/dashboard') dashboard(@CurrentUser() user: AuthenticatedUser) { return this.students.dashboard(user.id); }
  @Get('me/units') units(@CurrentUser() user: AuthenticatedUser) { return this.students.myUnits(user.id); }
  @Post('me/units/confirm') confirm(@CurrentUser() user: AuthenticatedUser, @Body() dto: ConfirmUnitsDto) { return this.students.confirmUnits(user.id, dto.programmeUnitIds); }
  @Get('me/exams') exams(@CurrentUser() user: AuthenticatedUser) { return this.students.myExams(user.id); }
  @Get('me/results') results(@CurrentUser() user: AuthenticatedUser) { return this.students.myResults(user.id); }
  @Get('me/results/:attemptId/review') review(@CurrentUser() user: AuthenticatedUser, @Param('attemptId') attemptId: string) { return this.students.examReview(user.id, attemptId); }
}
