import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class LecturersService {
  constructor(private readonly prisma: PrismaService) {}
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
    const now = new Date();
    const exams = assignments.map(({ exam, isLead }) => ({
      id: exam.id, title: exam.title, unit: exam.unit, status: exam.status,
      startsAt: exam.startsAt, endsAt: exam.endsAt, durationMinutes: exam.durationMinutes,
      registeredAttempts: exam._count.attempts, isLead,
      isOngoing: exam.status === 'RELEASED' && now >= exam.startsAt && now <= exam.endsAt,
    }));
    return { totalAssignments: exams.length, ongoingCount: exams.filter((exam) => exam.isOngoing).length, exams };
  }
  async myAssignments(userId: string) {
    const profile = await this.profile(userId);
    return this.prisma.invigilatorAssignment.findMany({
      where: { lecturerId: profile.id },
      include: { exam: { include: { unit: true, programmes: { include: { programme: { select: { name: true } } } }, _count: { select: { attempts: true } } } } },
      orderBy: { exam: { startsAt: 'asc' } },
    });
  }
}
