import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authService } from '../../services/auth';
import { examService, type Catalog } from '../../services/exams';
import { AuthLayout, Field } from '../student/Register';
import PasswordInput from '../../components/shared/PasswordInput';

export default function CODRegister() {
  const [catalog, setCatalog] = useState<Catalog>({ schools: [] });
  const [form, setForm] = useState({ fullName: '', email: '', phoneNumber: '', staffNumber: '', schoolId: '', password: '', confirmPassword: '' });
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  useEffect(() => {
    let active = true;
    examService.catalog().then((data) => { if (active) { setCatalog(data); setForm((current) => ({ ...current, schoolId: data.schools[0]?.id ?? '' })); } })
      .catch((e: Error) => setError(e.message)).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  function update(key: keyof typeof form, value: string) { setForm((current) => ({ ...current, [key]: value })); }
  async function submit(event: FormEvent) {
    event.preventDefault(); setError('');
    if (form.password !== form.confirmPassword) { setError('Passwords do not match.'); return; }
    if (!form.schoolId) { setError('Select the school you coordinate.'); return; }
    setBusy(true);
    try {
      const result = await authService.registerCOD({ fullName: form.fullName.trim(), email: form.email.trim().toLowerCase(), phoneNumber: form.phoneNumber.trim(), staffNumber: form.staffNumber.trim().toUpperCase(), schoolId: form.schoolId, password: form.password });
      navigate('/registration-pending', {
        replace: true,
        state: {
          email: result.user.email,
          fullName: result.user.fullName,
          role: 'COD',
          emailVerificationRequired: result.emailVerificationRequired,
          verificationEmailSent: result.verificationEmailSent,
          emailDeliveryConfigured: result.emailDeliveryConfigured,
        },
      });
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <AuthLayout title="COD registration" subtitle="Request a Coordinator of Department account for your school.">
    <form className="form-stack" onSubmit={submit}>
      <Field label="Full names"><input required minLength={3} maxLength={120} placeholder="Your official names" value={form.fullName} onChange={(e) => update('fullName', e.target.value)} autoComplete="name" /></Field>
      <Field label="Institutional email"><input required type="email" placeholder="firstname.lastname@must.ac.ke" pattern=".+@must\.ac\.ke$" title="Use your official staff email ending in @must.ac.ke." value={form.email} onChange={(e) => update('email', e.target.value)} autoComplete="email" /></Field>
      <Field label="Contact number"><input required type="tel" minLength={7} maxLength={20} placeholder="e.g. +254712345678" value={form.phoneNumber} onChange={(e) => update('phoneNumber', e.target.value)} autoComplete="tel" /></Field>
      <Field label="Staff number"><input required placeholder="e.g. MUST/STAFF/00123" value={form.staffNumber} onChange={(e) => update('staffNumber', e.target.value)} /></Field>
      <Field label="School you coordinate"><select required value={form.schoolId} disabled={loading || !catalog.schools.length} onChange={(e) => update('schoolId', e.target.value)}><option value="">{loading ? 'Loading schools…' : 'Select school'}</option>{catalog.schools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}</select></Field>
      <Field label="Password"><PasswordInput required minLength={10} maxLength={72} placeholder="Create a strong password" value={form.password} onChange={(e) => update('password', e.target.value)} autoComplete="new-password" /></Field>
      <Field label="Confirm password"><PasswordInput required minLength={10} maxLength={72} placeholder="Enter the password again" value={form.confirmPassword} onChange={(e) => update('confirmPassword', e.target.value)} autoComplete="new-password" /></Field>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="primary-button auth-submit" disabled={busy || loading || !catalog.schools.length}>{busy ? 'Submitting…' : 'Request COD account'}</button>
      <p className="form-note">COD accounts are reviewed and approved by the institution administrator.</p>
    </form>
    <p className="auth-switch">Already approved? <Link to="/cod/login">Sign in</Link></p>
  </AuthLayout>;
}
