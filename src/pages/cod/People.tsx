import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Crown,
  GraduationCap,
  Phone,
  RefreshCw,
  UserCheck,
  Users,
  UsersRound,
} from 'lucide-react';
import AppShell from '../../components/shared/AppShell';
import { codService } from '../../services/cod';
import { formatPercent, useCodWorkspace, verdictBadge } from './useCodWorkspace';

export default function CODPeople() {
  const { data, perf, loading, error, setError, refresh } = useCodWorkspace();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [studentQuery, setStudentQuery] = useState('');
  const [programmeFilter, setProgrammeFilter] = useState('ALL');

  const filteredStudents = useMemo(() => {
    if (!data) return [];
    const q = studentQuery.trim().toLowerCase();
    return data.students
      .filter((student) => {
        if (!student.leadershipRole) return false;
        if (programmeFilter !== 'ALL' && student.programme.id !== programmeFilter) return false;
        if (!q) return true;
        return (
          student.user.fullName.toLowerCase().includes(q) ||
          student.registrationNumber.toLowerCase().includes(q) ||
          student.programme.name.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const progCmp = a.programme.name.localeCompare(b.programme.name);
        if (progCmp !== 0) return progCmp;
        if (a.leadershipRole === b.leadershipRole) {
          return a.user.fullName.localeCompare(b.user.fullName);
        }
        return a.leadershipRole === 'CLASS_REP' ? -1 : 1;
      });
  }, [data, studentQuery, programmeFilter]);

  async function setLeadership(studentProfileId: string, value: string) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await codService.setStudentLeadership(
        studentProfileId,
        value ? (value as 'CLASS_REP' | 'CLASS_REP_ASSISTANT') : null,
      );
      setMessage('Student leadership role updated.');
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell
      title="Lecturers & class reps"
      subtitle={data ? `${data.school.name} · Faculty directory and student leadership` : 'School directory.'}
    >
      <div className="cod-hero">
        <div>
          <span className="section-kicker">FACULTY &amp; PROGRAMME LEADERSHIP</span>
          <h2>Lecturers &amp; class representatives</h2>
          <p>
            Review the designated class representative and assistant for each programme and manage approved teaching faculty in your school.
          </p>
        </div>
        <div className="cod-hero-actions">
          <button
            className="icon-refresh-button"
            type="button"
            disabled={loading}
            onClick={() => void refresh()}
          >
            <RefreshCw size={17} /> {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="form-success" role="status">
          {message}
        </p>
      )}

      {!!data?.unassignedApprovedLecturerCount && (
        <div className="cod-affiliation-alert">
          <AlertTriangle size={20} />
          <div>
            <b>
              {data.unassignedApprovedLecturerCount} approved lecturer
              {data.unassignedApprovedLecturerCount === 1 ? '' : 's'} awaiting school affiliation
            </b>
            <p>
              Ask an administrator to assign their school under Admin → Users → Approved → Lecturers.
            </p>
          </div>
        </div>
      )}

      {!data ? (
        <div className="empty-state">Loading faculty and student records…</div>
      ) : (
        <>
          <section className="content-card">
            <div className="section-heading">
              <div>
                <span className="section-kicker">TEACHING STAFF</span>
                <h2>Lecturers in {data.school.name}</h2>
                <p>Approved lecturers affiliated with your school and their current teaching load.</p>
              </div>
              <span className="status-pill status-blue">
                <UserCheck size={12} /> {data.lecturers.length} lecturer(s)
              </span>
            </div>

            {data.lecturers.length ? (
              <div className="record-list">
                {data.lecturers.map((lecturer) => {
                  const lectPerf = perf?.lecturers.find((l) => l.lecturerId === lecturer.id);
                  const badge = lectPerf ? verdictBadge(lectPerf.verdict) : null;
                  return (
                    <div className="record-row" key={lecturer.id}>
                      <div>
                        <strong>{lecturer.user.fullName}</strong>
                        <span>
                          {lecturer.staffNumber} · {lecturer.user.email}
                        </span>
                        <small>
                          {lecturer.user.phoneNumber || 'No contact number on record'}
                          {lectPerf
                            ? ` · ${lectPerf.assignedUnitsCount} unit(s) · Pass rate: ${formatPercent(lectPerf.overallPassRate)}`
                            : ''}
                        </small>
                      </div>
                      {badge ? (
                        <span className={badge.className}>{badge.label}</span>
                      ) : (
                        <span className="status-pill status-green">Approved</span>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="empty-state">No approved lecturers are assigned to your school.</div>
            )}
          </section>

          <section className="content-card">
            <div className="section-heading">
              <div>
                <span className="section-kicker">PROGRAMME LEADERSHIP</span>
                <h2>Class representatives and assistants</h2>
                <p>
                  Showing designated class representatives and assistants (one rep and one assistant per programme).
                </p>
              </div>
              <div className="cod-matrix-controls">
                <input
                  type="search"
                  placeholder="Search rep, reg. number or programme…"
                  value={studentQuery}
                  onChange={(e) => setStudentQuery(e.target.value)}
                />
                <select
                  aria-label="Filter by programme"
                  value={programmeFilter}
                  onChange={(e) => setProgrammeFilter(e.target.value)}
                >
                  <option value="ALL">All programmes ({data.programmes.length})</option>
                  {data.programmes.map((programme) => (
                    <option key={programme.id} value={programme.id}>
                      {programme.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredStudents.length ? (
              <div className="cod-student-list">
                {filteredStudents.map((student) => (
                  <div className="cod-student-row" key={student.id}>
                    <div className="admin-account-avatar">
                      {student.user.fullName.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="cod-student-info">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <b>{student.user.fullName}</b>
                        {student.leadershipRole === 'CLASS_REP' ? (
                          <span className="status-pill status-amber">
                            <Crown size={11} /> Class Representative
                          </span>
                        ) : (
                          <span className="status-pill status-blue">
                            <UsersRound size={11} /> Class Rep Assistant
                          </span>
                        )}
                      </div>
                      <span>
                        <GraduationCap size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: '5px' }} />
                        {student.registrationNumber} · {student.programme.name}
                      </span>
                      <small>
                        Year {student.yearOfStudy} · Academic year {student.academicYear}, semester{' '}
                        {student.semester}
                      </small>
                      <small>
                        <Phone size={13} /> {student.user.phoneNumber || 'No contact number on record'}
                      </small>
                    </div>
                    <select
                      aria-label={`Leadership role for ${student.user.fullName}`}
                      disabled={busy}
                      value={student.leadershipRole ?? ''}
                      onChange={(e) => void setLeadership(student.id, e.target.value)}
                    >
                      <option value="CLASS_REP">Class representative</option>
                      <option value="CLASS_REP_ASSISTANT">Class representative assistant</option>
                      <option value="">Remove role</option>
                    </select>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <Users size={16} style={{ display: 'inline', verticalAlign: '-3px', marginRight: '6px' }} />
                No designated class representatives or assistants match your current filter.
              </div>
            )}
          </section>
        </>
      )}
    </AppShell>
  );
}
