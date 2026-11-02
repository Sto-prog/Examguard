import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AttemptStatus, ExamStatus, Role } from '@prisma/client';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../prisma/prisma.service';
import { SaveAnswerDto } from './dto';

@Injectable()
export class AttemptsService {
  constructor(private readonly prisma: PrismaService) {}

  private async student(user: AuthenticatedUser) {
    if (user.role !== Role.STUDENT) throw new ForbiddenException('Only students can start examination attempts.');
    const profile = await this.prisma.studentProfile.findUnique({ where: { userId: user.id } });
    if (!profile) throw new NotFoundException('Student profile not found.');
    return profile;
  }

  private async getOwnedAttempt(user: AuthenticatedUser, attemptId: string) {
    const student = await this.student(user);
    const attempt = await this.prisma.examAttempt.findFirst({
      where: { id: attemptId, studentId: student.id, exam: { institutionId: user.institutionId } },
      include: { exam: { include: { unit: true, questions: { orderBy: { position: 'asc' }, include: { options: { orderBy: { position: 'asc' }, select: { id: true, text: true, position: true } } } } } }, answers: true },
    });
    if (!attempt) throw new NotFoundException('Examination attempt not found.');
    return attempt;
  }

  private allowedUntil(attempt: { startedAt: Date; exam: { durationMinutes: number; endsAt: Date } }) {
    const durationEnd = new Date(attempt.startedAt.getTime() + attempt.exam.durationMinutes * 60_000);
    return durationEnd < attempt.exam.endsAt ? durationEnd : attempt.exam.endsAt;
  }

  async start(user: AuthenticatedUser, examId: string) {
    const student = await this.student(user);
    const exam = await this.prisma.exam.findFirst({
      where: { id: examId, institutionId: user.institutionId },
      include: { unit: true, programmes: { select: { programmeId: true } } },
    });
    if (!exam) throw new NotFoundException('Examination not found.');
    const enrollment = await this.prisma.studentUnitEnrollment.findFirst({
      where: { studentId: student.id, status: 'CONFIRMED', programmeUnit: { unitId: exam.unitId, programmeId: student.programmeId, yearOfStudy: student.yearOfStudy } },
    });
    if (!enrollment || !exam.programmes.some((entry) => entry.programmeId === student.programmeId)) throw new ForbiddenException('You are not registered for this examination unit and programme.');
    const now = new Date();
    if (exam.status !== ExamStatus.RELEASED || now < exam.startsAt || now >= exam.endsAt) {
      throw new ForbiddenException('This examination is not currently available.');
    }
    const existing = await this.prisma.examAttempt.findUnique({ where: { examId_studentId: { examId, studentId: student.id } } });
    if (existing) {
      if (existing.status !== AttemptStatus.IN_PROGRESS) throw new ForbiddenException('An attempt has already been completed or terminated.');
      return this.getAttemptPayload(user, existing.id);
    }
    const attempt = await this.prisma.examAttempt.create({ data: { examId, studentId: student.id } });
    return this.getAttemptPayload(user, attempt.id);
  }

  async get(user: AuthenticatedUser, attemptId: string) {
    return this.getAttemptPayload(user, attemptId);
  }

  private async getAttemptPayload(user: AuthenticatedUser, attemptId: string) {
    let attempt = await this.getOwnedAttempt(user, attemptId);
    let deadline = this.allowedUntil(attempt);
    if (attempt.status === AttemptStatus.IN_PROGRESS && Date.now() >= deadline.getTime()) {
      await this.prisma.examAttempt.updateMany({
        where: { id: attempt.id, status: AttemptStatus.IN_PROGRESS },
        data: { status: AttemptStatus.AUTO_SUBMITTED, submittedAt: deadline },
      });
      attempt = await this.getOwnedAttempt(user, attemptId);
      deadline = this.allowedUntil(attempt);
    }
    const remainingSeconds = Math.max(0, Math.floor((deadline.getTime() - Date.now()) / 1000));
    return {
      id: attempt.id,
      status: attempt.status,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      deadline,
      remainingSeconds,
      exam: {
        id: attempt.exam.id,
        title: attempt.exam.title,
        instructions: attempt.exam.instructions,
        durationMinutes: attempt.exam.durationMinutes,
        startsAt: attempt.exam.startsAt,
        endsAt: attempt.exam.endsAt,
        unit: attempt.exam.unit,
        questions: attempt.exam.questions,
      },
      answers: attempt.answers.map((answer) => ({ questionId: answer.questionId, answerText: answer.answerText, selectedOptionIds: answer.selectedOptionIds, savedAt: answer.savedAt })),
    };
  }

  async saveAnswer(user: AuthenticatedUser, attemptId: string, dto: SaveAnswerDto) {
    const attempt = await this.getOwnedAttempt(user, attemptId);
    this.assertAttemptWritable(attempt);
    const question = attempt.exam.questions.find((item) => item.id === dto.questionId);
    if (!question) throw new NotFoundException('Question does not belong to this examination.');
    const selectedIds = dto.selectedOptionIds ?? [];
    if (selectedIds.length && selectedIds.some((id) => !question.options.some((option) => option.id === id))) {
      throw new ForbiddenException('One or more selected options are invalid for this question.');
    }
    return this.prisma.studentAnswer.upsert({
      where: { attemptId_questionId: { attemptId, questionId: dto.questionId } },
      update: { answerText: dto.answerText ?? null, selectedOptionIds: selectedIds },
      create: { attemptId, questionId: dto.questionId, answerText: dto.answerText ?? null, selectedOptionIds: selectedIds },
      select: { id: true, questionId: true, answerText: true, selectedOptionIds: true, savedAt: true },
    });
  }

  async submit(user: AuthenticatedUser, attemptId: string) {
    const attempt = await this.getOwnedAttempt(user, attemptId);
    if (attempt.status !== AttemptStatus.IN_PROGRESS) return { id: attempt.id, status: attempt.status, submittedAt: attempt.submittedAt };
    const now = new Date();
    const timedOut = now >= this.allowedUntil(attempt);
    const updated = await this.prisma.examAttempt.update({
      where: { id: attempt.id },
      data: { status: timedOut ? AttemptStatus.AUTO_SUBMITTED : AttemptStatus.SUBMITTED, submittedAt: now },
      select: { id: true, status: true, submittedAt: true },
    });
    return updated;
  }

  private assertAttemptWritable(attempt: any) {
    if (attempt.status !== AttemptStatus.IN_PROGRESS) throw new ForbiddenException('This examination attempt is no longer accepting answers.');
    if (new Date() >= this.allowedUntil(attempt)) throw new ForbiddenException('The examination time has ended. Submit your attempt.');
  }
}
