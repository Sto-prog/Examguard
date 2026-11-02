import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ExamStatus, Role } from '@prisma/client';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class QuestionsService {
  constructor(private readonly prisma: PrismaService) {}
  async list(user: AuthenticatedUser, examId: string) {
    const exam = await this.prisma.exam.findFirst({ where: { id: examId, institutionId: user.institutionId } });
    if (!exam) throw new NotFoundException('Examination not found.');
    if (user.role === Role.STUDENT) {
      const student = await this.prisma.studentProfile.findUnique({ where: { userId: user.id } });
      const enrollment = student && await this.prisma.studentUnitEnrollment.findFirst({ where: { studentId: student.id, status: 'CONFIRMED', programmeUnit: { unitId: exam.unitId, programmeId: student.programmeId, yearOfStudy: student.yearOfStudy } } });
      const now = new Date();
      if (!enrollment || exam.status !== ExamStatus.RELEASED || now < exam.startsAt || now >= exam.endsAt) throw new ForbiddenException('Questions are available only during the released examination period.');
    } else if (user.role === Role.LECTURER) {
      const lecturer = await this.prisma.lecturerProfile.findUnique({ where: { userId: user.id } });
      const assignment = lecturer && await this.prisma.invigilatorAssignment.findFirst({ where: { examId, lecturerId: lecturer.id } });
      if (!assignment) throw new ForbiddenException();
    } else if (user.role !== Role.ADMIN) {
      throw new ForbiddenException();
    }
    return this.prisma.examQuestion.findMany({ where: { examId }, orderBy: { position: 'asc' }, include: { options: { orderBy: { position: 'asc' }, select: { id: true, text: true, position: true } } } });
  }
}
