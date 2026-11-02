import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, Plus, Users } from 'lucide-react';
import AppShell from '../../components/shared/AppShell';
import { examService, type Catalog, type UnitItem } from '../../services/exams';
import { Field } from '../student/Register';

export default function AdminDashboard() {
  const [catalog, setCatalog] = useState<Catalog>({ schools: [] }); const [units, setUnits] = useState<UnitItem[]>([]); const [pending, setPending] = useState<any[]>([]);
  const [schoolName, setSchoolName] = useState(''); const [programmeName, setProgrammeName] = useState(''); const [unitCode, setUnitCode] = useState(''); const [unitName, setUnitName] = useState('');
  const [schoolId, setSchoolId] = useState(''); const [programmeId, setProgrammeId] = useState(''); const [unitId, setUnitId] = useState(''); const [year, setYear] = useState('1');
  const [error, setError] = useState(''); const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false);
  const programmes = useMemo(() => catalog.schools.flatMap((school) => school.programmes.map((programme) => ({ ...programme, schoolName: school.name, schoolId: school.id }))), [catalog]);
  async function refresh() {
    const [catalogData, unitData, pendingData] = await Promise.all([examService.catalog(), examService.units(), examService.pendingLecturers()]);
    setCatalog(catalogData); setUnits(unitData); setPending(pendingData);
    setSchoolId((current) => current || catalogData.schools[0]?.id || '');
    setProgrammeId((current) => current || catalogData.schools[0]?.programmes[0]?.id || '');
    setUnitId((current) => current || unitData[0]?.id || '');
  }
  useEffect(() => { refresh().catch((e: Error) => setError(e.message)); }, []);
  async function action(work: () => Promise<unknown>, success: string) { setBusy(true); setError(''); setMessage(''); try { await work(); setMessage(success); await refresh(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }
  async function addSchool(event: FormEvent) { event.preventDefault(); await action(() => examService.createSchool(schoolName), 'School created.'); setSchoolName(''); }
  async function addProgramme(event: FormEvent) { event.preventDefault(); await action(() => examService.createProgramme(schoolId, programmeName), 'Programme created.'); setProgrammeName(''); }
  async function addUnit(event: FormEvent) { event.preventDefault(); await action(() => examService.createUnit(unitCode, unitName), 'Unit created.'); setUnitCode(''); setUnitName(''); }
  async function assignUnit(event: FormEvent) { event.preventDefault(); await action(() => examService.assignUnit(programmeId, unitId, Number(year)), 'Unit assigned to programme and year.'); }
  return <AppShell title="Institution administration" subtitle="Configure the academic catalogue and approve lecturer access.">
    {error && <p className="form-error">{error}</p>}{message && <p className="form-success">{message}</p>}
    <section className="content-card"><div className="section-heading"><div><h2>Lecturer account requests</h2><p>Only approve staff whose identity and staff number have been verified.</p></div><span className="status-pill status-blue">{pending.length} pending</span></div>
      {pending.length ? <div className="record-list">{pending.map((item) => <div className="record-row" key={item.id}><div><strong>{item.fullName}</strong><span>{item.lecturer?.staffNumber} · {item.email}</span><small>Registered {new Date(item.createdAt).toLocaleString()}</small></div><button className="small-button" disabled={busy} onClick={() => void action(() => examService.approveLecturer(item.id), 'Lecturer account approved.')}><Check size={15} />Approve</button></div>)}</div> : <div className="empty-state"><Users size={22} />No lecturer approvals are pending.</div>}
    </section>
    <div className="admin-grid">
      <form className="content-card form-stack" onSubmit={addSchool}><div className="form-section-title"><h2>Create school</h2><p>Add a faculty or school within this institution.</p></div><Field label="School name"><input required value={schoolName} onChange={(e) => setSchoolName(e.target.value)} /></Field><button className="primary-button" disabled={busy}><Plus size={16} />Add school</button></form>
      <form className="content-card form-stack" onSubmit={addProgramme}><div className="form-section-title"><h2>Create programme</h2><p>Add a course under an existing school.</p></div><Field label="School"><select value={schoolId} required onChange={(e) => setSchoolId(e.target.value)}><option value="">Select school</option>{catalog.schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field><Field label="Programme name"><input required value={programmeName} onChange={(e) => setProgrammeName(e.target.value)} /></Field><button className="primary-button" disabled={busy}>Add programme</button></form>
      <form className="content-card form-stack" onSubmit={addUnit}><div className="form-section-title"><h2>Create unit</h2><p>Register a unit code and title.</p></div><Field label="Unit code"><input required value={unitCode} onChange={(e) => setUnitCode(e.target.value)} /></Field><Field label="Unit name"><input required value={unitName} onChange={(e) => setUnitName(e.target.value)} /></Field><button className="primary-button" disabled={busy}>Add unit</button></form>
      <form className="content-card form-stack" onSubmit={assignUnit}><div className="form-section-title"><h2>Assign unit to programme</h2><p>Map a unit to the programme and year students belong to.</p></div><Field label="Programme"><select required value={programmeId} onChange={(e) => setProgrammeId(e.target.value)}><option value="">Select programme</option>{programmes.map((p) => <option key={p.id} value={p.id}>{p.schoolName} — {p.name}</option>)}</select></Field><Field label="Unit"><select required value={unitId} onChange={(e) => setUnitId(e.target.value)}><option value="">Select unit</option>{units.map((u) => <option key={u.id} value={u.id}>{u.code} — {u.name}</option>)}</select></Field><Field label="Year of study"><select value={year} onChange={(e) => setYear(e.target.value)}>{[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>Year {n}</option>)}</select></Field><button className="primary-button" disabled={busy}>Assign unit</button></form>
    </div>
    <section className="content-card"><h2>Academic catalogue</h2>{catalog.schools.map((school) => <div className="catalog-school" key={school.id}><strong>{school.name}</strong>{school.programmes.map((programme) => <div className="catalog-programme" key={programme.id}>{programme.name}</div>)}</div>)}</section>
  </AppShell>;
}
