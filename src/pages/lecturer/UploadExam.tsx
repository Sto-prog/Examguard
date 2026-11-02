import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import AppShell from '../../components/shared/AppShell';
import { Field } from '../student/Register';
import { examService, type Catalog, type UnitItem } from '../../services/exams';

type OptionDraft = { text: string; isCorrect: boolean };
type QuestionDraft = { statement: string; type: 'TEXT' | 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE'; marks: number; options: OptionDraft[] };
const blankQuestion = (): QuestionDraft => ({ statement: '', type: 'TEXT', marks: 10, options: [] });

export default function UploadExam() {
  const [units, setUnits] = useState<UnitItem[]>([]); const [unitId, setUnitId] = useState('');
  const [catalog, setCatalog] = useState<Catalog>({ schools: [] }); const [programmeIds, setProgrammeIds] = useState<string[]>([]);
  const [title, setTitle] = useState(''); const [instructions, setInstructions] = useState(''); const [duration, setDuration] = useState('120');
  const [startsAt, setStartsAt] = useState(''); const [endsAt, setEndsAt] = useState(''); const [questions, setQuestions] = useState<QuestionDraft[]>([blankQuestion()]);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [success, setSuccess] = useState('');
  const navigate = useNavigate();
  useEffect(() => { Promise.all([examService.units(), examService.catalog()]).then(([items, academicCatalog]) => { setUnits(items); setUnitId(items[0]?.id ?? ''); setCatalog(academicCatalog); }).catch((e: Error) => setError(e.message)); }, []);
  const programmes = catalog.schools.flatMap((school) => school.programmes.map((programme) => ({ ...programme, schoolName: school.name })));
  function updateQuestion(index: number, update: Partial<QuestionDraft>) { setQuestions((current) => current.map((question, i) => i === index ? { ...question, ...update } : question)); }
  function setType(index: number, type: QuestionDraft['type']) { updateQuestion(index, { type, options: type === 'TEXT' ? [] : [{ text: '', isCorrect: false }, { text: '', isCorrect: false }] }); }
  function updateOption(qIndex: number, oIndex: number, update: Partial<OptionDraft>) {
    setQuestions((current) => current.map((question, i) => i !== qIndex ? question : ({ ...question, options: question.options.map((option, j) => j === oIndex ? { ...option, ...update } : option) })));
  }
  function addOption(qIndex: number) { updateQuestion(qIndex, { options: [...questions[qIndex].options, { text: '', isCorrect: false }] }); }
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(''); setSuccess('');
    if (!unitId) { setError('Create academic units before scheduling an examination.'); return; }
    if (!programmeIds.length) { setError('Select at least one eligible programme for this examination.'); return; }
    if (!startsAt || !endsAt || new Date(endsAt) <= new Date(startsAt)) { setError('Enter a valid examination start and end time.'); return; }
    if (questions.some((q) => !q.statement.trim() || (q.type !== 'TEXT' && (q.options.length < 2 || q.options.some((o) => !o.text.trim()) || q.options.filter((o) => o.isCorrect).length === 0 || (q.type === 'SINGLE_CHOICE' && q.options.filter((o) => o.isCorrect).length !== 1))))) { setError('Complete each question and mark the correct option(s) for objective questions.'); return; }
    setBusy(true);
    try {
      const result = await examService.createExam({ unitId, programmeIds, title, instructions, durationMinutes: Number(duration), startsAt: new Date(startsAt).toISOString(), endsAt: new Date(endsAt).toISOString(), questions });
      setSuccess('Examination saved and scheduled. It is not visible to students until you release it.');
      const created = result as { id: string };
      navigate('/lecturer/invigilations', { state: { createdExamId: created.id } });
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <AppShell title="Create examination" subtitle="Build a structured examination paper and schedule its release.">
    <form className="content-card form-stack" onSubmit={submit}>
      <div className="form-section-title"><h2>Examination details</h2><p>Only students with confirmed enrollment in the selected unit will be eligible.</p></div>
      <Field label="Examination title"><input required minLength={3} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="End of semester examination" /></Field>
      <Field label="Unit"><select required value={unitId} onChange={(e) => setUnitId(e.target.value)}><option value="">Select unit</option>{units.map((unit) => <option key={unit.id} value={unit.id}>{unit.code} — {unit.name}</option>)}</select></Field>
      <div className="field"><span>Eligible programmes</span><p className="field-hint">Only students in the selected programmes, with confirmed enrollment in this unit, can access the paper.</p><div className="programme-check-list">{programmes.map((programme) => <label className="answer-option" key={programme.id}><input type="checkbox" checked={programmeIds.includes(programme.id)} onChange={(event) => setProgrammeIds((current) => event.target.checked ? [...current, programme.id] : current.filter((id) => id !== programme.id))} /><span>{programme.schoolName} — {programme.name}</span></label>)}</div>{programmes.length === 0 && <small className="form-error">Create programmes and assign this unit in the administrator dashboard first.</small>}</div>
      <Field label="Instructions"><textarea rows={3} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Instructions shown to students before they begin." /></Field>
      <div className="form-row"><Field label="Duration (minutes)"><input type="number" min="1" required value={duration} onChange={(e) => setDuration(e.target.value)} /></Field><Field label="Start date and time"><input type="datetime-local" required value={startsAt} onChange={(e) => setStartsAt(e.target.value)} /></Field><Field label="End date and time"><input type="datetime-local" required value={endsAt} onChange={(e) => setEndsAt(e.target.value)} /></Field></div>
      <div className="form-section-title"><h2>Questions</h2><p>Add questions, marks and options. Correct answers are never sent to student clients.</p></div>
      {questions.map((question, qIndex) => <section className="question-editor" key={qIndex}><div className="question-editor-head"><strong>Question {qIndex + 1}</strong>{questions.length > 1 && <button type="button" className="icon-button" onClick={() => setQuestions((current) => current.filter((_, i) => i !== qIndex))} aria-label="Remove question"><Trash2 size={16} /></button>}</div><Field label="Question statement"><textarea required rows={3} value={question.statement} onChange={(e) => updateQuestion(qIndex, { statement: e.target.value })} /></Field><div className="form-row"><Field label="Question type"><select value={question.type} onChange={(e) => setType(qIndex, e.target.value as QuestionDraft['type'])}><option value="TEXT">Written response</option><option value="SINGLE_CHOICE">Single choice</option><option value="MULTIPLE_CHOICE">Multiple choice</option></select></Field><Field label="Marks"><input type="number" min="1" required value={question.marks} onChange={(e) => updateQuestion(qIndex, { marks: Number(e.target.value) })} /></Field></div>
        {question.type !== 'TEXT' && <div className="option-editor"><span className="field-caption">Options — select correct answer(s)</span>{question.options.map((option, oIndex) => <div className="option-edit-row" key={oIndex}><input required value={option.text} placeholder={`Option ${oIndex + 1}`} onChange={(e) => updateOption(qIndex, oIndex, { text: e.target.value })} /><label><input type={question.type === 'SINGLE_CHOICE' ? 'radio' : 'checkbox'} name={`correct-${qIndex}`} checked={option.isCorrect} onChange={(e) => { if (question.type === 'SINGLE_CHOICE') { updateQuestion(qIndex, { options: question.options.map((item, i) => ({ ...item, isCorrect: i === oIndex })) }); } else updateOption(qIndex, oIndex, { isCorrect: e.target.checked }); }} /> Correct</label></div>)}<button type="button" className="link-button" onClick={() => addOption(qIndex)}>+ Add option</button></div>}
      </section>)}
      <button type="button" className="secondary-button add-question" onClick={() => setQuestions((current) => [...current, blankQuestion()])}><Plus size={17} />Add question</button>
      {error && <p className="form-error">{error}</p>}{success && <p className="form-success">{success}</p>}
      <div className="form-actions"><button className="primary-button" disabled={busy}>{busy ? 'Saving examination…' : 'Save and schedule examination'}</button></div>
    </form>
  </AppShell>;
}
