import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { authService } from '../../services/auth';
import { AuthLayout, Field } from '../student/Register';

export default function LecturerRegister() {
  const [form, setForm] = useState({ fullName: '', email: '', staffNumber: '', password: '', confirmPassword: '' });
  const [error, setError] = useState(''); const [success, setSuccess] = useState(''); const [busy, setBusy] = useState(false);
  function update(key: keyof typeof form, value: string) { setForm((current) => ({ ...current, [key]: value })); }
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(''); setSuccess('');
    if (form.password !== form.confirmPassword) { setError('Passwords do not match.'); return; }
    setBusy(true);
    try {
      await authService.registerLecturer({ fullName: form.fullName, email: form.email, staffNumber: form.staffNumber, password: form.password });
      setSuccess('Your account request has been submitted. An institution administrator must approve it before you can sign in.');
      setForm({ fullName: '', email: '', staffNumber: '', password: '', confirmPassword: '' });
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <AuthLayout title="Lecturer registration" subtitle="Create an account using your official staff details.">
    <form className="form-stack" onSubmit={submit}>
      <Field label="Full names"><input required value={form.fullName} onChange={(e) => update('fullName', e.target.value)} /></Field>
      <Field label="Staff email"><input required type="email" value={form.email} onChange={(e) => update('email', e.target.value)} /></Field>
      <Field label="Staff number"><input required value={form.staffNumber} onChange={(e) => update('staffNumber', e.target.value)} /></Field>
      <Field label="Password"><input required type="password" minLength={10} maxLength={72} value={form.password} onChange={(e) => update('password', e.target.value)} /></Field>
      <Field label="Confirm password"><input required type="password" value={form.confirmPassword} onChange={(e) => update('confirmPassword', e.target.value)} /></Field>
      {error && <p className="form-error" role="alert">{error}</p>}{success && <p className="form-success" role="status">{success}</p>}
      <button className="primary-button" disabled={busy}>{busy ? 'Submitting…' : 'Request lecturer account'}</button>
    </form>
    <p className="auth-switch">Already approved? <Link to="/lecturer/login">Sign in</Link></p>
  </AuthLayout>;
}
