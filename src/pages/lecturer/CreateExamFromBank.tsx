import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, CalendarClock, CheckCircle2, Sparkles } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import AppShell from '../../components/shared/AppShell';
import ExamAccessKeyPanel from '../../components/examination/ExamAccessKeyPanel';
import { questionBankService, type QuestionBankResponse } from '../../services/questionBank';

export default function CreateExamFromBank() {
  const { programmeUnitId = '' } = useParams(); const navigate = useNavigate();
  const [bank, setBank] = useState<QuestionBankResponse | null>(null);
  const [title, setTitle] = useState(''); const [instructions, setInstructions] = useState('');
  const [questionCount, setQuestionCount] = useState('10'); const [totalMarks, setTotalMarks] = useState('50');
  const [startsAt, setStartsAt] = useState(''); const [endsAt, setEndsAt] = useState('');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const [createdExamMeta, setCreatedExamMeta] = useState<{ id: string; title: string; accessKey: string; startsAt: string; endsAt: string; count: number; marks: number } | null>(null);
  useEffect(() => { questionBankService.list(programmeUnitId).then(setBank).catch((e: Error) => setError(e.message)); }, [programmeUnitId]);
  const totalBankMarks = useMemo(() => bank?.items.reduce((sum, item) => sum + Number(item.marks), 0) ?? 0, [bank]);
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(''); setBusy(true);
    if (!bank || Number(questionCount) > bank.items.length) { setError(`Your bank currently contains ${bank?.items.length ?? 0} questions.`); setBusy(false); return; }
    if (!startsAt || !endsAt || new Date(endsAt) <= new Date(startsAt)) { setError('The end date and time must be after the start date and time.'); setBusy(false); return; }
    try {
      const result = await questionBankService.createExam(programmeUnitId, { questionCount: Number(questionCount), totalMarks: Number(totalMarks), title, instructions: instructions.trim() || undefined, startsAt: new Date(startsAt).toISOString(), endsAt: new Date(endsAt).toISOString() }) as { exam: { id: string; title: string; accessKey?: string; startsAt: string; endsAt: string }; accessKey?: string; selectedQuestionCount: number; selectedTotalMarks: number };
      setCreatedExamMeta({
        id: result.exam.id,
        title: result.exam.title,
        accessKey: result.accessKey || result.exam.accessKey || '',
        startsAt: result.exam.startsAt,
        endsAt: result.exam.endsAt,
        count: result.selectedQuestionCount,
        marks: result.selectedTotalMarks,
      });
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return <AppShell title="Create exam from question bank" subtitle="ExamGuard will select a random set of questions that matches your requested count and total marks.">
    {!bank ? <div className="empty-state">Loading question bank…</div> : <div className="question-bank-layout create-bank-exam-layout">
      <aside className="question-bank-actions content-card"><Link className="unit-workspace-link" to={`/lecturer/units/${programmeUnitId}/question-bank`}><ArrowLeft size={16}/> Back to Question Bank</Link><div className="bank-available-summary"><b>{bank.items.length}</b><span>Available questions</span><b>{totalBankMarks.toFixed(2)}</b><span>Total available marks</span></div><p>Every created examination stores a snapshot of its selected questions and correct answers. Later question-bank edits will not change an existing exam.</p></aside>
      <form className="content-card form-stack create-bank-exam-form" onSubmit={submit}>
        <div className="section-heading"><div><h2>Define your examination</h2><p>{bank.offering.unit.code} · {bank.offering.programme.name} · Year {bank.offering.yearOfStudy}{bank.offering.semester ? ` · ${bank.offering.semester}` : ''}</p></div><Sparkles size={28}/></div>
        <label className="field"><span>Examination name</span><input required minLength={3} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. End of Semester Assessment"/></label>
        <label className="field"><span>Instructions <small>(optional)</small></span><textarea rows={3} maxLength={5000} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Instructions to students before they begin…"/></label>
        <div className="form-row"><label className="field"><span>Number of questions</span><input type="number" min="1" max={bank.items.length || 1} required value={questionCount} onChange={(e) => setQuestionCount(e.target.value)}/></label><label className="field"><span>Total exam marks</span><input type="number" min="0.5" step="0.5" required value={totalMarks} onChange={(e) => setTotalMarks(e.target.value)}/></label></div>
        <div className="bank-match-info"><CheckCircle2 size={17}/><span>ExamGuard searches your bank for a random combination of exactly {questionCount || 0} question(s) totalling {totalMarks || 0} marks. If no exact combination exists, it will tell you before creating the exam.</span></div>
        <div className="form-row"><label className="field"><span><CalendarClock size={14}/> Start date and time</span><input type="datetime-local" required value={startsAt} onChange={(e) => setStartsAt(e.target.value)}/></label><label className="field"><span><CalendarClock size={14}/> End date and time</span><input type="datetime-local" required value={endsAt} onChange={(e) => setEndsAt(e.target.value)}/></label></div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {createdExamMeta && (
          <div className="form-stack">
            <p className="form-success" role="status">
              Created <strong>{createdExamMeta.title}</strong> ({createdExamMeta.count} questions · {createdExamMeta.marks} marks) with unique encryption key.
            </p>
            <ExamAccessKeyPanel
              examId={createdExamMeta.id}
              examTitle={createdExamMeta.title}
              unitCode={bank.offering.unit.code}
              unitName={bank.offering.unit.name}
              startsAt={createdExamMeta.startsAt}
              endsAt={createdExamMeta.endsAt}
              initialKey={createdExamMeta.accessKey}
            />
            <div>
              <button
                type="button"
                className="secondary-button"
                onClick={() => navigate('/lecturer/invigilations', { state: { createdExamId: createdExamMeta.id } })}
              >
                Continue to Invigilation Schedule →
              </button>
            </div>
          </div>
        )}
        <button className="primary-button" disabled={busy || bank.items.length === 0}>{busy ? 'Selecting questions and creating exam…' : 'Generate and schedule examination'}</button>
        <p className="form-note">The examination will be scheduled and assigned to you as lead lecturer. You can release it to students from your examinations workspace.</p>
      </form>
    </div>}
  </AppShell>;
}
