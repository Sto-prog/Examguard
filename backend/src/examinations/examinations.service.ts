import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ExamStatus, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { CreateExamDto } from './dto';

@Injectable()
export class ExaminationsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(user: AuthenticatedUser, dto: CreateExamDto) {
    if (user.role !== Role.LECTURER) throw new ForbiddenException();
    const lecturer = await this.prisma.lecturerProfile.findUnique({ where: { userId: user.id } });
    const unit = await this.prisma.unit.findFirst({ where: { id: dto.unitId, institutionId: user.institutionId } });
    if (!lecturer || !unit) throw new NotFoundException('Lecturer profile or unit not found.');
    const programmeIds = [...new Set(dto.programmeIds)];
    const programmeUnits = await this.prisma.programmeUnit.findMany({
      where: { unitId: unit.id, programmeId: { in: programmeIds }, programme: { institutionId: user.institutionId } },
      select: { programmeId: true },
    });
    if (!programmeIds.length || new Set(programmeUnits.map((row) => row.programmeId)).size !== programmeIds.length) {
      throw new ForbiddenException('Select programmes whose approved curriculum includes this unit.');
    }
    const start = new Date(dto.startsAt);
    const end = new Date(dto.endsAt);
    if (end <= start) throw new ForbiddenException('The examination end time must be after the start time.');
    if (dto.questions.length === 0) throw new ForbiddenException('An examination must contain at least one question.');
    for (const [index, question] of dto.questions.entries()) {
      if (question.type !== 'TEXT' && question.options.length < 2) throw new ForbiddenException(`Question ${index + 1} must contain at least two options.`);
      if (question.type === 'SINGLE_CHOICE' && question.options.filter((option) => option.isCorrect).length !== 1) throw new ForbiddenException(`Question ${index + 1} must have exactly one correct option.`);
      if (question.type === 'MULTIPLE_CHOICE' && question.options.every((option) => !option.isCorrect)) throw new ForbiddenException(`Question ${index + 1} must have at least one correct option.`);
    }
    return this.prisma.exam.create({
      data: {
        institutionId: user.institutionId,
        unitId: unit.id,
        createdById: user.id,
        title: dto.title.trim(),
        instructions: dto.instructions?.trim(),
        durationMinutes: dto.durationMinutes,
        startsAt: start,
        endsAt: end,
        status: ExamStatus.SCHEDULED,
        programmes: { create: programmeIds.map((programmeId) => ({ programmeId })) },
        questions: { create: dto.questions.map((question, index) => ({
          statement: question.statement.trim(), type: question.type, marks: question.marks, position: index + 1,
          options: { create: question.options.map((option, optionIndex) => ({ text: option.text.trim(), isCorrect: option.isCorrect, position: optionIndex + 1 })) },
        })) },
        assignments: { create: { lecturerId: lecturer.id, isLead: true } },
      },
      include: { unit: true, programmes: { include: { programme: { select: { id: true, name: true } } } }, questions: { include: { options: { select: { id: true, text: true, position: true } } }, orderBy: { position: 'asc' } }, assignments: true },
    });
  }

  async listForLecturer(user: AuthenticatedUser) {
    const lecturer = await this.prisma.lecturerProfile.findUnique({ where: { userId: user.id } });
    if (!lecturer) throw new NotFoundException('Lecturer profile not found.');
    return this.prisma.exam.findMany({
      where: { institutionId: user.institutionId, assignments: { some: { lecturerId: lecturer.id } } },
      include: { unit: true, programmes: { include: { programme: { select: { id: true, name: true } } } }, _count: { select: { attempts: true } } }, orderBy: { startsAt: 'desc' },
    });
  }

  async findOne(user: AuthenticatedUser, examId: string) {
    const exam = await this.prisma.exam.findFirst({
      where: { id: examId, institutionId: user.institutionId },
      include: { unit: true, programmes: { include: { programme: { select: { id: true, name: true } } } }, questions: { orderBy: { position: 'asc' }, include: { options: { orderBy: { position: 'asc' }, select: { id: true, text: true, position: true } } } }, assignments: { include: { lecturer: { include: { user: { select: { id: true, fullName: true } } } } } } },
    });
    if (!exam) throw new NotFoundException('Examination not found.');
    if (user.role === Role.STUDENT) {
      const student = await this.prisma.studentProfile.findUnique({ where: { userId: user.id } });
      const enrolled = student && await this.prisma.studentUnitEnrollment.findFirst({
        where: { studentId: student.id, status: 'CONFIRMED', programmeUnit: { unitId: exam.unitId, programmeId: student.programmeId, yearOfStudy: student.yearOfStudy } },
      });
      const now = new Date();
      if (!enrolled || !exam.programmes.some((entry) => entry.programmeId === student?.programmeId) || exam.status !== ExamStatus.RELEASED || now < exam.startsAt || now >= exam.endsAt) {
        throw new ForbiddenException('You are not eligible to view this examination outside its released examination period.');
      }
    } else if (user.role === Role.LECTURER) {
      const lecturer = await this.prisma.lecturerProfile.findUnique({ where: { userId: user.id } });
      if (!lecturer || !exam.assignments.some((assignment) => assignment.lecturerId === lecturer.id)) throw new ForbiddenException();
    }
    return exam;
  }

  async release(user: AuthenticatedUser, examId: string) {
    const lecturer = await this.prisma.lecturerProfile.findUnique({ where: { userId: user.id } });
    if (!lecturer) throw new ForbiddenException();
    const exam = await this.prisma.exam.findFirst({ where: { id: examId, institutionId: user.institutionId, assignments: { some: { lecturerId: lecturer.id } } } });
    if (!exam) throw new NotFoundException('Assigned examination not found.');
    if (![ExamStatus.SCHEDULED, ExamStatus.RELEASED].includes(exam.status)) throw new ForbiddenException('Only a scheduled examination can be released.');
    if (exam.endsAt <= new Date()) throw new ForbiddenException('The scheduled examination period has ended.');
    return this.prisma.exam.update({ where: { id: exam.id }, data: { status: ExamStatus.RELEASED, releasedAt: exam.releasedAt ?? new Date() } });
  }
}
