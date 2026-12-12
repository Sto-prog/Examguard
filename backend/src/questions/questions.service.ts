import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../prisma/prisma.service';
import { ExamCryptoService } from '../security/exam-crypto.service';

@Injectable()
export class QuestionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cryptoService: ExamCryptoService,
  ) {}

  async list(user: AuthenticatedUser, examId: string) {
    if (user.role === Role.STUDENT) {
      throw new ForbiddenException(
        'Students must fetch encrypted questions per-question via their active attempt session.',
      );
    }

    const exam = await this.prisma.exam.findFirst({
      where: { id: examId, institutionId: user.institutionId },
    });
    if (!exam) throw new NotFoundException('Examination not found.');

    if (user.role === Role.LECTURER) {
      const lecturer = await this.prisma.lecturerProfile.findUnique({ where: { userId: user.id } });
      const assignment =
        lecturer &&
        (await this.prisma.invigilatorAssignment.findFirst({
          where: { examId, lecturerId: lecturer.id },
        }));
      if (!assignment) throw new ForbiddenException();
    } else if (user.role !== Role.ADMIN) {
      throw new ForbiddenException();
    }

    const questions = await this.prisma.examQuestion.findMany({
      where: { examId },
      orderBy: { position: 'asc' },
      include: {
        options: { orderBy: { position: 'asc' }, select: { id: true, text: true, position: true } },
      },
    });

    return questions.map((question) => {
      if (question.isEncrypted && question.encryptedPayload && question.payloadIv) {
        const decrypted = this.cryptoService.decryptQuestionAtRest(examId, question.id, {
          ciphertextWithTagBase64: question.encryptedPayload,
          ivBase64: question.payloadIv,
        });
        const optionTextById = new Map(decrypted.options.map((opt) => [opt.id, opt.text]));
        return {
          ...question,
          statement: decrypted.statement,
          options: question.options.map((opt) => ({
            ...opt,
            text: optionTextById.get(opt.id) ?? opt.text,
          })),
        };
      }
      return question;
    });
  }
}
