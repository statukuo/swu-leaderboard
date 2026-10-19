import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { api, ApiRequestError, errorMessage } from '../services/api';
import { useAuth } from '../hooks/useAuth';

export function LoginPage() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [resent, setResent] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNeedsVerification(false);
    setResent(false);
    setSubmitting(true);
    try {
      // Once the user is set, the /login route redirects to home.
      await login({ email, password });
    } catch (err) {
      setError(errorMessage(err));
      setNeedsVerification(err instanceof ApiRequestError && err.code === 'EMAIL_NOT_VERIFIED');
      setSubmitting(false);
    }
  }

  async function handleResend() {
    try {
      await api.resendVerification(email);
      setResent(true);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <section>
      <h1>Log in</h1>
      <form className="form" onSubmit={handleSubmit}>
        <label>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
          />
        </label>
        {error && (
          <p className="alert alert--error" role="alert">
            {error}
          </p>
        )}
        {needsVerification &&
          (resent ? (
            <p className="alert alert--success" role="status">
              A new confirmation link is on its way.
            </p>
          ) : (
            <button type="button" className="btn" onClick={handleResend}>
              Resend confirmation email
            </button>
          ))}
        <button type="submit" className="btn btn--primary" disabled={submitting}>
          Log in
        </button>
        <p>
          No account yet? <Link to="/register">Create one</Link>
        </p>
      </form>
    </section>
  );
}
