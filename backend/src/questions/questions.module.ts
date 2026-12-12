import { Module } from '@nestjs/common';
import { QuestionsController } from './questions.controller';
import { QuestionsService } from './questions.service';
import { QuestionBankController } from './question-bank.controller';
import { QuestionBankService } from './question-bank.service';
@Module({ controllers: [QuestionsController, QuestionBankController], providers: [QuestionsService, QuestionBankService] })
export class QuestionsModule {}
