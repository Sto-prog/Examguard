import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, ClipboardList, Video } from 'lucide-react';
import AppShell from '../../components/shared/AppShell';
import { examService } from '../../services/exams';

export default function LecturerDashboard() {
  const [data, setData] = useState<any>(null); const [error, setError] = useState('');
  useEffect(() => { examService.lecturerDashboard().then(setData).catch((e: Error) => setError(e.message)); }, []);
  return <AppShell title="Lecturer dashboard" subtitle="Your examination and invigilation workspace.">
    {error && <p className="form-error">{error}</p>}
    <div className="stat-grid"><Stat icon={<CalendarClock />} label="Assigned examinations" value={data?.totalAssignments ?? '—'} /><Stat icon={<Video />} label="Ongoing examinations" value={data?.ongoingCount ?? '—'} /><Stat icon={<ClipboardList />} label="Scheduled examinations" value={data?.exams?.filter((e: any) => e.status === 'SCHEDULED').length ?? '—'} /></div>
    <section className="content-card"><div className="section-heading"><div><h2>My examination assignments</h2><p>Examinations assigned to you as an invigilator.</p></div><Link className="small-button" to="/lecturer/upload-exam">Create examination</Link></div>
      {data?.exams?.length ? <div className="record-list">{data.exams.map((exam: any) => <div className="record-row" key={exam.id}><div><strong>{exam.title}</strong><span>{exam.unit.code} · {exam.unit.name}</span><small>{exam.programmes?.map((item: { programme: { name: string } }) => item.programme.name).join(', ') || 'Programme not listed'} · {new Date(exam.startsAt).toLocaleString()} · {exam.registeredAttempts} attempt(s) started</small></div><span className={`status-pill ${exam.isOngoing ? 'status-green' : 'status-blue'}`}>{exam.isOngoing ? 'Ongoing' : exam.status}</span>{exam.isOngoing ? <Link className="small-button" to={`/lecturer/exams/${exam.id}/monitor`}>Monitor</Link> : <Link className="small-button small-button-ghost" to="/lecturer/invigilations">Details</Link>}</div>)}</div> : <div className="empty-state">No examinations have been assigned to you yet.</div>}
    </section>
  </AppShell>;
}
function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: number | string }) { return <div className="stat-card"><span className="stat-icon">{icon}</span><span className="stat-label">{label}</span><strong className="stat-value">{value}</strong></div>; }
