import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api, errorMessage } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { ResendVerification } from '../components/ResendVerification';

type State = { kind: 'loading' } | { kind: 'done'; approved: boolean } | { kind: 'error'; message: string };

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const { user, setUser } = useAuth();
  const [state, setState] = useState<State>(
    token ? { kind: 'loading' } : { kind: 'error', message: 'This verification link is incomplete.' },
  );
  // Tokens are single use, so make sure StrictMode's double effect does not send it twice.
  const sent = useRef(false);

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    api
      .verifyEmail(token)
      .then((res) => {
        if (user?.id === res.user.id) setUser(res.user);
        setState({ kind: 'done', approved: res.user.status === 'approved' });
      })
      .catch((err: unknown) => setState({ kind: 'error', message: errorMessage(err) }));
  }, [token, user, setUser]);

  return (
    <section>
      <h1>Confirm email</h1>
      {state.kind === 'loading' && <p>Confirming your email…</p>}
      {state.kind === 'done' && (
        <>
          <p className="alert alert--success" role="status">
            {state.approved
              ? 'Your email is confirmed.'
              : 'Your email is confirmed. An admin will review your account request, and we will email you once it is approved.'}
          </p>
          <Link to={user ? '/account' : '/'}>Continue</Link>
        </>
      )}
      {state.kind === 'error' && (
        <>
          <p className="alert alert--error" role="alert">
            {state.message}
          </p>
          <div className="card">
            <h2>Get a new link</h2>
            <ResendVerification label="Send me a new link" />
          </div>
        </>
      )}
    </section>
  );
}
