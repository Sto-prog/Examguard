import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CalendarClock, CheckCircle2, ClipboardList, Video } from 'lucide-react';
import AppShell from '../../components/shared/AppShell';
import ExamAccessKeyPanel from '../../components/examination/ExamAccessKeyPanel';
import { examService } from '../../services/exams';

export default function LecturerDashboard() {
  const [data, setData] = useState<any>(null); const [error, setError] = useState('');
  useEffect(() => { examService.lecturerDashboard().then(setData).catch((e: Error) => setError(e.message)); }, []);
  return <AppShell title="Lecturer dashboard" subtitle="Your examination and invigilation workspace.">
    {error && <p className="form-error">{error}</p>}
    <div className="stat-grid"><Stat icon={<CalendarClock />} label="Assigned examinations" value={data?.totalAssignments ?? '—'} /><Stat icon={<Video />} label="Ongoing examinations" value={data?.ongoingCount ?? '—'} /><Stat icon={<ClipboardList />} label="Scheduled examinations" value={data?.exams?.filter((e: any) => e.status === 'SCHEDULED').length ?? '—'} /></div>
    <section className="content-card"><div className="section-heading"><div><h2>My examination assignments</h2><p>Examinations assigned to you as an invigilator.</p></div><div className="section-actions"><Link className="small-button small-button-ghost" to="/lecturer/marking">Mark submissions</Link><Link className="small-button" to="/lecturer/upload-exam">Create examination</Link></div></div>
      {data?.exams?.length ? <div className="record-list">{data.exams.map((exam: any) => <div className="content-card" key={exam.id} style={{ padding: '1rem' }}>
          <div className="record-row" style={{ border: 'none', padding: 0 }}>
            <div><strong>{exam.title}</strong><span>{exam.unit.code} · {exam.unit.name}</span><small>{exam.programmes?.map((item: { programme: { name: string } }) => item.programme.name).join(', ') || 'Programme not listed'} · {new Date(exam.startsAt).toLocaleString()} · {exam.registeredAttempts} attempt(s) started</small></div>
            <span className={`status-pill ${exam.isOngoing ? 'status-green' : 'status-blue'}`}>{exam.isOngoing ? 'Ongoing' : exam.status}</span>
            <div className="record-actions">{exam.isOngoing && <Link className="small-button" to={`/lecturer/exams/${exam.id}/monitor`}>Monitor</Link>}<Link className="small-button small-button-ghost" to={`/lecturer/exams/${exam.id}/mark`}>Mark</Link></div>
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
        </div>)}</div> : <div className="empty-state">No examinations have been assigned to you yet.</div>}
    </section>
    <section className="content-card"><div className="section-heading"><div><h2>My teaching allocations</h2><p>Programme units allocated to you by your Coordinator of Department.</p></div></div>
      {data?.unitAssignments?.length ? <div className="record-list">{data.unitAssignments.map((assignment: any) => <div className="record-row" key={assignment.id}><div><strong>{assignment.programmeUnit.unit.code} · {assignment.programmeUnit.unit.name}</strong><span>{assignment.programmeUnit.programme.name}</span><small>Year {assignment.programmeUnit.yearOfStudy}{assignment.programmeUnit.semester ? ` · ${assignment.programmeUnit.semester.name} · ${assignment.programmeUnit.semester.academicYear?.name ?? ''}` : ''}{assignment.updatedAt ? ` · Allocated ${new Date(assignment.updatedAt).toLocaleString()}` : assignment.createdAt ? ` · Allocated ${new Date(assignment.createdAt).toLocaleString()}` : ''}{assignment.assignedByCod?.user?.fullName ? ` by ${assignment.assignedByCod.user.fullName}` : ''}{assignment.programmeUnit.semester?.startsAt && assignment.programmeUnit.semester?.endsAt ? ` · Semester dates ${new Date(assignment.programmeUnit.semester.startsAt).toLocaleDateString()} – ${new Date(assignment.programmeUnit.semester.endsAt).toLocaleDateString()}` : ''}</small></div><span className="status-pill status-green">Teaching allocation</span></div>)}</div> : <div className="empty-state">Your COD has not assigned any programme units to you yet.</div>}
    </section>
    <section className="content-card lecturer-notifications"><div className="section-heading"><div><span className="section-kicker"><Bell size={13} /> UPDATES</span><h2>Recent notifications</h2><p>Important account and teaching-allocation updates sent to you.</p></div></div>
      {data?.notifications?.length ? <div className="notification-feed">{data.notifications.map((notification: any) => <article className={`notification-feed-item ${notification.readAt ? '' : 'is-unread'}`} key={notification.id}><span className="notification-feed-icon"><Bell size={16} /></span><div><b>{notification.title}</b><p>{notification.message}</p><small>{new Date(notification.createdAt).toLocaleString()}</small></div>{notification.readAt ? <span className="notification-read-label">Read</span> : <span className="notification-new-label"><CheckCircle2 size={13} /> New</span>}</article>)}</div> : <div className="empty-state">You are all caught up. New assignments and account updates will appear here.</div>}
    </section>
  </AppShell>;
}
function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: number | string }) { return <div className="stat-card"><span className="stat-icon">{icon}</span><span className="stat-label">{label}</span><strong className="stat-value">{value}</strong></div>; }
