import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { EventSeverity, Role } from '@prisma/client';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProctoringEventDto } from './dto';

@Injectable()
export class ProctoringService {
  constructor(private readonly prisma: PrismaService) {}

  async create(user: AuthenticatedUser, dto: CreateProctoringEventDto) {
    if (user.role !== Role.STUDENT) throw new ForbiddenException('Only the student session can submit its own monitoring events.');
    const student = await this.prisma.studentProfile.findUnique({ where: { userId: user.id } });
    const attempt = student && await this.prisma.examAttempt.findFirst({ where: { id: dto.attemptId, studentId: student.id, exam: { institutionId: user.institutionId } } });
    if (!attempt) throw new NotFoundException('Examination attempt not found.');
    if (!['IN_PROGRESS', 'UNDER_REVIEW'].includes(attempt.status)) throw new ForbiddenException('The examination attempt is not active.');
    const eventType = dto.eventType.trim().toUpperCase();
    const highSeverityEvents = new Set(['MULTIPLE_FACES', 'PHONE_DETECTED', 'SCREEN_CAPTURE_SHORTCUT']);
    const severity = highSeverityEvents.has(eventType) ? EventSeverity.HIGH : dto.severity;
    return this.prisma.proctoringEvent.create({
      data: {
        attemptId: attempt.id,
        eventType,
        severity,
        confidence: dto.confidence,
        message: dto.message.trim(),
        metadata: (dto.metadata ?? {}) as never,
      },
    });
  }

  async listForAttempt(user: AuthenticatedUser, attemptId: string) {
    if (user.role === Role.STUDENT) {
      const student = await this.prisma.studentProfile.findUnique({ where: { userId: user.id } });
      const owned = student && await this.prisma.examAttempt.findFirst({ where: { id: attemptId, studentId: student.id } });
      if (!owned) throw new NotFoundException('Examination attempt not found.');
    } else if (user.role === Role.LECTURER) {
      const lecturer = await this.prisma.lecturerProfile.findUnique({ where: { userId: user.id } });
      const assigned = lecturer && await this.prisma.invigilatorAssignment.findFirst({ where: { lecturerId: lecturer.id, exam: { attempts: { some: { id: attemptId } } } } });
      if (!assigned) throw new ForbiddenException('You are not assigned to this examination.');
    } else {
      const attempt = await this.prisma.examAttempt.findFirst({ where: { id: attemptId, exam: { institutionId: user.institutionId } } });
      if (!attempt) throw new NotFoundException('Examination attempt not found.');
    }
    return this.prisma.proctoringEvent.findMany({ where: { attemptId }, orderBy: { occurredAt: 'desc' }, take: 200 });
  }
}
