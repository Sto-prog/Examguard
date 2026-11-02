import type { ExamQuestion } from '../../services/exams';
export default function QuestionCard({ question, answerText, selectedOptionIds, onTextChange, onOptionToggle }: {
  question: ExamQuestion; answerText: string; selectedOptionIds: string[];
  onTextChange: (value: string) => void; onOptionToggle: (optionId: string) => void;
}) {
  const multi = question.type === 'MULTIPLE_CHOICE';
  return <article className="question-card"><div className="question-meta"><span>QUESTION {question.position}</span><strong>{question.marks} marks</strong></div><h2>{question.statement}</h2>
    {question.type === 'TEXT' ? <label className="answer-field"><span>Your answer</span><textarea value={answerText} onChange={(event) => onTextChange(event.target.value)} rows={10} placeholder="Write your answer here…" /></label> : <div className="option-list">{question.options.map((option, index) => <label key={option.id} className={`answer-option ${selectedOptionIds.includes(option.id) ? 'answer-option-selected' : ''}`}><input type={multi ? 'checkbox' : 'radio'} name={`question-${question.id}`} checked={selectedOptionIds.includes(option.id)} onChange={() => onOptionToggle(option.id)} /><span className="option-letter">{String.fromCharCode(65 + index)}</span><span>{option.text}</span></label>)}</div>}
  </article>;
}
