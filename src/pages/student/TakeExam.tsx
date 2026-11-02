import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { examService } from '../../services/exams';
import { useExamSession } from '../../hooks/useExamSession';
import ExamLayout from '../../components/examination/ExamLayout';
import QuestionCard from '../../components/examination/QuestionCard';
import QuestionNavigator from '../../components/examination/QuestionNavigator';
import CameraFeed from '../../components/proctoring/CameraFeed';
import { liveKitService } from '../../services/livekit';
import ExamRoom from '../../components/video/ExamRoom';

export default function TakeExam() {
  const { examId = '' } = useParams(); const navigate = useNavigate();
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [starting, setStarting] = useState(true); const [startError, setStartError] = useState('');
  const [index, setIndex] = useState(0); const [draftText, setDraftText] = useState(''); const [draftOptions, setDraftOptions] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false); const [submitError, setSubmitError] = useState('');
  const [roomToken, setRoomToken] = useState<{ url: string; token: string } | null>(null);
  const session = useExamSession(attemptId);
  const attempt = session.attempt;
  const saveAnswer = session.saveAnswer;
  const submitAttempt = session.submit;
  const attemptDeadline = attempt?.deadline;
  const questions = attempt?.exam.questions ?? [];
  const currentQuestion = questions[index];
  const savedAnswer = useMemo(() => attempt?.answers.find((answer) => answer.questionId === currentQuestion?.id), [attempt, currentQuestion]);

  useEffect(() => {
    let active = true;
    examService.startAttempt(examId).then(async (result) => {
      if (!active) return;
      setAttemptId(result.id);
      try { const room = await liveKitService.token(examId); if (active) setRoomToken({ url: room.url, token: room.token }); } catch (error) { console.warn('Live examination room is not available:', error); }
    }).catch((error: Error) => setStartError(error.message)).finally(() => { if (active) setStarting(false); });
    return () => { active = false; };
  }, [examId]);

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
      saveAnswer(currentQuestionId, currentQuestionType === 'TEXT' ? { answerText: draftText } : { selectedOptionIds: draftOptions })
        .catch((error: Error) => setSubmitError(error.message));
    }, 800);
    return () => window.clearTimeout(timeout);
  }, [attemptId, attempt?.status, currentQuestionId, currentQuestionType, draftText, draftOptions, session.saveAnswer]);
  const persistCurrent = useCallback(async () => {
    if (!currentQuestion) return;
    await saveAnswer(currentQuestion.id, currentQuestion.type === 'TEXT' ? { answerText: draftText } : { selectedOptionIds: draftOptions });
  }, [currentQuestion, draftText, draftOptions, saveAnswer]);
  const goTo = async (next: number) => {
    try { await persistCurrent(); setIndex(Math.max(0, Math.min(questions.length - 1, next))); }
    catch (error) { setSubmitError((error as Error).message); }
  };
  const submit = useCallback(async () => {
    if (!attemptId || submitting) return;
    setSubmitting(true); setSubmitError('');
    try { if (attemptDeadline && Date.now() < new Date(attemptDeadline).getTime()) await persistCurrent(); await submitAttempt(); navigate('/student/exams', { replace: true, state: { submitted: true } }); }
    catch (error) { setSubmitError((error as Error).message); setSubmitting(false); }
  }, [attemptId, submitting, persistCurrent, submitAttempt, navigate, attemptDeadline]);

  if (starting || (attemptId && (session.loading || (!session.attempt && !session.error)))) return <div className="page-center"><div className="spinner" /><p>Preparing your examination…</p></div>;
  if (startError || session.error || !attempt) return <div className="page-center"><div className="error-panel"><AlertCircle size={28} /><h2>Unable to start examination</h2><p>{startError || session.error || 'Examination attempt could not be loaded.'}</p><button className="primary-button" onClick={() => navigate('/student/exams')}>Return to my examinations</button></div></div>;
  if (attempt.status !== 'IN_PROGRESS') return <div className="page-center"><div className="success-panel"><CheckCircle2 size={30} /><h2>Examination submitted</h2><p>This attempt is no longer accepting answers.</p><button className="primary-button" onClick={() => navigate('/student/exams')}>Return to examinations</button></div></div>;

  return <ExamLayout title={attempt.exam.title} unit={`${attempt.exam.unit.code} · ${attempt.exam.unit.name}`} deadline={attempt.deadline} onExpire={() => void submit()} onSubmit={() => { if (window.confirm('Submit your examination? You will not be able to change your answers afterwards.')) void submit(); }} submitting={submitting}>
    {attempt.exam.instructions && <div className="exam-instructions">{attempt.exam.instructions}</div>}
    <div className="exam-workspace"><section className="exam-question-column">
      {currentQuestion && <QuestionCard question={currentQuestion} answerText={draftText} selectedOptionIds={draftOptions} onTextChange={setDraftText} onOptionToggle={(id) => setDraftOptions((current) => currentQuestion.type === 'SINGLE_CHOICE' ? [id] : current.includes(id) ? current.filter((item) => item !== id) : [...current, id])} />}
      <div className="exam-question-actions"><button className="secondary-button" disabled={index === 0} onClick={() => void goTo(index - 1)}>Previous</button><span>{session.saving ? 'Saving answer…' : 'Answers save to the server'}</span><button className="primary-button" disabled={index === questions.length - 1} onClick={() => void goTo(index + 1)}>Next question</button></div>
      {submitError && <p className="form-error">{submitError}</p>}
      <QuestionNavigator total={questions.length} current={index} answered={new Set(questions.flatMap((question, i) => attempt.answers.some((answer) => answer.questionId === question.id && (answer.answerText?.trim() || answer.selectedOptionIds.length)) ? [i] : []))} onSelect={(next) => void goTo(next)} />
    </section><aside className="exam-sidebar"><CameraFeed attemptId={attempt.id} compact />{roomToken && <ExamRoom url={roomToken.url} token={roomToken.token} publishCamera publishMicrophone={false} participantRole="student" />}</aside></div>
  </ExamLayout>;
}
