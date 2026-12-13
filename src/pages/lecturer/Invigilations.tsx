import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { examService } from '../../services/exams';
import AppShell from '../../components/shared/AppShell';
import ExamAccessKeyPanel from '../../components/examination/ExamAccessKeyPanel';

export default function Invigilations() {
  const [assignments, setAssignments] = useState<any[]>([]); const [error, setError] = useState('');
  const load = () => examService.lecturerAssignments().then(setAssignments).catch((e: Error) => setError(e.message));
  useEffect(() => { void load(); }, []);
  async function release(examId: string) { try { await examService.releaseExam(examId); await load(); } catch (e) { setError((e as Error).message); } }
  return <AppShell title="Invigilation schedule" subtitle="Examinations assigned to you, including time, unit and monitoring status.">
    {error && <p className="form-error">{error}</p>}
    <section className="content-card"><div className="section-heading"><div><h2>My assigned examinations</h2><p>Release scheduled papers when the examination is ready to begin.</p></div><Link className="small-button" to="/lecturer/upload-exam">Create exam</Link></div>
      {assignments.length ? <div className="record-list">{assignments.map((item) => { const exam = item.exam; return <div className="content-card" key={item.id} style={{ padding: '1rem' }}>
          <div className="record-row" style={{ border: 'none', padding: 0 }}>
            <div>
              <strong>{exam.title}</strong>
              <span>{exam.unit.code} · {exam.unit.name}</span>
              <small>{exam.programmes?.map((p: { programme: { name: string } }) => p.programme.name).join(', ') || 'Programme not listed'} · {new Date(exam.startsAt).toLocaleString()} – {new Date(exam.endsAt).toLocaleTimeString()}</small>
            </div>
            <span className={`status-pill ${exam.status === 'RELEASED' ? 'status-green' : 'status-blue'}`}>{exam.status}</span>
            <div className="record-actions">
              {exam.status === 'SCHEDULED' && <button className="small-button" onClick={() => void release(exam.id)}>Release paper</button>}
              {exam.status === 'RELEASED' && new Date(exam.endsAt) > new Date() && <Link className="small-button" to={`/lecturer/exams/${exam.id}/monitor`}>Open room</Link>}
              {new Date(exam.endsAt) <= new Date() && <Link className="small-button" to={`/lecturer/exams/${exam.id}/report`}>View report</Link>}
            </div>
          </div>
          <ExamAccessKeyPanel
            examId={exam.id}
            examTitle={exam.title}
            unitCode={exam.unit.code}
            unitName={exam.unit.name}
            startsAt={exam.startsAt}
            endsAt={exam.endsAt}
            initialKey={exam.accessKey}
            initialSharedAt={exam.passcodeSharedAt}
            compact
          />
        </div>; })}</div> : <div className="empty-state">No examination assignments were found.</div>}
    </section>
  </AppShell>;
}
