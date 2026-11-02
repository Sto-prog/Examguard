import { ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class InvigilationService {
  private readonly roomService: RoomServiceClient | null;
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService) {
    const url = config.get<string>('LIVEKIT_URL');
    const key = config.get<string>('LIVEKIT_API_KEY');
    const secret = config.get<string>('LIVEKIT_API_SECRET');
    this.roomService = url && key && secret ? new RoomServiceClient(url.replace(/^ws/, 'http'), key, secret) : null;
  }

  async token(user: AuthenticatedUser, examId: string) {
    const exam = await this.prisma.exam.findFirst({ where: { id: examId, institutionId: user.institutionId }, include: { assignments: { include: { lecturer: true } } } });
    if (!exam) throw new NotFoundException('Examination not found.');
    let participantRole: 'lecturer' | 'student';
    if (user.role === Role.LECTURER) {
      const lecturer = await this.prisma.lecturerProfile.findUnique({ where: { userId: user.id } });
      if (!lecturer || !exam.assignments.some((assignment) => assignment.lecturerId === lecturer.id)) throw new ForbiddenException('You are not assigned to this examination.');
      participantRole = 'lecturer';
    } else if (user.role === Role.STUDENT) {
      const student = await this.prisma.studentProfile.findUnique({ where: { userId: user.id } });
      const attempt = student && await this.prisma.examAttempt.findFirst({ where: { examId, studentId: student.id, status: 'IN_PROGRESS' } });
      if (!attempt) throw new ForbiddenException('Start your examination before joining its live room.');
      participantRole = 'student';
    } else {
      throw new ForbiddenException('This account cannot join an examination room.');
    }

    const livekitUrl = this.config.get<string>('LIVEKIT_URL');
    const apiKey = this.config.get<string>('LIVEKIT_API_KEY');
    const apiSecret = this.config.get<string>('LIVEKIT_API_SECRET');
    if (!livekitUrl || !apiKey || !apiSecret) throw new ServiceUnavailableException('Live video service has not been configured.');

    const roomName = `exam-${exam.id}`;
    await this.prisma.examRoomSession.upsert({
      where: { examId: exam.id },
      update: { isOpen: true, openedAt: new Date(), closedAt: null },
      create: { examId: exam.id, roomName, isOpen: true, openedAt: new Date() },
    });
    const access = new AccessToken(apiKey, apiSecret, {
      identity: user.id,
      name: user.fullName,
      ttl: '2h',
      metadata: JSON.stringify({ role: participantRole, userId: user.id }),
    });
    access.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });
    return { url: livekitUrl, token: await access.toJwt(), roomName, identity: user.id, role: participantRole };
  }

  async participants(user: AuthenticatedUser, examId: string) {
    const exam = await this.assignedExam(user, examId);
    if (!this.roomService) throw new ServiceUnavailableException('Live video service has not been configured.');
    return this.roomService.listParticipants(`exam-${exam.id}`);
  }

  async attempts(user: AuthenticatedUser, examId: string) {
    const exam = await this.assignedExam(user, examId);
    const rows = await this.prisma.examAttempt.findMany({
      where: { examId: exam.id },
      include: {
        student: { include: { user: { select: { id: true, fullName: true } } } },
        events: { select: { id: true, eventType: true, severity: true, occurredAt: true } },
      },
      orderBy: { startedAt: 'asc' },
    });
    return rows.map((attempt) => ({
      id: attempt.id,
      studentUserId: attempt.student.user.id,
      studentName: attempt.student.user.fullName,
      registrationNumber: attempt.student.registrationNumber,
      status: attempt.status,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      terminatedAt: attempt.terminatedAt,
      eventCount: attempt.events.length,
      highSeverityEventCount: attempt.events.filter((event) => ['HIGH', 'CRITICAL'].includes(event.severity)).length,
      events: attempt.events.slice(-20).reverse(),
    }));
  }

  async terminateAttempt(user: AuthenticatedUser, examId: string, studentUserId: string, reason: string) {
    const exam = await this.assignedExam(user, examId);
    const lecturer = await this.prisma.lecturerProfile.findUnique({ where: { userId: user.id } });
    const student = await this.prisma.studentProfile.findUnique({ where: { userId: studentUserId } });
    if (!lecturer || !student) throw new NotFoundException('Lecturer or student profile not found.');
    const attempt = await this.prisma.examAttempt.findUnique({ where: { examId_studentId: { examId: exam.id, studentId: student.id } } });
    if (!attempt) throw new NotFoundException('The student has no examination attempt for this paper.');
    if (attempt.status !== 'IN_PROGRESS') throw new ForbiddenException('Only an in-progress attempt can be terminated.');
    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.examAttempt.update({ where: { id: attempt.id }, data: { status: 'TERMINATED', terminatedAt: now } });
      await tx.invigilationAction.create({ data: { attemptId: attempt.id, lecturerId: lecturer.id, action: 'TERMINATE_ATTEMPT', reason: reason.trim() } });
      return updated;
    });
    return { id: result.id, status: result.status, terminatedAt: result.terminatedAt };
  }

  async muteParticipant(user: AuthenticatedUser, examId: string, identity: string, muted: boolean) {
    const exam = await this.assignedExam(user, examId);
    if (!this.roomService) throw new ServiceUnavailableException('Live video service has not been configured.');
    const participants = await this.roomService.listParticipants(`exam-${exam.id}`);
    const participant = participants.find((item) => item.identity === identity);
    if (!participant) throw new NotFoundException('Participant is not currently in the room.');
    const audioTrack = participant.tracks.find((track) => String(track.type).toLowerCase().includes('audio') || Number(track.type) === 1);
    if (!audioTrack) throw new NotFoundException('Participant has not published an audio track.');
    await this.roomService.mutePublishedTrack(`exam-${exam.id}`, identity, audioTrack.sid, muted);
    return { identity, muted };
  }

  private async assignedExam(user: AuthenticatedUser, examId: string) {
    if (user.role !== Role.LECTURER) throw new ForbiddenException('Only assigned lecturers can manage an examination room.');
    const lecturer = await this.prisma.lecturerProfile.findUnique({ where: { userId: user.id } });
    const exam = await this.prisma.exam.findFirst({ where: { id: examId, institutionId: user.institutionId, assignments: { some: { lecturerId: lecturer?.id } } } });
    if (!exam) throw new NotFoundException('Assigned examination not found.');
    return exam;
  }
}
