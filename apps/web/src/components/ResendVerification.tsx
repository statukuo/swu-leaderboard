import { useState, type FormEvent } from 'react';
import { api, errorMessage } from '../services/api';

/**
 * Asks for a new email confirmation link. With `email` it is a single button (the address is already known, e.g.
 * right after signing up); without, a small form asks for the address. The answer never says whether the address
 * has an account, matching the API, so it cannot be used to probe for accounts.
 */
export function ResendVerification({ email: knownEmail, label = 'Resend confirmation email' }: { email?: string; label?: string }) {
  const [email, setEmail] = useState(knownEmail ?? '');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function send(e?: FormEvent) {
    e?.preventDefault();
    setError(null);
    setSending(true);
    try {
      await api.resendVerification(email);
      setSentTo(email);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSending(false);
    }
  }

  const feedback = (
    <>
      {sentTo && (
        <p className="alert alert--success" role="status">
          If {sentTo} has an account waiting for confirmation, a new link is on its way. It can take a few minutes;
          check your spam folder too.
        </p>
      )}
      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}
    </>
  );

  if (knownEmail) {
    return (
      <div className="resend-verification">
        <button type="button" className="btn" disabled={sending} onClick={() => void send()}>
          {sentTo ? 'Send it again' : label}
        </button>
        {feedback}
      </div>
    );
  }

  return (
    <form className="form resend-verification" onSubmit={send} aria-label="Resend confirmation email">
      <label>
        Email
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
      </label>
      <div>
        <button type="submit" className="btn" disabled={sending}>
          {label}
        </button>
      </div>
      {feedback}
    </form>
  );
}
