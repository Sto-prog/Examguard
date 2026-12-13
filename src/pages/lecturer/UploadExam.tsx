import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import AppShell from '../../components/shared/AppShell';
import ExamAccessKeyPanel from '../../components/examination/ExamAccessKeyPanel';
import { Field } from '../student/Register';
import { examService, type LecturerExamAssignment, type UnitItem } from '../../services/exams';

type OptionDraft = { text: string; isCorrect: boolean };
type QuestionDraft = { statement: string; type: 'TEXT' | 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE'; marks: number; options: OptionDraft[] };
const blankQuestion = (): QuestionDraft => ({ statement: '', type: 'TEXT', marks: 10, options: [] });

export default function UploadExam() {
  const [units, setUnits] = useState<UnitItem[]>([]); const [unitId, setUnitId] = useState('');
  const [assignments, setAssignments] = useState<LecturerExamAssignment[]>([]); const [optionsLoading, setOptionsLoading] = useState(true);
  const [programmeIds, setProgrammeIds] = useState<string[]>([]);
  const [title, setTitle] = useState(''); const [instructions, setInstructions] = useState(''); const [duration, setDuration] = useState('120');
  const [startsAt, setStartsAt] = useState(''); const [endsAt, setEndsAt] = useState(''); const [questions, setQuestions] = useState<QuestionDraft[]>([blankQuestion()]);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [success, setSuccess] = useState('');
  const [createdExamMeta, setCreatedExamMeta] = useState<{ id: string; title: string; unitCode: string; unitName: string; accessKey: string; startsAt: string; endsAt: string } | null>(null);
  const navigate = useNavigate();
  useEffect(() => { examService.examCreationOptions().then((options) => { setUnits(options.units); setAssignments(options.assignments); setUnitId(options.units[0]?.id ?? ''); }).catch((e: Error) => setError(e.message)).finally(() => setOptionsLoading(false)); }, []);
  const programmeMap = new Map<string, { id: string; name: string; schoolName: string; years: number[] }>();
  assignments.filter((item) => item.unit.id === unitId).forEach((item) => {
    const existing = programmeMap.get(item.programme.id);
    if (existing) existing.years.push(item.yearOfStudy);
    else programmeMap.set(item.programme.id, { ...item.programme, years: [item.yearOfStudy] });
  });
  const programmes = Array.from(programmeMap.values());
  function updateQuestion(index: number, update: Partial<QuestionDraft>) { setQuestions((current) => current.map((question, i) => i === index ? { ...question, ...update } : question)); }
  function setType(index: number, type: QuestionDraft['type']) { updateQuestion(index, { type, options: type === 'TEXT' ? [] : [{ text: '', isCorrect: false }, { text: '', isCorrect: false }] }); }
  function updateOption(qIndex: number, oIndex: number, update: Partial<OptionDraft>) {
    setQuestions((current) => current.map((question, i) => i !== qIndex ? question : ({ ...question, options: question.options.map((option, j) => j === oIndex ? { ...option, ...update } : option) })));
  }
  function addOption(qIndex: number) { updateQuestion(qIndex, { options: [...questions[qIndex].options, { text: '', isCorrect: false }] }); }
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(''); setSuccess('');
    if (!unitId) { setError(units.length ? 'Select a unit assigned to you.' : 'You do not have any teaching allocations yet. Ask your COD to assign at least one programme and unit to you.'); return; }
    if (!programmeIds.length) { setError('Select at least one programme assigned to you for this unit.'); return; }
    if (!startsAt || !endsAt || new Date(endsAt) <= new Date(startsAt)) { setError('Enter a valid examination start and end time.'); return; }
    if (questions.some((q) => !q.statement.trim() || (q.type !== 'TEXT' && (q.options.length < 2 || q.options.some((o) => !o.text.trim()) || q.options.filter((o) => o.isCorrect).length === 0 || (q.type === 'SINGLE_CHOICE' && q.options.filter((o) => o.isCorrect).length !== 1))))) { setError('Complete each question and mark the correct option(s) for objective questions.'); return; }
    setBusy(true);
    try {
      const result = await examService.createExam({ unitId, programmeIds, title, instructions, durationMinutes: Number(duration), startsAt: new Date(startsAt).toISOString(), endsAt: new Date(endsAt).toISOString(), questions });
      const created = result as { id: string; title: string; accessKey?: string; startsAt: string; endsAt: string; unit?: { code: string; name: string } };
      const selectedUnit = units.find((u) => u.id === unitId);
      setSuccess('Examination encrypted, saved, and scheduled. Share the unique access key below with your registered students.');
      setCreatedExamMeta({
        id: created.id,
        title: created.title || title,
        unitCode: created.unit?.code || selectedUnit?.code || '',
        unitName: created.unit?.name || selectedUnit?.name || '',
        accessKey: created.accessKey || '',
        startsAt: created.startsAt || new Date(startsAt).toISOString(),
        endsAt: created.endsAt || new Date(endsAt).toISOString(),
      });
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <AppShell title="Create examination" subtitle="Build a structured examination paper and schedule its release.">
    <form className="content-card form-stack" onSubmit={submit}>
      <div className="form-section-title"><h2>Examination details</h2><p>Only students with confirmed enrollment in the selected unit will be eligible.</p></div>
      <Field label="Examination title"><input required minLength={3} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="End of semester examination" /></Field>
      <Field label="Unit"><select required value={unitId} disabled={optionsLoading || units.length === 0} onChange={(e) => { setUnitId(e.target.value); setProgrammeIds([]); }}><option value="">{optionsLoading ? 'Loading your teaching allocations…' : 'Select an assigned unit'}</option>{units.map((unit) => <option key={unit.id} value={unit.id}>{unit.code} — {unit.name}</option>)}</select></Field>
      {!optionsLoading && units.length === 0 && <div className="notice exam-allocation-notice"><strong>No teaching allocations found.</strong> Your COD must assign you to a programme and unit before you can create an examination.</div>}
      <div className="field"><span>Eligible programmes</span><p className="field-hint">Only programmes where your COD has allocated this unit to you are listed. Students must also have confirmed enrollment.</p><div className="programme-check-list">{programmes.map((programme) => <label className="answer-option" key={programme.id}><input type="checkbox" checked={programmeIds.includes(programme.id)} onChange={(event) => setProgrammeIds((current) => event.target.checked ? [...current, programme.id] : current.filter((id) => id !== programme.id))} /><span>{programme.schoolName} — {programme.name}<small className="exam-programme-years">Year{programme.years.length > 1 ? 's' : ''} {Array.from(new Set(programme.years)).sort((a, b) => a - b).join(', ')}</small></span></label>)}</div>{!optionsLoading && unitId && programmes.length === 0 && <small className="form-error">Your COD has not allocated this unit to you for any programme.</small>}</div>
      <Field label="Instructions"><textarea rows={3} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Instructions shown to students before they begin." /></Field>
      <div className="form-row"><Field label="Duration (minutes)"><input type="number" min="1" required value={duration} onChange={(e) => setDuration(e.target.value)} /></Field><Field label="Start date and time"><input type="datetime-local" required value={startsAt} onChange={(e) => setStartsAt(e.target.value)} /></Field><Field label="End date and time"><input type="datetime-local" required value={endsAt} onChange={(e) => setEndsAt(e.target.value)} /></Field></div>
      <div className="form-section-title"><h2>Questions</h2><p>Add questions, marks and options. Correct answers are never sent to student clients.</p></div>
      {questions.map((question, qIndex) => <section className="question-editor" key={qIndex}><div className="question-editor-head"><strong>Question {qIndex + 1}</strong>{questions.length > 1 && <button type="button" className="icon-button" onClick={() => setQuestions((current) => current.filter((_, i) => i !== qIndex))} aria-label="Remove question"><Trash2 size={16} /></button>}</div><Field label="Question statement"><textarea required rows={3} value={question.statement} onChange={(e) => updateQuestion(qIndex, { statement: e.target.value })} /></Field><div className="form-row"><Field label="Question type"><select value={question.type} onChange={(e) => setType(qIndex, e.target.value as QuestionDraft['type'])}><option value="TEXT">Written response</option><option value="SINGLE_CHOICE">Single choice</option><option value="MULTIPLE_CHOICE">Multiple choice</option></select></Field><Field label="Marks"><input type="number" min="1" required value={question.marks} onChange={(e) => updateQuestion(qIndex, { marks: Number(e.target.value) })} /></Field></div>
        {question.type !== 'TEXT' && <div className="option-editor"><span className="field-caption">Options — select correct answer(s)</span>{question.options.map((option, oIndex) => <div className="option-edit-row" key={oIndex}><input required value={option.text} placeholder={`Option ${oIndex + 1}`} onChange={(e) => updateOption(qIndex, oIndex, { text: e.target.value })} /><label><input type={question.type === 'SINGLE_CHOICE' ? 'radio' : 'checkbox'} name={`correct-${qIndex}`} checked={option.isCorrect} onChange={(e) => { if (question.type === 'SINGLE_CHOICE') { updateQuestion(qIndex, { options: question.options.map((item, i) => ({ ...item, isCorrect: i === oIndex })) }); } else updateOption(qIndex, oIndex, { isCorrect: e.target.checked }); }} /> Correct</label></div>)}<button type="button" className="link-button" onClick={() => addOption(qIndex)}>+ Add option</button></div>}
      </section>)}
      <button type="button" className="secondary-button add-question" onClick={() => setQuestions((current) => [...current, blankQuestion()])}><Plus size={17} />Add question</button>
      {error && <p className="form-error">{error}</p>}{success && <p className="form-success">{success}</p>}
      {createdExamMeta && (
        <div className="form-stack">
          <ExamAccessKeyPanel
            examId={createdExamMeta.id}
            examTitle={createdExamMeta.title}
            unitCode={createdExamMeta.unitCode}
            unitName={createdExamMeta.unitName}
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
      <div className="form-actions"><button className="primary-button" disabled={busy || optionsLoading || units.length === 0}>{busy ? 'Saving examination…' : 'Save and schedule examination'}</button></div>
    </form>
  </AppShell>;
}
