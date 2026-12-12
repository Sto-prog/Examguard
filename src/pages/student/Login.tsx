import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { authService } from '../../services/auth';
import { useAuth } from '../../hooks/useAuth';
import { AuthLayout, Field } from './Register';
import PasswordInput from '../../components/shared/PasswordInput';

export default function StudentLogin() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const notice = (location.state as { notice?: string } | null)?.notice;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setUnverifiedEmail(null);
    try {
      await authService.login('student', identifier, password);
      const current = await refresh();
      if (current?.role !== 'STUDENT') throw new Error('This account is not a student account.');
      navigate('/student/dashboard', { replace: true });
    } catch (e) {
      const err = e as Error & { code?: string; email?: string };
      setError(err.message);
      if (err.code === 'EMAIL_NOT_VERIFIED' || err.message.toLowerCase().includes('verify your email')) {
        setUnverifiedEmail(err.email ?? '');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="Student sign in" subtitle="Use your registration number and password.">
      {notice && (
        <p className="form-success approval-notice" role="status">
          {notice}
        </p>
      )}
      <form className="form-stack" onSubmit={submit}>
        <Field
          label="Registration number"
          hint="Enter the same registration number you used when creating your account."
        >
          <input
            required
            placeholder="e.g. CT206/119916/24"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            autoComplete="username"
          />
        </Field>
        <Field label="Password">
          <PasswordInput
            required
            placeholder="Your account password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </Field>
        {error && (
          <p className="form-error" role="alert">
            {error}
            {unverifiedEmail !== null && (
              <>
                {' '}
                <Link
                  to={`/resend-verification${unverifiedEmail ? `?email=${encodeURIComponent(unverifiedEmail)}` : ''}`}
                >
                  Resend verification email
                </Link>
              </>
            )}
          </p>
        )}
        <button className="primary-button auth-submit" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <p className="auth-switch">
        New student? <Link to="/student/register">Create an account</Link>
      </p>
      <p className="auth-switch">
        <Link to="/forgot-password" state={{ from: '/student/login' }}>
          Forgot password?
        </Link>
      </p>
    </AuthLayout>
  );
}
