import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class StudentsService {
  constructor(private readonly prisma: PrismaService) {}

  private async profile(userId: string) {
    const profile = await this.prisma.studentProfile.findUnique({ where: { userId }, include: { programme: true } });
    if (!profile) throw new NotFoundException('Student profile not found.');
    return profile;
  }

  async dashboard(userId: string) {
    const profile = await this.profile(userId);
    const [units, exams] = await Promise.all([
      this.prisma.studentUnitEnrollment.count({ where: { studentId: profile.id, status: 'CONFIRMED' } }),
      this.prisma.exam.findMany({
        where: { programmes: { some: { programmeId: profile.programmeId } }, unit: { programmeUnits: { some: { programmeId: profile.programmeId, yearOfStudy: profile.yearOfStudy, enrollments: { some: { studentId: profile.id, status: 'CONFIRMED' } } } } }, status: { in: ['SCHEDULED', 'RELEASED'] }, endsAt: { gte: new Date() } },
        orderBy: { startsAt: 'asc' }, take: 5,
        select: { id: true, title: true, status: true, startsAt: true, endsAt: true, durationMinutes: true, unit: { select: { code: true, name: true } } },
      }),
    ]);
    return { profile, confirmedUnitCount: units, upcomingExams: exams };
  }

  async myUnits(userId: string) {
    const profile = await this.profile(userId);
    const rows = await this.prisma.programmeUnit.findMany({
      where: { programmeId: profile.programmeId, yearOfStudy: profile.yearOfStudy },
      include: { unit: { select: { id: true, code: true, name: true, description: true } }, semester: { select: { id: true, name: true } }, enrollments: { where: { studentId: profile.id }, select: { id: true, status: true } } },
      orderBy: { unit: { code: 'asc' } },
    });
    return rows.map((row) => ({
      programmeUnitId: row.id,
      unit: row.unit,
      semester: row.semester,
      status: row.enrollments[0]?.status ?? 'NOT_CONFIRMED',
    }));
  }

  async confirmUnits(userId: string, programmeUnitIds: string[]) {
    const profile = await this.profile(userId);
    const uniqueIds = [...new Set(programmeUnitIds)];
    const valid = await this.prisma.programmeUnit.findMany({
      where: { id: { in: uniqueIds }, programmeId: profile.programmeId, yearOfStudy: profile.yearOfStudy },
      select: { id: true },
    });
    if (valid.length !== uniqueIds.length) throw new ForbiddenException('One or more selected units are not part of your registered programme and year.');
    await this.prisma.$transaction(async (tx) => {
      await tx.studentUnitEnrollment.updateMany({ where: { studentId: profile.id, programmeUnitId: { notIn: uniqueIds } }, data: { status: 'REJECTED' } });
      for (const id of uniqueIds) {
        await tx.studentUnitEnrollment.upsert({
          where: { studentId_programmeUnitId: { studentId: profile.id, programmeUnitId: id } },
          update: { status: 'CONFIRMED', confirmedAt: new Date() },
          create: { studentId: profile.id, programmeUnitId: id, status: 'CONFIRMED', confirmedAt: new Date() },
        });
      }
      await tx.studentProfile.update({ where: { id: profile.id }, data: { unitConfirmationCompletedAt: new Date() } });
    });
    return this.myUnits(userId);
  }

  async myExams(userId: string) {
    const profile = await this.profile(userId);
    const now = new Date();
    const exams = await this.prisma.exam.findMany({
      where: { programmes: { some: { programmeId: profile.programmeId } }, unit: { programmeUnits: { some: { programmeId: profile.programmeId, yearOfStudy: profile.yearOfStudy, enrollments: { some: { studentId: profile.id, status: 'CONFIRMED' } } } } }, status: { in: ['SCHEDULED', 'RELEASED', 'COMPLETED'] } },
      include: { unit: { select: { id: true, code: true, name: true } }, attempts: { where: { studentId: profile.id }, select: { id: true, status: true, startedAt: true, submittedAt: true } } },
      orderBy: { startsAt: 'asc' },
    });
    return exams.map((exam) => {
      const attempt = exam.attempts[0] ?? null;
      let displayStatus = 'UPCOMING';
      if (attempt?.status === 'SUBMITTED' || attempt?.status === 'AUTO_SUBMITTED') displayStatus = 'COMPLETED';
      else if (attempt?.status === 'TERMINATED' || attempt?.status === 'UNDER_REVIEW') displayStatus = 'UNDER_REVIEW';
      else if (exam.status === 'RELEASED' && now >= exam.startsAt && now <= exam.endsAt) displayStatus = 'ONGOING';
      else if (now > exam.endsAt) displayStatus = 'NOT_SAT';
      return { id: exam.id, title: exam.title, unit: exam.unit, startsAt: exam.startsAt, endsAt: exam.endsAt, durationMinutes: exam.durationMinutes, status: exam.status, displayStatus, attempt };
    });
  }
}
