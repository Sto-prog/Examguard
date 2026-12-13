import { QuestionType } from '@prisma/client';
import { ExamCryptoService } from '../security/exam-crypto.service';
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { syncStudentProgression } from '../utils/studentProgression';

@Injectable()
export class StudentsService {
  constructor(private readonly prisma: PrismaService, private readonly cryptoService: ExamCryptoService) {}

  private async profile(userId: string) {
    const synced = await syncStudentProgression(this.prisma, userId);
    const profile = await this.prisma.studentProfile.findUnique({
      where: { userId },
      include: { programme: true },
    });
    if (!profile) throw new NotFoundException('Student profile not found.');
    return {
      ...profile,
      activeSemesterId: synced?.semesterId ?? null,
    };
  }

  async dashboard(userId: string) {
    const profile = await this.profile(userId);
    const semesterScope = profile.activeSemesterId ? { semesterId: profile.activeSemesterId } : {};

    const [units, exams] = await Promise.all([
      this.prisma.studentUnitEnrollment.count({
        where: {
          studentId: profile.id,
          status: 'CONFIRMED',
          programmeUnit: {
            programmeId: profile.programmeId,
            yearOfStudy: profile.yearOfStudy,
            ...semesterScope,
          },
        },
      }),
      this.prisma.exam.findMany({
        where: {
          programmes: { some: { programmeId: profile.programmeId } },
          unit: {
            programmeUnits: {
              some: {
                programmeId: profile.programmeId,
                yearOfStudy: profile.yearOfStudy,
                ...semesterScope,
                enrollments: { some: { studentId: profile.id, status: 'CONFIRMED' } },
              },
            },
          },
          status: { in: ['SCHEDULED', 'RELEASED'] },
          endsAt: { gte: new Date() },
        },
        orderBy: { startsAt: 'asc' },
        take: 5,
        select: {
          id: true,
          title: true,
          status: true,
          startsAt: true,
          endsAt: true,
          durationMinutes: true,
          unit: { select: { code: true, name: true } },
        },
      }),
    ]);
    return { profile, confirmedUnitCount: units, upcomingExams: exams };
  }

  async myUnits(userId: string) {
    const profile = await this.profile(userId);
    const semesterScope = profile.activeSemesterId ? { semesterId: profile.activeSemesterId } : {};

    const rows = await this.prisma.programmeUnit.findMany({
      where: {
        programmeId: profile.programmeId,
        yearOfStudy: profile.yearOfStudy,
        ...semesterScope,
      },
      include: {
        unit: { select: { id: true, code: true, name: true, description: true } },
        semester: { select: { id: true, name: true } },
        enrollments: { where: { studentId: profile.id }, select: { id: true, status: true } },
      },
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
    const semesterScope = profile.activeSemesterId ? { semesterId: profile.activeSemesterId } : {};
    const uniqueIds = [...new Set(programmeUnitIds)];

    const valid = await this.prisma.programmeUnit.findMany({
      where: {
        id: { in: uniqueIds },
        programmeId: profile.programmeId,
        yearOfStudy: profile.yearOfStudy,
        ...semesterScope,
      },
      select: { id: true },
    });
    if (valid.length !== uniqueIds.length) {
      throw new ForbiddenException(
        'One or more selected units are not part of your registered programme, year, and current semester.',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.studentUnitEnrollment.updateMany({
        where: { studentId: profile.id, programmeUnitId: { notIn: uniqueIds } },
        data: { status: 'REJECTED' },
      });
      for (const id of uniqueIds) {
        await tx.studentUnitEnrollment.upsert({
          where: { studentId_programmeUnitId: { studentId: profile.id, programmeUnitId: id } },
          update: { status: 'CONFIRMED', confirmedAt: new Date() },
          create: { studentId: profile.id, programmeUnitId: id, status: 'CONFIRMED', confirmedAt: new Date() },
        });
      }
      await tx.studentProfile.update({
        where: { id: profile.id },
        data: { unitConfirmationCompletedAt: new Date() },
      });
    });
    return this.myUnits(userId);
  }

  async myExams(userId: string) {
    const profile = await this.profile(userId);
    const semesterScope = profile.activeSemesterId ? { semesterId: profile.activeSemesterId } : {};
    const now = new Date();

    const exams = await this.prisma.exam.findMany({
      where: {
        programmes: { some: { programmeId: profile.programmeId } },
        unit: {
          programmeUnits: {
            some: {
              programmeId: profile.programmeId,
              yearOfStudy: profile.yearOfStudy,
              ...semesterScope,
              enrollments: { some: { studentId: profile.id, status: 'CONFIRMED' } },
            },
          },
        },
        status: { in: ['SCHEDULED', 'RELEASED', 'COMPLETED', 'CANCELLED'] },
      },
      include: {
        unit: { select: { id: true, code: true, name: true } },
        attempts: {
          where: { studentId: profile.id },
          select: { id: true, status: true, startedAt: true, submittedAt: true },
        },
      },
      orderBy: { startsAt: 'asc' },
    });
    return exams.map((exam) => {
      const attempt = exam.attempts[0] ?? null;
      let displayStatus = 'UPCOMING';
      if (attempt?.status === 'SUBMITTED' || attempt?.status === 'AUTO_SUBMITTED') displayStatus = 'COMPLETED';
      else if (attempt?.status === 'TERMINATED' || attempt?.status === 'UNDER_REVIEW') displayStatus = 'UNDER_REVIEW';
      else if (exam.status === 'CANCELLED') displayStatus = 'CANCELLED';
      else if (exam.status === 'RELEASED' && now >= exam.startsAt && now <= exam.endsAt) displayStatus = 'ONGOING';
      else if (now > exam.endsAt) displayStatus = 'NOT_SAT';
      return {
        id: exam.id,
        title: exam.title,
        unit: exam.unit,
        startsAt: exam.startsAt,
        endsAt: exam.endsAt,
        durationMinutes: exam.durationMinutes,
        status: exam.status,
        displayStatus,
        requiresPasscode: Boolean(exam.accessPasscodeHash),
        attempt,
      };
    });
  }

  async myResults(userId: string) {
    const profile = await this.profile(userId);
    const attempts = await this.prisma.examAttempt.findMany({
      where: {
        studentId: profile.id,
        status: { in: ['SUBMITTED', 'AUTO_SUBMITTED', 'TERMINATED', 'UNDER_REVIEW'] },
      },
      include: {
        exam: {
          include: {
            unit: { select: { id: true, code: true, name: true } },
            questions: { select: { id: true, marks: true, type: true } },
          },
        },
        answers: { select: { questionId: true, awardedMarks: true } },
      },
      orderBy: [{ submittedAt: 'desc' }, { startedAt: 'desc' }],
    });

    return attempts.map((attempt) => {
      const maximumMarks = attempt.exam.questions.reduce((sum, question) => sum + Number(question.marks), 0);
      const writtenQuestionIds = attempt.exam.questions
        .filter((question) => question.type === 'TEXT')
        .map((question) => question.id);
      const answerByQuestion = new Map(attempt.answers.map((answer) => [answer.questionId, answer]));
      const pendingWritten = writtenQuestionIds.filter(
        (questionId) => answerByQuestion.get(questionId)?.awardedMarks == null,
      ).length;
      const resultPublished = attempt.markedAt !== null && attempt.totalMarks !== null && pendingWritten === 0;
      const score = resultPublished ? Number(attempt.totalMarks) : null;
      return {
        attemptId: attempt.id,
        examId: attempt.exam.id,
        examTitle: attempt.exam.title,
        unit: attempt.exam.unit,
        status: attempt.status,
        submittedAt: attempt.submittedAt,
        markedAt: attempt.markedAt,
        resultPublished,
        markingStatus: resultPublished ? 'PUBLISHED' : pendingWritten > 0 ? 'PENDING_MARKING' : 'PROCESSING',
        totalMarks: score,
        maximumMarks,
        percentage: score !== null && maximumMarks > 0 ? Math.round((score / maximumMarks) * 10000) / 100 : null,
        pendingWrittenQuestions: pendingWritten,
      };
    });
  }

  async examReview(userId: string, attemptId: string) {
    const profile = await this.profile(userId);
    const attempt = await this.prisma.examAttempt.findFirst({
      where: {
        id: attemptId,
        studentId: profile.id,
        status: { in: ['SUBMITTED', 'AUTO_SUBMITTED', 'TERMINATED', 'UNDER_REVIEW'] },
      },
      include: {
        markedBy: { select: { fullName: true } },
        exam: {
          include: {
            unit: { select: { id: true, code: true, name: true } },
            questions: {
              include: {
                options: { orderBy: { position: 'asc' } },
                answerSecret: true,
              },
              orderBy: { position: 'asc' },
            },
          },
        },
        answers: true,
      },
    });

    if (!attempt) {
      throw new NotFoundException('Completed examination attempt not found.');
    }

    const writtenQuestionIds = attempt.exam.questions
      .filter((q) => q.type === QuestionType.TEXT)
      .map((q) => q.id);
    const answerByQuestion = new Map(attempt.answers.map((a) => [a.questionId, a]));
    const pendingWritten = writtenQuestionIds.filter(
      (qId) => answerByQuestion.get(qId)?.awardedMarks == null,
    ).length;

    const resultPublished =
      attempt.markedAt !== null && attempt.totalMarks !== null && pendingWritten === 0;
    if (!resultPublished) {
      throw new ForbiddenException(
        'This examination is still being marked. Question review and feedback become available once your final score is published.',
      );
    }

    const orderIndex = new Map(attempt.questionOrder.map((qId, idx) => [qId, idx]));
    const orderedQuestions = [...attempt.exam.questions].sort((a, b) => {
      const idxA = orderIndex.has(a.id) ? orderIndex.get(a.id)! : a.position + 1000;
      const idxB = orderIndex.has(b.id) ? orderIndex.get(b.id)! : b.position + 1000;
      return idxA - idxB;
    });

    let objectiveAwarded = 0;
    let objectiveMax = 0;
    let writtenAwarded = 0;
    let writtenMax = 0;

    const questions = orderedQuestions.map((question, idx) => {
      let statement = question.statement;
      let optionTextById = new Map(question.options.map((o) => [o.id, o.text]));
      if (question.isEncrypted && question.encryptedPayload && question.payloadIv) {
        const decrypted = this.cryptoService.decryptQuestionAtRest(attempt.exam.id, question.id, {
          ciphertextWithTagBase64: question.encryptedPayload,
          ivBase64: question.payloadIv,
        });
        statement = decrypted.statement;
        optionTextById = new Map(decrypted.options.map((o) => [o.id, o.text]));
      }

      let correctSet = new Set(question.options.filter((o) => o.isCorrect).map((o) => o.id));
      if (question.answerSecret) {
        const secret = this.cryptoService.decryptAnswerSecret(attempt.exam.id, question.id, {
          ciphertextWithTagBase64: question.answerSecret.encryptedSecretPayload,
          ivBase64: question.answerSecret.secretIv,
        });
        correctSet = new Set(secret.correctOptionIds);
      }

      const answer = answerByQuestion.get(question.id);
      const selectedSet = new Set(answer?.selectedOptionIds ?? []);
      const maxMarks = Number(question.marks);
      const awardedMarks = answer?.awardedMarks != null ? Number(answer.awardedMarks) : 0;

      if (question.type === QuestionType.TEXT) {
        writtenMax += maxMarks;
        writtenAwarded += awardedMarks;
      } else {
        objectiveMax += maxMarks;
        objectiveAwarded += awardedMarks;
      }

      const options = question.options.map((opt) => ({
        id: opt.id,
        text: optionTextById.get(opt.id) ?? opt.text,
        position: opt.position,
        isCorrect: correctSet.has(opt.id),
        isSelected: selectedSet.has(opt.id),
      }));

      const isCorrect =
        question.type === QuestionType.TEXT
          ? null
          : maxMarks > 0 && awardedMarks >= maxMarks;

      return {
        id: question.id,
        position: idx + 1,
        type: question.type,
        statement,
        maxMarks,
        awardedMarks,
        feedback: answer?.feedback ?? null,
        studentAnswerText: answer?.answerText ?? null,
        selectedOptionIds: answer?.selectedOptionIds ?? [],
        isCorrect,
        options,
      };
    });

    const maximumMarks = objectiveMax + writtenMax;
    const totalMarks = Number(attempt.totalMarks ?? objectiveAwarded + writtenAwarded);

    return {
      attemptId: attempt.id,
      examId: attempt.exam.id,
      examTitle: attempt.exam.title,
      unit: attempt.exam.unit,
      status: attempt.status,
      submittedAt: attempt.submittedAt,
      markedAt: attempt.markedAt,
      markedBy: attempt.markedBy?.fullName ?? null,
      totalMarks,
      maximumMarks,
      percentage: maximumMarks > 0 ? Math.round((totalMarks / maximumMarks) * 10000) / 100 : null,
      breakdown: {
        objectiveAwarded,
        objectiveMax,
        writtenAwarded,
        writtenMax,
      },
      questions,
    };
  }
}
