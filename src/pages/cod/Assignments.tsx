import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Layers,
  RefreshCw,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import AppShell from '../../components/shared/AppShell';
import { codService } from '../../services/cod';
import { formatPercent, tierBadge, useCodWorkspace } from './useCodWorkspace';

function highlightMatch(text: string, query: string): ReactNode {
  const q = query.trim();
  if (!q) return text;
  const lowerText = text.toLowerCase();
  const lowerQuery = q.toLowerCase();
  const idx = lowerText.indexOf(lowerQuery);
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="cod-combobox-highlight">{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  );
}

export default function CODAssignments() {
  const [unitDropdownOpen, setUnitDropdownOpen] = useState(false);
  const [unitSearchQuery, setUnitSearchQuery] = useState('');
  const [unitHighlightIndex, setUnitHighlightIndex] = useState(0);

  const [lecturerDropdownOpen, setLecturerDropdownOpen] = useState(false);
  const [lecturerSearchQuery, setLecturerSearchQuery] = useState('');
  const [lecturerHighlightIndex, setLecturerHighlightIndex] = useState(0);

  const unitComboboxRef = useRef<HTMLDivElement>(null);
  const unitSearchInputRef = useRef<HTMLInputElement>(null);
  const lecturerComboboxRef = useRef<HTMLDivElement>(null);
  const lecturerSearchInputRef = useRef<HTMLInputElement>(null);

  const [searchParams, setSearchParams] = useSearchParams();
  const { data, perf, loading, error, setError, refresh } = useCodWorkspace();

  const [selectedProgrammeId, setSelectedProgrammeId] = useState('ALL');
  const [programmeUnitId, setProgrammeUnitId] = useState('');
  const [lecturerId, setLecturerId] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');
  const [listProgrammeFilter, setListProgrammeFilter] = useState('ALL');

  const allUnits = useMemo(
    () =>
      data?.programmes.flatMap((programme) =>
        programme.programmeUnits.map((item) => ({
          ...item,
          programmeId: programme.id,
          programmeName: programme.name,
        })),
      ) ?? [],
    [data],
  );

  useEffect(() => {
    if (!data) return;
    const requestedUnitId = searchParams.get('unitId');
    const requestedLecturerId = searchParams.get('lecturerId');
    const firstUnit = allUnits[0];

    const resolvedUnitId = requestedUnitId || programmeUnitId || firstUnit?.id || '';
    setProgrammeUnitId(resolvedUnitId);

    const resolvedUnit = allUnits.find((u) => u.id === resolvedUnitId);
    if (requestedUnitId && resolvedUnit) {
      setSelectedProgrammeId(resolvedUnit.programmeId);
    }

    setLecturerId((current) => {
      if (requestedLecturerId && data.lecturers.some((l) => l.id === requestedLecturerId)) {
        return requestedLecturerId;
      }
      if (resolvedUnit?.lecturerAssignment?.lecturer.id) {
        return resolvedUnit.lecturerAssignment.lecturer.id;
      }
      return data.lecturers.some((l) => l.id === current) ? current : data.lecturers[0]?.id ?? '';
    });
  }, [data, searchParams, allUnits]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      const target = event.target as Node;
      if (unitComboboxRef.current && !unitComboboxRef.current.contains(target)) {
        setUnitDropdownOpen(false);
      }
      if (lecturerComboboxRef.current && !lecturerComboboxRef.current.contains(target)) {
        setLecturerDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    if (unitDropdownOpen) {
      setUnitHighlightIndex(0);
      requestAnimationFrame(() => unitSearchInputRef.current?.focus());
    }
  }, [unitDropdownOpen]);

  useEffect(() => {
    if (lecturerDropdownOpen) {
      setLecturerHighlightIndex(0);
      requestAnimationFrame(() => lecturerSearchInputRef.current?.focus());
    }
  }, [lecturerDropdownOpen]);

  const programmeFilteredUnits = useMemo(() => {
    if (selectedProgrammeId === 'ALL') return allUnits;
    return allUnits.filter((item) => item.programmeId === selectedProgrammeId);
  }, [allUnits, selectedProgrammeId]);

  const liveFilteredUnits = useMemo(() => {
    const query = unitSearchQuery.trim().toLowerCase();
    if (!query) return programmeFilteredUnits;
    const tokens = query.split(/\s+/).filter(Boolean);
    return programmeFilteredUnits.filter((item) => {
      const haystack = [
        item.unit.code,
        item.unit.name,
        item.programmeName,
        `year ${item.yearOfStudy}`,
        item.semester?.name ?? '',
        item.lecturerAssignment?.lecturer.user.fullName ?? 'unassigned',
      ]
        .join(' ')
        .toLowerCase();
      return tokens.every((token) => haystack.includes(token));
    });
  }, [programmeFilteredUnits, unitSearchQuery]);

  const liveFilteredLecturers = useMemo(() => {
    const lecturers = data?.lecturers ?? [];
    const query = lecturerSearchQuery.trim().toLowerCase();
    if (!query) return lecturers;
    const tokens = query.split(/\s+/).filter(Boolean);
    return lecturers.filter((lec) => {
      const haystack = [
        lec.user.fullName,
        lec.staffNumber,
        lec.user.email ?? '',
        lec.user.phoneNumber ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return tokens.every((token) => haystack.includes(token));
    });
  }, [data?.lecturers, lecturerSearchQuery]);

  useEffect(() => {
    setUnitHighlightIndex(0);
  }, [unitSearchQuery, selectedProgrammeId]);

  useEffect(() => {
    setLecturerHighlightIndex(0);
  }, [lecturerSearchQuery]);

  const selectedUnit = allUnits.find((item) => item.id === programmeUnitId);
  const selectedLecturer = data?.lecturers.find((l) => l.id === lecturerId);
  const selectedLecturerPerf = useMemo(
    () => perf?.lecturers.find((l) => l.lecturerId === lecturerId) ?? null,
    [perf, lecturerId],
  );

  const selectedUnitPerf = useMemo(
    () => perf?.units.find((u) => u.programmeUnitId === programmeUnitId) ?? null,
    [perf, programmeUnitId],
  );

  const sameUnitAcrossProgrammes = useMemo(() => {
    if (!selectedUnit) return [];
    return allUnits.filter(
      (item) =>
        item.unit.id === selectedUnit.unit.id ||
        item.unit.code.trim().toLowerCase() === selectedUnit.unit.code.trim().toLowerCase(),
    );
  }, [allUnits, selectedUnit]);

  const filteredAssignedUnits = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    return allUnits
      .filter((item) => Boolean(item.lecturerAssignment))
      .filter((item) => listProgrammeFilter === 'ALL' || item.programmeId === listProgrammeFilter)
      .filter((item) => {
        if (!q) return true;
        return (
          item.unit.code.toLowerCase().includes(q) ||
          item.unit.name.toLowerCase().includes(q) ||
          item.programmeName.toLowerCase().includes(q) ||
          (item.lecturerAssignment?.lecturer.user.fullName.toLowerCase().includes(q) ?? false)
        );
      });
  }, [allUnits, filterQuery, listProgrammeFilter]);

  function handleProgrammeFilterChange(nextProgrammeId: string) {
    setSelectedProgrammeId(nextProgrammeId);
    const candidates =
      nextProgrammeId === 'ALL'
        ? allUnits
        : allUnits.filter((item) => item.programmeId === nextProgrammeId);

    if (!candidates.length) {
      setProgrammeUnitId('');
      return;
    }

    const matchingSameUnit = selectedUnit
      ? candidates.find(
          (item) =>
            item.unit.id === selectedUnit.unit.id ||
            item.unit.code.trim().toLowerCase() === selectedUnit.unit.code.trim().toLowerCase(),
        )
      : undefined;

    const nextOffering = matchingSameUnit ?? candidates[0];
    setProgrammeUnitId(nextOffering.id);
    if (nextOffering.lecturerAssignment?.lecturer.id) {
      setLecturerId(nextOffering.lecturerAssignment.lecturer.id);
    }
  }

  function handleOfferingChange(nextProgrammeUnitId: string) {
    setProgrammeUnitId(nextProgrammeUnitId);
    const nextOffering = allUnits.find((item) => item.id === nextProgrammeUnitId);
    if (nextOffering?.lecturerAssignment?.lecturer.id) {
      setLecturerId(nextOffering.lecturerAssignment.lecturer.id);
    }
    setUnitDropdownOpen(false);
    setUnitSearchQuery('');
  }

  function handleLecturerSelect(nextLecturerId: string) {
    setLecturerId(nextLecturerId);
    setLecturerDropdownOpen(false);
    setLecturerSearchQuery('');
  }

  function handleUnitSearchKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setUnitHighlightIndex((prev) =>
        liveFilteredUnits.length ? (prev + 1) % liveFilteredUnits.length : 0,
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setUnitHighlightIndex((prev) =>
        liveFilteredUnits.length
          ? (prev - 1 + liveFilteredUnits.length) % liveFilteredUnits.length
          : 0,
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = liveFilteredUnits[unitHighlightIndex];
      if (target) {
        handleOfferingChange(target.id);
      }
    } else if (e.key === 'Escape') {
      setUnitDropdownOpen(false);
    }
  }

  function handleLecturerSearchKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setLecturerHighlightIndex((prev) =>
        liveFilteredLecturers.length ? (prev + 1) % liveFilteredLecturers.length : 0,
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setLecturerHighlightIndex((prev) =>
        liveFilteredLecturers.length
          ? (prev - 1 + liveFilteredLecturers.length) % liveFilteredLecturers.length
          : 0,
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = liveFilteredLecturers[lecturerHighlightIndex];
      if (target) {
        handleLecturerSelect(target.id);
      }
    } else if (e.key === 'Escape') {
      setLecturerDropdownOpen(false);
    }
  }

  async function assign(event: FormEvent) {
    event.preventDefault();
    if (!programmeUnitId || !lecturerId) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await codService.assignLecturer(programmeUnitId, lecturerId);
      const targetLabel = selectedUnit
        ? `${selectedUnit.unit.code} (${selectedUnit.programmeName})`
        : 'the selected programme unit';
      setMessage(
        `Teaching allocation saved for ${targetLabel}. Both the incoming and any previous lecturer have been notified in ExamGuard.`,
      );
      if (searchParams.has('unitId') || searchParams.has('lecturerId')) {
        setSearchParams({});
      }
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function selectUnitForReassign(unitId: string) {
    const target = allUnits.find((u) => u.id === unitId);
    if (target) {
      setSelectedProgrammeId(target.programmeId);
      if (target.lecturerAssignment?.lecturer.id) {
        setLecturerId(target.lecturerAssignment.lecturer.id);
      }
    }
    setProgrammeUnitId(unitId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <AppShell
      title="Unit allocations"
      subtitle={data ? `${data.school.name} · Assign or reassign lecturers to programme units` : 'Teaching allocations.'}
    >
      <div className="cod-hero">
        <div>
          <span className="section-kicker">TEACHING ALLOCATIONS</span>
          <h2>Assign &amp; reassign programme units</h2>
          <p>
            Allocate qualified lecturers per programme unit offering. The same unit code can be assigned to different lecturers across separate programmes or courses.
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
              {data.unassignedApprovedLecturerCount === 1 ? '' : 's'} need a school affiliation
            </b>
            <p>
              Ask an administrator to set their school under Admin → Users → Approved → Lecturers before assigning them here.
            </p>
          </div>
        </div>
      )}

      {!data ? (
        <div className="empty-state">Loading programme units and lecturers…</div>
      ) : (
        <>
          <section className="content-card">
            <div className="section-heading">
              <div>
                <span className="section-kicker">ALLOCATION FORM</span>
                <h2>Assign or reassign lecturer</h2>
                <p>
                  Filter by programme/course, search or pick a programme unit offering, and choose the responsible lecturer.
                </p>
              </div>
              <span className="status-pill status-blue">
                {allUnits.filter((u) => Boolean(u.lecturerAssignment)).length} active allocation(s)
              </span>
            </div>

            <form className="cod-alloc-form" onSubmit={assign}>
              {/* Full-width Programme / Course Filter */}
              <div className="cod-alloc-field">
                <label htmlFor="cod-programme-select">PROGRAMME / COURSE</label>
                <select
                  id="cod-programme-select"
                  className="cod-alloc-select"
                  value={selectedProgrammeId}
                  onChange={(e) => handleProgrammeFilterChange(e.target.value)}
                >
                  <option value="ALL">
                    All programmes in {data.school.name} ({allUnits.length} offerings)
                  </option>
                  {data.programmes.map((prog) => (
                    <option key={prog.id} value={prog.id}>
                      {prog.name} ({prog.programmeUnits.length} unit offering(s))
                    </option>
                  ))}
                </select>
              </div>

              {/* Balanced Two-Column Selector Grid */}
              <div className="cod-alloc-two-col">
                {/* Left Column: Searchable Programme Unit Offering */}
                <div className="cod-alloc-field">
                  <span className="cod-alloc-label">PROGRAMME UNIT OFFERING</span>
                  <div className="cod-combobox" ref={unitComboboxRef}>
                    <button
                      type="button"
                      className={`cod-combobox-trigger${unitDropdownOpen ? ' is-open' : ''}`}
                      onClick={() => {
                        setLecturerDropdownOpen(false);
                        setUnitDropdownOpen((prev) => !prev);
                      }}
                      aria-expanded={unitDropdownOpen}
                      aria-haspopup="listbox"
                    >
                      <Search size={15} className="cod-combobox-leading-icon" />
                      <span className="cod-combobox-trigger-text">
                        {selectedUnit
                          ? `${selectedUnit.unit.code} — ${selectedUnit.unit.name} (${selectedUnit.programmeName})`
                          : 'Search or select unit offering…'}
                      </span>
                      <ChevronDown size={16} className="cod-combobox-chevron" />
                    </button>

                    {unitDropdownOpen && (
                      <div className="cod-combobox-popover" role="listbox" aria-label="Programme unit offerings">
                        <div className="cod-combobox-search-wrap">
                          <Search size={14} className="cod-combobox-input-icon" />
                          <input
                            ref={unitSearchInputRef}
                            type="text"
                            className="cod-combobox-input"
                            value={unitSearchQuery}
                            onChange={(e) => setUnitSearchQuery(e.target.value)}
                            onKeyDown={handleUnitSearchKeyDown}
                            placeholder="Search unit code, title, or course…"
                            aria-label="Search units"
                          />
                          {unitSearchQuery && (
                            <button
                              type="button"
                              className="cod-combobox-clear"
                              onClick={() => {
                                setUnitSearchQuery('');
                                unitSearchInputRef.current?.focus();
                              }}
                              title="Clear search"
                            >
                              <X size={14} />
                            </button>
                          )}
                        </div>

                        <div className="cod-combobox-meta">
                          <span>
                            {liveFilteredUnits.length === 1
                              ? '1 exact match'
                              : `${liveFilteredUnits.length} of ${programmeFilteredUnits.length} offering(s)`}
                          </span>
                          {selectedProgrammeId !== 'ALL' && (
                            <button
                              type="button"
                              className="cod-combobox-scope-link"
                              onClick={() => setSelectedProgrammeId('ALL')}
                            >
                              Show all programmes
                            </button>
                          )}
                        </div>

                        <div className="cod-combobox-list">
                          {liveFilteredUnits.length ? (
                            liveFilteredUnits.map((unit, index) => {
                              const isSelected = unit.id === programmeUnitId;
                              const isHighlighted = index === unitHighlightIndex;
                              const assignedName = unit.lecturerAssignment?.lecturer.user.fullName;
                              return (
                                <button
                                  key={unit.id}
                                  type="button"
                                  role="option"
                                  aria-selected={isSelected}
                                  className={`cod-combobox-option${isSelected ? ' is-selected' : ''}${isHighlighted ? ' is-highlighted' : ''}`}
                                  onMouseEnter={() => setUnitHighlightIndex(index)}
                                  onClick={() => handleOfferingChange(unit.id)}
                                >
                                  <div className="cod-combobox-option-main">
                                    <span className="cod-combobox-option-title">
                                      {highlightMatch(
                                        `${unit.unit.code} — ${unit.unit.name}`,
                                        unitSearchQuery,
                                      )}
                                    </span>
                                    <span className="cod-combobox-option-sub">
                                      {highlightMatch(unit.programmeName, unitSearchQuery)} · Year{' '}
                                      {unit.yearOfStudy}
                                      {unit.semester ? ` (${unit.semester.name})` : ''}
                                      {' · '}
                                      {assignedName ? `Assigned: ${assignedName}` : 'Unassigned'}
                                    </span>
                                  </div>
                                  {isSelected && <Check size={15} className="cod-combobox-check" />}
                                </button>
                              );
                            })
                          ) : (
                            <div className="cod-combobox-empty">
                              No unit offerings match &ldquo;{unitSearchQuery}&rdquo;.
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Column: Searchable Lecturer */}
                <div className="cod-alloc-field">
                  <span className="cod-alloc-label">LECTURER ({data.school.name})</span>
                  <div className="cod-combobox" ref={lecturerComboboxRef}>
                    <button
                      type="button"
                      className={`cod-combobox-trigger${lecturerDropdownOpen ? ' is-open' : ''}`}
                      onClick={() => {
                        setUnitDropdownOpen(false);
                        setLecturerDropdownOpen((prev) => !prev);
                      }}
                      aria-expanded={lecturerDropdownOpen}
                      aria-haspopup="listbox"
                    >
                      <Search size={15} className="cod-combobox-leading-icon" />
                      <span className="cod-combobox-trigger-text">
                        {selectedLecturer
                          ? `${selectedLecturer.user.fullName} · ${selectedLecturer.staffNumber}${
                              selectedLecturerPerf && selectedLecturerPerf.overallPassRate !== null
                                ? ` · Pass rate: ${selectedLecturerPerf.overallPassRate}%`
                                : ''
                            }`
                          : 'Search or select lecturer…'}
                      </span>
                      <ChevronDown size={16} className="cod-combobox-chevron" />
                    </button>

                    {lecturerDropdownOpen && (
                      <div className="cod-combobox-popover" role="listbox" aria-label="School lecturers">
                        <div className="cod-combobox-search-wrap">
                          <Search size={14} className="cod-combobox-input-icon" />
                          <input
                            ref={lecturerSearchInputRef}
                            type="text"
                            className="cod-combobox-input"
                            value={lecturerSearchQuery}
                            onChange={(e) => setLecturerSearchQuery(e.target.value)}
                            onKeyDown={handleLecturerSearchKeyDown}
                            placeholder="Search lecturer name or staff ID…"
                            aria-label="Search lecturers"
                          />
                          {lecturerSearchQuery && (
                            <button
                              type="button"
                              className="cod-combobox-clear"
                              onClick={() => {
                                setLecturerSearchQuery('');
                                lecturerSearchInputRef.current?.focus();
                              }}
                              title="Clear search"
                            >
                              <X size={14} />
                            </button>
                          )}
                        </div>

                        <div className="cod-combobox-meta">
                          <span>
                            {liveFilteredLecturers.length === 1
                              ? '1 exact match'
                              : `${liveFilteredLecturers.length} of ${data.lecturers.length} lecturer(s)`}
                          </span>
                        </div>

                        <div className="cod-combobox-list">
                          {liveFilteredLecturers.length ? (
                            liveFilteredLecturers.map((lecturer, index) => {
                              const isSelected = lecturer.id === lecturerId;
                              const isHighlighted = index === lecturerHighlightIndex;
                              const lectStats = perf?.lecturers.find(
                                (l) => l.lecturerId === lecturer.id,
                              );
                              return (
                                <button
                                  key={lecturer.id}
                                  type="button"
                                  role="option"
                                  aria-selected={isSelected}
                                  className={`cod-combobox-option${isSelected ? ' is-selected' : ''}${isHighlighted ? ' is-highlighted' : ''}`}
                                  onMouseEnter={() => setLecturerHighlightIndex(index)}
                                  onClick={() => handleLecturerSelect(lecturer.id)}
                                >
                                  <div className="cod-combobox-option-main">
                                    <span className="cod-combobox-option-title">
                                      {highlightMatch(lecturer.user.fullName, lecturerSearchQuery)}
                                    </span>
                                    <span className="cod-combobox-option-sub">
                                      {highlightMatch(lecturer.staffNumber, lecturerSearchQuery)}
                                      {lectStats && lectStats.overallPassRate !== null
                                        ? ` · Pass rate: ${lectStats.overallPassRate}% (${lectStats.assignedUnitsCount} unit(s))`
                                        : lectStats
                                          ? ` · ${lectStats.assignedUnitsCount} unit(s)`
                                          : ''}
                                    </span>
                                  </div>
                                  {isSelected && <Check size={15} className="cod-combobox-check" />}
                                </button>
                              );
                            })
                          ) : (
                            <div className="cod-combobox-empty">
                              No lecturers match &ldquo;{lecturerSearchQuery}&rdquo;.
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {selectedUnit && (
                <div className="cod-selected-unit">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                    <b>
                      <BookOpen size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: '6px' }} />
                      {selectedUnit.unit.code} — {selectedUnit.unit.name}
                    </b>
                    {selectedUnitPerf && (
                      <span className={tierBadge(selectedUnitPerf.statusTier).className}>
                        {tierBadge(selectedUnitPerf.statusTier).label}
                      </span>
                    )}
                  </div>
                  <span>
                    {selectedUnit.programmeName} · Year {selectedUnit.yearOfStudy}
                  </span>
                  {selectedUnit.semester && (
                    <small>
                      {selectedUnit.semester.name} · Academic year{' '}
                      {selectedUnit.semester.academicYear?.name ?? 'Not labelled'} ·{' '}
                      {new Date(selectedUnit.semester.startsAt).toLocaleDateString()} –{' '}
                      {new Date(selectedUnit.semester.endsAt).toLocaleDateString()}
                    </small>
                  )}
                  <small>
                    {selectedUnit.lecturerAssignment
                      ? `Currently assigned to ${selectedUnit.lecturerAssignment.lecturer.user.fullName} for ${selectedUnit.programmeName}`
                      : `Currently unassigned for ${selectedUnit.programmeName}`}
                  </small>
                  {selectedUnitPerf && selectedUnitPerf.recommendedActions.length > 0 && (
                    <small>
                      Performance insight: {selectedUnitPerf.recommendedActions[0].title} —{' '}
                      {selectedUnitPerf.recommendedActions[0].rationale}
                    </small>
                  )}

                  {sameUnitAcrossProgrammes.length > 1 && (
                    <div className="cod-cross-programme-strip">
                      <small style={{ fontWeight: 700, letterSpacing: '0.03em' }}>
                        <Layers size={12} style={{ display: 'inline', verticalAlign: '-2px', marginRight: '5px' }} />
                        {selectedUnit.unit.code} allocations across programmes ({sameUnitAcrossProgrammes.length}):
                      </small>
                      {sameUnitAcrossProgrammes.map((offering) => {
                        const isCurrent = offering.id === selectedUnit.id;
                        return (
                          <div
                            key={offering.id}
                            className={`cod-cross-programme-item${isCurrent ? ' is-current' : ''}`}
                          >
                            <span className="cod-cross-programme-name">
                              {offering.programmeName} · Year {offering.yearOfStudy}
                              {offering.semester ? ` (${offering.semester.name})` : ''}
                            </span>
                            <div className="cod-cross-programme-right">
                              <b>
                                {offering.lecturerAssignment?.lecturer.user.fullName ?? 'Unassigned'}
                              </b>
                              {!isCurrent && (
                                <button
                                  type="button"
                                  className="small-button-ghost"
                                  onClick={() => handleOfferingChange(offering.id)}
                                >
                                  Switch
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <button className="primary-button" disabled={busy || !programmeUnitId || !lecturerId}>
                <UserCheck size={16} />{' '}
                {busy
                  ? 'Saving assignment…'
                  : selectedUnit
                    ? `Save lecturer assignment (${selectedUnit.programmeName})`
                    : 'Save lecturer assignment'}
              </button>
            </form>

            {!allUnits.length && (
              <div className="empty-state">
                No programme units have been mapped yet. Ask the administrator to create the academic unit mappings first.
              </div>
            )}
          </section>

          <section className="content-card">
            <div className="section-heading">
              <div>
                <span className="section-kicker">ACTIVE ALLOCATIONS</span>
                <h2>Current lecturer allocations</h2>
                <p>Review assigned units per programme across your school or click Reassign to update ownership.</p>
              </div>
              <div className="cod-matrix-controls">
                <select
                  aria-label="Filter active allocations by programme"
                  value={listProgrammeFilter}
                  onChange={(e) => setListProgrammeFilter(e.target.value)}
                >
                  <option value="ALL">All programmes</option>
                  {data.programmes.map((prog) => (
                    <option key={prog.id} value={prog.id}>
                      {prog.name}
                    </option>
                  ))}
                </select>
                <input
                  type="search"
                  placeholder="Search unit or lecturer…"
                  value={filterQuery}
                  onChange={(e) => setFilterQuery(e.target.value)}
                />
              </div>
            </div>

            {filteredAssignedUnits.length ? (
              <div className="cod-unit-list">
                {filteredAssignedUnits.map((item) => {
                  const uPerf = perf?.units.find((u) => u.programmeUnitId === item.id);
                  return (
                    <div key={item.id}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                        <b>{item.unit.code}</b>
                        <span className="status-pill status-green">
                          <CheckCircle2 size={11} /> Assigned
                        </span>
                      </div>
                      <span>
                        {item.unit.name} · {item.programmeName} · Year {item.yearOfStudy}
                      </span>
                      <small>
                        Lecturer: {item.lecturerAssignment?.lecturer.user.fullName}
                        {uPerf && uPerf.gradedAttempts > 0
                          ? ` · Pass rate: ${formatPercent(uPerf.passRate)}`
                          : ''}
                      </small>
                      <div style={{ marginTop: '6px' }}>
                        <button
                          type="button"
                          className="small-button-ghost"
                          onClick={() => selectUnitForReassign(item.id)}
                        >
                          <ArrowRightLeft size={13} /> Reassign unit
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="empty-state">No lecturer allocations match your filter yet.</div>
            )}
          </section>
        </>
      )}
    </AppShell>
  );
}
