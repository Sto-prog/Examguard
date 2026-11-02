import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async examReport(user: AuthenticatedUser, examId: string) {
    const exam = await this.prisma.exam.findFirst({
      where: { id: examId, institutionId: user.institutionId },
      include: {
        unit: true,
        programmes: { select: { programmeId: true, programme: { select: { name: true } } } },
        assignments: { include: { lecturer: { include: { user: { select: { fullName: true, email: true } } } } } },
        attempts: {
          include: {
            student: { include: { user: { select: { fullName: true, email: true } } } },
            _count: { select: { events: true } },
          },
          orderBy: { startedAt: 'asc' },
        },
      },
    });
    if (!exam) throw new NotFoundException('Examination not found.');
    if (user.role === Role.LECTURER) {
      const lecturer = await this.prisma.lecturerProfile.findUnique({ where: { userId: user.id } });
      if (!lecturer || !exam.assignments.some((item) => item.lecturerId === lecturer.id)) throw new ForbiddenException();
    } else if (user.role !== Role.ADMIN) {
      throw new ForbiddenException();
    }

    const eligibleEnrollments = await this.prisma.studentUnitEnrollment.findMany({
      where: {
        status: 'CONFIRMED',
        programmeUnit: { unitId: exam.unitId, programmeId: { in: exam.programmes.map((item) => item.programmeId) } },
        student: { programmeId: { in: exam.programmes.map((item) => item.programmeId) } },
      },
      include: {
        student: { include: { user: { select: { fullName: true, email: true } } } },
        programmeUnit: { select: { yearOfStudy: true } },
      },
    });
    const eligibleStudents = new Map<string, { id: string; registrationNumber: string; fullName: string; email: string }>();
    for (const row of eligibleEnrollments) {
      if (row.student.yearOfStudy !== row.programmeUnit.yearOfStudy) continue;
      eligibleStudents.set(row.student.id, {
        id: row.student.id,
        registrationNumber: row.student.registrationNumber,
        fullName: row.student.user.fullName,
        email: row.student.user.email,
      });
    }
    const attemptByStudent = new Map(exam.attempts.map((attempt) => [attempt.studentId, attempt]));
    const studentRows = [...eligibleStudents.values()].map((student) => {
      const attempt = attemptByStudent.get(student.id);
      return {
        studentId: student.id,
        attemptId: attempt?.id ?? null,
        registrationNumber: student.registrationNumber,
        fullName: student.fullName,
        email: student.email,
        status: attempt?.status ?? 'ABSENT',
        startedAt: attempt?.startedAt ?? null,
        submittedAt: attempt?.submittedAt ?? null,
        proctoringEventCount: attempt?._count.events ?? 0,
      };
    });
    // Include any recorded attempt even if the student's enrolment was later amended.
    for (const attempt of exam.attempts) {
      if (eligibleStudents.has(attempt.studentId)) continue;
      studentRows.push({
        studentId: attempt.studentId,
        attemptId: attempt.id,
        registrationNumber: attempt.student.registrationNumber,
        fullName: attempt.student.user.fullName,
        email: attempt.student.user.email,
        status: attempt.status,
        startedAt: attempt.startedAt,
        submittedAt: attempt.submittedAt,
        proctoringEventCount: attempt._count.events,
      });
    }
    const absentCount = studentRows.filter((student) => student.status === 'ABSENT').length;
    const counts = {
      submitted: exam.attempts.filter((attempt) => ['SUBMITTED', 'AUTO_SUBMITTED'].includes(attempt.status)).length,
      terminated: exam.attempts.filter((attempt) => attempt.status === 'TERMINATED').length,
      underReview: exam.attempts.filter((attempt) => attempt.status === 'UNDER_REVIEW').length,
      inProgress: exam.attempts.filter((attempt) => attempt.status === 'IN_PROGRESS').length,
      absent: absentCount,
    };
    return {
      exam: { id: exam.id, title: exam.title, unit: exam.unit, programmes: exam.programmes.map((item) => item.programme.name), startsAt: exam.startsAt, endsAt: exam.endsAt, status: exam.status },
      counts,
      invigilators: exam.assignments.map((item) => ({ fullName: item.lecturer.user.fullName, email: item.lecturer.user.email, isLead: item.isLead })),
      students: studentRows,
    };
  }
}
