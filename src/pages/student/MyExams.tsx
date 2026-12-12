import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { examService, type ExamSummary } from '../../services/exams';
import AppShell from '../../components/shared/AppShell';

const statusLabel: Record<string, string> = { ONGOING: 'Ongoing', UPCOMING: 'Not started', COMPLETED: 'Completed', NOT_SAT: 'Not sat', UNDER_REVIEW: 'Under review', CANCELLED: 'Cancelled' };
export default function MyExams() {
  const [exams, setExams] = useState<ExamSummary[]>([]); const [error, setError] = useState('');
  useEffect(() => { examService.studentExams().then(setExams).catch((e: Error) => setError(e.message)); }, []);
  return <AppShell title="My examinations" subtitle="Examinations scheduled for your confirmed units.">
    {error && <p className="form-error">{error}</p>}
    <section className="content-card"><div className="section-heading"><div><h2>Examination timetable</h2><p>{exams.length} examination(s) found</p></div></div>
      {exams.length ? <div className="record-list">{exams.map((exam) => { const status = exam.displayStatus ?? 'UPCOMING'; return <div className="record-row" key={exam.id}><div><strong>{exam.title}</strong><span>{exam.unit.code} · {exam.unit.name}</span><small>{new Date(exam.startsAt).toLocaleString()} – {new Date(exam.endsAt).toLocaleTimeString()}</small></div><span className={`status-pill ${status === 'ONGOING' ? 'status-green' : status === 'COMPLETED' ? 'status-muted' : status === 'UNDER_REVIEW' || status === 'CANCELLED' ? 'status-red' : 'status-blue'}`}>{statusLabel[status] ?? status}</span>{status === 'ONGOING' ? <Link className="small-button" to={`/student/exams/${exam.id}/take`}>Start exam</Link> : <span className="record-action-muted">{statusLabel[status]}</span>}</div>; })}</div> : <div className="empty-state">No examinations are currently scheduled for your confirmed units.</div>}
    </section>
  </AppShell>;
}
