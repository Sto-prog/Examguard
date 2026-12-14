import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Crown,
  GraduationCap,
  Mail,
  Phone,
  RefreshCw,
  Search,
  UserCheck,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import AppShell from '../../components/shared/AppShell';
import {
  codService,
  type CODLecturer,
  type CODStudent,
} from '../../services/cod';
import { formatPercent, tierBadge, useCodWorkspace, verdictBadge } from './useCodWorkspace';

export default function CODPeople() {
  const { data, perf, loading, error, setError, refresh } = useCodWorkspace();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  // Lecturer search & detail modal state
  const [lecturerQuery, setLecturerQuery] = useState('');
  const [selectedLecturer, setSelectedLecturer] = useState<CODLecturer | null>(null);

  // Student / Class Rep filters & detail modal state
  const [studentQuery, setStudentQuery] = useState('');
  const [programmeFilter, setProgrammeFilter] = useState('ALL');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [semesterFilter, setSemesterFilter] = useState('ALL');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

  const lecturerAssignedUnitsMap = useMemo(() => {
    const map = new Map<
      string,
      Array<{
        id: string;
        unitCode: string;
        unitName: string;
        programmeName: string;
        programmeCode?: string | null;
        yearOfStudy: number;
        semesterName: string | null;
      }>
    >();
    if (!data) return map;
    for (const prog of data.programmes) {
      for (const pu of prog.programmeUnits) {
        const lecId = pu.lecturerAssignment?.lecturer.id;
        if (!lecId) continue;
        const list = map.get(lecId) ?? [];
        list.push({
          id: pu.id,
          unitCode: pu.unit.code,
          unitName: pu.unit.name,
          programmeName: prog.name,
          programmeCode: prog.code,
          yearOfStudy: pu.yearOfStudy,
          semesterName: pu.semester?.name ?? null,
        });
        map.set(lecId, list);
      }
    }
    return map;
  }, [data]);

  const filteredLecturers = useMemo(() => {
    if (!data) return [];
    const q = lecturerQuery.trim().toLowerCase();
    if (!q) return data.lecturers;
    return data.lecturers.filter((lecturer) => {
      const units = lecturerAssignedUnitsMap.get(lecturer.id) ?? [];
      const matchesUnit = units.some(
        (u) =>
          u.unitCode.toLowerCase().includes(q) ||
          u.unitName.toLowerCase().includes(q) ||
          u.programmeName.toLowerCase().includes(q),
      );
      return (
        lecturer.user.fullName.toLowerCase().includes(q) ||
        lecturer.staffNumber.toLowerCase().includes(q) ||
        lecturer.user.email.toLowerCase().includes(q) ||
        (lecturer.user.phoneNumber ?? '').toLowerCase().includes(q) ||
        matchesUnit
      );
    });
  }, [data, lecturerQuery, lecturerAssignedUnitsMap]);

  const filteredStudents = useMemo(() => {
    if (!data) return [];
    const q = studentQuery.trim().toLowerCase();
    return data.students
      .filter((student) => {
        if (!student.leadershipRole) return false;
        if (programmeFilter !== 'ALL' && student.programme.id !== programmeFilter) return false;
        if (yearFilter !== 'ALL' && String(student.yearOfStudy) !== yearFilter) return false;
        if (semesterFilter !== 'ALL' && String(student.semester) !== semesterFilter) return false;
        if (!q) return true;
        return (
          student.user.fullName.toLowerCase().includes(q) ||
          student.registrationNumber.toLowerCase().includes(q) ||
          student.programme.name.toLowerCase().includes(q) ||
          `year ${student.yearOfStudy}`.includes(q) ||
          `semester ${student.semester}`.includes(q)
        );
      })
      .sort((a, b) => {
        const progCmp = a.programme.name.localeCompare(b.programme.name);
        if (progCmp !== 0) return progCmp;
        if (a.yearOfStudy !== b.yearOfStudy) return a.yearOfStudy - b.yearOfStudy;
        if (a.semester !== b.semester) return a.semester - b.semester;
        if (a.leadershipRole === b.leadershipRole) {
          return a.user.fullName.localeCompare(b.user.fullName);
        }
        return a.leadershipRole === 'CLASS_REP' ? -1 : 1;
      });
  }, [data, studentQuery, programmeFilter, yearFilter, semesterFilter]);

  const selectedLecturerPerf = useMemo(() => {
    if (!selectedLecturer || !perf) return null;
    return perf.lecturers.find((l) => l.lecturerId === selectedLecturer.id) ?? null;
  }, [selectedLecturer, perf]);

  const selectedStudent: CODStudent | null = useMemo(() => {
    if (!selectedStudentId || !data) return null;
    return data.students.find((s) => s.id === selectedStudentId) ?? null;
  }, [selectedStudentId, data]);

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
      if (!value && selectedStudentId === studentProfileId) {
        setSelectedStudentId(null);
      }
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
            Review the designated class representative and assistant for each programme across Years 1–4 and manage approved teaching faculty in your school.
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
                <p>Approved lecturers affiliated with your school and their current teaching load. Click a lecturer to inspect full details.</p>
              </div>
              <div className="cod-matrix-controls">
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <Search
                    size={15}
                    style={{
                      position: 'absolute',
                      left: '12px',
                      opacity: 0.65,
                      pointerEvents: 'none',
                    }}
                  />
                  <input
                    type="search"
                    aria-label="Search lecturers"
                    placeholder="Search name, staff no., email or unit…"
                    value={lecturerQuery}
                    onChange={(e) => setLecturerQuery(e.target.value)}
                    style={{ paddingLeft: '34px', minWidth: '250px' }}
                  />
                </div>
                <span className="status-pill status-blue">
                  <UserCheck size={12} /> {filteredLecturers.length}
                  {lecturerQuery.trim() ? ` / ${data.lecturers.length}` : ''} lecturer(s)
                </span>
              </div>
            </div>

            {filteredLecturers.length ? (
              <div className="record-list">
                {filteredLecturers.map((lecturer) => {
                  const lectPerf = perf?.lecturers.find((l) => l.lecturerId === lecturer.id);
                  const assignedUnits = lecturerAssignedUnitsMap.get(lecturer.id) ?? [];
                  const badge = lectPerf ? verdictBadge(lectPerf.verdict) : null;
                  return (
                    <div
                      className="record-row"
                      key={lecturer.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedLecturer(lecturer)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedLecturer(lecturer);
                        }
                      }}
                      style={{ cursor: 'pointer' }}
                      title={`View full profile and assigned units for ${lecturer.user.fullName}`}
                    >
                      <div>
                        <strong>{lecturer.user.fullName}</strong>
                        <span>
                          {lecturer.staffNumber} · {lecturer.user.email}
                        </span>
                        <small>
                          {lecturer.user.phoneNumber || 'No contact number on record'}
                          {` · ${lectPerf ? lectPerf.assignedUnitsCount : assignedUnits.length} unit(s)`}
                          {lectPerf ? ` · Pass rate: ${formatPercent(lectPerf.overallPassRate)}` : ''}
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
              <div className="empty-state">
                {lecturerQuery.trim()
                  ? `No lecturers in ${data.school.name} match "${lecturerQuery.trim()}".`
                  : 'No approved lecturers are assigned to your school.'}
              </div>
            )}
          </section>

          <section className="content-card">
            <div className="section-heading">
              <div>
                <span className="section-kicker">PROGRAMME LEADERSHIP</span>
                <h2>Class representatives and assistants</h2>
                <p>
                  Showing designated class representatives and assistants across all programmes, years of study (Years 1–4), and semesters. Click a student to inspect details.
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
                <select
                  aria-label="Filter by year of study"
                  value={yearFilter}
                  onChange={(e) => setYearFilter(e.target.value)}
                >
                  <option value="ALL">All years (1–4)</option>
                  <option value="1">Year 1</option>
                  <option value="2">Year 2</option>
                  <option value="3">Year 3</option>
                  <option value="4">Year 4</option>
                </select>
                <select
                  aria-label="Filter by semester"
                  value={semesterFilter}
                  onChange={(e) => setSemesterFilter(e.target.value)}
                >
                  <option value="ALL">All semesters</option>
                  <option value="1">Semester 1</option>
                  <option value="2">Semester 2</option>
                </select>
              </div>
            </div>

            {filteredStudents.length ? (
              <div className="cod-student-list">
                {filteredStudents.map((student) => (
                  <div
                    className="cod-student-row"
                    key={student.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedStudentId(student.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedStudentId(student.id);
                      }
                    }}
                    style={{ cursor: 'pointer' }}
                    title={`View full profile for ${student.user.fullName}`}
                  >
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
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => {
                        e.stopPropagation();
                        void setLeadership(student.id, e.target.value);
                      }}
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

      {/* Lecturer Details Modal */}
      {selectedLecturer && (
        <div
          className="help-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="lecturer-detail-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedLecturer(null);
          }}
        >
          <div className="help-modal-panel" style={{ maxWidth: 680 }}>
            <div className="help-modal-header">
              <div>
                <span className="section-kicker">FACULTY MEMBER PROFILE</span>
                <h2 id="lecturer-detail-title">{selectedLecturer.user.fullName}</h2>
                <p>
                  {selectedLecturer.staffNumber} · {data?.school.name}
                </p>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => setSelectedLecturer(null)}
                aria-label="Close lecturer details"
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '1rem' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
                {selectedLecturerPerf ? (
                  <span className={verdictBadge(selectedLecturerPerf.verdict).className}>
                    <Award size={12} /> {verdictBadge(selectedLecturerPerf.verdict).label}
                  </span>
                ) : (
                  <span className="status-pill status-green">Approved Lecturer</span>
                )}
                <span className="status-pill status-blue">
                  <Mail size={12} /> {selectedLecturer.user.email}
                </span>
                <span className="status-pill status-muted">
                  <Phone size={12} /> {selectedLecturer.user.phoneNumber || 'No phone on record'}
                </span>
              </div>

              {selectedLecturerPerf && (
                <>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))',
                      gap: '0.65rem',
                    }}
                  >
                    <div className="content-card" style={{ padding: '0.75rem' }}>
                      <small style={{ opacity: 0.75 }}>Assigned Units</small>
                      <div style={{ fontSize: '1.2rem', fontWeight: 700 }}>
                        {selectedLecturerPerf.assignedUnitsCount}
                      </div>
                    </div>
                    <div className="content-card" style={{ padding: '0.75rem' }}>
                      <small style={{ opacity: 0.75 }}>Enrolled Students</small>
                      <div style={{ fontSize: '1.2rem', fontWeight: 700 }}>
                        {selectedLecturerPerf.totalEnrolledStudents}
                      </div>
                    </div>
                    <div className="content-card" style={{ padding: '0.75rem' }}>
                      <small style={{ opacity: 0.75 }}>Mean Score</small>
                      <div style={{ fontSize: '1.2rem', fontWeight: 700 }}>
                        {formatPercent(selectedLecturerPerf.overallMeanScore)}
                      </div>
                    </div>
                    <div className="content-card" style={{ padding: '0.75rem' }}>
                      <small style={{ opacity: 0.75 }}>Pass Rate</small>
                      <div style={{ fontSize: '1.2rem', fontWeight: 700 }}>
                        {formatPercent(selectedLecturerPerf.overallPassRate)}
                      </div>
                    </div>
                  </div>

                  {selectedLecturerPerf.summaryRecommendation && (
                    <p style={{ fontSize: '0.9rem', opacity: 0.9, margin: 0 }}>
                      <strong>COD Assessment Summary:</strong> {selectedLecturerPerf.summaryRecommendation}
                    </p>
                  )}
                </>
              )}

              <div>
                <h3 style={{ fontSize: '0.98rem', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <BookOpen size={15} /> Assigned Programme Units (
                  {selectedLecturerPerf
                    ? selectedLecturerPerf.units.length
                    : (lecturerAssignedUnitsMap.get(selectedLecturer.id) ?? []).length}
                  )
                </h3>

                {selectedLecturerPerf && selectedLecturerPerf.units.length > 0 ? (
                  <div className="record-list" style={{ maxHeight: 260, overflowY: 'auto' }}>
                    {selectedLecturerPerf.units.map((u) => {
                      const tBadge = tierBadge(u.statusTier);
                      return (
                        <div className="record-row" key={u.programmeUnitId}>
                          <div>
                            <strong>
                              {u.unitCode} · {u.unitName}
                            </strong>
                            <span>
                              {u.programmeName} · Year {u.yearOfStudy}
                              {u.semesterName ? ` (${u.semesterName})` : ''}
                            </span>
                            <small>
                              {u.enrolledStudents} student(s) · Mean: {formatPercent(u.meanScore)} · Pass rate:{' '}
                              {formatPercent(u.passRate)}
                            </small>
                          </div>
                          <span className={tBadge.className}>{tBadge.label}</span>
                        </div>
                      );
                    })}
                  </div>
                ) : (lecturerAssignedUnitsMap.get(selectedLecturer.id) ?? []).length > 0 ? (
                  <div className="record-list" style={{ maxHeight: 260, overflowY: 'auto' }}>
                    {(lecturerAssignedUnitsMap.get(selectedLecturer.id) ?? []).map((u) => (
                      <div className="record-row" key={u.id}>
                        <div>
                          <strong>
                            {u.unitCode} · {u.unitName}
                          </strong>
                          <span>
                            {u.programmeName} · Year {u.yearOfStudy}
                            {u.semesterName ? ` (${u.semesterName})` : ''}
                          </span>
                        </div>
                        <span className="status-pill status-blue">Assigned</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="empty-state">No programme units currently assigned to this lecturer.</div>
                )}
              </div>

              <div className="form-actions" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setSelectedLecturer(null)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Student / Class Rep Details Modal */}
      {selectedStudent && (
        <div
          className="help-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="student-detail-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedStudentId(null);
          }}
        >
          <div className="help-modal-panel" style={{ maxWidth: 560 }}>
            <div className="help-modal-header">
              <div>
                <span className="section-kicker">STUDENT LEADER PROFILE</span>
                <h2 id="student-detail-title">{selectedStudent.user.fullName}</h2>
                <p>
                  {selectedStudent.registrationNumber} · {selectedStudent.programme.name}
                </p>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => setSelectedStudentId(null)}
                aria-label="Close student details"
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem', marginTop: '1rem' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem' }}>
                {selectedStudent.leadershipRole === 'CLASS_REP' ? (
                  <span className="status-pill status-amber">
                    <Crown size={12} /> Class Representative
                  </span>
                ) : (
                  <span className="status-pill status-blue">
                    <UsersRound size={12} /> Class Rep Assistant
                  </span>
                )}
                <span className="status-pill status-green">
                  Year {selectedStudent.yearOfStudy} · Semester {selectedStudent.semester}
                </span>
                <span className="status-pill status-muted">
                  Academic Year {selectedStudent.academicYear}
                </span>
              </div>

              <div className="record-list">
                <div className="record-row">
                  <div>
                    <small>Programme &amp; School</small>
                    <strong>{selectedStudent.programme.name}</strong>
                    <span>{data?.school.name}</span>
                  </div>
                </div>
                <div className="record-row">
                  <div>
                    <small>Registration Number &amp; Cohort</small>
                    <strong>{selectedStudent.registrationNumber}</strong>
                    <span>
                      Year {selectedStudent.yearOfStudy} · Academic Year {selectedStudent.academicYear}, Semester {selectedStudent.semester}
                    </span>
                  </div>
                </div>
                <div className="record-row">
                  <div>
                    <small>Contact Details</small>
                    <strong>{selectedStudent.user.email}</strong>
                    <span>{selectedStudent.user.phoneNumber || 'No phone number on record'}</span>
                  </div>
                </div>
              </div>

              <label className="field">
                <span>Designated Leadership Role</span>
                <select
                  aria-label={`Change leadership role for ${selectedStudent.user.fullName}`}
                  disabled={busy}
                  value={selectedStudent.leadershipRole ?? ''}
                  onChange={(e) => void setLeadership(selectedStudent.id, e.target.value)}
                >
                  <option value="CLASS_REP">Class representative</option>
                  <option value="CLASS_REP_ASSISTANT">Class representative assistant</option>
                  <option value="">Remove role</option>
                </select>
              </label>

              <div className="form-actions" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setSelectedStudentId(null)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
