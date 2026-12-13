import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AttemptStatus, ExamStatus, QuestionType, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { CreateExamDto, MarkAttemptDto } from './dto';
import { autoGradeObjectiveAttempt } from '../common/auto-grading';
import { ExamCryptoService } from '../security/exam-crypto.service';

@Injectable()
export class ExaminationsService {
  constructor(private readonly prisma: PrismaService, private readonly cryptoService: ExamCryptoService) {}


  private resolveExamAccessKey(exam: {
    id: string;
    encryptedPasscode?: string | null;
    passcodeIv?: string | null;
  }): string | null {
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

  private resolveLecturerQuestionView(
    examId: string,
    question: {
      id: string;
      statement: string;
      encryptedPayload: string | null;
      payloadIv: string | null;
      isEncrypted: boolean;
      type: QuestionType;
      marks: unknown;
      position: number;
      options: { id: string; text: string; isCorrect: boolean; position: number }[];
      answerSecret?: { encryptedSecretPayload: string; secretIv: string } | null;
    },
  ) {
    let statement = question.statement;
    let optionTextById = new Map(question.options.map((o) => [o.id, o.text]));
    if (question.isEncrypted && question.encryptedPayload && question.payloadIv) {
      const decrypted = this.cryptoService.decryptQuestionAtRest(examId, question.id, {
        ciphertextWithTagBase64: question.encryptedPayload,
        ivBase64: question.payloadIv,
      });
      statement = decrypted.statement;
      optionTextById = new Map(decrypted.options.map((o) => [o.id, o.text]));
    }

    let correctSet = new Set(question.options.filter((o) => o.isCorrect).map((o) => o.id));
    if (question.answerSecret) {
      const secret = this.cryptoService.decryptAnswerSecret(examId, question.id, {
        ciphertextWithTagBase64: question.answerSecret.encryptedSecretPayload,
        ivBase64: question.answerSecret.secretIv,
      });
      correctSet = new Set(secret.correctOptionIds);
    }

    return {
      id: question.id,
      statement,
      type: question.type,
      marks: question.marks,
      position: question.position,
      options: question.options.map((option) => ({
        id: option.id,
        text: optionTextById.get(option.id) ?? option.text,
        isCorrect: correctSet.has(option.id),
        position: option.position,
      })),
    };
  }

  private async assignedExam(user: AuthenticatedUser, examId: string) {
    if (user.role !== Role.LECTURER) throw new ForbiddenException('Only lecturers can access marking.');
    const lecturer = await this.prisma.lecturerProfile.findUnique({ where: { userId: user.id } });
    if (!lecturer) throw new NotFoundException('Lecturer profile not found.');
    const exam = await this.prisma.exam.findFirst({
      where: { id: examId, institutionId: user.institutionId, assignments: { some: { lecturerId: lecturer.id } } },
      include: { questions: { orderBy: { position: 'asc' }, include: { options: { orderBy: { position: 'asc' } }, answerSecret: true } } },
    });
    if (!exam) throw new NotFoundException('Assigned examination not found.');
    return { lecturer, exam };
  }

  async listMarkingExams(user: AuthenticatedUser) {
    if (user.role !== Role.LECTURER) throw new ForbiddenException('Only lecturers can access marking.');
    const lecturer = await this.prisma.lecturerProfile.findUnique({ where: { userId: user.id } });
    if (!lecturer) throw new NotFoundException('Lecturer profile not found.');
    const exams = await this.prisma.exam.findMany({
      where: { institutionId: user.institutionId, assignments: { some: { lecturerId: lecturer.id } } },
      include: {
        unit: true,
        programmes: { include: { programme: { select: { id: true, name: true } } } },
        questions: { select: { id: true, type: true } },
        attempts: { where: { status: { in: [AttemptStatus.SUBMITTED, AttemptStatus.AUTO_SUBMITTED, AttemptStatus.UNDER_REVIEW] } }, select: { id: true, totalMarks: true, markedAt: true } },
      },
      orderBy: { startsAt: 'desc' },
    });
    return exams.map((exam) => ({
      id: exam.id, title: exam.title, status: exam.status, startsAt: exam.startsAt, unit: exam.unit,
      programmes: exam.programmes.map((row) => row.programme.name),
      submittedCount: exam.attempts.length,
      pendingMarkingCount: exam.attempts.filter((attempt) => !attempt.markedAt).length,
      writtenQuestionCount: exam.questions.filter((question) => question.type === QuestionType.TEXT).length,
    }));
  }

  async getSubmissions(user: AuthenticatedUser, examId: string) {
    const { exam } = await this.assignedExam(user, examId);
    const submittedStatuses = [AttemptStatus.SUBMITTED, AttemptStatus.AUTO_SUBMITTED, AttemptStatus.UNDER_REVIEW];
    const initialAttempts = await this.prisma.examAttempt.findMany({ where: { examId: exam.id, status: { in: submittedStatuses } }, select: { id: true } });
    // Grade any objective-only work submitted before auto-marking was enabled.
    await Promise.all(initialAttempts.map((attempt) => autoGradeObjectiveAttempt(this.prisma, attempt.id)));
    const attempts = await this.prisma.examAttempt.findMany({
      where: { examId: exam.id, status: { in: submittedStatuses } },
      include: {
        student: { include: { user: { select: { fullName: true, email: true } } } },
        answers: { orderBy: { savedAt: 'asc' } },
      },
      orderBy: { submittedAt: 'asc' },
    });
    return {
      exam: {
        id: exam.id,
        title: exam.title,
        unit: exam.unitId,
        questions: exam.questions.map((question) => this.resolveLecturerQuestionView(exam.id, question)),
      },
      attempts: attempts.map((attempt) => ({
        id: attempt.id, status: attempt.status, submittedAt: attempt.submittedAt, totalMarks: attempt.totalMarks, markedAt: attempt.markedAt,
        student: { fullName: attempt.student.user.fullName, email: attempt.student.user.email, registrationNumber: attempt.student.registrationNumber },
        answers: attempt.answers.map((answer) => ({ questionId: answer.questionId, answerText: answer.answerText, selectedOptionIds: answer.selectedOptionIds, awardedMarks: answer.awardedMarks, feedback: answer.feedback, savedAt: answer.savedAt })),
      })),
    };
  }

  async markSubmission(user: AuthenticatedUser, examId: string, attemptId: string, dto: MarkAttemptDto) {
    const { lecturer, exam } = await this.assignedExam(user, examId);
    const attempt = await this.prisma.examAttempt.findFirst({ where: { id: attemptId, examId: exam.id, status: { in: [AttemptStatus.SUBMITTED, AttemptStatus.AUTO_SUBMITTED, AttemptStatus.UNDER_REVIEW] } }, select: { id: true } });
    if (!attempt) throw new NotFoundException('Submitted student attempt not found.');
    await autoGradeObjectiveAttempt(this.prisma, attemptId);
    const seen = new Set<string>();
    for (const entry of dto.answers) {
      if (seen.has(entry.questionId)) throw new ForbiddenException('A question can only be marked once per request.');
      seen.add(entry.questionId);
      const question = exam.questions.find((row) => row.id === entry.questionId);
      if (!question || question.type !== QuestionType.TEXT) throw new ForbiddenException('Only written-response questions can be manually marked.');
      const marks = Number(entry.awardedMarks);
      if (!Number.isFinite(marks) || marks < 0 || marks > Number(question.marks)) {
        throw new ForbiddenException(`Marks for question ${question.position} must be between 0 and ${question.marks}.`);
      }
      await this.prisma.studentAnswer.upsert({
        where: { attemptId_questionId: { attemptId, questionId: question.id } },
        update: { awardedMarks: marks, feedback: entry.feedback?.trim() || null },
        create: { attemptId, questionId: question.id, answerText: null, selectedOptionIds: [], awardedMarks: marks, feedback: entry.feedback?.trim() || null },
      });
    }
    const finalAttempt = await this.prisma.examAttempt.findUnique({
      where: { id: attemptId },
      include: { answers: { include: { question: { select: { type: true } } } } },
    });
    if (!finalAttempt) throw new NotFoundException('Submitted attempt not found.');
    const writtenQuestions = exam.questions.filter((question) => question.type === QuestionType.TEXT);
    const marksByQuestion = new Map(finalAttempt.answers.map((answer) => [answer.questionId, answer.awardedMarks]));
    const complete = writtenQuestions.every((question) => marksByQuestion.get(question.id) !== null && marksByQuestion.get(question.id) !== undefined);
    const totalMarks = complete ? finalAttempt.answers.reduce((sum, answer) => sum + Number(answer.awardedMarks ?? 0), 0) : null;
    const updated = await this.prisma.examAttempt.update({
      where: { id: attemptId },
      data: { totalMarks, markedAt: complete ? new Date() : null, markedById: complete ? user.id : null },
      select: { id: true, totalMarks: true, markedAt: true },
    });
    return { ...updated, fullyMarked: complete, markedByLecturerId: complete ? lecturer.id : null };
  }

  private async requireLecturer(user: AuthenticatedUser) {
    if (user.role !== Role.LECTURER) {
      throw new ForbiddenException(`Creating examinations requires a Lecturer account. Your current account role is ${user.role}. Sign out and sign in with your lecturer account.`);
    }
    const lecturer = await this.prisma.lecturerProfile.findUnique({ where: { userId: user.id } });
    if (!lecturer) throw new NotFoundException('Your lecturer profile could not be found. Ask the administrator to verify your lecturer account.');
    return lecturer;
  }

  async creationOptions(user: AuthenticatedUser) {
    const lecturer = await this.requireLecturer(user);
    const allocations = await this.prisma.programmeUnitLecturer.findMany({
      where: { lecturerId: lecturer.id },
      include: {
        programmeUnit: {
          include: {
            unit: { select: { id: true, code: true, name: true, institutionId: true } },
            programme: { include: { school: { select: { name: true } } } },
            semester: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: [
        { programmeUnit: { unit: { code: 'asc' } } },
        { programmeUnit: { programme: { name: 'asc' } } },
      ],
    });

    const assignments = allocations
      .filter(({ programmeUnit }) => programmeUnit.unit.institutionId === user.institutionId && programmeUnit.programme.institutionId === user.institutionId)
      .map(({ programmeUnit }) => ({
        programmeUnitId: programmeUnit.id,
        unit: { id: programmeUnit.unit.id, code: programmeUnit.unit.code, name: programmeUnit.unit.name },
        programme: { id: programmeUnit.programme.id, name: programmeUnit.programme.name, schoolName: programmeUnit.programme.school.name },
        yearOfStudy: programmeUnit.yearOfStudy,
        semester: programmeUnit.semester?.name ?? null,
      }));

    const units = Array.from(new Map(assignments.map((assignment) => [assignment.unit.id, assignment.unit])).values());
    return { units, assignments };
  }

  async create(user: AuthenticatedUser, dto: CreateExamDto) {
    const lecturer = await this.requireLecturer(user);
    const unit = await this.prisma.unit.findFirst({ where: { id: dto.unitId, institutionId: user.institutionId } });
    if (!unit) throw new NotFoundException('The selected unit was not found in your institution.');
    const programmeIds = [...new Set(dto.programmeIds)];
    if (!programmeIds.length) throw new ForbiddenException('Select at least one programme assigned to you for this unit.');

    // A lecturer may create an examination only for programme-unit allocations
    // explicitly assigned to them by their Coordinator of Department.
    const allocations = await this.prisma.programmeUnitLecturer.findMany({
      where: { lecturerId: lecturer.id },
      include: { programmeUnit: { include: { programme: { select: { id: true, institutionId: true } }, unit: { select: { id: true, institutionId: true } } } } },
    });
    const assignedProgrammeIds = new Set(allocations
      .filter(({ programmeUnit }) => programmeUnit.unitId === unit.id && programmeUnit.unit.institutionId === user.institutionId && programmeUnit.programme.institutionId === user.institutionId)
      .map(({ programmeUnit }) => programmeUnit.programmeId));
    const unassignedProgrammeIds = programmeIds.filter((programmeId) => !assignedProgrammeIds.has(programmeId));
    if (unassignedProgrammeIds.length) {
      throw new ForbiddenException('This unit is not allocated to you for every selected programme. Ask your COD to assign the programme and unit to you, then refresh this page.');
    }
    const start = new Date(dto.startsAt);
    const end = new Date(dto.endsAt);
    if (end <= start) throw new ForbiddenException('The examination end time must be after the start time.');
    if (dto.questions.length === 0) throw new ForbiddenException('An examination must contain at least one question.');
    for (const [index, question] of dto.questions.entries()) {
      if (question.type !== 'TEXT' && question.options.length < 2) throw new ForbiddenException(`Question ${index + 1} must contain at least two options.`);
      if (question.type === 'SINGLE_CHOICE' && question.options.filter((option) => option.isCorrect).length !== 1) throw new ForbiddenException(`Question ${index + 1} must have exactly one correct option.`);
      if (question.type === 'MULTIPLE_CHOICE' && question.options.every((option) => !option.isCorrect)) throw new ForbiddenException(`Question ${index + 1} must have at least one correct option.`);
    }
    return this.prisma.$transaction(async (tx) => {
      const createdExam = await tx.exam.create({
        data: {
          institutionId: user.institutionId,
          unitId: unit.id,
          createdById: user.id,
          title: dto.title.trim(),
          instructions: dto.instructions?.trim(),
          durationMinutes: dto.durationMinutes,
          startsAt: start,
          endsAt: end,
          status: ExamStatus.SCHEDULED,
          programmes: { create: programmeIds.map((programmeId) => ({ programmeId })) },
          questions: {
            create: dto.questions.map((question, index) => ({
              statement: '[ENCRYPTED]',
              isEncrypted: true,
              type: question.type,
              marks: question.marks,
              position: index + 1,
              options: {
                create: question.options.map((_, optionIndex) => ({
                  text: '[ENCRYPTED]',
                  isCorrect: false,
                  position: optionIndex + 1,
                })),
              },
            })),
          },
          assignments: { create: { lecturerId: lecturer.id, isLead: true } },
        },
        include: {
          unit: true,
          programmes: { include: { programme: { select: { id: true, name: true } } } },
          questions: { include: { options: { orderBy: { position: 'asc' } } }, orderBy: { position: 'asc' } },
          assignments: true,
        },
      });

      for (let index = 0; index < createdExam.questions.length; index += 1) {
        const dbQuestion = createdExam.questions[index];
        const rawQuestion = dto.questions[index];
        const encryptedQuestion = this.cryptoService.encryptQuestionAtRest(
          createdExam.id,
          dbQuestion.id,
          {
            statement: rawQuestion.statement.trim(),
            options: dbQuestion.options.map((dbOpt, optIdx) => ({
              id: dbOpt.id,
              text: rawQuestion.options[optIdx].text.trim(),
              position: dbOpt.position,
            })),
          },
        );

        const correctOptionIds = dbQuestion.options
          .filter((_, optIdx) => rawQuestion.options[optIdx]?.isCorrect)
          .map((dbOpt) => dbOpt.id);

        const encryptedSecret = this.cryptoService.encryptAnswerSecret(
          createdExam.id,
          dbQuestion.id,
          { correctOptionIds },
        );

        await tx.examQuestion.update({
          where: { id: dbQuestion.id },
          data: {
            encryptedPayload: encryptedQuestion.ciphertextWithTagBase64,
            payloadIv: encryptedQuestion.ivBase64,
            isEncrypted: true,
          },
        });

        await tx.questionAnswerSecret.create({
          data: {
            questionId: dbQuestion.id,
            encryptedSecretPayload: encryptedSecret.ciphertextWithTagBase64,
            secretIv: encryptedSecret.ivBase64,
          },
        });
      }

      const plainPasscode = this.cryptoService.generateExamPasscode();
      const accessPasscodeHash = this.cryptoService.hashExamPasscode(createdExam.id, plainPasscode);
      const encryptedKey = this.cryptoService.encryptExamPasscode(createdExam.id, plainPasscode);
      await tx.exam.update({
        where: { id: createdExam.id },
        data: {
          accessPasscodeHash,
          encryptedPasscode: encryptedKey.ciphertextWithTagBase64,
          passcodeIv: encryptedKey.ivBase64,
        },
      });

      return {
        ...createdExam,
        accessKey: plainPasscode,
        passcodeSharedAt: null,
      };
    });
  }

  async listForLecturer(user: AuthenticatedUser) {
    const lecturer = await this.prisma.lecturerProfile.findUnique({ where: { userId: user.id } });
    if (!lecturer) throw new NotFoundException('Lecturer profile not found.');
    const rows = await this.prisma.exam.findMany({
      where: { institutionId: user.institutionId, assignments: { some: { lecturerId: lecturer.id } } },
      include: { unit: true, programmes: { include: { programme: { select: { id: true, name: true } } } }, _count: { select: { attempts: true } } }, orderBy: { startsAt: 'desc' },
    });
    return rows.map((row) => {
      const { accessPasscodeHash: _h, encryptedPasscode: _e, passcodeIv: _i, ...rest } = row;
      return {
        ...rest,
        accessKey: this.resolveExamAccessKey(row),
      };
    });
  }

  async findOne(user: AuthenticatedUser, examId: string) {
    const exam = await this.prisma.exam.findFirst({
      where: { id: examId, institutionId: user.institutionId },
      include: {
        unit: true,
        programmes: { include: { programme: { select: { id: true, name: true } } } },
        questions: {
          orderBy: { position: 'asc' },
          include: {
            options: { orderBy: { position: 'asc' }, select: { id: true, text: true, isCorrect: true, position: true } },
            answerSecret: true,
          },
        },
        assignments: { include: { lecturer: { include: { user: { select: { id: true, fullName: true } } } } } },
      },
    });
    if (!exam) throw new NotFoundException('Examination not found.');
    if (user.role === Role.STUDENT) {
      throw new ForbiddenException('Students must access examination questions via an encrypted active attempt.');
    } else if (user.role === Role.LECTURER) {
      const lecturer = await this.prisma.lecturerProfile.findUnique({ where: { userId: user.id } });
      if (!lecturer || !exam.assignments.some((assignment) => assignment.lecturerId === lecturer.id)) throw new ForbiddenException();
    }
    const { accessPasscodeHash: _h, encryptedPasscode: _e, passcodeIv: _i, ...safeExam } = exam;
    return {
      ...safeExam,
      accessKey: this.resolveExamAccessKey(exam),
      questions: exam.questions.map((question) => {
        const resolved = this.resolveLecturerQuestionView(exam.id, question);
        return {
          ...resolved,
          options: resolved.options.map(({ id, text, position }) => ({ id, text, position })),
        };
      }),
    };
  }

  async release(user: AuthenticatedUser, examId: string) {
    const lecturer = await this.prisma.lecturerProfile.findUnique({ where: { userId: user.id } });
    if (!lecturer) throw new ForbiddenException();
    const exam = await this.prisma.exam.findFirst({ where: { id: examId, institutionId: user.institutionId, assignments: { some: { lecturerId: lecturer.id } } } });
    if (!exam) throw new NotFoundException('Assigned examination not found.');
    if (exam.status !== ExamStatus.SCHEDULED && exam.status !== ExamStatus.RELEASED) throw new ForbiddenException('Only a scheduled examination can be released.');
    if (exam.endsAt <= new Date()) throw new ForbiddenException('The scheduled examination period has ended.');
    return this.prisma.exam.update({ where: { id: exam.id }, data: { status: ExamStatus.RELEASED, releasedAt: exam.releasedAt ?? new Date() } });
  }

  async sharePasscode(user: AuthenticatedUser, examId: string) {
    if (user.role !== Role.LECTURER) {
      throw new ForbiddenException('Only assigned lecturers can share an examination access key.');
    }
    const lecturer = await this.prisma.lecturerProfile.findUnique({
      where: { userId: user.id },
      include: { user: { select: { fullName: true } } },
    });
    if (!lecturer) throw new NotFoundException('Lecturer profile not found.');

    const exam = await this.prisma.exam.findFirst({
      where: {
        id: examId,
        institutionId: user.institutionId,
        assignments: { some: { lecturerId: lecturer.id } },
      },
      include: {
        unit: { select: { id: true, code: true, name: true } },
        programmes: { select: { programmeId: true } },
      },
    });
    if (!exam) throw new NotFoundException('Assigned examination not found.');

    let plainKey = this.resolveExamAccessKey(exam);
    if (!plainKey || !exam.accessPasscodeHash) {
      plainKey = this.cryptoService.generateExamPasscode();
      const accessPasscodeHash = this.cryptoService.hashExamPasscode(exam.id, plainKey);
      const encryptedKey = this.cryptoService.encryptExamPasscode(exam.id, plainKey);
      await this.prisma.exam.update({
        where: { id: exam.id },
        data: {
          accessPasscodeHash,
          encryptedPasscode: encryptedKey.ciphertextWithTagBase64,
          passcodeIv: encryptedKey.ivBase64,
        },
      });
    }

    const examProgrammeIds = exam.programmes.map((p) => p.programmeId);
    const lecturerAllocations = await this.prisma.programmeUnitLecturer.findMany({
      where: {
        lecturerId: lecturer.id,
        programmeUnit: {
          unitId: exam.unitId,
          ...(exam.programmeUnitId ? { id: exam.programmeUnitId } : {}),
          ...(examProgrammeIds.length ? { programmeId: { in: examProgrammeIds } } : {}),
        },
      },
      select: { programmeUnitId: true },
    });

    const allocatedPuIds = lecturerAllocations.map((a) => a.programmeUnitId);
    const enrollments = await this.prisma.studentUnitEnrollment.findMany({
      where: {
        status: 'CONFIRMED',
        ...(allocatedPuIds.length
          ? { programmeUnitId: { in: allocatedPuIds } }
          : {
              programmeUnit: {
                unitId: exam.unitId,
                ...(examProgrammeIds.length ? { programmeId: { in: examProgrammeIds } } : {}),
              },
            }),
        student: { user: { status: 'ACTIVE', institutionId: user.institutionId } },
      },
      include: {
        student: {
          include: {
            user: { select: { id: true, fullName: true, email: true } },
          },
        },
      },
    });

    const uniqueRecipients = Array.from(
      new Map(
        enrollments.map((enr) => [
          enr.student.user.id,
          {
            userId: enr.student.user.id,
            fullName: enr.student.user.fullName,
            registrationNumber: enr.student.registrationNumber,
          },
        ]),
      ).values(),
    );

    const sharedAt = new Date();
    await this.prisma.$transaction(async (tx) => {
      if (uniqueRecipients.length > 0) {
        await tx.notification.createMany({
          data: uniqueRecipients.map((recipient) => ({
            userId: recipient.userId,
            type: 'EXAM_PASSCODE_SHARED',
            entityType: 'Exam',
            entityId: exam.id,
            metadata: {
              examId: exam.id,
              unitCode: exam.unit.code,
              passcode: plainKey,
            },
            title: `Exam Access Key · ${exam.unit.code} (${exam.title})`,
            message: `${lecturer.user.fullName} shared the access key for ${exam.unit.code} — ${exam.title}: ${plainKey}. Enter this key when starting the examination.`,
          })),
        });
      }
      await tx.exam.update({
        where: { id: exam.id },
        data: { passcodeSharedAt: sharedAt },
      });
    });

    return {
      examId: exam.id,
      accessKey: plainKey,
      sharedCount: uniqueRecipients.length,
      recipients: uniqueRecipients,
      sharedAt: sharedAt.toISOString(),
    };
  }
}
