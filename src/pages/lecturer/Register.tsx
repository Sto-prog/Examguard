import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authService } from '../../services/auth';
import { examService, type Catalog } from '../../services/exams';
import { AuthLayout, Field } from '../student/Register';
import PasswordInput from '../../components/shared/PasswordInput';

export default function LecturerRegister() {
  const [catalog, setCatalog] = useState<Catalog>({ schools: [] });
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [form, setForm] = useState({ fullName: '', email: '', phoneNumber: '', staffNumber: '', schoolId: '', password: '', confirmPassword: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const schools = useMemo(() => catalog.schools, [catalog]);

  useEffect(() => {
    let active = true;
    examService.catalog().then((data) => {
      if (!active) return;
      setCatalog(data);
      setForm((current) => ({ ...current, schoolId: current.schoolId || data.schools[0]?.id || '' }));
    }).catch((e: Error) => setError(e.message)).finally(() => { if (active) setCatalogLoading(false); });
    return () => { active = false; };
  }, []);

  function update(key: keyof typeof form, value: string) { setForm((current) => ({ ...current, [key]: value })); }

  async function submit(event: FormEvent) {
    event.preventDefault(); setError('');
    if (form.password !== form.confirmPassword) { setError('Passwords do not match.'); return; }
    if (!form.schoolId) { setError('Select the school where you teach.'); return; }
    setBusy(true);
    try {
      const result = await authService.registerLecturer({
        fullName: form.fullName.trim(), email: form.email.trim().toLowerCase(), phoneNumber: form.phoneNumber.trim(),
        staffNumber: form.staffNumber.trim().toUpperCase(), schoolId: form.schoolId, password: form.password,
      });
      navigate('/registration-pending', {
        replace: true,
        state: {
          email: result.user.email,
          fullName: result.user.fullName,
          role: 'LECTURER',
          emailVerificationRequired: result.emailVerificationRequired,
          verificationEmailSent: result.verificationEmailSent,
          emailDeliveryConfigured: result.emailDeliveryConfigured,
        },
      });
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  return <AuthLayout title="Lecturer registration" subtitle="Create an account using your official staff details and school affiliation.">
    <form className="form-stack" onSubmit={submit}>
      <Field label="Full names"><input required minLength={3} maxLength={120} placeholder="Your official names" value={form.fullName} onChange={(e) => update('fullName', e.target.value)} autoComplete="name" /></Field>
      <Field label="Staff email" hint="Use your official MUST staff email address."><input required type="email" placeholder="firstname.lastname@must.ac.ke" pattern=".+@must\.ac\.ke$" title="Use your official staff email ending in @must.ac.ke." value={form.email} onChange={(e) => update('email', e.target.value)} autoComplete="email" /></Field>
      <Field label="Phone number"><input required type="tel" minLength={7} maxLength={20} placeholder="e.g. +254712345678" value={form.phoneNumber} onChange={(e) => update('phoneNumber', e.target.value)} autoComplete="tel" /></Field>
      <Field label="Staff number"><input required placeholder="e.g. MUST/STAFF/00123" value={form.staffNumber} onChange={(e) => update('staffNumber', e.target.value)} /></Field>
      <Field label="School"><select required value={form.schoolId} disabled={catalogLoading || !schools.length} onChange={(e) => update('schoolId', e.target.value)}><option value="">{catalogLoading ? 'Loading schools…' : 'Select your school'}</option>{schools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}</select></Field>
      <Field label="Password"><PasswordInput required minLength={10} maxLength={72} placeholder="Create a strong password" value={form.password} onChange={(e) => update('password', e.target.value)} autoComplete="new-password" /></Field>
      <Field label="Confirm password"><PasswordInput required minLength={10} maxLength={72} placeholder="Enter the password again" value={form.confirmPassword} onChange={(e) => update('confirmPassword', e.target.value)} autoComplete="new-password" /></Field>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="primary-button auth-submit" disabled={busy || catalogLoading || !schools.length}>{busy ? 'Submitting…' : 'Request lecturer account'}</button>
    </form>
    <p className="auth-switch">Already approved? <Link to="/lecturer/login">Sign in</Link></p>
  </AuthLayout>;
}
