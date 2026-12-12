import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  GraduationCap,
  Lightbulb,
  RefreshCw,
  Search,
  Send,
  X,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import AppShell from '../../components/shared/AppShell';
import ExamTradingChart, {
  type LecturerComparisonSeriesItem,
} from '../../components/cod/ExamTradingChart';
import {
  codService,
  type CODLecturerPerformance,
  type CODUnitPerformance,
  type CodAdvisoryType,
} from '../../services/cod';
import { formatPercent, tierBadge, useCodWorkspace, verdictBadge } from './useCodWorkspace';
import '../../styles/cod-trading-analytics.css';

type PerformanceTab = 'examinations' | 'allocations' | 'interventions';

interface CourseGroup {
  programmeId: string;
  programmeName: string;
  programmeCode: string | null;
  units: CODUnitPerformance[];
  assessedCount: number;
  flaggedCount: number;
  avgPassRate: number | null;
  avgMeanScore: number | null;
}

export default function CODPerformance() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data, perf, loading, error, setError, refresh } = useCodWorkspace();

  const rawTab = searchParams.get('tab');
  const activeTab: PerformanceTab =
    rawTab === 'allocations' || rawTab === 'interventions' ? rawTab : 'examinations';

  function selectTab(tab: PerformanceTab) {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next, { replace: true });
  }

  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  // Examinations drill-down state: Course -> Unit -> Lecturer comparison
  const [courseSearch, setCourseSearch] = useState('');
  const [unitSearch, setUnitSearch] = useState('');
  const [selectedProgrammeId, setSelectedProgrammeId] = useState<string | null>(null);
  const [selectedUnitOfferingId, setSelectedUnitOfferingId] = useState<string | null>(null);
  const [selectedChartLecturerKey, setSelectedChartLecturerKey] = useState<string | null>(null);

  // Interventions & Allocations filters
  const [unitFilter, setUnitFilter] = useState<'ALL' | 'CRITICAL' | 'REVIEW' | 'EXCELLING' | 'AWAITING'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedLecturerId, setExpandedLecturerId] = useState<string | null>(null);

  const [advisoryDraft, setAdvisoryDraft] = useState<{
    lecturerId: string;
    lecturerName: string;
    programmeUnitId?: string;
    unitLabel?: string;
    actionType: CodAdvisoryType;
    title: string;
    message: string;
  } | null>(null);

  // Group units by Course (Programme)
  const courseGroups = useMemo<CourseGroup[]>(() => {
    if (!perf) return [];
    const map = new Map<string, CourseGroup>();

    for (const u of perf.units) {
      const existing = map.get(u.programmeId);
      if (existing) {
        existing.units.push(u);
      } else {
        map.set(u.programmeId, {
          programmeId: u.programmeId,
          programmeName: u.programmeName,
          programmeCode: u.programmeCode,
          units: [u],
          assessedCount: 0,
          flaggedCount: 0,
          avgPassRate: null,
          avgMeanScore: null,
        });
      }
    }

    // Include any programmes from dashboard catalog that have 0 units yet
    if (data?.programmes) {
      for (const prog of data.programmes) {
        if (!map.has(prog.id)) {
          map.set(prog.id, {
            programmeId: prog.id,
            programmeName: prog.name,
            programmeCode: prog.code ?? null,
            units: [],
            assessedCount: 0,
            flaggedCount: 0,
            avgPassRate: null,
            avgMeanScore: null,
          });
        }
      }
    }

    const groups = Array.from(map.values()).map((g) => {
      const withPass = g.units.filter((u) => u.passRate !== null);
      const withMean = g.units.filter((u) => u.meanScore !== null);
      const flagged = g.units.filter(
        (u) =>
          u.statusTier === 'CRITICAL_INTERVENTION' ||
          u.statusTier === 'NEEDS_REVIEW' ||
          u.statusTier === 'UNASSIGNED',
      );
      return {
        ...g,
        units: [...g.units].sort(
          (a, b) => a.yearOfStudy - b.yearOfStudy || a.unitCode.localeCompare(b.unitCode),
        ),
        assessedCount: withPass.length,
        flaggedCount: flagged.length,
        avgPassRate:
          withPass.length > 0
            ? withPass.reduce((sum, u) => sum + (u.passRate ?? 0), 0) / withPass.length
            : null,
        avgMeanScore:
          withMean.length > 0
            ? withMean.reduce((sum, u) => sum + (u.meanScore ?? 0), 0) / withMean.length
            : null,
      };
    });

    return groups.sort((a, b) => a.programmeName.localeCompare(b.programmeName));
  }, [perf, data]);

  const visibleCourses = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    if (!q) return courseGroups;
    return courseGroups.filter(
      (c) =>
        c.programmeName.toLowerCase().includes(q) ||
        (c.programmeCode?.toLowerCase().includes(q) ?? false),
    );
  }, [courseGroups, courseSearch]);

  // Auto-select first course when loaded
  useEffect(() => {
    if (!courseGroups.length) return;
    if (!selectedProgrammeId || !courseGroups.some((c) => c.programmeId === selectedProgrammeId)) {
      setSelectedProgrammeId(courseGroups[0].programmeId);
    }
  }, [courseGroups, selectedProgrammeId]);

  const selectedCourse = useMemo(
    () => courseGroups.find((c) => c.programmeId === selectedProgrammeId) ?? null,
    [courseGroups, selectedProgrammeId],
  );

  // Auto-select first unit in selected course
  useEffect(() => {
    if (!selectedCourse || !selectedCourse.units.length) {
      setSelectedUnitOfferingId(null);
      return;
    }
    if (
      !selectedUnitOfferingId ||
      !selectedCourse.units.some((u) => u.programmeUnitId === selectedUnitOfferingId)
    ) {
      setSelectedUnitOfferingId(selectedCourse.units[0].programmeUnitId);
    }
  }, [selectedCourse, selectedUnitOfferingId]);

  useEffect(() => {
    setUnitSearch('');
  }, [selectedProgrammeId]);

  const visibleCourseUnits = useMemo(() => {
    if (!selectedCourse) return [];
    const q = unitSearch.trim().toLowerCase();
    if (!q) return selectedCourse.units;
    return selectedCourse.units.filter(
      (u) =>
        u.unitCode.toLowerCase().includes(q) ||
        u.unitName.toLowerCase().includes(q) ||
        (u.lecturer?.fullName.toLowerCase().includes(q) ?? false) ||
        `year ${u.yearOfStudy}`.includes(q),
    );
  }, [selectedCourse, unitSearch]);

  function handleCourseSearchSubmit(e: FormEvent) {
    e.preventDefault();
    const input = document.getElementById('cod-course-search-input') as HTMLInputElement | null;
    if (!courseSearch.trim()) {
      input?.focus();
      return;
    }
    if (visibleCourses.length > 0 && !visibleCourses.some((c) => c.programmeId === selectedProgrammeId)) {
      setSelectedProgrammeId(visibleCourses[0].programmeId);
    }
  }

  function handleUnitSearchSubmit(e: FormEvent) {
    e.preventDefault();
    const input = document.getElementById('cod-unit-search-input') as HTMLInputElement | null;
    if (!unitSearch.trim()) {
      input?.focus();
      return;
    }
    if (
      visibleCourseUnits.length > 0 &&
      !visibleCourseUnits.some((u) => u.programmeUnitId === selectedUnitOfferingId)
    ) {
      setSelectedUnitOfferingId(visibleCourseUnits[0].programmeUnitId);
      setSelectedChartLecturerKey(null);
    }
  }

  const selectedUnit = useMemo(
    () =>
      selectedCourse?.units.find((u) => u.programmeUnitId === selectedUnitOfferingId) ?? null,
    [selectedCourse, selectedUnitOfferingId],
  );

  // Build multi-lecturer comparison series for the selected unit
  const lecturerComparisonSeries = useMemo<LecturerComparisonSeriesItem[]>(() => {
    if (!perf || !selectedUnit) return [];
    const normalizedCode = selectedUnit.unitCode.trim().toUpperCase();

    // 1. All offerings of this exact unit across programmes/semesters
    const matchingOfferings = perf.units.filter(
      (u) =>
        u.unitId === selectedUnit.unitId ||
        u.unitCode.trim().toUpperCase() === normalizedCode,
    );

    const items: LecturerComparisonSeriesItem[] = [];
    const seenKeys = new Set<string>();

    // Ensure the currently selected unit offering comes first
    const orderedOfferings = [
      selectedUnit,
      ...matchingOfferings.filter((u) => u.programmeUnitId !== selectedUnit.programmeUnitId),
    ];

    for (const off of orderedOfferings) {
      const key = `${off.programmeUnitId}-${off.lecturer?.id ?? 'unassigned'}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      items.push({
        id: key,
        lecturerId: off.lecturer?.id ?? null,
        lecturerName: off.lecturer ? off.lecturer.fullName : 'Unassigned Slot',
        staffNumber: off.lecturer?.staffNumber ?? 'UNASSIGNED',
        roleTag:
          off.programmeUnitId === selectedUnit.programmeUnitId
            ? 'Current Cohort Lecturer'
            : `${off.programmeName} (Y${off.yearOfStudy})`,
        programmeLabel: `${off.programmeName} · Year ${off.yearOfStudy}`,
        passRate: off.passRate,
        meanScore: off.meanScore,
        gradedAttempts: off.gradedAttempts,
        enrolledStudents: off.enrolledStudents,
        pendingMarking: off.pendingMarkingCount,
        turnaroundHours: off.avgMarkingTurnaroundHours,
        alertRate: off.highSeverityAlertsPerAttempt,
        statusTier: off.statusTier,
        gradeDistribution: off.gradeDistribution,
        isPrimaryOffering: off.programmeUnitId === selectedUnit.programmeUnitId,
      });
    }

    // 2. Also include peer/benchmark lecturers teaching in this course or recommended replacements
    // so the CoD can compare student exam performance across different lecturers side-by-side
    const existingLecturerIds = new Set(
      items.map((i) => i.lecturerId).filter((id): id is string => Boolean(id)),
    );

    const peerLecturers = perf.lecturers.filter((lect) => {
      if (existingLecturerIds.has(lect.lecturerId)) return false;
      const teachesSameCourse = lect.units.some(
        (u) => u.programmeId === selectedUnit.programmeId,
      );
      const isSuggested = selectedUnit.recommendedActions.some(
        (act) => act.suggestedReplacementLecturer?.id === lect.lecturerId,
      );
      return teachesSameCourse || isSuggested || lect.assessedUnitsCount > 0;
    });

    for (const lect of peerLecturers.slice(0, 5)) {
      const aggGrades = lect.units.reduce(
        (acc, u) => ({
          distinction: acc.distinction + u.gradeDistribution.distinction,
          credit: acc.credit + u.gradeDistribution.credit,
          pass: acc.pass + u.gradeDistribution.pass,
          barePass: acc.barePass + u.gradeDistribution.barePass,
          fail: acc.fail + u.gradeDistribution.fail,
        }),
        { distinction: 0, credit: 0, pass: 0, barePass: 0, fail: 0 },
      );

      const isSuggested = selectedUnit.recommendedActions.some(
        (act) => act.suggestedReplacementLecturer?.id === lect.lecturerId,
      );

      const mappedTier =
        lect.verdict === 'REASSIGNMENT_RECOMMENDED'
          ? 'CRITICAL_INTERVENTION'
          : lect.verdict === 'COACHING_REQUIRED'
            ? 'NEEDS_REVIEW'
            : lect.verdict === 'RETAIN_AND_RECOGNIZE'
              ? 'EXCELLING'
              : lect.verdict === 'ON_TRACK'
                ? 'SATISFACTORY'
                : 'AWAITING_EXAMS';

      items.push({
        id: `peer-${lect.lecturerId}`,
        lecturerId: lect.lecturerId,
        lecturerName: lect.fullName,
        staffNumber: lect.staffNumber,
        roleTag: isSuggested ? 'Recommended Replacement' : 'Course / Dept Peer Benchmark',
        programmeLabel: `${lect.assignedUnitsCount} unit(s) in school`,
        passRate: lect.overallPassRate,
        meanScore: lect.overallMeanScore,
        gradedAttempts: lect.totalGradedAttempts,
        enrolledStudents: lect.totalEnrolledStudents,
        pendingMarking: lect.totalPendingMarking,
        turnaroundHours: lect.avgMarkingTurnaroundHours,
        alertRate: 0,
        statusTier: mappedTier,
        gradeDistribution: aggGrades,
      });
    }

    return items;
  }, [perf, selectedUnit]);

  // Suggestions tailored for the selected unit
  const unitSuggestions = useMemo(() => {
    if (!selectedUnit || !perf) return [];
    const list: Array<{
      id: string;
      priority: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'POSITIVE';
      title: string;
      rationale: string;
      actionKind: 'REASSIGN' | 'ASSIGN' | 'ADVISORY' | 'NONE';
      advisoryType?: CodAdvisoryType;
      replacementId?: string | null;
      replacementName?: string | null;
    }> = [];

    for (const [idx, rec] of selectedUnit.recommendedActions.entries()) {
      list.push({
        id: `rec-${idx}-${rec.code}`,
        priority: rec.priority,
        title: rec.title,
        rationale: rec.rationale,
        actionKind:
          rec.code === 'ASSIGN_LECTURER'
            ? 'ASSIGN'
            : rec.actionKind,
        advisoryType: rec.advisoryType,
        replacementId: rec.suggestedReplacementLecturer?.id ?? null,
        replacementName: rec.suggestedReplacementLecturer?.fullName ?? null,
      });
    }

    if (list.length === 0) {
      if (!selectedUnit.lecturer) {
        list.push({
          id: 'unassigned-unit',
          priority: 'CRITICAL',
          title: 'Assign a substantive lecturer immediately',
          rationale: `${selectedUnit.unitCode} (${selectedUnit.programmeName}) currently has no assigned lecturer to set exams or manage question banks.`,
          actionKind: 'ASSIGN',
        });
      } else if (selectedUnit.gradedAttempts === 0) {
        list.push({
          id: 'awaiting-exams',
          priority: 'MEDIUM',
          title: 'Verify CAT & examination readiness',
          rationale: `${selectedUnit.lecturer.fullName} has ${selectedUnit.questionBankCount} question(s) in the bank and ${selectedUnit.examCount} scheduled exam(s), with 0 graded scripts so far.`,
          actionKind: 'ADVISORY',
          advisoryType: 'ACADEMIC_REVIEW',
        });
      } else {
        const pass = selectedUnit.passRate ?? 0;
        if (pass >= perf.passMarkPercent + 15) {
          list.push({
            id: 'strong-cohort',
            priority: 'POSITIVE',
            title: 'Strong examination pass performance — commend lecturer',
            rationale: `Students achieved a ${pass.toFixed(1)}% pass rate (mean ${formatPercent(selectedUnit.meanScore)}), exceeding the ${perf.passMarkPercent}% department benchmark.`,
            actionKind: 'ADVISORY',
            advisoryType: 'COMMENDATION',
          });
        } else {
          list.push({
            id: 'standard-review',
            priority: 'MEDIUM',
            title: 'Conduct mid-semester syllabus & item-difficulty review',
            rationale: `Current pass rate stands at ${pass.toFixed(1)}% with ${selectedUnit.pendingMarkingCount} pending script(s). Compare item difficulty across peer lecturers.`,
            actionKind: 'ADVISORY',
            advisoryType: 'ACADEMIC_REVIEW',
          });
        }
      }
    }

    return list;
  }, [selectedUnit, perf]);

  const filteredPerfUnits = useMemo(() => {
    if (!perf) return [];
    const q = searchQuery.trim().toLowerCase();
    return perf.units.filter((u) => {
      if (unitFilter === 'CRITICAL' && u.statusTier !== 'CRITICAL_INTERVENTION' && u.statusTier !== 'UNASSIGNED') {
        return false;
      }
      if (unitFilter === 'REVIEW' && u.statusTier !== 'NEEDS_REVIEW') return false;
      if (unitFilter === 'EXCELLING' && u.statusTier !== 'EXCELLING' && u.statusTier !== 'SATISFACTORY') {
        return false;
      }
      if (unitFilter === 'AWAITING' && u.statusTier !== 'AWAITING_EXAMS') return false;
      if (!q) return true;
      return (
        u.unitCode.toLowerCase().includes(q) ||
        u.unitName.toLowerCase().includes(q) ||
        u.programmeName.toLowerCase().includes(q) ||
        (u.lecturer?.fullName.toLowerCase().includes(q) ?? false)
      );
    });
  }, [perf, unitFilter, searchQuery]);

  function jumpToReassign(unitId: string, suggestedLecturerId?: string | null) {
    const params = new URLSearchParams();
    params.set('unitId', unitId);
    if (suggestedLecturerId) params.set('lecturerId', suggestedLecturerId);
    navigate(`/cod/assignments?${params.toString()}`);
  }

  function openAdvisoryModal(params: {
    lecturerId: string;
    lecturerName: string;
    programmeUnitId?: string;
    unitLabel?: string;
    actionType: CodAdvisoryType;
    defaultTitle: string;
    defaultMessage: string;
  }) {
    setAdvisoryDraft({
      lecturerId: params.lecturerId,
      lecturerName: params.lecturerName,
      programmeUnitId: params.programmeUnitId,
      unitLabel: params.unitLabel,
      actionType: params.actionType,
      title: params.defaultTitle,
      message: params.defaultMessage,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function submitAdvisory(event: FormEvent) {
    event.preventDefault();
    if (!advisoryDraft) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const res = await codService.sendAdvisory(advisoryDraft.lecturerId, {
        programmeUnitId: advisoryDraft.programmeUnitId,
        actionType: advisoryDraft.actionType,
        title: advisoryDraft.title,
        message: advisoryDraft.message,
      });
      setMessage(`COD advisory delivered to ${res.recipientName}'s ExamGuard notifications.`);
      setAdvisoryDraft(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell
      title="Performance & actions"
      subtitle={
        data
          ? `${data.school.name} · Examination analytics, lecturer allocations & academic interventions`
          : 'Department academic analytics.'
      }
    >
      <div className="cod-hero">
        <div>
          <span className="section-kicker">ACADEMIC QUALITY &amp; INTERVENTIONS</span>
          <h2>
            {activeTab === 'examinations'
              ? 'Performance of examinations'
              : activeTab === 'allocations'
                ? 'Current lecturer allocations'
                : 'Priority academic & staffing interventions'}
          </h2>
          <p>
            {activeTab === 'examinations'
              ? 'Select a course and unit to inspect student examination outcomes across lecturers, trading-style performance charts, suggestions and direct CoD actions.'
              : activeTab === 'allocations'
                ? 'Review current lecturer unit workloads, pass rates, marking turnaround and send official CoD notices.'
                : 'Act on flagged low-pass units, overdue marking queues and automated lecturer reassignment recommendations.'}
          </p>
        </div>
        <div className="cod-hero-actions">
          <button
            className="icon-refresh-button"
            type="button"
            disabled={loading}
            onClick={() => void refresh()}
          >
            <RefreshCw size={17} /> {loading ? 'Analyzing…' : 'Refresh metrics'}
          </button>
        </div>
      </div>

      {/* Synced Top View Switcher */}
      <div className="cod-view-tabs" role="tablist" aria-label="Performance and actions sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'examinations'}
          className={`cod-view-tab ${activeTab === 'examinations' ? 'is-active' : ''}`}
          onClick={() => selectTab('examinations')}
        >
          <GraduationCap size={16} /> Performance of examinations
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'allocations'}
          className={`cod-view-tab ${activeTab === 'allocations' ? 'is-active' : ''}`}
          onClick={() => selectTab('allocations')}
        >
          <Users size={16} /> Current lecturer allocations
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'interventions'}
          className={`cod-view-tab ${activeTab === 'interventions' ? 'is-active' : ''}`}
          onClick={() => selectTab('interventions')}
        >
          <AlertTriangle size={16} /> Priority academic and staffing interventions
          {perf && perf.priorityActions.length > 0 && (
            <span className="status-pill status-red">{perf.priorityActions.length}</span>
          )}
        </button>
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

      {!perf ? (
        <div className="empty-state">Analyzing lecturer and unit examination performance…</div>
      ) : (
        <>
          {/* School KPI Summary Strip */}
          <div className="cod-perf-kpi-grid">
            <div className="cod-perf-kpi-card">
              <div className="cod-perf-kpi-head">
                <span>SCHOOL PASS RATE (≥{perf.passMarkPercent}%)</span>
                <TrendingUp size={18} />
              </div>
              <strong>{formatPercent(perf.schoolSummary.schoolPassRate)}</strong>
              <small>
                Across {perf.schoolSummary.assessedUnits} of {perf.schoolSummary.totalUnits} unit offerings with graded results
              </small>
            </div>

            <div className="cod-perf-kpi-card">
              <div className="cod-perf-kpi-head">
                <span>SCHOOL MEAN SCORE</span>
                <BarChart3 size={18} />
              </div>
              <strong>{formatPercent(perf.schoolSummary.schoolMeanScore)}</strong>
              <small>Weighted average across all finalized student attempts</small>
            </div>

            <div className="cod-perf-kpi-card cod-perf-kpi-danger">
              <div className="cod-perf-kpi-head">
                <span>REASSIGNMENT INTERVENTIONS</span>
                <TrendingDown size={18} />
              </div>
              <strong>{perf.schoolSummary.unitsFlaggedForReassignment}</strong>
              <small>
                {perf.schoolSummary.unitsNeedingReview} additional unit(s) flagged for syllabus/moderation review
              </small>
            </div>

            <div className="cod-perf-kpi-card">
              <div className="cod-perf-kpi-head">
                <span>PENDING MARKING SCRIPTS</span>
                <Clock size={18} />
              </div>
              <strong>{perf.schoolSummary.totalPendingMarking}</strong>
              <small>{perf.schoolSummary.unassignedUnits} unassigned unit offering(s) in school</small>
            </div>
          </div>

          {/* Official Advisory Composer Modal/Banner */}
          {advisoryDraft && (
            <section className="content-card cod-advisory-box">
              <div className="section-heading">
                <div>
                  <span className="section-kicker">OFFICIAL COD ACTION</span>
                  <h2>Send advisory notice to {advisoryDraft.lecturerName}</h2>
                  <p>
                    {advisoryDraft.unitLabel
                      ? `Regarding ${advisoryDraft.unitLabel} — delivered immediately to the lecturer's ExamGuard notifications.`
                      : 'Delivered immediately to the lecturer’s ExamGuard notifications.'}
                  </p>
                </div>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setAdvisoryDraft(null)}
                >
                  Cancel
                </button>
              </div>
              <form className="form-stack" onSubmit={submitAdvisory}>
                <label className="field">
                  <span>Advisory subject</span>
                  <input
                    required
                    value={advisoryDraft.title}
                    onChange={(e) => setAdvisoryDraft({ ...advisoryDraft, title: e.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Directive / recommended action message</span>
                  <textarea
                    rows={3}
                    required
                    value={advisoryDraft.message}
                    onChange={(e) => setAdvisoryDraft({ ...advisoryDraft, message: e.target.value })}
                  />
                </label>
                <button className="primary-button" disabled={busy}>
                  <Send size={15} /> {busy ? 'Sending advisory…' : 'Send official COD notice'}
                </button>
              </form>
            </section>
          )}

          {/* =================================================================
              TAB 1: PERFORMANCE OF EXAMINATIONS (Course -> Unit -> Trading Charts)
             ================================================================= */}
          {activeTab === 'examinations' && (
            <>
              {/* Breadcrumb Drill-Down Tracker */}
              <div className="cod-drill-step-bar" aria-label="Course and unit drill-down path">
                <span className="cod-crumb-btn">
                  <SchoolIcon /> {data?.school.name ?? 'Department'}
                </span>
                {selectedCourse && (
                  <>
                    <ChevronRight size={14} />
                    <span className="cod-crumb-btn">{selectedCourse.programmeName}</span>
                  </>
                )}
                {selectedUnit && (
                  <>
                    <ChevronRight size={14} />
                    <span className="cod-crumb-current">
                      {selectedUnit.unitCode} — {selectedUnit.unitName}
                    </span>
                  </>
                )}
              </div>

              {/* Step 1: Select Course */}
              <section className="content-card">
                <div className="section-heading">
                  <div>
                    <span className="section-kicker">STEP 1 · SELECT COURSE</span>
                    <h2>Academic programmes / courses</h2>
                    <p>Choose a course below to inspect all units offered under that programme.</p>
                  </div>
                  <form className="cod-matrix-controls" onSubmit={handleCourseSearchSubmit}>
                    <button
                      type="submit"
                      className="cod-search-btn"
                      aria-label="Search academic programmes or courses"
                    >
                      <Search size={15} />
                      <span>Search</span>
                    </button>
                    <input
                      id="cod-course-search-input"
                      type="search"
                      placeholder="Search course name or code…"
                      value={courseSearch}
                      onChange={(e) => setCourseSearch(e.target.value)}
                    />
                    {courseSearch && (
                      <button
                        type="button"
                        className="cod-search-clear-btn"
                        aria-label="Clear course search"
                        onClick={() => setCourseSearch('')}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </form>
                </div>

                {visibleCourses.length > 0 ? (
                  <div className="cod-course-grid">
                    {visibleCourses.map((course) => {
                      const isSelected = course.programmeId === selectedCourse?.programmeId;
                      return (
                        <button
                          key={course.programmeId}
                          type="button"
                          className={`cod-course-card ${isSelected ? 'is-selected' : ''}`}
                          onClick={() => setSelectedProgrammeId(course.programmeId)}
                        >
                          <div>
                            <div className="cod-course-card-top">
                              <span className="cod-course-code">
                                {course.programmeCode || 'PROGRAMME'}
                              </span>
                              {course.flaggedCount > 0 ? (
                                <span className="status-pill status-amber">
                                  {course.flaggedCount} flagged
                                </span>
                              ) : (
                                <span className="status-pill status-green">
                                  {course.units.length} unit(s)
                                </span>
                              )}
                            </div>
                            <h3>{course.programmeName}</h3>
                          </div>

                          <div className="cod-course-kpis">
                            <span>
                              Pass rate: <b>{formatPercent(course.avgPassRate)}</b>
                            </span>
                            <span>
                              Mean: <b>{formatPercent(course.avgMeanScore)}</b>
                            </span>
                            <span>
                              Assessed: <b>{course.assessedCount}/{course.units.length}</b>
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="empty-state">No courses match your search filter.</div>
                )}
              </section>

              {/* Step 2: Select Unit in Selected Course */}
              {selectedCourse && (
                <section className="content-card">
                  <div className="section-heading">
                    <div>
                      <span className="section-kicker">STEP 2 · SELECT UNIT IN COURSE</span>
                      <h2>Units in {selectedCourse.programmeName}</h2>
                      <p>
                        Click any unit to analyze student examination performance across lecturers, view trading-style charts, suggestions and actions.
                      </p>
                    </div>
                    <form className="cod-matrix-controls" onSubmit={handleUnitSearchSubmit}>
                        <button
                          type="submit"
                          className="cod-search-btn"
                          aria-label="Search units in selected course"
                        >
                          <Search size={15} />
                          <span>Search</span>
                        </button>
                        <input
                          id="cod-unit-search-input"
                          type="search"
                          placeholder="Search unit code, name or lecturer…"
                          value={unitSearch}
                          onChange={(e) => setUnitSearch(e.target.value)}
                        />
                        {unitSearch && (
                          <button
                            type="button"
                            className="cod-search-clear-btn"
                            aria-label="Clear unit search"
                            onClick={() => setUnitSearch('')}
                          >
                            <X size={14} />
                          </button>
                        )}
                        <span className="status-pill status-blue">
                          {unitSearch.trim()
                            ? `${visibleCourseUnits.length} / ${selectedCourse.units.length} unit(s)`
                            : `${selectedCourse.units.length} unit offering(s)`}
                        </span>
                      </form>
                  </div>

                  {visibleCourseUnits.length > 0 ? (
                    <div className="cod-course-units-grid">
                      {visibleCourseUnits.map((u) => {
                        const isSelected = u.programmeUnitId === selectedUnit?.programmeUnitId;
                        const badge = tierBadge(u.statusTier);
                        return (
                          <button
                            key={u.programmeUnitId}
                            type="button"
                            className={`cod-course-unit-card ${isSelected ? 'is-selected' : ''}`}
                            onClick={() => {
                              setSelectedUnitOfferingId(u.programmeUnitId);
                              setSelectedChartLecturerKey(null);
                            }}
                          >
                            <div>
                              <div className="cod-course-unit-head">
                                <strong>
                                  {u.unitCode} — {u.unitName}
                                </strong>
                                <span className={badge.className}>{badge.label}</span>
                              </div>
                              <div className="cod-course-unit-meta">
                                Year {u.yearOfStudy}
                                {u.semesterName ? ` · ${u.semesterName}` : ''} · Lecturer:{' '}
                                <b>{u.lecturer ? u.lecturer.fullName : 'Unassigned'}</b>
                              </div>
                            </div>

                            <div className="cod-course-unit-stats">
                              <span>
                                Pass: <b>{formatPercent(u.passRate)}</b>
                              </span>
                              <span>
                                Mean: <b>{formatPercent(u.meanScore)}</b>
                              </span>
                              <span>
                                Graded: <b>{u.gradedAttempts}</b>
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="empty-state">
                      {unitSearch.trim()
                          ? `No units in ${selectedCourse.programmeName} match "${unitSearch.trim()}".`
                          : `No unit offerings have been configured for ${selectedCourse.programmeName} yet.`}
                    </div>
                  )}
                </section>
              )}

              {/* Step 3: Selected Unit Multi-Lecturer Performance, Trading Charts, Suggestions & Actions */}
              {selectedUnit && (
                <section className="content-card">
                  <div className="section-heading">
                    <div>
                      <span className="section-kicker">
                        STEP 3 · UNIT EXAMINATION PERFORMANCE &amp; LECTURER BENCHMARKING
                      </span>
                      <h2>
                        {selectedUnit.unitCode} — {selectedUnit.unitName}
                      </h2>
                      <p>
                        Review cohort pass rates, mean scores, grade distributions, and lecturer performance across offerings of this unit.
                      </p>
                    </div>
                    <div className="cod-lecturer-quick-actions">
                      <button
                        type="button"
                        className="primary-button"
                        onClick={() => jumpToReassign(selectedUnit.programmeUnitId)}
                      >
                        <ArrowRightLeft size={15} />
                        {selectedUnit.lecturer ? 'Reassign unit' : 'Assign lecturer'}
                      </button>
                      {selectedUnit.lecturer && (
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() =>
                            openAdvisoryModal({
                              lecturerId: selectedUnit.lecturer!.id,
                              lecturerName: selectedUnit.lecturer!.fullName,
                              programmeUnitId: selectedUnit.programmeUnitId,
                              unitLabel: `${selectedUnit.unitCode} (${selectedUnit.programmeName})`,
                              actionType: 'ACADEMIC_REVIEW',
                              defaultTitle: `${selectedUnit.unitCode}: Examination Performance Review`,
                              defaultMessage: `Regarding ${selectedUnit.unitCode} (${selectedUnit.programmeName}): Pass rate is ${formatPercent(selectedUnit.passRate)} and mean score is ${formatPercent(selectedUnit.meanScore)}. Please review and share your action plan.`,
                            })
                          }
                        >
                          <Send size={14} /> Notify lecturer
                        </button>
                      )}
                    </div>
                  </div>

                                      {/* Authentic Academic Context & Cohort KPI Strip */}
                    <div className="cod-unit-context-strip">
                      <div className="cod-unit-context-card">
                        <span className="cod-context-label">PROGRAMME &amp; COHORT</span>
                        <strong>{selectedUnit.programmeName}</strong>
                        <small>
                          Year {selectedUnit.yearOfStudy}
                          {selectedUnit.semesterName ? ` · ${selectedUnit.semesterName}` : ''}
                        </small>
                      </div>

                      <div className="cod-unit-context-card">
                        <span className="cod-context-label">ASSIGNED LECTURER</span>
                        <strong>
                          {selectedUnit.lecturer ? selectedUnit.lecturer.fullName : 'Unassigned'}
                        </strong>
                        <small>
                          {selectedUnit.lecturer
                            ? `Staff No: ${selectedUnit.lecturer.staffNumber}`
                            : 'No lecturer allocated yet'}
                        </small>
                      </div>

                      <div className="cod-unit-context-card">
                        <span className="cod-context-label">PASS RATE</span>
                        <strong>
                          {selectedUnit.gradedAttempts > 0
                            ? formatPercent(selectedUnit.passRate)
                            : 'Not yet graded'}
                        </strong>
                        <small>Dept. pass mark: {perf.passMarkPercent}%</small>
                      </div>

                      <div className="cod-unit-context-card">
                        <span className="cod-context-label">MEAN SCORE &amp; SCRIPTS</span>
                        <strong>
                          {selectedUnit.gradedAttempts > 0
                            ? formatPercent(selectedUnit.meanScore)
                            : '—'}
                        </strong>
                        <small>
                          {selectedUnit.gradedAttempts} / {selectedUnit.enrolledStudents} graded
                          {selectedUnit.pendingMarkingCount > 0
                            ? ` · ${selectedUnit.pendingMarkingCount} pending`
                            : ''}
                        </small>
                      </div>
                    </div>

                    {/* Lecturer Benchmark & Grade Distribution Chart */}
                    <ExamTradingChart
                    unitCode={selectedUnit.unitCode}
                    unitName={selectedUnit.unitName}
                    programmeName={selectedUnit.programmeName}
                    passMarkPercent={perf.passMarkPercent}
                    schoolMeanScore={perf.schoolSummary.schoolMeanScore}
                    schoolPassRate={perf.schoolSummary.schoolPassRate}
                    series={lecturerComparisonSeries}
                    selectedLecturerId={selectedChartLecturerKey}
                    onSelectLecturer={(item) => setSelectedChartLecturerKey(item.id)}
                  />

                  {/* Bottom Split: Lecturer Comparison Breakdown + Suggestions & Actions */}
                  <div className="cod-unit-analytics-layout">
                    <div>
                      <span className="section-kicker">MULTI-LECTURER COMPARISON</span>
                      <h3>Student performance across different lecturers</h3>
                      <p className="form-note">
                        Click any lecturer or cohort row to inspect their score benchmark and grade breakdown above.
                      </p>

                      <div className="cod-lecturer-compare-list">
                        {lecturerComparisonSeries.map((item) => {
                          const badge = tierBadge(item.statusTier);
                          const isFocused = selectedChartLecturerKey === item.id;
                          return (
                            <div
                              key={item.id}
                              className={`cod-lecturer-compare-row ${isFocused ? 'is-active' : ''}`}
                              onClick={() => setSelectedChartLecturerKey(item.id)}
                            >
                              <div>
                                <div className="cod-unit-perf-head">
                                  <b>{item.lecturerName}</b>
                                  <span className={badge.className}>{badge.label}</span>
                                </div>
                                <small>
                                  {item.roleTag} · {item.programmeLabel} · Graded: {item.gradedAttempts}
                                </small>
                              </div>

                              <div className="cod-unit-perf-kpis">
                                <span>
                                  Pass: <b>{formatPercent(item.passRate)}</b>
                                </span>
                                <span>
                                  Mean: <b>{formatPercent(item.meanScore)}</b>
                                </span>
                                {item.lecturerId && !item.isPrimaryOffering && (
                                  <button
                                    type="button"
                                    className="small-button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      jumpToReassign(selectedUnit.programmeUnitId, item.lecturerId);
                                    }}
                                  >
                                    Assign to unit
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <span className="section-kicker">SUGGESTIONS &amp; ACTIONS</span>
                      <h3>Automated academic recommendations</h3>
                      <p className="form-note">
                        Actionable interventions derived from pass rates, mean scores, script volume and proctoring alerts.
                      </p>

                      <div className="cod-lecturer-compare-list">
                        {unitSuggestions.map((sug) => (
                          <div className="cod-suggestion-card" key={sug.id}>
                            <div className="cod-unit-perf-head">
                              <b>
                                <Lightbulb size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                                {sug.title}
                              </b>
                              <span
                                className={`status-pill ${
                                  sug.priority === 'CRITICAL'
                                    ? 'status-red'
                                    : sug.priority === 'HIGH'
                                      ? 'status-amber'
                                      : sug.priority === 'POSITIVE'
                                        ? 'status-green'
                                        : 'status-blue'
                                }`}
                              >
                                {sug.priority}
                              </span>
                            </div>
                            <p style={{ margin: 0, fontSize: '0.86rem' }}>{sug.rationale}</p>

                            <div className="cod-suggestion-actions">
                              {(sug.actionKind === 'REASSIGN' || sug.actionKind === 'ASSIGN') && (
                                <button
                                  type="button"
                                  className="primary-button"
                                  onClick={() =>
                                    jumpToReassign(
                                      selectedUnit.programmeUnitId,
                                      sug.replacementId ?? null,
                                    )
                                  }
                                >
                                  <ArrowRightLeft size={14} />
                                  {sug.replacementName
                                    ? `Reassign to ${sug.replacementName}`
                                    : sug.actionKind === 'ASSIGN'
                                      ? 'Assign lecturer'
                                      : 'Reassign unit'}
                                </button>
                              )}

                              {selectedUnit.lecturer && (
                                <button
                                  type="button"
                                  className="secondary-button"
                                  onClick={() =>
                                    openAdvisoryModal({
                                      lecturerId: selectedUnit.lecturer!.id,
                                      lecturerName: selectedUnit.lecturer!.fullName,
                                      programmeUnitId: selectedUnit.programmeUnitId,
                                      unitLabel: `${selectedUnit.unitCode} (${selectedUnit.programmeName})`,
                                      actionType:
                                        sug.advisoryType ??
                                        (sug.priority === 'POSITIVE'
                                          ? 'COMMENDATION'
                                          : sug.actionKind === 'REASSIGN'
                                            ? 'REASSIGN_WARNING'
                                            : 'ACADEMIC_REVIEW'),
                                      defaultTitle: `${selectedUnit.unitCode}: ${sug.title}`,
                                      defaultMessage: `${sug.rationale} Please submit a brief response to the COD office.`,
                                    })
                                  }
                                >
                                  <Send size={14} />
                                  {sug.priority === 'POSITIVE' ? 'Send commendation' : 'Send COD directive'}
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </section>
              )}
            </>
          )}

          {/* =================================================================
              TAB 2: CURRENT LECTURER ALLOCATIONS
             ================================================================= */}
          {activeTab === 'allocations' && (
            <section className="content-card">
              <div className="section-heading">
                <div>
                  <span className="section-kicker">FACULTY WORKLOAD &amp; SCORECARDS</span>
                  <h2>Current lecturer allocations</h2>
                  <p>
                    Inspect every approved lecturer’s assigned units, pass rates, mean scores, pending marking load and initiate reassignments or advisories.
                  </p>
                </div>
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => navigate('/cod/assignments')}
                >
                  <BookOpen size={15} /> Manage unit assignments
                </button>
              </div>

              {perf.lecturers.length > 0 ? (
                <div className="cod-lecturer-perf-list">
                  {perf.lecturers.map((lect: CODLecturerPerformance) => {
                    const badge = verdictBadge(lect.verdict);
                    const isExpanded = expandedLecturerId === lect.lecturerId;
                    return (
                      <article className="cod-lecturer-perf-card" key={lect.lecturerId}>
                        <div className="cod-lecturer-perf-top">
                          <div className="cod-lecturer-identity">
                            <div className="cod-lecturer-title-row">
                              <h3>{lect.fullName}</h3>
                              <span className={badge.className}>{badge.label}</span>
                            </div>
                            <small>
                              {lect.staffNumber} · {lect.email} · {lect.assignedUnitsCount} assigned unit(s)
                            </small>
                            <p className="cod-lecturer-verdict-text">{lect.summaryRecommendation}</p>
                          </div>

                          <div className="cod-lecturer-stats">
                            <div>
                              <small>PASS RATE</small>
                              <strong>{formatPercent(lect.overallPassRate)}</strong>
                            </div>
                            <div>
                              <small>MEAN SCORE</small>
                              <strong>{formatPercent(lect.overallMeanScore)}</strong>
                            </div>
                            <div>
                              <small>GRADED SCRIPTS</small>
                              <strong>{lect.totalGradedAttempts}</strong>
                            </div>
                            <div>
                              <small>PENDING MARKING</small>
                              <strong>{lect.totalPendingMarking}</strong>
                            </div>
                          </div>
                        </div>

                        <div className="cod-lecturer-perf-footer">
                          <button
                            type="button"
                            className="small-button-ghost"
                            onClick={() =>
                              setExpandedLecturerId(isExpanded ? null : lect.lecturerId)
                            }
                          >
                            {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                            {isExpanded
                              ? 'Hide allocated units'
                              : `View ${lect.units.length} allocated unit(s)`}
                          </button>

                          <div className="cod-lecturer-quick-actions">
                            <button
                              type="button"
                              className="secondary-button"
                              onClick={() =>
                                openAdvisoryModal({
                                  lecturerId: lect.lecturerId,
                                  lecturerName: lect.fullName,
                                  actionType:
                                    lect.verdict === 'REASSIGNMENT_RECOMMENDED'
                                      ? 'REASSIGN_WARNING'
                                      : lect.verdict === 'RETAIN_AND_RECOGNIZE'
                                        ? 'COMMENDATION'
                                        : 'ACADEMIC_REVIEW',
                                  defaultTitle:
                                    lect.verdict === 'RETAIN_AND_RECOGNIZE'
                                      ? 'COD Commendation: Strong Examination Outcomes'
                                      : 'COD Academic Performance Review',
                                  defaultMessage: lect.summaryRecommendation,
                                })
                              }
                            >
                              <Send size={14} /> Send COD notice
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="cod-lecturer-units-drawer">
                            {lect.units.length > 0 ? (
                              lect.units.map((u) => {
                                const uBadge = tierBadge(u.statusTier);
                                return (
                                  <div className="cod-unit-perf-row" key={u.programmeUnitId}>
                                    <div className="cod-unit-perf-info">
                                      <div className="cod-unit-perf-head">
                                        <b>
                                          {u.unitCode} — {u.unitName}
                                        </b>
                                        <span className={uBadge.className}>{uBadge.label}</span>
                                      </div>
                                      <small>
                                        {u.programmeName} · Year {u.yearOfStudy} · {u.enrolledStudents}{' '}
                                        enrolled · {u.gradedAttempts} graded
                                      </small>
                                    </div>
                                    <div className="cod-unit-perf-kpis">
                                      <span>
                                        Pass: <b>{formatPercent(u.passRate)}</b>
                                      </span>
                                      <span>
                                        Mean: <b>{formatPercent(u.meanScore)}</b>
                                      </span>
                                      <button
                                        type="button"
                                        className="small-button"
                                        onClick={() => {
                                          setSelectedProgrammeId(u.programmeId);
                                          setSelectedUnitOfferingId(u.programmeUnitId);
                                          selectTab('examinations');
                                        }}
                                      >
                                        Chart &amp; analytics
                                      </button>
                                      <button
                                        type="button"
                                        className="small-button-ghost"
                                        onClick={() => jumpToReassign(u.programmeUnitId)}
                                      >
                                        Reassign
                                      </button>
                                    </div>
                                  </div>
                                );
                              })
                            ) : (
                              <p className="form-note">No units currently assigned to this lecturer.</p>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="empty-state">No approved lecturers found in your school.</div>
              )}
            </section>
          )}

          {/* =================================================================
              TAB 3: PRIORITY ACADEMIC & STAFFING INTERVENTIONS
             ================================================================= */}
          {activeTab === 'interventions' && (
            <>
              <section className="content-card">
                <div className="section-heading">
                  <div>
                    <span className="section-kicker">RECOMMENDED COD ACTIONS</span>
                    <h2>Priority academic &amp; staffing interventions</h2>
                    <p>
                      Automated recommendations based on unit pass rates, mean scores, exam delivery reliability, marking turnaround and proctoring integrity.
                    </p>
                  </div>
                  <span className="status-pill status-blue">
                    {perf.priorityActions.length} action(s)
                  </span>
                </div>

                {perf.priorityActions.length > 0 ? (
                  <div className="cod-action-queue">
                    {perf.priorityActions.map((item, idx) => (
                      <article
                        key={`${item.programmeUnitId}-${item.code}-${idx}`}
                        className={`cod-action-card cod-action-${item.priority.toLowerCase()}`}
                      >
                        <div className="cod-action-main">
                          <div className="cod-action-badges">
                            <span
                              className={`status-pill ${
                                item.priority === 'CRITICAL'
                                  ? 'status-red'
                                  : item.priority === 'HIGH'
                                    ? 'status-amber'
                                    : 'status-blue'
                              }`}
                            >
                              {item.priority}
                            </span>
                            <b>
                              {item.unitCode} — {item.unitName}
                            </b>
                            <small>
                              {item.programmeName} · Year {item.yearOfStudy} · Lecturer:{' '}
                              {item.lecturerName}
                            </small>
                          </div>
                          <h3>{item.title}</h3>
                          <p>{item.rationale}</p>
                          {item.gradedAttempts > 0 && (
                            <div className="cod-action-metrics">
                              <span>Pass rate: {formatPercent(item.passRate)}</span>
                              <span>Mean score: {formatPercent(item.meanScore)}</span>
                              <span>Graded scripts: {item.gradedAttempts}</span>
                            </div>
                          )}
                        </div>

                        <div className="cod-action-cta">
                          {item.actionKind === 'REASSIGN' && (
                            <button
                              type="button"
                              className="primary-button"
                              onClick={() =>
                                jumpToReassign(
                                  item.programmeUnitId,
                                  item.suggestedReplacementLecturer?.id ?? null,
                                )
                              }
                            >
                              <ArrowRightLeft size={15} />
                              {item.suggestedReplacementLecturer
                                ? `Reassign (Suggest: ${item.suggestedReplacementLecturer.fullName})`
                                : 'Reassign unit'}
                            </button>
                          )}

                          {item.code === 'ASSIGN_LECTURER' && (
                            <button
                              type="button"
                              className="primary-button"
                              onClick={() => jumpToReassign(item.programmeUnitId)}
                            >
                              <UserCheck size={15} /> Assign lecturer
                            </button>
                          )}

                          {item.lecturerId && (
                            <button
                              type="button"
                              className="secondary-button"
                              onClick={() =>
                                openAdvisoryModal({
                                  lecturerId: item.lecturerId!,
                                  lecturerName: item.lecturerName,
                                  programmeUnitId: item.programmeUnitId,
                                  unitLabel: `${item.unitCode} (${item.programmeName})`,
                                  actionType:
                                    item.advisoryType ??
                                    (item.code === 'RETAIN_AND_RECOGNIZE'
                                      ? 'COMMENDATION'
                                      : item.code === 'TIGHTEN_INVIGILATION'
                                        ? 'INTEGRITY_REVIEW'
                                        : item.code === 'EXPEDITE_MARKING'
                                          ? 'MARKING_REMINDER'
                                          : item.actionKind === 'REASSIGN'
                                            ? 'REASSIGN_WARNING'
                                            : 'ACADEMIC_REVIEW'),
                                  defaultTitle: `${item.unitCode}: ${item.title}`,
                                  defaultMessage: `${item.rationale} Please submit a brief action plan to the COD office.`,
                                })
                              }
                            >
                              <Send size={14} />
                              {item.code === 'RETAIN_AND_RECOGNIZE' ||
                              item.advisoryType === 'COMMENDATION'
                                ? 'Send commendation'
                                : 'Notify lecturer'}
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="empty-state">
                    No urgent interventions flagged. All assessed units currently meet department thresholds.
                  </div>
                )}
              </section>

              <section className="content-card">
                <div className="section-heading">
                  <div>
                    <span className="section-kicker">UNIT-BY-UNIT MATRIX</span>
                    <h2>Course pass rates &amp; grade distribution</h2>
                    <p>
                      Inspect every programme unit offering in {data?.school.name ?? 'your school'} and act directly on flagged courses.
                    </p>
                  </div>
                  <div className="cod-matrix-controls">
                    <input
                      type="search"
                      placeholder="Filter unit, programme or lecturer…"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                    <select
                      aria-label="Filter units by performance tier"
                      value={unitFilter}
                      onChange={(e) => setUnitFilter(e.target.value as typeof unitFilter)}
                    >
                      <option value="ALL">All units ({perf.units.length})</option>
                      <option value="CRITICAL">Needs reassignment / unassigned</option>
                      <option value="REVIEW">Needs review</option>
                      <option value="EXCELLING">On track &amp; excelling</option>
                      <option value="AWAITING">Awaiting exams</option>
                    </select>
                  </div>
                </div>

                {filteredPerfUnits.length > 0 ? (
                  <div className="cod-unit-matrix">
                    {filteredPerfUnits.map((u: CODUnitPerformance) => {
                      const uBadge = tierBadge(u.statusTier);
                      return (
                        <div className="cod-unit-matrix-row" key={u.programmeUnitId}>
                          <div className="cod-unit-perf-info">
                            <div className="cod-unit-perf-head">
                              <b>
                                {u.unitCode} — {u.unitName}
                              </b>
                              <span className={uBadge.className}>{uBadge.label}</span>
                            </div>
                            <small>
                              {u.programmeName} · Year {u.yearOfStudy} · Lecturer:{' '}
                              {u.lecturer ? u.lecturer.fullName : 'Unassigned'} · Enrolled:{' '}
                              {u.enrolledStudents} · Graded: {u.gradedAttempts}
                            </small>
                            {u.gradedAttempts > 0 && (
                              <div className="cod-grade-bars" aria-label="Grade distribution">
                                <span title="70% and above">A: {u.gradeDistribution.distinction}</span>
                                <span title="60% - 69%">B: {u.gradeDistribution.credit}</span>
                                <span title="50% - 59%">C: {u.gradeDistribution.pass}</span>
                                <span title="40% - 49%">D: {u.gradeDistribution.barePass}</span>
                                <span className="cod-grade-fail" title="Below 40%">
                                  Fail: {u.gradeDistribution.fail}
                                </span>
                              </div>
                            )}
                          </div>

                          <div className="cod-unit-perf-kpis">
                            <span>
                              Pass: <b>{formatPercent(u.passRate)}</b>
                            </span>
                            <span>
                              Mean: <b>{formatPercent(u.meanScore)}</b>
                            </span>
                            {u.highSeverityAlertsPerAttempt > 0 && (
                              <span className="status-pill status-amber">
                                <ShieldAlert size={12} /> {u.highSeverityAlertsPerAttempt.toFixed(2)}{' '}
                                alert(s)/attempt
                              </span>
                            )}
                            <button
                              type="button"
                              className="secondary-button"
                              onClick={() => jumpToReassign(u.programmeUnitId)}
                            >
                              {u.lecturer ? 'Reassign' : 'Assign'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="empty-state">No programme units match the selected filter.</div>
                )}
              </section>
            </>
          )}
        </>
      )}
    </AppShell>
  );
}

function SchoolIcon() {
  return <GraduationCap size={14} />;
}
