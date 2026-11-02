import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Download, FileSpreadsheet } from 'lucide-react';
import AppShell from '../../components/shared/AppShell';
import { examService } from '../../services/exams';

interface ExamReportData {
  exam: { id: string; title: string; unit: { code: string; name: string }; programmes: string[]; startsAt: string; endsAt: string; status: string };
  counts: { submitted: number; terminated: number; underReview: number; inProgress: number; absent: number };
  invigilators: { fullName: string; email: string; isLead: boolean }[];
  students: { studentId: string; attemptId: string | null; registrationNumber: string; fullName: string; email: string; status: string; startedAt: string | null; submittedAt: string | null; proctoringEventCount: number }[];
}

function csvCell(value: unknown): string {
  const text = String(value ?? '');
  return `"${text.replace(/"/g, '""')}"`;
}

export default function ExamReport() {
  const { examId = '' } = useParams();
  const [report, setReport] = useState<ExamReportData | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    examService.examReport(examId).then((data) => { if (active) setReport(data as ExamReportData); }).catch((e: Error) => setError(e.message));
    return () => { active = false; };
  }, [examId]);

  function exportCsv() {
    if (!report) return;
    const rows = [
      ['Student name', 'Registration number', 'Email', 'Attempt status', 'Started at', 'Submitted at', 'Proctoring events'],
      ...report.students.map((student) => [student.fullName, student.registrationNumber, student.email, student.status, student.startedAt ?? '', student.submittedAt ?? '', student.proctoringEventCount]),
    ];
    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${report.exam.unit.code}-examination-report.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return <AppShell title="Examination report" subtitle={report ? `${report.exam.unit.code} · ${report.exam.unit.name}` : 'Loading examination report.'}>
    <div className="monitor-toolbar"><Link className="text-link" to="/lecturer/invigilations">← Invigilation schedule</Link>{report && <button className="small-button" onClick={exportCsv}><Download size={15} />Export CSV</button>}</div>
    {error && <div className="error-panel inline-error">{error}</div>}
    {report && <>
      <section className="content-card">
        <div className="section-heading"><div><h2>{report.exam.title}</h2><p>{report.exam.programmes.join(', ')}</p></div><span className="status-pill status-blue">{report.exam.status}</span></div>
        <div className="detail-grid"><div><small>Scheduled start</small><strong>{new Date(report.exam.startsAt).toLocaleString()}</strong></div><div><small>Scheduled end</small><strong>{new Date(report.exam.endsAt).toLocaleString()}</strong></div><div><small>Unit</small><strong>{report.exam.unit.code}</strong></div><div><small>Invigilators</small><strong>{report.invigilators.length}</strong></div></div>
      </section>
      <div className="stat-grid">
        <div className="stat-card"><span className="stat-label">Submitted</span><strong className="stat-value">{report.counts.submitted}</strong></div>
        <div className="stat-card"><span className="stat-label">Terminated</span><strong className="stat-value">{report.counts.terminated}</strong></div>
        <div className="stat-card"><span className="stat-label">Under review</span><strong className="stat-value">{report.counts.underReview}</strong></div>
        <div className="stat-card"><span className="stat-label">Absent</span><strong className="stat-value">{report.counts.absent}</strong></div>
      </div>
      <section className="content-card">
        <div className="section-heading"><div><h2>Student examination records</h2><p>Submitted, terminated, under-review and absent students.</p></div><span className="status-pill status-blue">{report.students.length} students</span></div>
        {report.students.length ? <div className="table-wrap"><table className="data-table"><thead><tr><th>Student</th><th>Registration / Email</th><th>Status</th><th>Proctoring events</th><th>Submitted</th></tr></thead><tbody>{report.students.map((student) => <tr key={student.studentId}><td>{student.fullName}</td><td>{student.registrationNumber}<br /><small>{student.email}</small></td><td><span className={`status-pill ${student.status === 'SUBMITTED' || student.status === 'AUTO_SUBMITTED' ? 'status-green' : student.status === 'TERMINATED' || student.status === 'UNDER_REVIEW' ? 'status-red' : student.status === 'ABSENT' ? 'status-muted' : 'status-blue'}`}>{student.status}</span></td><td>{student.proctoringEventCount}</td><td>{student.submittedAt ? new Date(student.submittedAt).toLocaleString() : '—'}</td></tr>)}</tbody></table></div> : <div className="empty-state">No student attempts were recorded for this examination.</div>}
      </section>
      <section className="content-card"><div className="section-heading"><div><h2>Invigilators</h2><p>Lecturers assigned to this examination.</p></div><FileSpreadsheet size={20} /></div>{report.invigilators.map((person) => <div className="record-row" key={person.email}><div><strong>{person.fullName}</strong><span>{person.email}</span></div>{person.isLead && <span className="status-pill status-blue">Lead invigilator</span>}</div>)}</section>
    </>}
  </AppShell>;
}
