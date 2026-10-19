import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ApiRequestError, errorMessage } from '../services/api';
import { ResendVerification } from '../components/ResendVerification';
import { useAuth } from '../hooks/useAuth';

export function LoginPage() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [showResend, setShowResend] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNeedsVerification(false);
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
        {needsVerification && <ResendVerification email={email} />}
        <button type="submit" className="btn btn--primary" disabled={submitting}>
          Log in
        </button>
        <p>
          No account yet? <Link to="/register">Create one</Link>
        </p>
      </form>

      {!needsVerification && (
        <div className="login__resend">
          {showResend ? (
            <div className="card">
              <h2>Resend confirmation email</h2>
              <p className="muted">Enter the email you signed up with and we will send a new confirmation link.</p>
              <ResendVerification label="Send me a new link" />
            </div>
          ) : (
            <button type="button" className="link-button" onClick={() => setShowResend(true)}>
              Didn't get the confirmation email?
            </button>
          )}
        </div>
      )}
    </section>
  );
}
