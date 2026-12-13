import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ExamStatus, QuestionType, Role } from '@prisma/client';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../prisma/prisma.service';
import { CreateExamFromBankDto, SaveQuestionBankItemDto } from './question-bank.dto';
import { ExamCryptoService } from '../security/exam-crypto.service';

@Injectable()
export class QuestionBankService {
  constructor(private readonly prisma: PrismaService, private readonly cryptoService: ExamCryptoService) {}

  private async assignedOffering(user: AuthenticatedUser, programmeUnitId: string) {
    if (user.role !== Role.LECTURER) throw new ForbiddenException('Only lecturers can manage a question bank.');
    const lecturer = await this.prisma.lecturerProfile.findUnique({ where: { userId: user.id } });
    if (!lecturer) throw new NotFoundException('Lecturer profile not found.');
    const assignment = await this.prisma.programmeUnitLecturer.findFirst({
      where: {
        lecturerId: lecturer.id,
        programmeUnitId,
        programmeUnit: { programme: { institutionId: user.institutionId }, unit: { institutionId: user.institutionId } },
      },
      include: {
        programmeUnit: {
          include: {
            unit: true,
            programme: { include: { school: true } },
            semester: { include: { academicYear: true } },
          },
        },
      },
    });
    if (!assignment) throw new ForbiddenException('This programme unit has not been allocated to you by your COD.');
    return { lecturer, assignment, offering: assignment.programmeUnit };
  }

  private validateQuestion(dto: SaveQuestionBankItemDto) {
    if (dto.type === QuestionType.TEXT) {
      if (dto.options.length) throw new BadRequestException('Written-response questions do not need options.');
      return;
    }
    if (dto.options.length < 2) throw new BadRequestException('Multiple-choice questions need at least two options.');
    if (dto.options.some((option) => !option.text.trim())) throw new BadRequestException('Every option needs text.');
    const correct = dto.options.filter((option) => option.isCorrect).length;
    if (dto.type === QuestionType.SINGLE_CHOICE && correct !== 1) throw new BadRequestException('Single-choice questions need exactly one correct option.');
    if (dto.type === QuestionType.MULTIPLE_CHOICE && correct < 1) throw new BadRequestException('Multiple-choice questions need at least one correct option.');
  }

  async list(user: AuthenticatedUser, programmeUnitId: string) {
    const { lecturer, offering } = await this.assignedOffering(user, programmeUnitId);
    const items = await this.prisma.questionBankItem.findMany({
      where: { lecturerId: lecturer.id, programmeUnitId },
      include: { options: { orderBy: { position: 'asc' } } },
      orderBy: { createdAt: 'desc' },
    });
    return {
      offering: {
        id: offering.id, yearOfStudy: offering.yearOfStudy,
        programme: { id: offering.programme.id, name: offering.programme.name, school: offering.programme.school.name },
        unit: { id: offering.unit.id, code: offering.unit.code, name: offering.unit.name },
        semester: offering.semester?.name ?? null,
        academicYear: offering.semester?.academicYear?.name ?? null,
      },
      items,
    };
  }

  async create(user: AuthenticatedUser, programmeUnitId: string, dto: SaveQuestionBankItemDto) {
    const { lecturer } = await this.assignedOffering(user, programmeUnitId);
    this.validateQuestion(dto);
    return this.prisma.questionBankItem.create({
      data: {
        lecturerId: lecturer.id,
        programmeUnitId,
        statement: dto.statement.trim(),
        type: dto.type,
        marks: dto.marks,
        options: { create: dto.options.map((option, index) => ({ text: option.text.trim(), isCorrect: option.isCorrect, position: index + 1 })) },
      },
      include: { options: { orderBy: { position: 'asc' } } },
    });
  }

  async update(user: AuthenticatedUser, programmeUnitId: string, questionId: string, dto: SaveQuestionBankItemDto) {
    const { lecturer } = await this.assignedOffering(user, programmeUnitId);
    this.validateQuestion(dto);
    const existing = await this.prisma.questionBankItem.findFirst({ where: { id: questionId, programmeUnitId, lecturerId: lecturer.id } });
    if (!existing) throw new NotFoundException('Question was not found in this unit bank.');
    return this.prisma.$transaction(async (tx) => {
      await tx.questionBankOption.deleteMany({ where: { itemId: questionId } });
      return tx.questionBankItem.update({
        where: { id: questionId },
        data: {
          statement: dto.statement.trim(), type: dto.type, marks: dto.marks,
          options: { create: dto.options.map((option, index) => ({ text: option.text.trim(), isCorrect: option.isCorrect, position: index + 1 })) },
        },
        include: { options: { orderBy: { position: 'asc' } } },
      });
    });
  }

  async remove(user: AuthenticatedUser, programmeUnitId: string, questionId: string) {
    const { lecturer } = await this.assignedOffering(user, programmeUnitId);
    const existing = await this.prisma.questionBankItem.findFirst({ where: { id: questionId, programmeUnitId, lecturerId: lecturer.id }, select: { id: true } });
    if (!existing) throw new NotFoundException('Question was not found in this unit bank.');
    await this.prisma.questionBankItem.delete({ where: { id: questionId } });
    return { success: true };
  }

  private shuffle<T>(items: T[]): T[] {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  private chooseExactSet<T extends { id: string; marks: unknown }>(items: T[], count: number, desiredMarks: number): T[] {
    const target = Math.round(desiredMarks * 100);
    const shuffled = this.shuffle(items);
    const values = shuffled.map((item) => Math.round(Number(item.marks) * 100));
    const memo = new Set<string>();
    let visited = 0;
    const MAX_STATES = 450_000;
    const search = (start: number, remainingCount: number, remainingMarks: number): number[] | null => {
      visited += 1;
      if (visited > MAX_STATES) return null;
      if (remainingCount === 0) return remainingMarks === 0 ? [] : null;
      if (shuffled.length - start < remainingCount || remainingMarks <= 0) return null;
      const state = `${start}:${remainingCount}:${remainingMarks}`;
      if (memo.has(state)) return null;
      let minPossible = 0;
      let maxPossible = 0;
      const available = values.slice(start).sort((a, b) => a - b);
      for (let i = 0; i < remainingCount; i += 1) {
        minPossible += available[i];
        maxPossible += available[available.length - 1 - i];
      }
      if (remainingMarks < minPossible || remainingMarks > maxPossible) { memo.add(state); return null; }

      const candidates = Array.from({ length: shuffled.length - start }, (_, index) => start + index);
      for (const index of this.shuffle(candidates)) {
        const marks = values[index];
        if (marks > remainingMarks) continue;
        const rest = search(index + 1, remainingCount - 1, remainingMarks - marks);
        if (rest) return [index, ...rest];
      }
      memo.add(state);
      return null;
    };
    const selected = search(0, count, target);
    if (!selected) {
      const reason = visited > MAX_STATES
        ? 'The combination search reached its safe limit. Reduce the question count or add more questions with varied marks.'
        : `No combination of ${count} available questions totals exactly ${desiredMarks} marks. Adjust the target marks or add suitable questions to the bank.`;
      throw new ConflictException(reason);
    }
    return selected.map((index) => shuffled[index]);
  }

  async createExam(user: AuthenticatedUser, programmeUnitId: string, dto: CreateExamFromBankDto) {
    const { lecturer, offering } = await this.assignedOffering(user, programmeUnitId);
    const start = new Date(dto.startsAt);
    const end = new Date(dto.endsAt);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) {
      throw new BadRequestException('The examination end date and time must be after the start date and time.');
    }
    const bank = await this.prisma.questionBankItem.findMany({
      where: { lecturerId: lecturer.id, programmeUnitId },
      include: { options: { orderBy: { position: 'asc' } } },
    });
    if (dto.questionCount > bank.length) throw new ConflictException(`Your question bank has only ${bank.length} question(s); ${dto.questionCount} were requested.`);
    const selected = this.chooseExactSet(bank, dto.questionCount, dto.totalMarks);
    const durationMinutes = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 60_000));

    const exam = await this.prisma.$transaction(async (tx) => {
      const created = await tx.exam.create({
        data: {
          institutionId: user.institutionId,
          unitId: offering.unitId,
          programmeUnitId: offering.id,
          createdById: user.id,
          title: dto.title.trim(),
          instructions: dto.instructions?.trim() || null,
          durationMinutes,
          startsAt: start,
          endsAt: end,
          status: ExamStatus.SCHEDULED,
          programmes: { create: [{ programmeId: offering.programmeId }] },
          assignments: { create: [{ lecturerId: lecturer.id, isLead: true }] },
          questions: {
            create: selected.map((question, index) => ({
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
        },
        include: {
          unit: true,
          programmes: { include: { programme: true } },
          questions: { include: { options: { orderBy: { position: 'asc' } } }, orderBy: { position: 'asc' } },
        },
      });

      for (let index = 0; index < created.questions.length; index += 1) {
        const dbQuestion = created.questions[index];
        const bankQuestion = selected[index];
        const encryptedQuestion = this.cryptoService.encryptQuestionAtRest(
          created.id,
          dbQuestion.id,
          {
            statement: bankQuestion.statement,
            options: dbQuestion.options.map((dbOpt, optIdx) => ({
              id: dbOpt.id,
              text: bankQuestion.options[optIdx].text,
              position: dbOpt.position,
            })),
          },
        );
        const correctOptionIds = dbQuestion.options
          .filter((_, optIdx) => bankQuestion.options[optIdx]?.isCorrect)
          .map((dbOpt) => dbOpt.id);
        const encryptedSecret = this.cryptoService.encryptAnswerSecret(
          created.id,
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
      const accessPasscodeHash = this.cryptoService.hashExamPasscode(created.id, plainPasscode);
      const encryptedKey = this.cryptoService.encryptExamPasscode(created.id, plainPasscode);
      await tx.exam.update({
        where: { id: created.id },
        data: {
          accessPasscodeHash,
          encryptedPasscode: encryptedKey.ciphertextWithTagBase64,
          passcodeIv: encryptedKey.ivBase64,
        },
      });

      return { ...created, accessKey: plainPasscode, passcodeSharedAt: null };
    });
    return { exam, accessKey: exam.accessKey, selectedQuestionCount: selected.length, selectedTotalMarks: selected.reduce((sum, item) => sum + Number(item.marks), 0) };
  }
}
