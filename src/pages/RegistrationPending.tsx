import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, MailCheck, RefreshCw, ShieldCheck } from 'lucide-react';
import { authService, type UserRole } from '../services/auth';
import { AuthLayout } from './student/Register';

interface RegistrationPendingState {
  email?: string;
  fullName?: string;
  role?: UserRole;
  emailVerificationRequired?: boolean;
  verificationEmailSent?: boolean;
  emailDeliveryConfigured?: boolean;
}

function loginPathForRole(role?: UserRole): string {
  if (role === 'LECTURER') return '/lecturer/login';
  if (role === 'COD') return '/cod/login';
  if (role === 'ADMIN') return '/admin/login';
  return '/student/login';
}

export default function RegistrationPending() {
  const location = useLocation();
  const state = (location.state as RegistrationPendingState | null) ?? {};
  const [resending, setResending] = useState(false);
  const [resendNotice, setResendNotice] = useState('');
  const [resendError, setResendError] = useState('');

  const loginPath = loginPathForRole(state.role);
  const verificationRequired = state.emailVerificationRequired !== false;

  async function handleResend() {
    if (!state.email) return;
    setResending(true);
    setResendNotice('');
    setResendError('');
    try {
      const result = await authService.resendVerification(state.email);
      setResendNotice(result.message);
    } catch (e) {
      setResendError((e as Error).message);
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthLayout
      title={verificationRequired ? 'Check your email inbox' : 'Registration received'}
      subtitle="Your ExamGuard account follows a two-stage verification and approval process."
    >
      <div className="verification-result success" role="status">
        {verificationRequired ? <MailCheck size={32} /> : <CheckCircle2 size={32} />}
        <p>
          {state.fullName ? `Thank you, ${state.fullName}. ` : ''}
          {verificationRequired
            ? state.verificationEmailSent
              ? `We have sent a verification link to ${state.email || 'your institutional email address'}. Click the link in that email to verify your address.`
              : `Your account has been created for ${state.email || 'your institutional email address'}, but the verification email could not be sent automatically.`
            : 'Your account has been registered and is awaiting administrator approval.'}
        </p>
      </div>

      {verificationRequired && state.verificationEmailSent === false && (
        <p className="form-error" role="alert" style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>
            {state.emailDeliveryConfigured === false
              ? 'Email delivery is not yet configured on the server. Contact the system administrator or retry sending once mail delivery is enabled.'
              : 'Temporary mail delivery delay detected. Use the button below to request another verification link.'}
          </span>
        </p>
      )}

      <div className="verification-steps-card">
        <div className="verification-step-item">
          <span className="verification-step-badge">1</span>
          <div>
            <b>Stage 1 · Email Verification</b>
            <small>
              {verificationRequired
                ? 'Open the verification email and click the confirmation button (valid for 24 hours).'
                : 'Email verification is currently bypassed in this environment.'}
            </small>
          </div>
        </div>
        <div className="verification-step-item">
          <span className="verification-step-badge">2</span>
          <div>
            <b>Stage 2 · Institution Administrator Approval</b>
            <small>
              Once your email is verified, your account enters the administrator review queue. You
              will receive an email as soon as your account is approved.
            </small>
          </div>
        </div>
      </div>

      {resendNotice && (
        <p className="form-success" role="status">
          {resendNotice}
        </p>
      )}
      {resendError && (
        <p className="form-error" role="alert">
          {resendError}
        </p>
      )}

      <div className="form-stack">
        {verificationRequired && state.email && (
          <button
            type="button"
            className="secondary-button auth-submit"
            disabled={resending}
            onClick={() => void handleResend()}
          >
            <RefreshCw size={15} className={resending ? 'spin' : undefined} />{' '}
            {resending ? 'Sending verification link…' : 'Resend verification email'}
          </button>
        )}
        <Link to={loginPath} className="primary-button auth-submit" style={{ textAlign: 'center' }}>
          <ShieldCheck size={16} /> Continue to sign in
        </Link>
      </div>

      {verificationRequired && (
        <p className="auth-switch">
          Need to enter a different email?{' '}
          <Link to={`/resend-verification${state.email ? `?email=${encodeURIComponent(state.email)}` : ''}`}>
            Resend verification link
          </Link>
        </p>
      )}
    </AuthLayout>
  );
}
