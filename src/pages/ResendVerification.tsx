import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AuthLayout, Field } from './student/Register';
import { authService } from '../services/auth';

export default function ResendVerification() {
  const [params] = useSearchParams();
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await authService.resendVerification(email.trim().toLowerCase());
      setMessage(result.message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Resend verification email"
      subtitle="Enter the institutional email address you used when registering."
    >
      <form className="form-stack" onSubmit={submit}>
        <Field label="Institutional email address">
          <input
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@students.must.ac.ke"
            autoComplete="email"
          />
        </Field>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="form-success" role="status">
            {message}
          </p>
        )}
        <button className="primary-button auth-submit" disabled={busy}>
          {busy ? 'Sending…' : 'Send new verification link'}
        </button>
      </form>
      <p className="auth-switch">
        <Link to="/">Return to portal</Link>
      </p>
    </AuthLayout>
  );
}
