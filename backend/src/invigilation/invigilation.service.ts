import { ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../prisma/prisma.service';
import { autoGradeObjectiveAttempt } from '../common/auto-grading';

@Injectable()
export class InvigilationService {
  private readonly roomService: RoomServiceClient | null;
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService) {
    const url = config.get<string>('LIVEKIT_URL');
    const key = config.get<string>('LIVEKIT_API_KEY');
    const secret = config.get<string>('LIVEKIT_API_SECRET');
    this.roomService = url && key && secret ? new RoomServiceClient(url.replace(/^ws/, 'http'), key, secret) : null;
  }

  async token(user: AuthenticatedUser, examId: string, requestOrigin?: string) {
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
    let originClientUrl = '';
    if (requestOrigin) {
      try {
        const frontend = new URL(requestOrigin);
        const websocketProtocol = frontend.protocol === 'https:' ? 'wss:' : 'ws:';
        originClientUrl = `${websocketProtocol}//${frontend.host}`;
      } catch { /* Fall back to configured LiveKit browser URL. */ }
    }
    // Prefer an explicit browser URL during localhost development. This lets
    // a local browser connect straight to localhost:7880 instead of routing
    // LiveKit WebSockets through Vite (which can log noisy writeAfterFIN errors
    // when a room disconnects). Leave LIVEKIT_CLIENT_URL empty for same-origin
    // proxying when testing from other devices or behind HTTPS in production.
    const configuredClientUrl = this.config.get<string>('LIVEKIT_CLIENT_URL')?.trim();
    const isLocalhostBrowser = Boolean(requestOrigin && (() => {
      try {
        const hostname = new URL(requestOrigin).hostname.toLowerCase();
        return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
      } catch { return false; }
    })());
    const localDirectUrl = isLocalhostBrowser
      ? (requestOrigin && new URL(requestOrigin).hostname === '127.0.0.1' ? 'ws://127.0.0.1:7880' : 'ws://localhost:7880')
      : '';
    const clientUrl = configuredClientUrl || localDirectUrl || originClientUrl || livekitUrl || '';
    if (configuredClientUrl) console.info(`LiveKit browser signaling will use configured client URL: ${configuredClientUrl}`);
    else if (localDirectUrl) console.info(`LiveKit browser signaling will connect directly to the local server: ${localDirectUrl}`);
    else if (originClientUrl) console.info(`LiveKit browser signaling will use the same-origin WebSocket proxy: ${originClientUrl}`);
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
    return { url: clientUrl, token: await access.toJwt(), roomName, identity: user.id, role: participantRole };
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

  async terminateExam(user: AuthenticatedUser, examId: string, reason: string) {
    const exam = await this.assignedExam(user, examId);
    if (exam.status === 'CANCELLED' || exam.status === 'COMPLETED') {
      throw new ForbiddenException('This examination has already ended.');
    }
    const lecturer = await this.prisma.lecturerProfile.findUnique({ where: { userId: user.id } });
    if (!lecturer) throw new NotFoundException('Lecturer profile not found.');

    const programmeRows = await this.prisma.examProgramme.findMany({ where: { examId: exam.id }, select: { programmeId: true } });
    const programmeUnits = programmeRows.length ? await this.prisma.programmeUnit.findMany({
      where: { unitId: exam.unitId, programmeId: { in: programmeRows.map((row) => row.programmeId) } },
      select: { id: true },
    }) : [];
    const enrollments = programmeUnits.length ? await this.prisma.studentUnitEnrollment.findMany({
      where: { programmeUnitId: { in: programmeUnits.map((row) => row.id) }, status: 'CONFIRMED' },
      select: { student: { select: { userId: true } } },
    }) : [];
    const studentUserIds = [...new Set(enrollments.map((row) => row.student.userId))];
    const now = new Date();
    const roomName = `exam-${exam.id}`;

    const activeAttemptIds = await this.prisma.$transaction(async (tx) => {
      const changed = await tx.exam.updateMany({
        where: { id: exam.id, status: { in: ['SCHEDULED', 'RELEASED'] } },
        data: { status: 'CANCELLED' },
      });
      if (changed.count !== 1) throw new ForbiddenException('This examination has already ended or is no longer available.');

      const activeAttempts = await tx.examAttempt.findMany({
        where: { examId: exam.id, status: 'IN_PROGRESS' },
        select: { id: true },
      });
      await tx.examAttempt.updateMany({
        where: { examId: exam.id, status: 'IN_PROGRESS' },
        data: { status: 'TERMINATED', terminatedAt: now, submittedAt: now },
      });
      await tx.examRoomSession.updateMany({ where: { examId: exam.id }, data: { isOpen: false, closedAt: now } });
      if (activeAttempts.length) {
        await tx.invigilationAction.createMany({
          data: activeAttempts.map((attempt) => ({
            attemptId: attempt.id,
            lecturerId: lecturer.id,
            action: 'TERMINATE_EXAM',
            reason: reason.trim(),
            metadata: { examId: exam.id },
          })),
        });
      }
      if (studentUserIds.length) {
        await tx.notification.createMany({
          data: studentUserIds.map((studentUserId) => ({
            userId: studentUserId,
            type: 'EXAM_TERMINATED',
            entityType: 'Examination',
            entityId: exam.id,
            metadata: { examId: exam.id },
            title: 'Examination terminated',
            message: `${exam.title} has been ended by the lecturer. Reason: ${reason.trim()}`,
          })),
        });
      }
      return activeAttempts.map((attempt) => attempt.id);
    });

    // Grade objective answers that were already saved. Any written questions
    // remain unmarked and are shown as pending in the student's results area.
    for (const attemptId of activeAttemptIds) await autoGradeObjectiveAttempt(this.prisma, attemptId);

    let roomClosed = false;
    if (this.roomService) {
      try {
        await this.roomService.deleteRoom(roomName);
        roomClosed = true;
      } catch (error) {
        // The database remains authoritative if a room was never created or
        // the SFU is temporarily unavailable.
        console.warn(`Unable to delete LiveKit room ${roomName}:`, error);
      }
    }

    return {
      examId: exam.id,
      status: 'CANCELLED',
      terminatedAttempts: activeAttemptIds.length,
      notifiedStudents: studentUserIds.length,
      roomClosed,
      terminatedAt: now,
    };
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
