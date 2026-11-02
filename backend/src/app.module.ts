import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { InstitutionsModule } from './institutions/institutions.module';
import { AcademicsModule } from './academics/academics.module';
import { StudentsModule } from './students/students.module';
import { LecturersModule } from './lecturers/lecturers.module';
import { ExaminationsModule } from './examinations/examinations.module';
import { QuestionsModule } from './questions/questions.module';
import { AttemptsModule } from './attempts/attempts.module';
import { ProctoringModule } from './proctoring/proctoring.module';
import { InvigilationModule } from './invigilation/invigilation.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ReportsModule } from './reports/reports.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    AuthModule,
    UsersModule,
    InstitutionsModule,
    AcademicsModule,
    StudentsModule,
    LecturersModule,
    ExaminationsModule,
    QuestionsModule,
    AttemptsModule,
    ProctoringModule,
    InvigilationModule,
    NotificationsModule,
    ReportsModule,
  ],
})
export class AppModule {}
