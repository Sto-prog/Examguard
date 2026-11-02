import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authService } from '../../services/auth';
import { useAuth } from '../../hooks/useAuth';
import { AuthLayout, Field } from '../student/Register';

export default function LecturerLogin() {
  const [identifier, setIdentifier] = useState(''); const [password, setPassword] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const { refresh } = useAuth(); const navigate = useNavigate();
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try { await authService.login('lecturer', identifier, password); await refresh(); navigate('/lecturer/dashboard'); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <AuthLayout title="Lecturer sign in" subtitle="Use your staff number and password.">
    <form className="form-stack" onSubmit={submit}>
      <Field label="Staff number"><input required value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" /></Field>
      <Field label="Password"><input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></Field>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="primary-button" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
    <p className="auth-switch">Need an account? <Link to="/lecturer/register">Register as lecturer</Link></p>
  </AuthLayout>;
}
