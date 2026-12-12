export interface EncryptedQuestionEnvelope {
  questionId: string;
  examId: string;
  orderIndex: number;
  position: number;
  type: 'TEXT' | 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE';
  marks: string | number;
  ciphertextWithTagBase64: string;
  ivBase64: string;
}

export interface DecryptedQuestionOption {
  id: string;
  text: string;
  position: number;
}

export interface DecryptedQuestionContent {
  statement: string;
  options: DecryptedQuestionOption[];
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = window.atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function utf8ToBytes(value: string): Uint8Array {
  const encoded = new TextEncoder().encode(value);
  const buffer = new ArrayBuffer(encoded.byteLength);
  const bytes = new Uint8Array(buffer);
  bytes.set(encoded);
  encoded.fill(0);
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Imports the attempt's 256-bit AES-GCM decryption key as a NON-EXTRACTABLE CryptoKey
 * via window.crypto.subtle and immediately zero-fills the raw input buffer.
 */
export async function importNonExtractableAesKey(rawKeyBase64: string): Promise<CryptoKey> {
  const rawBytes = base64ToBytes(rawKeyBase64);
  try {
    return await window.crypto.subtle.importKey(
      'raw',
      rawBytes.buffer as ArrayBuffer,
      { name: 'AES-GCM', length: 256 },
      false, // Non-extractable: raw key material cannot be exported via DevTools or XSS
      ['decrypt'],
    );
  } finally {
    rawBytes.fill(0);
  }
}

/**
 * Imports the attempt's 256-bit HMAC-SHA256 signing key as a NON-EXTRACTABLE CryptoKey.
 */
export async function importNonExtractableHmacKey(rawHmacBase64: string): Promise<CryptoKey> {
  const rawBytes = base64ToBytes(rawHmacBase64);
  try {
    return await window.crypto.subtle.importKey(
      'raw',
      rawBytes.buffer as ArrayBuffer,
      { name: 'HMAC', hash: { name: 'SHA-256' }, length: 256 },
      false,
      ['sign'],
    );
  } finally {
    rawBytes.fill(0);
  }
}

/**
 * Signs an outgoing examination request with HMAC-SHA256, timestamp, and monotonic sequence
 * so replayed or tampered packets are rejected by the backend.
 */
export async function signExamRequest(
  hmacKey: CryptoKey,
  params: {
    method: string;
    fullApiPath: string;
    attemptId: string;
    sequence: number;
    bodyString?: string;
  },
): Promise<Record<string, string>> {
  const timestampMs = Date.now();
  const canonical = [
    params.method.toUpperCase(),
    params.fullApiPath,
    params.attemptId,
    String(timestampMs),
    String(params.sequence),
    params.bodyString ?? '',
  ].join('\n');

  const payloadBytes = utf8ToBytes(canonical);

  try {
    const signatureBuffer = await window.crypto.subtle.sign(
      'HMAC',
      hmacKey,
      payloadBytes.buffer as ArrayBuffer,
    );
    const signatureBytes = new Uint8Array(signatureBuffer);
    try {
      return {
        'X-Exam-Timestamp': String(timestampMs),
        'X-Exam-Sequence': String(params.sequence),
        'X-Exam-Signature': bytesToHex(signatureBytes),
      };
    } finally {
      signatureBytes.fill(0);
    }
  } finally {
    payloadBytes.fill(0);
  }
}

/**
 * Decrypts a single AES-256-GCM question envelope asynchronously off the main thread
 * using window.crypto.subtle and zero-fills temporary buffers before returning.
 */
export async function decryptSingleQuestion(
  aesKey: CryptoKey,
  envelope: EncryptedQuestionEnvelope,
): Promise<DecryptedQuestionContent> {
  const ivBytes = base64ToBytes(envelope.ivBase64);
  const cipherBytes = base64ToBytes(envelope.ciphertextWithTagBase64);
  const aadBytes = utf8ToBytes(`${envelope.examId}:${envelope.questionId}`);

  let plaintextBytes: Uint8Array | null = null;

  try {
    const decryptedBuffer = await window.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: ivBytes.buffer as ArrayBuffer,
        additionalData: aadBytes.buffer as ArrayBuffer,
        tagLength: 128,
      },
      aesKey,
      cipherBytes.buffer as ArrayBuffer,
    );

    plaintextBytes = new Uint8Array(decryptedBuffer);
    const decodedJson = new TextDecoder().decode(plaintextBytes);
    const parsed = JSON.parse(decodedJson) as Partial<DecryptedQuestionContent>;

    return {
      statement: typeof parsed.statement === 'string' ? parsed.statement : '',
      options: Array.isArray(parsed.options) ? parsed.options : [],
    };
  } finally {
    ivBytes.fill(0);
    cipherBytes.fill(0);
    aadBytes.fill(0);
    if (plaintextBytes) {
      plaintextBytes.fill(0);
    }
  }
}
