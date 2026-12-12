import {
  AlertTriangle,
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  GraduationCap,
  RefreshCw,
  UserCheck,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import AppShell from '../../components/shared/AppShell';
import { formatPercent, tierBadge, useCodWorkspace } from './useCodWorkspace';

export default function CODDashboard() {
  const { data, perf, loading, error, refresh } = useCodWorkspace();

  const totalOfferings =
    data?.programmes.reduce((sum, programme) => sum + programme.programmeUnits.length, 0) ?? 0;
  const assignedOfferings =
    data?.programmes.reduce(
      (sum, programme) =>
        sum + programme.programmeUnits.filter((unit) => Boolean(unit.lecturerAssignment)).length,
      0,
    ) ?? 0;
  const classRepsCount =
    data?.students.filter((student) => Boolean(student.leadershipRole)).length ?? 0;

  return (
    <AppShell
      title="School overview"
      subtitle={data ? data.school.name : 'Department coordination and academic oversight.'}
    >
      <div className="cod-hero">
        <div>
          <span className="section-kicker">COORDINATOR OF DEPARTMENT</span>
          <h2>{data?.school.name ?? 'COD workspace'}</h2>
          <p>
            Monitor school-wide pass rates, review lecturer performance recommendations, allocate units and coordinate cohort leadership.
          </p>
        </div>
        <div className="cod-hero-actions">
          <button
            className="icon-refresh-button"
            type="button"
            disabled={loading}
            onClick={() => void refresh()}
            title="Refresh school data"
          >
            <RefreshCw size={17} /> {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          <div className="cod-mark">
            <GraduationCap size={34} />
          </div>
        </div>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {!!data?.unassignedApprovedLecturerCount && (
        <div className="cod-affiliation-alert">
          <AlertTriangle size={20} />
          <div>
            <b>
              {data.unassignedApprovedLecturerCount} approved lecturer
              {data.unassignedApprovedLecturerCount === 1 ? '' : 's'} need a school affiliation
            </b>
            <p>
              These existing accounts cannot appear in your lecturer selector until an administrator assigns their school under Admin → Users → Approved → Lecturers.
            </p>
          </div>
        </div>
      )}

      {perf &&
        (perf.schoolSummary.unitsFlaggedForReassignment > 0 ||
          perf.schoolSummary.unitsNeedingReview > 0) && (
          <div className="cod-affiliation-alert">
            <AlertTriangle size={20} />
            <div>
              <b>
                {perf.schoolSummary.unitsFlaggedForReassignment} unit(s) flagged for lecturer reassignment ·{' '}
                {perf.schoolSummary.unitsNeedingReview} unit(s) need academic review
              </b>
              <p>
                Open <Link to="/cod/performance">Performance &amp; actions</Link> to inspect lecturer pass rates, mean scores and recommended interventions.
              </p>
            </div>
          </div>
        )}

      {!data ? (
        <div className="empty-state">Loading your school records…</div>
      ) : (
        <>
          <div className="cod-perf-kpi-grid">
            <div className="cod-perf-kpi-card">
              <div className="cod-perf-kpi-head">
                <span>PROGRAMMES &amp; UNITS</span>
                <BookOpen size={18} />
              </div>
              <strong>{totalOfferings}</strong>
              <small>
                Across {data.programmes.length} programme(s) · {assignedOfferings} assigned
              </small>
            </div>

            <div className="cod-perf-kpi-card">
              <div className="cod-perf-kpi-head">
                <span>SCHOOL PASS RATE</span>
                <Award size={18} />
              </div>
              <strong>{formatPercent(perf?.schoolSummary.schoolPassRate ?? null)}</strong>
              <small>
                Mean score: {formatPercent(perf?.schoolSummary.schoolMeanScore ?? null)}
              </small>
            </div>

            <div className="cod-perf-kpi-card">
              <div className="cod-perf-kpi-head">
                <span>TEACHING FACULTY</span>
                <UserCheck size={18} />
              </div>
              <strong>{data.lecturers.length}</strong>
              <small>Approved lecturers affiliated with {data.school.name}</small>
            </div>

            <div className="cod-perf-kpi-card">
              <div className="cod-perf-kpi-head">
                <span>STUDENT LEADERSHIP</span>
                <Users size={18} />
              </div>
              <strong>{classRepsCount}</strong>
              <small>
                1 class rep &amp; 1 assistant per programme ({data.programmes.length} programme(s))
              </small>
            </div>
          </div>

          <div className="cod-workspace-hub">
            <Link to="/cod/performance" className="cod-hub-card">
              <div className="cod-hub-card-top">
                <span className="stat-icon">
                  <BarChart3 size={18} />
                </span>
                {perf && perf.schoolSummary.unitsFlaggedForReassignment > 0 && (
                  <span className="status-pill status-red">
                    {perf.schoolSummary.unitsFlaggedForReassignment} action(s)
                  </span>
                )}
              </div>
              <h3>Performance &amp; actions</h3>
              <p>
                Evaluate lecturer pass rates, inspect grade distributions, send official COD advisories and trigger unit reassignments.
              </p>
              <span className="cod-hub-link">
                Open analytics <ArrowRight size={15} />
              </span>
            </Link>

            <Link to="/cod/assignments" className="cod-hub-card">
              <div className="cod-hub-card-top">
                <span className="stat-icon">
                  <UserCheck size={18} />
                </span>
                <span className="status-pill status-blue">
                  {assignedOfferings}/{totalOfferings} allocated
                </span>
              </div>
              <h3>Unit allocations</h3>
              <p>
                Assign lecturers to unallocated programme units or reassign underperforming offerings with live pass-rate guidance.
              </p>
              <span className="cod-hub-link">
                Manage allocations <ArrowRight size={15} />
              </span>
            </Link>

            <Link to="/cod/people" className="cod-hub-card">
              <div className="cod-hub-card-top">
                <span className="stat-icon">
                  <Users size={18} />
                </span>
                <span className="status-pill status-green">{classRepsCount} active reps</span>
              </div>
              <h3>Lecturers &amp; class reps</h3>
              <p>
                Appoint cohort class representatives and assistants and review your school&apos;s approved teaching staff directory.
              </p>
              <span className="cod-hub-link">
                Open directory <ArrowRight size={15} />
              </span>
            </Link>
          </div>

          <section className="content-card">
            <div className="section-heading">
              <div>
                <span className="section-kicker">ACADEMIC STRUCTURE</span>
                <h2>Programmes &amp; unit snapshot</h2>
                <p>Current unit coverage and pass-rate health across your school&apos;s programmes.</p>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <Link className="secondary-button" to="/cod/performance">
                  Full performance matrix
                </Link>
                <Link className="small-button" to="/cod/assignments">
                  Assign units
                </Link>
              </div>
            </div>

            {data.programmes.length ? (
              data.programmes.map((programme) => (
                <div className="cod-programme-block" key={programme.id}>
                  <h3>{programme.name}</h3>
                  {programme.programmeUnits.length ? (
                    <div className="cod-unit-list">
                      {programme.programmeUnits.map((item) => {
                        const unitStat = perf?.units.find((u) => u.programmeUnitId === item.id);
                        const badge = unitStat ? tierBadge(unitStat.statusTier) : null;
                        return (
                          <div key={item.id}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                              <b>{item.unit.code}</b>
                              {badge && <span className={badge.className}>{badge.label}</span>}
                            </div>
                            <span>
                              {item.unit.name} · Year {item.yearOfStudy}
                              {item.semester ? ` · ${item.semester.name}` : ''}
                            </span>
                            <small>
                              {item.lecturerAssignment
                                ? `Lecturer: ${item.lecturerAssignment.lecturer.user.fullName}`
                                : 'Lecturer not yet assigned'}
                              {unitStat && unitStat.gradedAttempts > 0
                                ? ` · Pass rate: ${formatPercent(unitStat.passRate)} · Mean: ${formatPercent(unitStat.meanScore)}`
                                : ''}
                            </small>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="form-note">No units mapped to this programme yet.</p>
                  )}
                </div>
              ))
            ) : (
              <div className="empty-state">No programmes have been configured for your school.</div>
            )}
          </section>
        </>
      )}
    </AppShell>
  );
}
