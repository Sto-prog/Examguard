import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Link } from 'react-router-dom';
import { BookOpen, CalendarClock, CheckCircle2, ClipboardList } from 'lucide-react';
import { examService } from '../../services/exams';
import { useAuth } from '../../hooks/useAuth';
import AppShell from '../../components/shared/AppShell';

export default function StudentDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [redirecting, setRedirecting] = useState(true);
  const [data, setData] = useState<any>(null); const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    examService.studentDashboard().then((result) => {
      if (!active) return;
      setData(result);
      if (!(result.profile as { unitConfirmationCompletedAt?: string | null }).unitConfirmationCompletedAt) navigate('/student/units', { replace: true });
      else setRedirecting(false);
    }).catch((e: Error) => { if (active) { setError(e.message); setRedirecting(false); } });
    return () => { active = false; };
  }, [navigate]);
  if (redirecting) return <div className="page-center"><div className="spinner" /><p>Checking your unit registration…</p></div>;
  return <AppShell title="Student dashboard" subtitle={`Welcome, ${user?.fullName ?? 'student'}`}>
    {error && <p className="form-error">{error}</p>}
    <div className="stat-grid"><Stat icon={<BookOpen />} label="Confirmed units" value={data?.confirmedUnitCount ?? '—'} /><Stat icon={<CalendarClock />} label="Upcoming examinations" value={data?.upcomingExams?.length ?? '—'} /><Stat icon={<CheckCircle2 />} label="Programme" value={user?.student?.programme ?? 'Not set'} compact /></div>
    <section className="content-card"><div className="section-heading"><div><h2>Upcoming examinations</h2><p>Your next scheduled examination sessions.</p></div><Link className="text-link" to="/student/exams">View all</Link></div>
      {data?.upcomingExams?.length ? <div className="record-list">{data.upcomingExams.map((exam: any) => <div className="record-row" key={exam.id}><div><strong>{exam.title}</strong><span>{exam.unit.code} · {exam.unit.name}</span><small>{new Date(exam.startsAt).toLocaleString()}</small></div><span className={`status-pill ${exam.status === 'RELEASED' ? 'status-green' : 'status-blue'}`}>{exam.status}</span><Link className="small-button" to="/student/exams">Open exams</Link></div>)}</div> : <Empty text="No upcoming examinations are scheduled for your confirmed units." />}
    </section>
    <section className="content-card"><div className="section-heading"><div><h2>Academic registration</h2><p>Confirm the units you are undertaking this semester.</p></div><Link className="small-button" to="/student/units">Review units</Link></div></section>
  </AppShell>;
}
function Stat({ icon, label, value, compact }: { icon: ReactNode; label: string; value: string | number; compact?: boolean }) { return <div className="stat-card"><span className="stat-icon">{icon}</span><span className="stat-label">{label}</span><strong className={compact ? 'stat-value stat-value-text' : 'stat-value'}>{value}</strong></div>; }
function Empty({ text }: { text: string }) { return <div className="empty-state">{text}</div>; }
