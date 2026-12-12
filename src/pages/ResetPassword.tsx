import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Clock, KeyRound, Loader2 } from 'lucide-react';
import PasswordInput from '../components/shared/PasswordInput';
import { authService, type UserRole } from '../services/auth';
import { validateStrongPassword } from '../utils/passwordPolicy';
import { AuthLayout, Field } from './student/Register';

function loginPathForRole(role?: UserRole): string {
  if (role === 'LECTURER') return '/lecturer/login';
  if (role === 'COD') return '/cod/login';
  if (role === 'ADMIN') return '/admin/login';
  return '/student/login';
}

export default function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const initialTokenRef = useRef<string>(params.get('token')?.trim() ?? '');
  const token = initialTokenRef.current;

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [tokenState, setTokenState] = useState<'valid' | 'expired' | 'invalid'>(
    token ? 'valid' : 'invalid',
  );
  const [busy, setBusy] = useState(false);
  const [successInfo, setSuccessInfo] = useState<{ message: string; role?: UserRole } | null>(
    null,
  );

  useEffect(() => {
    if (window.location.search.includes('token=')) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  const policyHint = useMemo(() => {
    if (!password) return null;
    return validateStrongPassword(password);
  }, [password]);

  useEffect(() => {
    if (!successInfo) return;
    const targetLogin = loginPathForRole(successInfo.role);
    const timer = window.setTimeout(() => {
      navigate(targetLogin, {
        replace: true,
        state: {
          notice: 'Your password has been reset. Sign in using your new password.',
        },
      });
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [successInfo, navigate]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');

    if (!token) {
      setTokenState('invalid');
      setError('This password reset link is missing its security token.');
      return;
    }

    const strengthError = validateStrongPassword(password);
    if (strengthError) {
      setError(strengthError);
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      const result = await authService.resetPassword(token, password);
      setSuccessInfo({ message: result.message, role: result.role });
    } catch (e) {
      const err = e as Error & { code?: string };
      const msg = err.message || 'Unable to reset your password.';
      if (err.code === 'TOKEN_EXPIRED' || msg.toLowerCase().includes('expired')) {
        setTokenState('expired');
      } else if (
        err.code === 'TOKEN_INVALID' ||
        msg.toLowerCase().includes('invalid') ||
        msg.toLowerCase().includes('already been used')
      ) {
        setTokenState('invalid');
      }
      setError(msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title={
        successInfo
          ? 'Password updated'
          : tokenState === 'expired'
            ? 'Reset link expired'
            : tokenState === 'invalid'
              ? 'Reset link unavailable'
              : 'Create a new password'
      }
      subtitle="Choose a strong password to secure your ExamGuard account."
    >
      {successInfo ? (
        <div className="form-stack">
          <div className="verification-result success" role="status">
            <CheckCircle2 size={32} />
            <p>{successInfo.message}</p>
          </div>
          <p className="form-note">Redirecting you to the sign-in page…</p>
          <Link
            to={loginPathForRole(successInfo.role)}
            className="primary-button auth-submit"
            style={{ textAlign: 'center' }}
          >
            Continue to sign in
          </Link>
        </div>
      ) : tokenState === 'expired' ? (
        <div className="form-stack">
          <div className="verification-result error" role="alert">
            <Clock size={32} />
            <p>
              {error ||
                'This password reset link has expired. Reset links are valid for 30 minutes and can only be used once.'}
            </p>
          </div>
          <Link
            to="/forgot-password"
            className="primary-button auth-submit"
            style={{ textAlign: 'center' }}
          >
            Request a new reset link
          </Link>
          <p className="auth-switch">
            <Link to="/student/login">Return to login</Link>
          </p>
        </div>
      ) : tokenState === 'invalid' ? (
        <div className="form-stack">
          <div className="verification-result error" role="alert">
            <AlertTriangle size={32} />
            <p>
              {error ||
                'This password reset link is invalid or has already been used. Please request a fresh password reset link.'}
            </p>
          </div>
          <Link
            to="/forgot-password"
            className="primary-button auth-submit"
            style={{ textAlign: 'center' }}
          >
            Request a new reset link
          </Link>
          <p className="auth-switch">
            <Link to="/student/login">Return to login</Link>
          </p>
        </div>
      ) : (
        <form className="form-stack" onSubmit={submit}>
          <Field
            label="New password"
            hint="At least 10 characters with uppercase, lowercase, a number, and a special character."
          >
            <PasswordInput
              required
              minLength={10}
              maxLength={72}
              placeholder="Create a strong new password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              disabled={busy}
            />
          </Field>

          {policyHint && (
            <small className="form-error" role="status">
              {policyHint}
            </small>
          )}

          <Field label="Confirm new password">
            <PasswordInput
              required
              minLength={10}
              maxLength={72}
              placeholder="Re-enter your new password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              disabled={busy}
            />
          </Field>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          <button className="primary-button auth-submit" disabled={busy}>
            {busy ? (
              <>
                <Loader2 size={16} className="spin" /> Updating password…
              </>
            ) : (
              <>
                <KeyRound size={16} /> Reset password
              </>
            )}
          </button>
        </form>
      )}

      {!successInfo && tokenState === 'valid' && (
        <p className="auth-switch">
          <Link to="/student/login">Return to login</Link>
        </p>
      )}
    </AuthLayout>
  );
}
