import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { AttemptStatus, ExamStatus, Role } from '@prisma/client';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../prisma/prisma.service';
import { SaveAnswerDto } from './dto';
import { autoGradeObjectiveAttempt } from '../common/auto-grading';
import { ExamCryptoService } from '../security/exam-crypto.service';
import { syncStudentProgression } from '../utils/studentProgression';

@Injectable()
export class AttemptsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cryptoService: ExamCryptoService,
  ) {}

  private async student(user: AuthenticatedUser) {
    if (user.role !== Role.STUDENT) throw new ForbiddenException('Only students can start examination attempts.');
    const synced = await syncStudentProgression(this.prisma, user.id);
    const profile = await this.prisma.studentProfile.findUnique({ where: { userId: user.id } });
    if (!profile) throw new NotFoundException('Student profile not found.');
    return { ...profile, activeSemesterId: synced?.semesterId ?? null };
  }

  private async getOwnedAttempt(user: AuthenticatedUser, attemptId: string) {
    const student = await this.student(user);
    const attempt = await this.prisma.examAttempt.findFirst({
      where: { id: attemptId, studentId: student.id, exam: { institutionId: user.institutionId } },
      include: {
        exam: {
          include: {
            unit: true,
            questions: {
              orderBy: { position: 'asc' },
              include: {
                options: { orderBy: { position: 'asc' }, select: { id: true, text: true, position: true } },
              },
            },
          },
        },
        answers: true,
      },
    });
    if (!attempt) throw new NotFoundException('Examination attempt not found.');
    return attempt;
  }

  private shuffle<T>(items: T[]): T[] {
    const result = [...items];
    for (let index = result.length - 1; index > 0; index -= 1) {
      const swapIndex = randomInt(index + 1);
      [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
    }
    return result;
  }

  private assertValidExamPasscode(
    exam: { id: string; accessPasscodeHash?: string | null },
    passcode?: string,
  ) {
    if (!exam.accessPasscodeHash) return;
    if (!passcode || !passcode.trim()) {
      throw new ForbiddenException(
        'This examination is locked with an access key. Enter the unique passcode shared by your lecturer.',
      );
    }
    const valid = this.cryptoService.verifyExamPasscode(
      exam.id,
      passcode,
      exam.accessPasscodeHash,
    );
    if (!valid) {
      throw new ForbiddenException(
        'Invalid examination access key. Enter the exact passcode shared by your lecturer.',
      );
    }
  }

  private allowedUntil(attempt: { startedAt: Date; exam: { durationMinutes: number; endsAt: Date } }) {
    const durationEnd = new Date(attempt.startedAt.getTime() + attempt.exam.durationMinutes * 60_000);
    return durationEnd < attempt.exam.endsAt ? durationEnd : attempt.exam.endsAt;
  }

  async start(user: AuthenticatedUser, examId: string, passcode?: string) {
    const student = await this.student(user);
    const exam = await this.prisma.exam.findFirst({
      where: { id: examId, institutionId: user.institutionId },
      include: { unit: true, programmes: { select: { programmeId: true } } },
    });
    if (!exam) throw new NotFoundException('Examination not found.');
    const enrollment = await this.prisma.studentUnitEnrollment.findFirst({
      where: {
        studentId: student.id,
        status: 'CONFIRMED',
        programmeUnit: { unitId: exam.unitId, programmeId: student.programmeId, yearOfStudy: student.yearOfStudy, ...(student.activeSemesterId ? { semesterId: student.activeSemesterId } : {}) },
      },
    });
    if (!enrollment || !exam.programmes.some((entry) => entry.programmeId === student.programmeId)) {
      throw new ForbiddenException('You are not registered for this examination unit and programme.');
    }
    const now = new Date();
    if (exam.status !== ExamStatus.RELEASED || now < exam.startsAt || now >= exam.endsAt) {
      throw new ForbiddenException('This examination is not currently available.');
    }
    this.assertValidExamPasscode(exam, passcode);
    const existing = await this.prisma.examAttempt.findUnique({
      where: { examId_studentId: { examId, studentId: student.id } },
    });
    if (existing) {
      if (existing.status !== AttemptStatus.IN_PROGRESS) {
        throw new ForbiddenException('An attempt has already been completed or terminated.');
      }
      return this.getAttemptPayload(user, existing.id);
    }
    const questionRows = await this.prisma.examQuestion.findMany({ where: { examId }, select: { id: true } });
    const questionOrder = this.shuffle(questionRows.map((question) => question.id));
    try {
      const attempt = await this.prisma.examAttempt.create({
        data: { examId, studentId: student.id, questionOrder },
      });
      return this.getAttemptPayload(user, attempt.id);
    } catch (error) {
      const isUniqueConflict =
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: string }).code === 'P2002';
      if (!isUniqueConflict) throw error;

      const concurrentAttempt = await this.prisma.examAttempt.findUnique({
        where: { examId_studentId: { examId, studentId: student.id } },
        select: { id: true, status: true },
      });
      if (concurrentAttempt?.status === AttemptStatus.IN_PROGRESS) {
        return this.getAttemptPayload(user, concurrentAttempt.id);
      }
      if (concurrentAttempt) {
        throw new ForbiddenException(
          'You have already used your examination attempt. Contact the lecturer if you believe this is an error.',
        );
      }
      throw error;
    }
  }

  /**
   * Just-in-Time (JIT) session key release: derives attempt-scoped AES-256-GCM
   * and HMAC-SHA256 keys only while the attempt is IN_PROGRESS within exam time.
   */
  async releaseSessionKeys(user: AuthenticatedUser, attemptId: string, passcode?: string) {
    const attempt = await this.getOwnedAttempt(user, attemptId);
    if (attempt.status !== AttemptStatus.IN_PROGRESS) {
      throw new ForbiddenException('Session decryption keys are only issued for active attempts.');
    }
    const now = new Date();
    const deadline = this.allowedUntil(attempt);
    if (now < attempt.exam.startsAt || now >= deadline) {
      throw new ForbiddenException('Session decryption keys are outside the active examination window.');
    }
    this.assertValidExamPasscode(attempt.exam, passcode);

    await this.prisma.examAttemptSecurityState.upsert({
      where: { attemptId: attempt.id },
      update: { keyReleasedAt: now },
      create: {
        attemptId: attempt.id,
        studentId: attempt.studentId,
        examId: attempt.examId,
        lastSequence: 0,
        keyReleasedAt: now,
      },
    });

    const aesKey = this.cryptoService.deriveAttemptAesKey(attempt.examId, attempt.id, attempt.exam.accessPasscodeHash);
    const hmacKey = this.cryptoService.deriveAttemptHmacKey(attempt.examId, attempt.id);

    try {
      return {
        examId: attempt.examId,
        attemptId: attempt.id,
        aesKeyBase64: aesKey.toString('base64'),
        hmacKeyBase64: hmacKey.toString('base64'),
        expiresAt: deadline.toISOString(),
      };
    } finally {
      aesKey.fill(0);
      hmacKey.fill(0);
    }
  }

  /**
   * Delivers ONLY the single encrypted question at `orderIndex` (0-based)
   * encrypted with AES-256-GCM (12-byte random IV + 16-byte auth tag).
   */
  async getEncryptedQuestionAtIndex(user: AuthenticatedUser, attemptId: string, orderIndex: number) {
    const attempt = await this.getOwnedAttempt(user, attemptId);
    this.assertAttemptWritable(attempt);

    if (!Number.isInteger(orderIndex) || orderIndex < 0 || orderIndex >= attempt.questionOrder.length) {
      throw new NotFoundException('Requested examination question index is out of range.');
    }

    const targetQuestionId = attempt.questionOrder[orderIndex];
    const question = attempt.exam.questions.find((q) => q.id === targetQuestionId);
    if (!question) {
      throw new NotFoundException('Examination question not found.');
    }

    const plaintextPayload =
      question.isEncrypted && question.encryptedPayload && question.payloadIv
        ? this.cryptoService.decryptQuestionAtRest(attempt.examId, question.id, {
            ciphertextWithTagBase64: question.encryptedPayload,
            ivBase64: question.payloadIv,
          })
        : {
            statement: question.statement,
            options: question.options.map((opt) => ({
              id: opt.id,
              text: opt.text,
              position: opt.position,
            })),
          };

    const transportBlob = this.cryptoService.encryptQuestionForAttempt(
      attempt.examId,
      attempt.id,
      question.id,
      plaintextPayload,
      attempt.exam.accessPasscodeHash,
    );

    return {
      questionId: question.id,
      examId: attempt.examId,
      orderIndex,
      position: orderIndex + 1,
      type: question.type,
      marks: question.marks,
      ciphertextWithTagBase64: transportBlob.ciphertextWithTagBase64,
      ivBase64: transportBlob.ivBase64,
    };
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
      await autoGradeObjectiveAttempt(this.prisma, attempt.id, this.cryptoService);
      attempt = await this.getOwnedAttempt(user, attemptId);
      deadline = this.allowedUntil(attempt);
    }
    let orderedIds = attempt.questionOrder;
    const availableIds = attempt.exam.questions.map((question) => question.id);
    if (orderedIds.length !== availableIds.length || availableIds.some((id) => !orderedIds.includes(id))) {
      orderedIds = this.shuffle(availableIds);
      await this.prisma.examAttempt.update({ where: { id: attempt.id }, data: { questionOrder: orderedIds } });
    }
    const questionById = new Map(attempt.exam.questions.map((question) => [question.id, question]));
    const orderedQuestions = orderedIds
      .map((id) => questionById.get(id))
      .filter((question): question is NonNullable<typeof question> => Boolean(question));
    const refreshed = await this.prisma.examAttempt.findUnique({
      where: { id: attempt.id },
      select: { totalMarks: true, markedAt: true },
    });
    const remainingSeconds = Math.max(0, Math.floor((deadline.getTime() - Date.now()) / 1000));

    // Return ONLY structural metadata for navigation — zero plaintext question statements or options!
    return {
      id: attempt.id,
      status: attempt.status,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      totalMarks: refreshed?.totalMarks ?? attempt.totalMarks,
      markedAt: refreshed?.markedAt ?? attempt.markedAt,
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
        questions: orderedQuestions.map((question, index) => ({
          id: question.id,
          statement: '',
          type: question.type,
          marks: question.marks,
          position: index + 1,
          options: [],
          encrypted: true,
        })),
      },
      answers: attempt.answers.map((answer) => ({
        questionId: answer.questionId,
        answerText: answer.answerText,
        selectedOptionIds: answer.selectedOptionIds,
        savedAt: answer.savedAt,
      })),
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
    if (attempt.status !== AttemptStatus.IN_PROGRESS) {
      return { id: attempt.id, status: attempt.status, submittedAt: attempt.submittedAt };
    }
    const now = new Date();
    const timedOut = now >= this.allowedUntil(attempt);
    const updated = await this.prisma.examAttempt.update({
      where: { id: attempt.id },
      data: { status: timedOut ? AttemptStatus.AUTO_SUBMITTED : AttemptStatus.SUBMITTED, submittedAt: now },
      select: { id: true, status: true, submittedAt: true },
    });
    await autoGradeObjectiveAttempt(this.prisma, attempt.id, this.cryptoService);
    const graded = await this.prisma.examAttempt.findUnique({
      where: { id: attempt.id },
      select: { totalMarks: true, markedAt: true },
    });
    return { ...updated, totalMarks: graded?.totalMarks ?? null, markedAt: graded?.markedAt ?? null };
  }

  private assertAttemptWritable(attempt: { status: AttemptStatus; startedAt: Date; exam: { durationMinutes: number; endsAt: Date } }) {
    if (attempt.status !== AttemptStatus.IN_PROGRESS) {
      throw new ForbiddenException('This examination attempt is no longer accepting answers.');
    }
    if (new Date() >= this.allowedUntil(attempt)) {
      throw new ForbiddenException('The examination time has ended. Submit your attempt.');
    }
  }
}
