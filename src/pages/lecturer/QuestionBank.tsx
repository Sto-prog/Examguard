import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { BookOpen, CheckCircle2, Edit3, Plus, Save, Trash2 } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import AppShell from '../../components/shared/AppShell';
import { questionBankService, type BankQuestion, type BankQuestionType, type QuestionBankResponse, type SaveBankQuestion } from '../../services/questionBank';

const emptyForm = (): SaveBankQuestion => ({ statement: '', type: 'TEXT', marks: 5, options: [] });

export default function QuestionBank() {
  const { programmeUnitId = '' } = useParams();
  const [data, setData] = useState<QuestionBankResponse | null>(null);
  const [form, setForm] = useState<SaveBankQuestion>(emptyForm());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState(''); const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false);

  async function refresh() { setData(await questionBankService.list(programmeUnitId)); }
  useEffect(() => { void refresh().catch((e: Error) => setError(e.message)); }, [programmeUnitId]);
  const totalBankMarks = useMemo(() => data?.items.reduce((sum, item) => sum + Number(item.marks), 0) ?? 0, [data]);

  function reset() { setForm(emptyForm()); setEditingId(null); }
  function updateType(type: BankQuestionType) {
    setForm((current) => ({ ...current, type, options: type === 'TEXT' ? [] : [{ text: '', isCorrect: false }, { text: '', isCorrect: false }] }));
  }
  function updateOption(index: number, patch: Partial<SaveBankQuestion['options'][number]>) {
    setForm((current) => ({ ...current, options: current.options.map((option, i) => i === index ? { ...option, ...patch } : option) }));
  }
  function setCorrect(index: number, checked: boolean) {
    setForm((current) => ({ ...current, options: current.options.map((option, i) => ({ ...option, isCorrect: current.type === 'SINGLE_CHOICE' ? i === index : i === index ? checked : option.isCorrect })) }));
  }
  function edit(item: BankQuestion) {
    setEditingId(item.id);
    setForm({ statement: item.statement, type: item.type, marks: Number(item.marks), options: item.options.map(({ text, isCorrect }) => ({ text, isCorrect })) });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      if (!form.statement.trim()) throw new Error('Enter the question statement.');
      if (form.type !== 'TEXT' && (form.options.length < 2 || form.options.some((option) => !option.text.trim()))) throw new Error('Add at least two complete options.');
      if (form.type === 'SINGLE_CHOICE' && form.options.filter((option) => option.isCorrect).length !== 1) throw new Error('Choose exactly one correct option.');
      if (form.type === 'MULTIPLE_CHOICE' && !form.options.some((option) => option.isCorrect)) throw new Error('Select at least one correct option.');
      if (editingId) await questionBankService.update(programmeUnitId, editingId, form);
      else await questionBankService.create(programmeUnitId, form);
      setMessage(editingId ? 'Question updated in your bank.' : 'Question added to your bank.'); reset(); await refresh();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  async function remove(item: BankQuestion) {
    if (!window.confirm(`Delete this question from your bank? Existing exams already created from it will remain unchanged.`)) return;
    setBusy(true); setError(''); setMessage('');
    try { await questionBankService.remove(programmeUnitId, item.id); setMessage('Question removed from the bank.'); if (editingId === item.id) reset(); await refresh(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  return <AppShell title="Question bank" subtitle="Build and maintain reusable questions for this teaching allocation.">
    {!data ? <div className="empty-state">Loading your question bank…</div> : <>
      <section className="content-card question-bank-hero">
        <div><p className="question-bank-programme">{data.offering.programme.name}</p><h2>{data.offering.unit.code} · {data.offering.unit.name}</h2><p>{data.offering.programme.school} · Year {data.offering.yearOfStudy}{data.offering.semester ? ` · ${data.offering.semester}` : ''}{data.offering.academicYear ? ` · ${data.offering.academicYear}` : ''}</p></div>
        <div className="question-bank-hero-stats"><span><b>{data.items.length}</b><small>Bank questions</small></span><span><b>{totalBankMarks.toFixed(2)}</b><small>Available marks</small></span></div>
        <Link className="primary-button question-bank-create-exam" to={`/lecturer/units/${programmeUnitId}/create-exam`}><BookOpen size={17} /> Create exam</Link>
      </section>
      <div className="question-bank-layout">
        <aside className="question-bank-actions content-card">
          <h3>About this bank</h3>
          <p>Questions here are private to your teaching allocation. Each exam receives its own snapshot, so later bank edits will not change a scheduled paper.</p>
        </aside>
        <div className="question-bank-main">
          <form className="content-card form-stack bank-question-form" onSubmit={submit}>
            <div className="section-heading"><div><h2>{editingId ? 'Update bank question' : 'Add a question'}</h2><p>Choose the response type and assign its marks.</p></div>{editingId && <button type="button" className="small-button small-button-ghost" onClick={reset}>Cancel edit</button>}</div>
            <label className="field"><span>Question statement</span><textarea rows={4} required maxLength={10000} value={form.statement} onChange={(e) => setForm((current) => ({ ...current, statement: e.target.value }))} placeholder="Enter the question students will answer…" /></label>
            <div className="form-row"><label className="field"><span>Response type</span><select value={form.type} onChange={(e) => updateType(e.target.value as BankQuestionType)}><option value="TEXT">Written response</option><option value="SINGLE_CHOICE">Multiple choice — one answer</option><option value="MULTIPLE_CHOICE">Multiple choice — multiple answers</option></select></label><label className="field"><span>Marks</span><input type="number" min="0.5" max="1000" step="0.5" required value={form.marks} onChange={(e) => setForm((current) => ({ ...current, marks: Number(e.target.value) }))} /></label></div>
            {form.type !== 'TEXT' && <div className="bank-options-editor"><div className="section-heading"><div><h3>Answer options</h3><p>Mark the correct option(s) for automatic grading.</p></div><button type="button" className="small-button small-button-ghost" onClick={() => setForm((current) => ({ ...current, options: [...current.options, { text: '', isCorrect: false }] }))}><Plus size={14}/> Add option</button></div>{form.options.map((option, index) => <div className="bank-option-row" key={index}><input aria-label={`Option ${index + 1}`} placeholder={`Option ${index + 1}`} value={option.text} onChange={(e) => updateOption(index, { text: e.target.value })}/><label><input type={form.type === 'SINGLE_CHOICE' ? 'radio' : 'checkbox'} name="bank-correct-option" checked={option.isCorrect} onChange={(e) => setCorrect(index, e.target.checked)}/> Correct</label><button type="button" className="icon-button" aria-label={`Remove option ${index + 1}`} onClick={() => setForm((current) => ({ ...current, options: current.options.filter((_, i) => i !== index) }))}><Trash2 size={15}/></button></div>)}</div>}
            {error && <p className="form-error" role="alert">{error}</p>}{message && <p className="form-success" role="status">{message}</p>}
            <button className="primary-button" disabled={busy}>{busy ? 'Saving…' : <><Save size={16}/> {editingId ? 'Update question' : 'Add to question bank'}</>}</button>
          </form>
          <section className="content-card bank-question-list"><div className="section-heading"><div><h2>Questions in this bank</h2></div></div>
            {data.items.length ? data.items.map((item, index) => <article className="bank-question-card" key={item.id}><div className="bank-question-card-top"><span className="bank-question-number">Q{index + 1}</span><span className="bank-question-type">{item.type === 'TEXT' ? 'Written response' : item.type === 'SINGLE_CHOICE' ? 'Single choice' : 'Multiple choice'}</span><b>{Number(item.marks).toFixed(2)} marks</b><span className="bank-question-spacer"/><button type="button" className="icon-button" onClick={() => edit(item)} aria-label="Edit question"><Edit3 size={16}/></button><button type="button" className="icon-button danger-icon-button" onClick={() => void remove(item)} aria-label="Delete question" disabled={busy}><Trash2 size={16}/></button></div><p>{item.statement}</p>{item.options.length > 0 && <div className="bank-option-preview">{item.options.map((option) => <span key={option.id} className={option.isCorrect ? 'is-correct' : ''}>{option.isCorrect && <CheckCircle2 size={13}/>} {option.text}</span>)}</div>}</article>) : <div className="empty-state"><BookOpen size={25}/>Your question bank is empty. Add your first question above.</div>}
          </section>
        </div>
      </div>
    </>}
  </AppShell>;
}
