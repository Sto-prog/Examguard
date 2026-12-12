import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { CreateExamFromBankDto, SaveQuestionBankItemDto } from './question-bank.dto';
import { QuestionBankService } from './question-bank.service';

@Controller('question-bank')
@UseGuards(AuthGuard('jwt'))
export class QuestionBankController {
  constructor(private readonly bank: QuestionBankService) {}

  @Get(':programmeUnitId') list(@CurrentUser() user: AuthenticatedUser, @Param('programmeUnitId') programmeUnitId: string) {
    return this.bank.list(user, programmeUnitId);
  }

  @Post(':programmeUnitId') create(@CurrentUser() user: AuthenticatedUser, @Param('programmeUnitId') programmeUnitId: string, @Body() dto: SaveQuestionBankItemDto) {
    return this.bank.create(user, programmeUnitId, dto);
  }

  @Patch(':programmeUnitId/:questionId') update(@CurrentUser() user: AuthenticatedUser, @Param('programmeUnitId') programmeUnitId: string, @Param('questionId') questionId: string, @Body() dto: SaveQuestionBankItemDto) {
    return this.bank.update(user, programmeUnitId, questionId, dto);
  }

  @Delete(':programmeUnitId/:questionId') remove(@CurrentUser() user: AuthenticatedUser, @Param('programmeUnitId') programmeUnitId: string, @Param('questionId') questionId: string) {
    return this.bank.remove(user, programmeUnitId, questionId);
  }

  @Post(':programmeUnitId/create-exam') createExam(@CurrentUser() user: AuthenticatedUser, @Param('programmeUnitId') programmeUnitId: string, @Body() dto: CreateExamFromBankDto) {
    return this.bank.createExam(user, programmeUnitId, dto);
  }
}
