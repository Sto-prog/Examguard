import { useCallback, useEffect, useState } from 'react';
import { examService, type AttemptPayload } from '../services/exams';

export function useExamSession(attemptId: string | null) {
  const [attempt, setAttempt] = useState<AttemptPayload | null>(null);
  const [loading, setLoading] = useState(Boolean(attemptId));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const load = useCallback(async (silent = false) => {
    if (!attemptId) return;
    if (!silent) setLoading(true);
    setError('');
    try { setAttempt(await examService.getAttempt(attemptId)); }
    catch (e) { setError((e as Error).message); }
    finally { if (!silent) setLoading(false); }
  }, [attemptId]);
  useEffect(() => {
    void load();
    const interval = window.setInterval(() => { void load(true); }, 5000);
    return () => window.clearInterval(interval);
  }, [load]);
  const saveAnswer = useCallback(async (questionId: string, data: { answerText?: string; selectedOptionIds?: string[] }) => {
    if (!attemptId) return;
    setSaving(true);
    try {
      await examService.saveAnswer(attemptId, { questionId, ...data });
      setAttempt((current) => current ? ({ ...current, answers: [...current.answers.filter((answer) => answer.questionId !== questionId), { questionId, answerText: data.answerText ?? null, selectedOptionIds: data.selectedOptionIds ?? [] }] }) : current);
    } finally { setSaving(false); }
  }, [attemptId]);
  const submit = useCallback(() => attemptId ? examService.submitAttempt(attemptId) : Promise.reject(new Error('No examination attempt is active.')), [attemptId]);
  return { attempt, setAttempt, loading, error, saving, saveAnswer, submit, reload: load };
}
