import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authService } from '../../services/auth';
import { examService, type Catalog } from '../../services/exams';
import { useAuth } from '../../hooks/useAuth';

export default function StudentRegister() {
  const [catalog, setCatalog] = useState<Catalog>({ schools: [] });
  const [schoolId, setSchoolId] = useState('');
  const [programmeId, setProgrammeId] = useState('');
  const [form, setForm] = useState({ fullName: '', email: '', registrationNumber: '', yearOfStudy: '1', password: '', confirmPassword: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const { refresh } = useAuth();
  useEffect(() => { examService.catalog().then((data) => { setCatalog(data); if (data.schools[0]) { setSchoolId(data.schools[0].id); setProgrammeId(data.schools[0].programmes[0]?.id ?? ''); } }).catch((e: Error) => setError(e.message)); }, []);
  const programmes = useMemo(() => catalog.schools.find((school) => school.id === schoolId)?.programmes ?? [], [catalog, schoolId]);
  function update(key: keyof typeof form, value: string) { setForm((current) => ({ ...current, [key]: value })); }
  async function submit(event: FormEvent) {
    event.preventDefault(); setError('');
    if (form.password !== form.confirmPassword) { setError('Passwords do not match.'); return; }
    if (!schoolId || !programmeId) { setError('The academic catalogue is not configured. Contact the institution administrator.'); return; }
    setBusy(true);
    try {
      await authService.registerStudent({ email: form.email, fullName: form.fullName, registrationNumber: form.registrationNumber, schoolId, programmeId, yearOfStudy: Number(form.yearOfStudy), password: form.password });
      await refresh(); navigate('/student/dashboard');
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <AuthLayout title="Create your student account" subtitle="Register with your official institutional details.">
    <form className="form-stack" onSubmit={submit}>
      <Field label="Full names"><input required minLength={3} value={form.fullName} onChange={(e) => update('fullName', e.target.value)} autoComplete="name" /></Field>
      <Field label="Student email"><input required type="email" value={form.email} onChange={(e) => update('email', e.target.value)} autoComplete="email" /></Field>
      <Field label="Registration number"><input required value={form.registrationNumber} onChange={(e) => update('registrationNumber', e.target.value)} /></Field>
      <div className="form-row"><Field label="School"><select required value={schoolId} onChange={(e) => { setSchoolId(e.target.value); setProgrammeId(catalog.schools.find((s) => s.id === e.target.value)?.programmes[0]?.id ?? ''); }}><option value="">Select school</option>{catalog.schools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}</select></Field><Field label="Programme"><select required value={programmeId} onChange={(e) => setProgrammeId(e.target.value)}><option value="">Select programme</option>{programmes.map((programme) => <option key={programme.id} value={programme.id}>{programme.name}</option>)}</select></Field></div>
      <Field label="Year of study"><select value={form.yearOfStudy} onChange={(e) => update('yearOfStudy', e.target.value)}>{[1, 2, 3, 4, 5, 6, 7, 8].map((year) => <option key={year} value={year}>Year {year}</option>)}</select></Field>
      <Field label="Password"><input required type="password" minLength={10} maxLength={72} value={form.password} onChange={(e) => update('password', e.target.value)} autoComplete="new-password" /></Field>
      <Field label="Confirm password"><input required type="password" value={form.confirmPassword} onChange={(e) => update('confirmPassword', e.target.value)} autoComplete="new-password" /></Field>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="primary-button" disabled={busy}>{busy ? 'Creating account…' : 'Create student account'}</button>
    </form>
    <p className="auth-switch">Already registered? <Link to="/student/login">Sign in</Link></p>
  </AuthLayout>;
}

export function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return <main className="auth-shell"><Link to="/" className="brand auth-brand"><span className="brand-mark">EG</span>ExamGuard</Link><section className="auth-card"><div className="auth-heading"><span className="eyebrow">STUDENT & LECTURER PORTAL</span><h1>{title}</h1><p>{subtitle}</p></div>{children}</section></main>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}
