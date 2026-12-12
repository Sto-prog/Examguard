import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { BookOpen, CalendarDays, GraduationCap, Plus, School, Trash2 } from 'lucide-react';
import AppShell from '../../components/shared/AppShell';
import { examService, type AcademicProgrammeUnit, type AcademicSemester, type AcademicYearItem, type Catalog, type UnitItem } from '../../services/exams';
import { Field } from '../student/Register';

export default function AdminAcademics() {
  const [catalog, setCatalog] = useState<Catalog>({ schools: [] });
  const [units, setUnits] = useState<UnitItem[]>([]);
  const [programmeUnits, setProgrammeUnits] = useState<AcademicProgrammeUnit[]>([]);
  const [semesters, setSemesters] = useState<AcademicSemester[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYearItem[]>([]);
  const [schoolName, setSchoolName] = useState(''); const [programmeName, setProgrammeName] = useState('');
  const [unitCode, setUnitCode] = useState(''); const [unitName, setUnitName] = useState('');
  const [schoolId, setSchoolId] = useState(''); const [programmeId, setProgrammeId] = useState(''); const [unitId, setUnitId] = useState('');
  const [year, setYear] = useState('1'); const [semesterId, setSemesterId] = useState('');
  const [academicYearName, setAcademicYearName] = useState(''); const [academicYearStart, setAcademicYearStart] = useState(''); const [academicYearEnd, setAcademicYearEnd] = useState(''); const [academicYearCurrent, setAcademicYearCurrent] = useState(true);
  const [semesterYearId, setSemesterYearId] = useState(''); const [semesterName, setSemesterName] = useState(''); const [semesterStart, setSemesterStart] = useState(''); const [semesterEnd, setSemesterEnd] = useState('');
  const [error, setError] = useState(''); const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false);
  const programmes = useMemo(() => catalog.schools.flatMap((school) => school.programmes.map((programme) => ({ ...programme, schoolName: school.name }))), [catalog]);

  async function refresh() {
    const [catalogData, unitData, semesterData, yearData, offeringData] = await Promise.all([examService.catalog(), examService.units(), examService.semesters(), examService.academicYears(), examService.programmeUnits()]);
    setCatalog(catalogData); setUnits(unitData); setSemesters(semesterData); setAcademicYears(yearData); setProgrammeUnits(offeringData);
    setSchoolId((current) => current || catalogData.schools[0]?.id || '');
    setProgrammeId((current) => current || catalogData.schools[0]?.programmes[0]?.id || '');
    setUnitId((current) => current || unitData[0]?.id || '');
    setSemesterId((current) => current || semesterData[0]?.id || '');
    setSemesterYearId((current) => current || semesterData[0]?.academicYear.id || '');
  }
  useEffect(() => { void refresh().catch((e: Error) => setError(e.message)); }, []);
  async function action(work: () => Promise<unknown>, success: string) {
    setBusy(true); setError(''); setMessage('');
    try { await work(); setMessage(success); await refresh(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  async function addSchool(event: FormEvent) { event.preventDefault(); await action(() => examService.createSchool(schoolName), 'School created.'); setSchoolName(''); }
  async function addProgramme(event: FormEvent) { event.preventDefault(); await action(() => examService.createProgramme(schoolId, programmeName), 'Programme created.'); setProgrammeName(''); }
  async function addUnit(event: FormEvent) { event.preventDefault(); await action(() => examService.createUnit(unitCode, unitName), 'Academic unit created.'); setUnitCode(''); setUnitName(''); }
  async function assignUnit(event: FormEvent) { event.preventDefault(); await action(() => examService.assignUnit(programmeId, unitId, Number(year), semesterId || undefined), 'Unit mapped to the selected programme, year and semester.'); }
  async function addAcademicYear(event: FormEvent) {
    event.preventDefault();
    await action(() => examService.createAcademicYear({ name: academicYearName, startsAt: new Date(academicYearStart).toISOString(), endsAt: new Date(academicYearEnd).toISOString(), isCurrent: academicYearCurrent }), 'Academic year created.');
    setAcademicYearName(''); setAcademicYearStart(''); setAcademicYearEnd('');
  }
  async function addSemester(event: FormEvent) {
    event.preventDefault();
    await action(() => examService.createSemester({ academicYearId: semesterYearId, name: semesterName, startsAt: new Date(semesterStart).toISOString(), endsAt: new Date(semesterEnd).toISOString() }), 'Semester created.');
    setSemesterName(''); setSemesterStart(''); setSemesterEnd('');
  }
  async function remove(kind: 'school' | 'programme' | 'unit' | 'mapping', id: string, label: string) {
    const detail = kind === 'mapping' ? 'Student enrollments, examinations or question-bank questions can prevent removing a mapping.' : 'ExamGuard will block deletion while dependent academic records exist.';
    if (!window.confirm(`Delete ${label}? ${detail}`)) return;
    const work = kind === 'school' ? () => examService.deleteSchool(id) : kind === 'programme' ? () => examService.deleteProgramme(id) : kind === 'unit' ? () => examService.deleteUnit(id) : () => examService.deleteProgrammeUnit(id);
    await action(work, `${label} deleted.`);
  }

  return <AppShell title="Academic catalogue" subtitle="Manage schools, programmes, units and the institution's academic calendar.">
    {error && <p className="form-error" role="alert">{error}</p>}{message && <p className="form-success" role="status">{message}</p>}
    <section className="admin-academic-intro"><div><h2>Build the institution catalogue</h2><p>Schools contain programmes. Programmes are mapped to units, years of study and semesters. CODs then allocate approved lecturers to those offerings.</p></div><div className="admin-academic-stats"><span><School />{catalog.schools.length} schools</span><span><GraduationCap />{programmes.length} programmes</span><span><BookOpen />{units.length} units</span><span><CalendarDays />{semesters.length} semesters</span></div></section>

    <div className="admin-grid">
      <form className="content-card form-stack admin-form-card" onSubmit={addSchool}><div className="form-section-title"><h2>Create school</h2><p>Add a school or faculty.</p></div><Field label="School name"><input required value={schoolName} onChange={(e) => setSchoolName(e.target.value)} placeholder="e.g. School of Computing and Informatics" /></Field><button className="primary-button" disabled={busy}><Plus size={16} /> Add school</button></form>
      <form className="content-card form-stack admin-form-card" onSubmit={addProgramme}><div className="form-section-title"><h2>Create programme</h2><p>Add a degree or diploma programme under a school.</p></div><Field label="School"><select value={schoolId} required onChange={(e) => setSchoolId(e.target.value)}><option value="">Select school</option>{catalog.schools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}</select></Field><Field label="Programme name"><input required value={programmeName} onChange={(e) => setProgrammeName(e.target.value)} placeholder="e.g. BSc Computer Science" /></Field><button className="primary-button" disabled={busy}>Add programme</button></form>
      <form className="content-card form-stack admin-form-card" onSubmit={addUnit}><div className="form-section-title"><h2>Create academic unit</h2><p>Register the official unit code and title.</p></div><Field label="Unit code"><input required value={unitCode} onChange={(e) => setUnitCode(e.target.value)} placeholder="e.g. CIT 3100" /></Field><Field label="Unit name"><input required value={unitName} onChange={(e) => setUnitName(e.target.value)} placeholder="Enter the official unit title" /></Field><button className="primary-button" disabled={busy}>Add unit</button></form>
      <form className="content-card form-stack admin-form-card" onSubmit={assignUnit}><div className="form-section-title"><h2>Map unit to programme</h2><p>Choose a specific year and semester for the offering.</p></div><Field label="Programme"><select required value={programmeId} onChange={(e) => setProgrammeId(e.target.value)}><option value="">Select programme</option>{programmes.map((programme) => <option key={programme.id} value={programme.id}>{programme.schoolName} — {programme.name}</option>)}</select></Field><Field label="Unit"><select required value={unitId} onChange={(e) => setUnitId(e.target.value)}><option value="">Select unit</option>{units.map((unit) => <option key={unit.id} value={unit.id}>{unit.code} — {unit.name}</option>)}</select></Field><Field label="Year of study"><select value={year} onChange={(e) => setYear(e.target.value)}>{[1, 2, 3, 4, 5, 6, 7, 8].map((number) => <option key={number} value={number}>Year {number}</option>)}</select></Field><Field label="Academic semester"><select value={semesterId} onChange={(e) => setSemesterId(e.target.value)}><option value="">No semester specified</option>{semesters.map((semester) => <option key={semester.id} value={semester.id}>{semester.academicYear.name} · {semester.name}</option>)}</select></Field><button className="primary-button" disabled={busy}>Map unit</button></form>
    </div>

    <section className="content-card calendar-admin-section"><div className="section-heading"><div><h2>Academic years and semesters</h2><p>Create the academic calendar first, then link semesters to programme-unit offerings.</p></div></div>
      <div className="admin-grid calendar-admin-grid">
        <form className="form-stack" onSubmit={addAcademicYear}><h3>Create academic year</h3><Field label="Academic year name"><input required value={academicYearName} onChange={(e) => setAcademicYearName(e.target.value)} placeholder="e.g. 2026/2027"/></Field><div className="form-row"><Field label="Start date"><input type="date" required value={academicYearStart} onChange={(e) => setAcademicYearStart(e.target.value)}/></Field><Field label="End date"><input type="date" required value={academicYearEnd} onChange={(e) => setAcademicYearEnd(e.target.value)}/></Field></div><label className="answer-option"><input type="checkbox" checked={academicYearCurrent} onChange={(e) => setAcademicYearCurrent(e.target.checked)}/> Set as current academic year</label><button className="primary-button" disabled={busy}>Add academic year</button></form>
        <form className="form-stack" onSubmit={addSemester}><h3>Create semester</h3><Field label="Academic year"><select required value={semesterYearId} onChange={(e) => setSemesterYearId(e.target.value)}><option value="">Select academic year</option>{academicYears.map((yearItem) => <option key={yearItem.id} value={yearItem.id}>{yearItem.name}</option>)}</select></Field><Field label="Semester name"><input required value={semesterName} onChange={(e) => setSemesterName(e.target.value)} placeholder="e.g. Semester 1"/></Field><div className="form-row"><Field label="Start date"><input type="date" required value={semesterStart} onChange={(e) => setSemesterStart(e.target.value)}/></Field><Field label="End date"><input type="date" required value={semesterEnd} onChange={(e) => setSemesterEnd(e.target.value)}/></Field></div><button className="primary-button" disabled={busy || !academicYears.length}>Add semester</button></form>
      </div>
      <div className="academic-semester-list">{semesters.map((semester) => <div key={semester.id}><CalendarDays size={16}/><b>{semester.academicYear.name}</b><span>{semester.name}</span><small>{new Date(semester.startsAt).toLocaleDateString()} – {new Date(semester.endsAt).toLocaleDateString()}</small></div>)}{!semesters.length && <div className="empty-state">No semesters configured yet.</div>}</div>
    </section>

    <section className="content-card academic-catalog-card"><div className="section-heading"><div><h2>Schools and programmes</h2></div></div>
      {catalog.schools.length ? catalog.schools.map((school) => <div className="catalog-school" key={school.id}><div className="catalog-delete-row"><strong>{school.name}</strong><button type="button" className="danger-outline small-button" onClick={() => void remove('school', school.id, school.name)} disabled={busy}><Trash2 size={14}/> Delete school</button></div>{school.programmes.map((programme) => <div className="catalog-programme catalog-programme-manage" key={programme.id}><span>{programme.code ? `${programme.code} · ` : ''}{programme.name}</span><button type="button" className="icon-button danger-icon-button" aria-label={`Delete ${programme.name}`} onClick={() => void remove('programme', programme.id, programme.name)} disabled={busy}><Trash2 size={15}/></button></div>)}</div>) : <div className="empty-state">No schools have been created yet.</div>}
    </section>
    <section className="content-card academic-catalog-card"><div className="section-heading"><div><h2>Mapped programme units</h2><p>Remove unused mappings here before deleting an academic unit or programme. Mappings with enrolments, exams or question-bank questions are protected.</p></div></div>{programmeUnits.length ? <div className="programme-offering-list">{programmeUnits.map((offering) => <article className="programme-offering-row" key={offering.id}><div><b>{offering.unit.code} · {offering.unit.name}</b><span>{offering.programme.school.name} · {offering.programme.name} · Year {offering.yearOfStudy}</span><small>{offering.semester ? `${offering.semester.name} · ${offering.semester.academicYear.name} · ${new Date(offering.semester.startsAt).toLocaleDateString()} – ${new Date(offering.semester.endsAt).toLocaleDateString()}` : 'Semester not specified'}{offering.lecturerAssignment ? ` · Lecturer: ${offering.lecturerAssignment.lecturer.user.fullName}` : ''}</small></div><button type="button" className="small-button danger-outline" onClick={() => void remove('mapping', offering.id, `${offering.unit.code} mapped to ${offering.programme.name}`)} disabled={busy}><Trash2 size={14}/> Remove mapping</button></article>)}</div> : <div className="empty-state">No programme-unit mappings have been created yet.</div>}</section>

    <section className="content-card academic-catalog-card"><div className="section-heading"><div><h2>Academic units</h2></div></div>{units.length ? <div className="cod-unit-list">{units.map((unit) => <div className="academic-unit-manage" key={unit.id}><b>{unit.code}</b><span>{unit.name}</span><button type="button" className="icon-button danger-icon-button" aria-label={`Delete ${unit.code}`} onClick={() => void remove('unit', unit.id, `${unit.code} — ${unit.name}`)} disabled={busy}><Trash2 size={15}/></button></div>)}</div> : <div className="empty-state">No units have been created yet.</div>}</section>
  </AppShell>;
}
