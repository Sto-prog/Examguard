import {
  CanActivate,
  ConflictException,
  ExecutionContext,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../prisma/prisma.service';
import { ExamCryptoService } from './exam-crypto.service';

interface RequestWithUser extends Request {
  user?: AuthenticatedUser;
}

@Injectable()
export class HmacExamGuard implements CanActivate {
  private readonly maxClockSkewMs = Number(process.env.HMAC_MAX_CLOCK_SKEW_MS ?? 30_000);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cryptoService: ExamCryptoService,
  ) {}

  public async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<RequestWithUser>();
    const userId = req.user?.id;
    const attemptId = String(req.params.attemptId ?? '');

    if (!userId || !attemptId) {
      throw new UnauthorizedException('Missing authenticated examination session.');
    }

    const timestampHeader = req.header('x-exam-timestamp');
    const sequenceHeader = req.header('x-exam-sequence');
    const signatureHeader = req.header('x-exam-signature');

    if (!timestampHeader || !sequenceHeader || !signatureHeader) {
      throw new UnauthorizedException('Missing cryptographic request headers.');
    }

    const timestampMs = Number(timestampHeader);
    const sequence = Number(sequenceHeader);

    if (!Number.isFinite(timestampMs) || !Number.isInteger(sequence) || sequence < 1) {
      throw new UnauthorizedException('Invalid timestamp or monotonic sequence number.');
    }

    if (Math.abs(Date.now() - timestampMs) > this.maxClockSkewMs) {
      throw new UnauthorizedException('Examination request expired or clock skew exceeded.');
    }

    const student = await this.prisma.studentProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!student) {
      throw new UnauthorizedException('Student profile not found.');
    }

    const attempt = await this.prisma.examAttempt.findFirst({
      where: { id: attemptId, studentId: student.id },
      select: { id: true, examId: true },
    });
    if (!attempt) {
      throw new NotFoundException('Examination attempt not found.');
    }

    const bodyString =
      req.body && typeof req.body === 'object' && Object.keys(req.body as Record<string, unknown>).length > 0
        ? JSON.stringify(req.body)
        : '';

    const canonicalPayload = [
      req.method.toUpperCase(),
      req.originalUrl,
      attempt.id,
      String(timestampMs),
      String(sequence),
      bodyString,
    ].join('\n');

    const hmacKey = this.cryptoService.deriveAttemptHmacKey(attempt.examId, attempt.id);
    try {
      const valid = this.cryptoService.verifyHmacSignature(
        hmacKey,
        canonicalPayload,
        signatureHeader,
      );
      if (!valid) {
        throw new UnauthorizedException('Invalid HMAC-SHA256 request signature.');
      }
    } finally {
      hmacKey.fill(0);
    }

    // Atomic monotonic sequence check to detect and block replayed requests
    const updated = await this.prisma.examAttemptSecurityState.updateMany({
      where: {
        attemptId: attempt.id,
        studentId: student.id,
        examId: attempt.examId,
        lastSequence: { lt: sequence },
      },
      data: {
        lastSequence: sequence,
      },
    });

    if (updated.count === 0) {
      throw new ConflictException('Replayed or out-of-order examination request rejected.');
    }

    return true;
  }
}
