import {
  Injectable,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';

export interface EncryptedBlob {
  ciphertextWithTagBase64: string;
  ivBase64: string;
}

export interface StudentQuestionOptionPlaintext {
  id: string;
  text: string;
  position: number;
}

export interface StudentQuestionPlaintext {
  statement: string;
  options: StudentQuestionOptionPlaintext[];
}

export interface AnswerSecretPlaintext {
  correctOptionIds: string[];
  markingScheme?: string;
}

const AES_ALGO = 'aes-256-gcm';
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const KEY_BYTES = 32;
const PASSCODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

@Injectable()
export class ExamCryptoService {
  private readonly logger = new Logger(ExamCryptoService.name);
  private readonly questionMasterKey: Buffer;
  private readonly answerMasterKey: Buffer;
  private readonly hmacPepper: Buffer;

  constructor() {
    this.questionMasterKey = this.loadOrDeriveMasterKey('EXAM_MASTER_KEY_HEX', 'exam-questions');
    this.answerMasterKey = this.loadOrDeriveMasterKey('ANSWER_MASTER_KEY_HEX', 'answer-secrets');
    this.hmacPepper = this.loadOrDeriveMasterKey('HMAC_SESSION_PEPPER_HEX', 'hmac-pepper');
  }

  private loadOrDeriveMasterKey(envName: string, purpose: string): Buffer {
    const hex = process.env[envName]?.trim();
    if (hex && /^[0-9a-fA-F]{64}$/.test(hex)) {
      return Buffer.from(hex, 'hex');
    }

    if (process.env.NODE_ENV === 'production') {
      throw new InternalServerErrorException(
        `Missing or invalid 256-bit hex secret (${envName}). Generate with: node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`,
      );
    }

    // Development fallback derived deterministically from JWT_SECRET / DATABASE_URL
    // so local development remains operational before .env secrets are populated.
    const fallbackSeed =
      process.env.JWT_SECRET || process.env.DATABASE_URL || 'examguard-local-dev-seed';
    this.logger.warn(
      `${envName} is not configured; using deterministic development key for ${purpose}. Set ${envName} in production.`,
    );
    return createHash('sha256')
      .update(`examguard-dev:${purpose}:${fallbackSeed}`, 'utf8')
      .digest();
  }

  /**
   * Derives a 256-bit AES-GCM session key scoped strictly to (examId, attemptId).
   * Master keys never leave the backend.
   */
  public deriveAttemptAesKey(
    examId: string,
    attemptId: string,
    passcodeHash?: string | null,
  ): Buffer {
    const scope = passcodeHash ? `${attemptId}:${passcodeHash}` : attemptId;
    const derived = hkdfSync(
      'sha256',
      this.questionMasterKey,
      Buffer.from(examId, 'utf8'),
      Buffer.from(`examguard:attempt-aes:${scope}`, 'utf8'),
      KEY_BYTES,
    );
    return Buffer.from(derived);
  }

  /**
   * Derives a 256-bit HMAC-SHA256 signing key scoped strictly to (examId, attemptId).
   */
  public deriveAttemptHmacKey(examId: string, attemptId: string): Buffer {
    const derived = hkdfSync(
      'sha256',
      this.hmacPepper,
      Buffer.from(examId, 'utf8'),
      Buffer.from(`examguard:attempt-hmac:${attemptId}`, 'utf8'),
      KEY_BYTES,
    );
    return Buffer.from(derived);
  }

  /**
   * Encrypts a question at rest under EXAM_MASTER_KEY_HEX using AES-256-GCM
   * with a fresh random 12-byte IV and appended 16-byte authentication tag.
   */
  public encryptQuestionAtRest(
    examId: string,
    questionId: string,
    payload: StudentQuestionPlaintext,
  ): EncryptedBlob {
    return this.encryptWithKey(
      this.questionMasterKey,
      JSON.stringify(payload),
      `rest-question:${examId}:${questionId}`,
    );
  }

  /**
   * Decrypts an at-rest encrypted question on the backend (for lecturer views
   * or re-encryption into an attempt-scoped transport envelope).
   */
  public decryptQuestionAtRest(
    examId: string,
    questionId: string,
    blob: EncryptedBlob,
  ): StudentQuestionPlaintext {
    const raw = this.decryptWithKey(
      this.questionMasterKey,
      blob,
      `rest-question:${examId}:${questionId}`,
    );
    return JSON.parse(raw) as StudentQuestionPlaintext;
  }

  /**
   * Encrypts a single student-facing question for browser delivery using the
   * attempt's derived AES-256-GCM session key and a fresh random 12-byte IV.
   */
  public encryptQuestionForAttempt(
    examId: string,
    attemptId: string,
    questionId: string,
    payload: StudentQuestionPlaintext,
    passcodeHash?: string | null,
  ): EncryptedBlob {
    const attemptKey = this.deriveAttemptAesKey(examId, attemptId, passcodeHash);
    try {
      return this.encryptWithKey(
        attemptKey,
        JSON.stringify(payload),
        `${examId}:${questionId}`,
      );
    } finally {
      attemptKey.fill(0);
    }
  }

  /**
   * Encrypts correct answer IDs and marking schemes separately under
   * ANSWER_MASTER_KEY_HEX (never accessible via student session keys).
   */
  public encryptAnswerSecret(
    examId: string,
    questionId: string,
    secret: AnswerSecretPlaintext,
  ): EncryptedBlob {
    return this.encryptWithKey(
      this.answerMasterKey,
      JSON.stringify(secret),
      `answer-secret:${examId}:${questionId}`,
    );
  }

  /**
   * Decrypts answer keys exclusively inside backend grading/lecturer workers.
   */
  public decryptAnswerSecret(
    examId: string,
    questionId: string,
    blob: EncryptedBlob,
  ): AnswerSecretPlaintext {
    const raw = this.decryptWithKey(
      this.answerMasterKey,
      blob,
      `answer-secret:${examId}:${questionId}`,
    );
    return JSON.parse(raw) as AnswerSecretPlaintext;
  }

  private encryptWithKey(key: Buffer, plaintextUtf8: string, aadUtf8: string): EncryptedBlob {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(AES_ALGO, key, iv, { authTagLength: AUTH_TAG_BYTES });
    cipher.setAAD(Buffer.from(aadUtf8, 'utf8'));

    const ciphertext = Buffer.concat([
      cipher.update(plaintextUtf8, 'utf8'),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();

    // Append 16-byte authentication tag directly to ciphertext for SubtleCrypto compatibility
    const combined = Buffer.concat([ciphertext, authTag]);

    return {
      ciphertextWithTagBase64: combined.toString('base64'),
      ivBase64: iv.toString('base64'),
    };
  }

  private decryptWithKey(key: Buffer, blob: EncryptedBlob, aadUtf8: string): string {
    const iv = Buffer.from(blob.ivBase64, 'base64');
    const combined = Buffer.from(blob.ciphertextWithTagBase64, 'base64');

    if (iv.length !== IV_BYTES || combined.length <= AUTH_TAG_BYTES) {
      throw new UnauthorizedException('Malformed ciphertext or IV.');
    }

    const ciphertext = combined.subarray(0, combined.length - AUTH_TAG_BYTES);
    const authTag = combined.subarray(combined.length - AUTH_TAG_BYTES);

    const decipher = createDecipheriv(AES_ALGO, key, iv, { authTagLength: AUTH_TAG_BYTES });
    decipher.setAAD(Buffer.from(aadUtf8, 'utf8'));
    decipher.setAuthTag(authTag);

    try {
      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      return decrypted.toString('utf8');
    } catch {
      throw new UnauthorizedException('Ciphertext authentication failed (tampering detected).');
    }
  }

  public verifyHmacSignature(
    hmacKey: Buffer,
    canonicalPayload: string,
    providedHexSignature: string,
  ): boolean {
    if (!/^[0-9a-fA-F]{64}$/.test(providedHexSignature)) {
      return false;
    }
    const expected = createHmac('sha256', hmacKey).update(canonicalPayload, 'utf8').digest();
    const provided = Buffer.from(providedHexSignature, 'hex');
    return expected.length === provided.length && timingSafeEqual(expected, provided);
  }

  public generateExamPasscode(): string {
    const chars: string[] = [];
    for (let i = 0; i < 8; i += 1) {
      chars.push(PASSCODE_ALPHABET[randomInt(PASSCODE_ALPHABET.length)]);
    }
    return `EG-${chars.slice(0, 4).join('')}-${chars.slice(4).join('')}`;
  }

  public normalizeExamPasscode(raw: string): string {
    return raw.trim().toUpperCase().replace(/[\s-]+/g, '');
  }

  public hashExamPasscode(examId: string, rawPasscode: string): string {
    const normalized = this.normalizeExamPasscode(rawPasscode);
    return createHmac('sha256', this.hmacPepper)
      .update(`exam-passcode:${examId}:${normalized}`, 'utf8')
      .digest('hex');
  }

  public verifyExamPasscode(
    examId: string,
    providedPasscode: string,
    expectedHexHash: string,
  ): boolean {
    if (!providedPasscode || !/^[0-9a-fA-F]{64}$/.test(expectedHexHash)) {
      return false;
    }
    const actualHex = this.hashExamPasscode(examId, providedPasscode);
    const actualBuf = Buffer.from(actualHex, 'hex');
    const expectedBuf = Buffer.from(expectedHexHash, 'hex');
    return actualBuf.length === expectedBuf.length && timingSafeEqual(actualBuf, expectedBuf);
  }

  public encryptExamPasscode(examId: string, plainPasscode: string): EncryptedBlob {
    return this.encryptWithKey(
      this.questionMasterKey,
      plainPasscode,
      `exam-passcode:${examId}`,
    );
  }

  public decryptExamPasscode(examId: string, blob: EncryptedBlob): string {
    return this.decryptWithKey(
      this.questionMasterKey,
      blob,
      `exam-passcode:${examId}`,
    );
  }
}
