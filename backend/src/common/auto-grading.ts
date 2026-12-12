import { PrismaService } from '../prisma/prisma.service';
import { ExamCryptoService } from '../security/exam-crypto.service';

const sharedCryptoService = new ExamCryptoService();

/** Grades objective questions by decrypting isolated QuestionAnswerSecret rows on the backend. */
export async function autoGradeObjectiveAttempt(
  prisma: PrismaService,
  attemptId: string,
  cryptoService: ExamCryptoService = sharedCryptoService,
): Promise<void> {
  const attempt = await prisma.examAttempt.findUnique({
    where: { id: attemptId },
    include: {
      exam: {
        include: {
          questions: {
            include: {
              options: true,
              answerSecret: true,
            },
          },
        },
      },
      answers: true,
    },
  });
  if (!attempt) return;

  for (const question of attempt.exam.questions) {
    if (question.type === 'TEXT') continue;
    const answer = attempt.answers.find((row) => row.questionId === question.id);
    const selected = [...(answer?.selectedOptionIds ?? [])].sort();

    let correctIds: string[];
    if (question.answerSecret) {
      const secret = cryptoService.decryptAnswerSecret(attempt.examId, question.id, {
        ciphertextWithTagBase64: question.answerSecret.encryptedSecretPayload,
        ivBase64: question.answerSecret.secretIv,
      });
      correctIds = [...secret.correctOptionIds].sort();
    } else {
      // Legacy fallback for unencrypted seed exams
      correctIds = question.options.filter((option) => option.isCorrect).map((option) => option.id).sort();
    }

    const isCorrect =
      selected.length === correctIds.length &&
      selected.every((id, index) => id === correctIds[index]);
    const awardedMarks = isCorrect ? question.marks : 0;
    await prisma.studentAnswer.upsert({
      where: { attemptId_questionId: { attemptId, questionId: question.id } },
      update: {
        awardedMarks,
        feedback: isCorrect ? 'Automatically marked: correct answer.' : 'Automatically marked: incorrect answer.',
      },
      create: {
        attemptId,
        questionId: question.id,
        answerText: null,
        selectedOptionIds: [],
        awardedMarks,
        feedback: isCorrect ? 'Automatically marked: correct answer.' : 'Automatically marked: incorrect answer.',
      },
    });
  }

  const hasWrittenQuestions = attempt.exam.questions.some((question) => question.type === 'TEXT');
  if (!hasWrittenQuestions) {
    const graded = await prisma.studentAnswer.findMany({
      where: { attemptId },
      select: { awardedMarks: true },
    });
    const total = graded.reduce((sum, answer) => sum + Number(answer.awardedMarks ?? 0), 0);
    await prisma.examAttempt.update({
      where: { id: attemptId },
      data: { totalMarks: total, markedAt: new Date(), markedById: null },
    });
  }
}
