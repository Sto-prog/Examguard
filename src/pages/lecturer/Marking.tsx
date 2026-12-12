import { useEffect, useMemo, useState } from 'react';
import { ClipboardCheck, FileText, GraduationCap, Save } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import AppShell from '../../components/shared/AppShell';
import { examService } from '../../services/exams';

interface MarkingExam {
  id: string; title: string; status: string; startsAt: string;
  unit: { code: string; name: string };
  programmes: string[];
  submittedCount: number; pendingMarkingCount: number; writtenQuestionCount: number;
}
interface MarkQuestion {
  id: string; statement: string; type: 'TEXT' | 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE'; marks: string | number; position: number;
  options: { id: string; text: string; isCorrect: boolean; position: number }[];
}
interface MarkAnswer { questionId: string; answerText: string | null; selectedOptionIds: string[]; awardedMarks: string | number | null; feedback: string | null }
interface MarkAttempt {
  id: string; status: string; submittedAt: string | null; totalMarks: string | number | null; markedAt: string | null;
  student: { fullName: string; email: string; registrationNumber: string };
  answers: MarkAnswer[];
}
interface SubmissionData { exam: { id: string; title: string; questions: MarkQuestion[] }; attempts: MarkAttempt[] }

export default function Marking() {
  const { examId } = useParams();
  const [exams, setExams] = useState<MarkingExam[]>([]);
  const [data, setData] = useState<SubmissionData | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selectedAttempt = useMemo(() => data?.attempts.find((attempt) => attempt.id === selectedId) ?? data?.attempts[0], [data, selectedId]);

  useEffect(() => {
    if (examId) return;
    let active = true;
    examService.markingExams().then((rows) => { if (active) setExams(rows); }).catch((e: Error) => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [examId]);

  const loadSubmissions = async () => {
    if (!examId) return;
    const result = await examService.examSubmissions(examId) as SubmissionData;
    setData(result);
    setSelectedId((current) => current && result.attempts.some((attempt) => attempt.id === current) ? current : result.attempts[0]?.id ?? '');
  };
  useEffect(() => {
    if (!examId) return;
    let active = true;
    examService.examSubmissions(examId).then((result) => { if (active) setData(result as SubmissionData); }).catch((e: Error) => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [examId]);

  useEffect(() => {
    if (!selectedAttempt || !data) return;
    const nextMarks: Record<string, string> = {};
    const nextFeedback: Record<string, string> = {};
    data.exam.questions.filter((question) => question.type === 'TEXT').forEach((question) => {
      const answer = selectedAttempt.answers.find((row) => row.questionId === question.id);
      nextMarks[question.id] = answer?.awardedMarks == null ? '' : String(answer.awardedMarks);
      nextFeedback[question.id] = answer?.feedback ?? '';
    });
    setMarks(nextMarks);
    setFeedback(nextFeedback);
    setNotice('');
  }, [selectedAttempt?.id, data?.exam.questions]);

  async function saveMarks() {
    if (!examId || !selectedAttempt) return;
    const pending = data?.exam.questions.filter((question) => question.type === 'TEXT' && marks[question.id] !== undefined && marks[question.id] !== '') ?? [];
    if (!pending.length) { setError('Enter marks for at least one written-response question.'); return; }
    const payload = pending.map((question) => ({ questionId: question.id, awardedMarks: Number(marks[question.id]), feedback: feedback[question.id] ?? '' }));
    if (payload.some((answer) => !Number.isFinite(answer.awardedMarks) || answer.awardedMarks < 0)) { setError('Enter a valid mark for each response.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      await examService.markSubmission(examId, selectedAttempt.id, payload);
      await loadSubmissions();
      setNotice('Marks saved successfully. The attempt total updates when every written question has been marked.');
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  if (!examId) return <AppShell title="Marking centre" subtitle="Review submitted examinations and mark written responses.">
    {error && <p className="form-error">{error}</p>}
    {loading ? <div className="empty-state">Loading examinations…</div> : exams.length ? <div className="record-list">{exams.map((exam) => <article className="content-card marking-exam-card" key={exam.id}>
      <div className="marking-exam-icon"><ClipboardCheck size={22} /></div>
      <div className="marking-exam-copy"><h2>{exam.title}</h2><p>{exam.unit.code} · {exam.unit.name}</p><small>{exam.programmes.join(', ')} · {new Date(exam.startsAt).toLocaleString()}</small></div>
      <div className="marking-exam-counts"><b>{exam.submittedCount}</b><small>submitted</small><b>{exam.pendingMarkingCount}</b><small>awaiting review</small></div>
      <Link className="small-button" to={`/lecturer/exams/${exam.id}/mark`}>Open marking</Link>
    </article>)}</div> : <div className="empty-state">No submitted examinations are ready for marking yet. Submissions will appear here after students finish their papers.</div>}
  </AppShell>;

  const writtenCount = data?.exam.questions.filter((question) => question.type === 'TEXT').length ?? 0;
  const selectedAnswerMap = new Map((selectedAttempt?.answers ?? []).map((answer) => [answer.questionId, answer]));
  const allMarked = Boolean(selectedAttempt?.markedAt);
  return <AppShell title="Examination marking" subtitle={data ? `${data.exam.title} · ${data.attempts.length} submitted attempt(s)` : 'Loading submitted answers.'}>
    <div className="monitor-toolbar"><Link className="text-link" to="/lecturer/marking">← All examinations for marking</Link><span className="status-pill status-blue">{data?.attempts.length ?? 0} submissions</span></div>
    {loading && <div className="empty-state">Loading submitted answers…</div>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="form-success" role="status">{notice}</p>}
    {data && !data.attempts.length && <div className="empty-state">No students have submitted this examination yet.</div>}
    {data && data.attempts.length > 0 && <>
      <div className="marking-layout">
        <section className="content-card marking-submissions"><div className="section-heading"><div><h2>Submitted scripts</h2><p>Select a student to review their answers.</p></div><GraduationCap size={22} /></div>
          {data.attempts.map((attempt) => <button type="button" key={attempt.id} className={`marking-student ${selectedAttempt?.id === attempt.id ? 'is-selected' : ''}`} onClick={() => setSelectedId(attempt.id)}>
            <span className="marking-student-avatar">{attempt.student.fullName.slice(0, 1).toUpperCase()}</span><span className="marking-student-detail"><b>{attempt.student.fullName}</b><small>{attempt.student.registrationNumber}</small><small>{attempt.markedAt ? 'Fully marked' : 'Marking pending'}</small></span><span className="marking-student-score">{attempt.totalMarks == null ? '—' : Number(attempt.totalMarks).toFixed(2)}</span>
          </button>)}
        </section>
        {selectedAttempt && <section className="content-card marking-script"><div className="section-heading"><div><span className="section-kicker"><FileText size={13} /> STUDENT SCRIPT</span><h2>{selectedAttempt.student.fullName}</h2><p>{selectedAttempt.student.registrationNumber} · {selectedAttempt.student.email}</p></div><span className={`status-pill ${allMarked ? 'status-green' : 'status-amber'}`}>{allMarked ? 'Marked' : 'Awaiting marking'}</span></div>
          <div className="marking-summary"><div><small>Submitted</small><b>{selectedAttempt.submittedAt ? new Date(selectedAttempt.submittedAt).toLocaleString() : '—'}</b></div><div><small>Written questions</small><b>{writtenCount}</b></div><div><small>Total score</small><b>{selectedAttempt.totalMarks == null ? 'Pending' : Number(selectedAttempt.totalMarks).toFixed(2)}</b></div></div>
          {data.exam.questions.map((question) => {
            const answer = selectedAnswerMap.get(question.id);
            const selectedOptions = question.options.filter((option) => answer?.selectedOptionIds.includes(option.id));
            const correctOptions = question.options.filter((option) => option.isCorrect);
            return <article className="marking-question" key={question.id}>
              <div className="marking-question-heading"><b>Question {question.position}</b><span>{question.type === 'TEXT' ? 'Written response' : 'Auto-marked objective'}</span><small>{question.marks} mark(s)</small></div>
              <p className="marking-question-statement">{question.statement}</p>
              {question.type === 'TEXT' ? <>
                <div className="student-response"><small>Student response</small><p>{answer?.answerText?.trim() || 'No written response submitted.'}</p></div>
                <div className="marking-input-row"><label className="field"><span>Awarded marks (max {question.marks})</span><input type="number" min="0" max={Number(question.marks)} step="0.25" value={marks[question.id] ?? ''} onChange={(event) => setMarks((current) => ({ ...current, [question.id]: event.target.value }))} placeholder="Enter marks" /></label><label className="field"><span>Feedback (optional)</span><textarea rows={2} value={feedback[question.id] ?? ''} onChange={(event) => setFeedback((current) => ({ ...current, [question.id]: event.target.value }))} placeholder="Comments for the student" /></label></div>
                {answer?.awardedMarks != null && <small className="marked-answer-label">Previously saved: {Number(answer.awardedMarks).toFixed(2)} mark(s)</small>}
              </> : <div className="objective-mark-result"><div><small>Student selected</small><p>{selectedOptions.length ? selectedOptions.map((option) => option.text).join(' · ') : 'No option selected'}</p></div><div><small>Correct answer</small><p>{correctOptions.map((option) => option.text).join(' · ') || 'No correct option configured'}</p></div><strong>{answer?.awardedMarks == null ? 'Not graded' : `${Number(answer.awardedMarks).toFixed(2)} / ${Number(question.marks).toFixed(2)}`}</strong></div>}
            </article>;
          })}
          {writtenCount > 0 ? <div className="marking-save-row"><p>Automatically marked questions are scored immediately. The final total appears after every written question has a mark.</p><button className="primary-button" disabled={busy} onClick={() => void saveMarks()}><Save size={16} />{busy ? 'Saving marks…' : 'Save written marks'}</button></div> : <p className="form-success">This paper contains only objective questions and has been automatically marked.</p>}
        </section>}
      </div>
    </>}
  </AppShell>;
}
