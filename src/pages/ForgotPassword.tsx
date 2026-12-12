import { useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Loader2, Mail } from 'lucide-react';
import { authService } from '../services/auth';
import { AuthLayout, Field } from './student/Register';

export default function ForgotPassword() {
  const location = useLocation();
  const fromLogin = (location.state as { from?: string } | null)?.from;
  const returnPath =
    fromLogin && ['/student/login', '/lecturer/login', '/cod/login', '/admin/login'].includes(fromLogin)
      ? fromLogin
      : '/student/login';

  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [submittedMessage, setSubmittedMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const normalized = email.trim().toLowerCase();
    if (!normalized) {
      setError('Enter your registered institutional email address.');
      return;
    }

    setBusy(true);
    setError('');
    setSubmittedMessage('');
    try {
      const result = await authService.forgotPassword(normalized);
      setSubmittedMessage(
        result.message ||
          'If an account exists with the email address provided, password reset instructions will be sent.',
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Forgot your password?"
      subtitle="Enter your registered institutional email address and we will send you a secure link to reset your password."
    >
      <form className="form-stack" onSubmit={submit}>
        <Field
          label="Email address"
          hint="Use the email address associated with your ExamGuard account."
        >
          <input
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@students.must.ac.ke"
            autoComplete="email"
            disabled={busy}
          />
        </Field>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        {submittedMessage && (
          <p className="form-success" role="status">
            {submittedMessage}
          </p>
        )}

        <button className="primary-button auth-submit" disabled={busy}>
          {busy ? (
            <>
              <Loader2 size={16} className="spin" /> Sending reset link…
            </>
          ) : (
            <>
              <Mail size={16} /> Send reset link
            </>
          )}
        </button>
      </form>

      <p className="auth-switch">
        Remembered your password? <Link to={returnPath}>Return to login</Link>
      </p>
    </AuthLayout>
  );
}
