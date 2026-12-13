import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ExamCryptoService } from '../security/exam-crypto.service';

@Injectable()
export class LecturersService {
  constructor(private readonly prisma: PrismaService, private readonly cryptoService: ExamCryptoService) {}
  private resolveExamAccessKey(exam: { id: string; encryptedPasscode?: string | null; passcodeIv?: string | null }): string | null {
    if (!exam.encryptedPasscode || !exam.passcodeIv) return null;
    try {
      return this.cryptoService.decryptExamPasscode(exam.id, {
        ciphertextWithTagBase64: exam.encryptedPasscode,
        ivBase64: exam.passcodeIv,
      });
    } catch {
      return null;
    }
  }

  private async profile(userId: string) {
    const profile = await this.prisma.lecturerProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('Lecturer profile not found.');
    return profile;
  }
  async dashboard(userId: string) {
    const profile = await this.profile(userId);
    const assignments = await this.prisma.invigilatorAssignment.findMany({
      where: { lecturerId: profile.id },
      include: { exam: { include: { unit: true, programmes: { include: { programme: { select: { name: true } } } }, _count: { select: { attempts: true } } } } },
      orderBy: { exam: { startsAt: 'asc' } },
    });
    const [unitAssignments, notifications] = await Promise.all([
      this.prisma.programmeUnitLecturer.findMany({
        where: { lecturerId: profile.id },
        include: { programmeUnit: { include: { programme: { include: { school: true } }, unit: true, semester: { include: { academicYear: true } } } }, assignedByCod: { include: { user: { select: { fullName: true } } } } },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.notification.findMany({
        where: { userId, },
        orderBy: { createdAt: 'desc' },
        take: 8,
        select: { id: true, type: true, entityType: true, entityId: true, messageId: true, metadata: true, title: true, message: true, readAt: true, createdAt: true },
      }),
    ]);
    const now = new Date();
    const exams = assignments.map(({ exam, isLead }) => ({
      id: exam.id, title: exam.title, unit: exam.unit, status: exam.status,
      startsAt: exam.startsAt, endsAt: exam.endsAt, durationMinutes: exam.durationMinutes,
      registeredAttempts: exam._count.attempts, isLead, accessKey: this.resolveExamAccessKey(exam), passcodeSharedAt: exam.passcodeSharedAt,
      isOngoing: exam.status === 'RELEASED' && now >= exam.startsAt && now <= exam.endsAt,
    }));
    return { totalAssignments: exams.length, ongoingCount: exams.filter((exam) => exam.isOngoing).length, exams, unitAssignments, notifications };
  }
  async myUnits(userId: string) {
    const profile = await this.profile(userId);
    const assignments = await this.prisma.programmeUnitLecturer.findMany({
      where: { lecturerId: profile.id },
      include: {
        programmeUnit: {
          include: {
            programme: { include: { school: true } },
            unit: true,
            semester: { include: { academicYear: true } },
          },
        },
        assignedByCod: { include: { user: { select: { fullName: true } } } },
      },
      orderBy: [{ programmeUnit: { unit: { code: 'asc' } } }, { programmeUnit: { programme: { name: 'asc' } } }],
    });
    return assignments.map((assignment) => ({
      id: assignment.id,
      programmeUnitId: assignment.programmeUnitId,
      assignedAt: assignment.updatedAt,
      assignedBy: assignment.assignedByCod.user.fullName,
      programmeUnit: {
        id: assignment.programmeUnit.id,
        yearOfStudy: assignment.programmeUnit.yearOfStudy,
        programme: { id: assignment.programmeUnit.programme.id, name: assignment.programmeUnit.programme.name, school: assignment.programmeUnit.programme.school.name },
        unit: { id: assignment.programmeUnit.unit.id, code: assignment.programmeUnit.unit.code, name: assignment.programmeUnit.unit.name },
        semester: assignment.programmeUnit.semester ? { id: assignment.programmeUnit.semester.id, name: assignment.programmeUnit.semester.name, academicYear: assignment.programmeUnit.semester.academicYear.name, startsAt: assignment.programmeUnit.semester.startsAt, endsAt: assignment.programmeUnit.semester.endsAt } : null,
      },
    }));
  }

  async myAssignments(userId: string) {
    const profile = await this.profile(userId);
    const rows = await this.prisma.invigilatorAssignment.findMany({
      where: { lecturerId: profile.id },
      include: { exam: { include: { unit: true, programmes: { include: { programme: { select: { name: true } } } }, _count: { select: { attempts: true } } } } },
      orderBy: { exam: { startsAt: 'asc' } },
    });
    return rows.map((row) => {
      const { accessPasscodeHash: _h, encryptedPasscode: _e, passcodeIv: _i, ...safeExam } = row.exam;
      return {
        ...row,
        exam: {
          ...safeExam,
          accessKey: this.resolveExamAccessKey(row.exam),
        },
      };
    });
  }
}
