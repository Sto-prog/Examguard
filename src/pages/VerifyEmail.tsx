import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, BadgeCheck, Clock, Loader2, RefreshCw } from 'lucide-react';
import { AuthLayout } from './student/Register';
import { authService, type UserRole } from '../services/auth';

type VerifyState = 'loading' | 'success' | 'expired' | 'invalid';

function loginPathForRole(role?: UserRole): string {
  if (role === 'LECTURER') return '/lecturer/login';
  if (role === 'COD') return '/cod/login';
  if (role === 'ADMIN') return '/admin/login';
  if (role === 'STUDENT') return '/student/login';
  return '/';
}

export default function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [state, setState] = useState<VerifyState>(token ? 'loading' : 'invalid');
  const [message, setMessage] = useState(
    token
      ? 'Confirming your email address…'
      : 'The verification link is missing its security token.',
  );
  const [verifiedRole, setVerifiedRole] = useState<UserRole | undefined>(undefined);
  const [attemptCounter, setAttemptCounter] = useState(0);
  const verifiedTokenRef = useRef<string | null>(null);

  useEffect(() => {
    if (!token) {
      setState('invalid');
      return;
    }
    if (verifiedTokenRef.current === `${token}:${attemptCounter}`) return;
    verifiedTokenRef.current = `${token}:${attemptCounter}`;

    let active = true;
    setState('loading');
    setMessage('Confirming your email address…');

    authService
      .verifyEmail(token)
      .then((result) => {
        if (!active) return;
        setVerifiedRole(result.role);
        setState('success');
        setMessage(result.message);
      })
      .catch((error: Error & { code?: string }) => {
        if (!active) return;
        const msg = error.message || 'Unable to verify your email address.';
        const isExpired =
          error.code === 'TOKEN_EXPIRED' || msg.toLowerCase().includes('expired');
        setState(isExpired ? 'expired' : 'invalid');
        setMessage(msg);
      });

    return () => {
      active = false;
    };
  }, [token, attemptCounter]);

  const loginPath = loginPathForRole(verifiedRole);

  return (
    <AuthLayout
      title={
        state === 'success'
          ? 'Email verified'
          : state === 'expired'
            ? 'Verification link expired'
            : state === 'invalid'
              ? 'Verification link unavailable'
              : 'Verifying your email'
      }
      subtitle="Email verification confirms mailbox ownership prior to administrator account approval."
    >
      <div
        className={`verification-result ${state === 'success' ? 'success' : state === 'loading' ? 'loading' : 'error'}`}
        role={state === 'loading' ? 'status' : 'alert'}
      >
        {state === 'loading' ? (
          <Loader2 className="spin" size={30} />
        ) : state === 'success' ? (
          <BadgeCheck size={32} />
        ) : state === 'expired' ? (
          <Clock size={32} />
        ) : (
          <AlertTriangle size={32} />
        )}
        <p>{message}</p>
      </div>

      {state === 'success' && (
        <div className="form-stack">
          <p className="form-note">
            Your email address has been verified. Your account is now awaiting administrator
            approval before you can sign in.
          </p>
          <Link to={loginPath} className="primary-button auth-submit" style={{ textAlign: 'center' }}>
            Return to sign in
          </Link>
        </div>
      )}

      {state === 'expired' && (
        <div className="form-stack">
          <Link
            to="/resend-verification"
            className="primary-button auth-submit"
            style={{ textAlign: 'center' }}
          >
            Request a new verification email
          </Link>
          <p className="auth-switch">
            <Link to="/">Return to ExamGuard portal</Link>
          </p>
        </div>
      )}

      {state === 'invalid' && (
        <div className="form-stack">
          {token && (
            <button
              type="button"
              className="secondary-button auth-submit"
              onClick={() => setAttemptCounter((c) => c + 1)}
            >
              <RefreshCw size={15} /> Retry verification
            </button>
          )}
          <Link
            to="/resend-verification"
            className="primary-button auth-submit"
            style={{ textAlign: 'center' }}
          >
            Request a new verification email
          </Link>
          <p className="auth-switch">
            Already verified and approved? <Link to="/">Return to ExamGuard portal</Link>
          </p>
        </div>
      )}
    </AuthLayout>
  );
}
