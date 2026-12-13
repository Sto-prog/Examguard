import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, KeyRound, Lock } from 'lucide-react';
import { examService } from '../../services/exams';
import { useExamSession } from '../../hooks/useExamSession';
import ExamLayout from '../../components/examination/ExamLayout';
import QuestionCard from '../../components/examination/QuestionCard';
import QuestionNavigator from '../../components/examination/QuestionNavigator';
import CameraFeed from '../../components/proctoring/CameraFeed';
import { liveKitService } from '../../services/livekit';
import ExamRoom from '../../components/video/ExamRoom';
import {
  importNonExtractableAesKey,
  importNonExtractableHmacKey,
} from '../../security/webCrypto';
import { useSecureQuestion } from '../../hooks/useSecureQuestion';

export default function TakeExam() {
  const { examId = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const initialNavPasscode = typeof (location.state as { passcode?: unknown } | null)?.passcode === 'string'
    ? String((location.state as { passcode?: string }).passcode)
    : '';
  const [passcodeInput, setPasscodeInput] = useState(initialNavPasscode);
  const [needsPasscode, setNeedsPasscode] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const verifiedPasscodeRef = useRef<string>(initialNavPasscode);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [starting, setStarting] = useState(true); const [startError, setStartError] = useState('');
  const [index, setIndex] = useState(0); const [draftText, setDraftText] = useState(''); const [draftOptions, setDraftOptions] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false); const [submitError, setSubmitError] = useState('');
  const [roomToken, setRoomToken] = useState<{ url: string; token: string } | null>(null);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);

  // Ephemeral non-extractable Web Crypto keys held strictly in component RAM
  const [aesKey, setAesKey] = useState<CryptoKey | null>(null);
  const hmacKeyRef = useRef<CryptoKey | null>(null);
  const sequenceRef = useRef<number>(0);

  const session = useExamSession(attemptId);
  const attempt = session.attempt;
  const setAttempt = session.setAttempt;
  const attemptDeadline = attempt?.deadline;
  const questions = attempt?.exam.questions ?? [];
  const currentQuestionMeta = questions[index];

  const initializeEncryptedSession = useCallback(
    async (suppliedPasscode?: string) => {
      setStartError('');
      setUnlocking(true);
      try {
        const codeToUse = (suppliedPasscode ?? verifiedPasscodeRef.current).trim() || undefined;
        const result = await examService.startAttempt(examId, codeToUse);
        if (result.status === 'IN_PROGRESS') {
          const keys = await examService.sessionKeys(result.id, codeToUse);
          const [importedAes, importedHmac] = await Promise.all([
            importNonExtractableAesKey(keys.aesKeyBase64),
            importNonExtractableHmacKey(keys.hmacKeyBase64),
          ]);
          sequenceRef.current = 0;
          hmacKeyRef.current = importedHmac;
          setAesKey(importedAes);
        }
        if (codeToUse) {
          verifiedPasscodeRef.current = codeToUse;
        }
        setNeedsPasscode(false);
        setAttemptId(result.id);
        try {
          const room = await liveKitService.token(examId);
          setRoomToken({ url: room.url, token: room.token });
        } catch (error) {
          console.warn('Live examination room is not available:', error);
        }
      } catch (error) {
        const msg = (error as Error).message || 'Unable to start examination.';
        if (/access key|passcode/i.test(msg)) {
          setNeedsPasscode(true);
          if (suppliedPasscode !== undefined) {
            setStartError(msg);
          }
        } else {
          setStartError(msg);
        }
      } finally {
        setStarting(false);
        setUnlocking(false);
      }
    },
    [examId],
  );

  useEffect(() => {
    void initializeEncryptedSession(initialNavPasscode || undefined);
    return () => {
      hmacKeyRef.current = null;
      verifiedPasscodeRef.current = '';
      setAesKey(null);
    };
  }, [initializeEncryptedSession, initialNavPasscode]);

  const fetchEncryptedQuestion = useCallback(
    async (targetIndex: number) => {
      if (!attemptId || !hmacKeyRef.current) {
        throw new Error('Cryptographic examination session is not initialized.');
      }
      sequenceRef.current += 1;
      return examService.encryptedQuestionAt(
        attemptId,
        targetIndex,
        hmacKeyRef.current,
        sequenceRef.current,
      );
    },
    [attemptId],
  );

  const {
    activeQuestion,
    loading: decryptingQuestion,
    error: decryptionError,
    clearMemory: clearQuestionMemory,
  } = useSecureQuestion({
    aesKey,
    questionIndex: index,
    enabled: Boolean(attemptId && attempt?.status === 'IN_PROGRESS' && questions.length > 0),
    fetchEncryptedQuestion,
  });

  const currentQuestion = activeQuestion;
  const savedAnswer = useMemo(
    () => attempt?.answers.find((answer) => answer.questionId === (currentQuestion?.id ?? currentQuestionMeta?.id)),
    [attempt, currentQuestion?.id, currentQuestionMeta?.id],
  );

  const saveSignedAnswer = useCallback(
    async (questionId: string, data: { answerText?: string; selectedOptionIds?: string[] }) => {
      if (!attemptId || !hmacKeyRef.current) return;
      sequenceRef.current += 1;
      await examService.saveAnswer(attemptId, { questionId, ...data }, {
        hmacKey: hmacKeyRef.current,
        sequence: sequenceRef.current,
      });
      setAttempt((current) =>
        current
          ? {
              ...current,
              answers: [
                ...current.answers.filter((answer) => answer.questionId !== questionId),
                {
                  questionId,
                  answerText: data.answerText ?? null,
                  selectedOptionIds: data.selectedOptionIds ?? [],
                },
              ],
            }
          : current,
      );
    },
    [attemptId, setAttempt],
  );

  const savedAnswerText = savedAnswer?.answerText ?? '';
  const savedOptionIds = savedAnswer?.selectedOptionIds ?? [];
  const savedOptionKey = savedOptionIds.join(',');
  useEffect(() => {
    setDraftText((current) => current === savedAnswerText ? current : savedAnswerText);
    setDraftOptions((current) => current.join(',') === savedOptionKey ? current : (savedOptionKey ? savedOptionKey.split(',') : []));
  }, [currentQuestion?.id, savedAnswerText, savedOptionKey]);

  const currentQuestionId = currentQuestion?.id;
  const currentQuestionType = currentQuestion?.type;
  useEffect(() => {
    if (!attemptId || attempt?.status !== 'IN_PROGRESS' || !currentQuestionId || !currentQuestionType) return;
    const timeout = window.setTimeout(() => {
      saveSignedAnswer(currentQuestionId, currentQuestionType === 'TEXT' ? { answerText: draftText } : { selectedOptionIds: draftOptions })
        .catch((error: Error) => setSubmitError(error.message));
    }, 800);
    return () => window.clearTimeout(timeout);
  }, [attemptId, attempt?.status, currentQuestionId, currentQuestionType, draftText, draftOptions, saveSignedAnswer]);

  const persistCurrent = useCallback(async () => {
    if (!currentQuestion) return;
    await saveSignedAnswer(currentQuestion.id, currentQuestion.type === 'TEXT' ? { answerText: draftText } : { selectedOptionIds: draftOptions });
  }, [currentQuestion, draftText, draftOptions, saveSignedAnswer]);

  const goTo = async (next: number) => {
    try {
      await persistCurrent();
      clearQuestionMemory();
      setDraftText('');
      setDraftOptions([]);
      setIndex(Math.max(0, Math.min(questions.length - 1, next)));
    } catch (error) {
      setSubmitError((error as Error).message);
    }
  };

  const submit = useCallback(async () => {
    if (!attemptId || submitting) return;
    setSubmitting(true); setSubmitError('');
    try {
      if (attemptDeadline && Date.now() < new Date(attemptDeadline).getTime()) await persistCurrent();
      if (hmacKeyRef.current) {
        sequenceRef.current += 1;
        await examService.submitAttempt(attemptId, {
          hmacKey: hmacKeyRef.current,
          sequence: sequenceRef.current,
        });
      } else {
        await session.submit();
      }
      clearQuestionMemory();
      hmacKeyRef.current = null;
      setAesKey(null);
      navigate('/student/results', { replace: true, state: { submitted: true } });
    } catch (error) {
      setSubmitError((error as Error).message);
      setSubmitting(false);
    }
  }, [attemptId, submitting, persistCurrent, session, navigate, attemptDeadline, clearQuestionMemory]);

  if (starting || (attemptId && (session.loading || (!session.attempt && !session.error)))) return <div className="page-center"><div className="spinner" /><p>Preparing your encrypted examination…</p></div>;
  if (needsPasscode && !attempt) {
    return (
      <div className="page-center">
        <div className="error-panel" style={{ maxWidth: 460, width: '100%', textAlign: 'left' }}>
          <span className="section-kicker">
            <Lock size={13} /> ENCRYPTED EXAMINATION
          </span>
          <h2 style={{ marginTop: '0.35rem' }}>Enter Examination Access Key</h2>
          <p>
            This examination is locked with a unique passcode. Enter the access key shared by your lecturer to decrypt and enter the session.
          </p>
          <form
            className="form-stack"
            style={{ width: '100%', marginTop: '0.75rem' }}
            onSubmit={(e) => {
              e.preventDefault();
              void initializeEncryptedSession(passcodeInput);
            }}
          >
            <label className="field">
              <span>Access Key</span>
              <input
                required
                autoFocus
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value.toUpperCase())}
                placeholder="e.g. EG-7K9M-P4X2"
                style={{ fontFamily: 'monospace', letterSpacing: '0.1em', fontSize: '1.05rem' }}
              />
            </label>
            {startError && (
              <p className="form-error" role="alert">
                {startError}
              </p>
            )}
            <div className="form-actions" style={{ justifyContent: 'space-between' }}>
              <button
                type="button"
                className="secondary-button"
                onClick={() => navigate('/student/exams')}
                disabled={unlocking}
              >
                Back to exams
              </button>
              <button type="submit" className="primary-button" disabled={unlocking}>
                <KeyRound size={15} />
                {unlocking ? 'Decrypting session…' : 'Unlock examination'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }
  if (startError || session.error || !attempt) return <div className="page-center"><div className="error-panel"><AlertCircle size={28} /><h2>Unable to start examination</h2><p>{startError || session.error || 'Examination attempt could not be loaded.'}</p><button className="primary-button" onClick={() => navigate('/student/exams')}>Return to my examinations</button></div></div>;
  if (attempt.status !== 'IN_PROGRESS') {
    const wasTerminated = attempt.status === 'TERMINATED';
    return <div className="page-center"><div className="success-panel"><CheckCircle2 size={30} /><h2>{wasTerminated ? 'Examination ended by the lecturer' : 'Examination submitted'}</h2><p>{wasTerminated ? 'This examination was terminated. Your saved responses have been retained for review.' : 'This attempt is no longer accepting answers.'}</p><button className="primary-button" onClick={() => navigate('/student/results')}>View my results</button></div></div>;
  }

  return <ExamLayout attemptId={attempt.id} title={attempt.exam.title} unit={`${attempt.exam.unit.code} · ${attempt.exam.unit.name}`} deadline={attempt.deadline} onExpire={() => void submit()} onSubmit={() => { if (window.confirm('Submit your examination? You will not be able to change your answers afterwards.')) void submit(); }} submitting={submitting}>
    {attempt.exam.instructions && <div className="exam-instructions">{attempt.exam.instructions}</div>}
    <div className="exam-workspace"><section className="exam-question-column">
      {decryptingQuestion && <div className="question-card"><p>Decrypting question {index + 1}…</p></div>}
      {decryptionError && <p className="form-error">{decryptionError}</p>}
      {!decryptingQuestion && currentQuestion && <QuestionCard question={currentQuestion} answerText={draftText} selectedOptionIds={draftOptions} onTextChange={setDraftText} onOptionToggle={(id) => setDraftOptions((current) => currentQuestion.type === 'SINGLE_CHOICE' ? [id] : current.includes(id) ? current.filter((item) => item !== id) : [...current, id])} />}
      <div className="exam-question-actions"><button className="secondary-button" disabled={index === 0 || decryptingQuestion} onClick={() => void goTo(index - 1)}>Previous</button><span>{session.saving ? 'Saving answer…' : 'Encrypted session · Answers save to the server'}</span><button className="primary-button" disabled={index === questions.length - 1 || decryptingQuestion} onClick={() => void goTo(index + 1)}>Next question</button></div>
      {submitError && <p className="form-error">{submitError}</p>}
      <QuestionNavigator total={questions.length} current={index} answered={new Set(questions.flatMap((question, i) => attempt.answers.some((answer) => answer.questionId === question.id && (answer.answerText?.trim() || answer.selectedOptionIds.length)) ? [i] : []))} onSelect={(next) => void goTo(next)} />
    </section><aside className="exam-sidebar">
      <CameraFeed attemptId={attempt.id} compact onStreamReady={setCameraStream} />
      {roomToken && cameraStream && <ExamRoom url={roomToken.url} token={roomToken.token} publishCamera publishMicrophone={false} participantRole="student" videoStream={cameraStream} />}
    </aside></div>
  </ExamLayout>;
}
