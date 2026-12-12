import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authService } from '../../services/auth';
import { useAuth } from '../../hooks/useAuth';
import { AuthLayout, Field } from '../student/Register';
import PasswordInput from '../../components/shared/PasswordInput';

export default function AdminLogin() {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const { refresh } = useAuth(); const navigate = useNavigate();
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try { await authService.login('admin', email, password); const current = await refresh(); if (current?.role !== 'ADMIN') throw new Error('This account is not an administrator.'); navigate('/admin/users'); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <AuthLayout title="Administrator sign in" subtitle="Use your institution administrator credentials.">
    <form className="form-stack" onSubmit={submit}>
      <Field label="Administrator email"><input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></Field>
      <Field label="Password"><PasswordInput required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></Field>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="primary-button" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
    <p className="auth-switch"><Link to="/">Return to portal</Link></p>
  </AuthLayout>;
}
