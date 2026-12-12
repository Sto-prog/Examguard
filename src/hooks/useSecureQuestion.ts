import { useCallback, useEffect, useRef, useState } from 'react';
import {
  decryptSingleQuestion,
  type EncryptedQuestionEnvelope,
} from '../security/webCrypto';
import type { ExamQuestion } from '../services/exams';

interface UseSecureQuestionOptions {
  aesKey: CryptoKey | null;
  questionIndex: number;
  enabled: boolean;
  fetchEncryptedQuestion: (index: number) => Promise<EncryptedQuestionEnvelope>;
}

interface UseSecureQuestionResult {
  activeQuestion: ExamQuestion | null;
  loading: boolean;
  error: string | null;
  clearMemory: () => void;
}

/**
 * Fetches and decrypts ONLY the currently needed question into temporary component state.
 * Clears references on question navigation, page hide, or component unmount.
 * Never persists decrypted text or keys to localStorage, sessionStorage, or IndexedDB.
 */
export function useSecureQuestion({
  aesKey,
  questionIndex,
  enabled,
  fetchEncryptedQuestion,
}: UseSecureQuestionOptions): UseSecureQuestionResult {
  const [activeQuestion, setActiveQuestion] = useState<ExamQuestion | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef<number>(0);

  const clearMemory = useCallback(() => {
    setActiveQuestion(null);
  }, []);

  useEffect(() => {
    if (!enabled || !aesKey) {
      clearMemory();
      return;
    }

    const currentRequestId = requestIdRef.current + 1;
    requestIdRef.current = currentRequestId;

    // Clear previous question from component memory before requesting the next one
    clearMemory();
    setLoading(true);
    setError(null);

    let cancelled = false;

    (async () => {
      try {
        const envelope = await fetchEncryptedQuestion(questionIndex);
        if (cancelled || requestIdRef.current !== currentRequestId) {
          return;
        }

        const decrypted = await decryptSingleQuestion(aesKey, envelope);
        if (cancelled || requestIdRef.current !== currentRequestId) {
          return;
        }

        setActiveQuestion({
          id: envelope.questionId,
          statement: decrypted.statement,
          type: envelope.type,
          marks: envelope.marks,
          position: envelope.position,
          options: decrypted.options,
        });
      } catch (err: unknown) {
        if (!cancelled && requestIdRef.current === currentRequestId) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to authenticate or decrypt examination question.',
          );
        }
      } finally {
        if (!cancelled && requestIdRef.current === currentRequestId) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      clearMemory();
    };
  }, [aesKey, questionIndex, enabled, fetchEncryptedQuestion, clearMemory]);

  useEffect(() => {
    const handlePageHide = () => clearMemory();
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      clearMemory();
    };
  }, [clearMemory]);

  return { activeQuestion, loading, error, clearMemory };
}
