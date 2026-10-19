import { useEffect, useState, type FormEvent } from 'react';
import { PASSWORD_MIN_LENGTH, findLeader, leaderLabel, type LeaderRecord, type SeasonResult } from '@swu/shared';
import { useCardLocale } from '../hooks/useCardLocale';
import { api, errorMessage } from '../services/api';
import { useAuth } from '../hooks/useAuth';

type Feedback = { kind: 'success' | 'error'; text: string } | null;

function FeedbackMessage({ feedback }: { feedback: Feedback }) {
  if (!feedback) return null;
  return (
    <p className={`alert alert--${feedback.kind}`} role={feedback.kind === 'error' ? 'alert' : 'status'}>
      {feedback.text}
    </p>
  );
}

function ProfileForm() {
  const { user, setUser } = useAuth();
  const [displayName, setDisplayName] = useState(user!.displayName);
  const [feedback, setFeedback] = useState<Feedback>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await api.updateProfile({ displayName });
      setUser(res.user);
      setFeedback({ kind: 'success', text: 'Profile updated' });
    } catch (err) {
      setFeedback({ kind: 'error', text: errorMessage(err) });
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit} aria-label="Profile">
      <label>
        Email
        <input type="email" value={user!.email} readOnly disabled aria-describedby="email-fixed" />
      </label>
      <p id="email-fixed" className="muted">
        Your email cannot be changed.
      </p>
      <label>
        Display name
        <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required minLength={2} maxLength={40} />
      </label>
      <FeedbackMessage feedback={feedback} />
      <button type="submit" className="btn btn--primary">
        Save profile
      </button>
    </form>
  );
}

function PasswordForm() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [feedback, setFeedback] = useState<Feedback>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      await api.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setFeedback({ kind: 'success', text: 'Password changed' });
    } catch (err) {
      setFeedback({ kind: 'error', text: errorMessage(err) });
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit} aria-label="Change password">
      <label>
        Current password
        <input
          type="password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          required
          autoComplete="current-password"
        />
      </label>
      <label>
        New password
        <input
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          required
          minLength={PASSWORD_MIN_LENGTH}
          autoComplete="new-password"
        />
      </label>
      <FeedbackMessage feedback={feedback} />
      <button type="submit" className="btn btn--primary">
        Change password
      </button>
    </form>
  );
}

function UnverifiedEmailNotice() {
  const [feedback, setFeedback] = useState<Feedback>(null);

  async function handleResend() {
    try {
      await api.resendMyVerification();
      setFeedback({ kind: 'success', text: 'Confirmation email sent' });
    } catch (err) {
      setFeedback({ kind: 'error', text: errorMessage(err) });
    }
  }

  return (
    <div className="card" aria-label="Email not confirmed" role="region">
      <p>Your email address is not confirmed yet. Check your inbox for the confirmation link.</p>
      <FeedbackMessage feedback={feedback} />
      <button type="button" className="btn" onClick={handleResend}>
        Resend confirmation email
      </button>
    </div>
  );
}

function SeasonHistory() {
  const [results, setResults] = useState<SeasonResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .mySeasonResults()
      .then((res) => setResults(res.results))
      .catch((err: unknown) => setError(errorMessage(err)));
  }, []);

  if (error) {
    return (
      <p className="alert alert--error" role="alert">
        {error}
      </p>
    );
  }
  if (!results) return <p>Loading…</p>;
  if (results.length === 0) return <p>You are not rated in any season yet.</p>;

  return (
    <div className="table-wrap">
      <table className="table" aria-label="My seasons">
        <thead>
          <tr>
            <th>Season</th>
            <th>Rank</th>
            <th>Rating</th>
            <th>W / L / D</th>
          </tr>
        </thead>
        <tbody>
          {results.map((r) => (
            <tr key={r.season.id}>
              <td>
                {r.season.name}
                {r.season.isActive && <span className="badge">current</span>}
              </td>
              <td>#{r.rank}</td>
              <td>{r.rating}</td>
              <td>
                {r.wins} / {r.losses} / {r.draws}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MyLeaders() {
  const locale = useCardLocale();
  const [leaders, setLeaders] = useState<LeaderRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .myLeaders()
      .then((res) => setLeaders(res.leaders))
      .catch((err: unknown) => setError(errorMessage(err)));
  }, []);

  if (error) {
    return (
      <p className="alert alert--error" role="alert">
        {error}
      </p>
    );
  }
  if (!leaders) return <p>Loading…</p>;
  if (leaders.length === 0) return <p>No confirmed matches this season yet.</p>;

  return (
    <div className="table-wrap">
      <table className="table" aria-label="My leaders">
        <thead>
          <tr>
            <th>Leader</th>
            <th className="num">Games</th>
            <th className="num">W / L / D</th>
          </tr>
        </thead>
        <tbody>
          {leaders.map((l) => {
            const image = findLeader(l.leaderId)?.image;
            return (
              <tr key={l.leaderId}>
                <td className="my-leaders__leader">
                  {image && <img src={image} alt="" loading="lazy" />}
                  {leaderLabel(l.leaderId, locale)}
                </td>
                <td className="num">{l.games}</td>
                <td className="num">
                  {l.wins} / {l.losses} / {l.draws}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function AccountPage() {
  const { user } = useAuth();
  return (
    <section>
      <h1>My account</h1>
      <p>
        Role: <strong>{user!.role}</strong>
      </p>
      {!user!.emailVerified && <UnverifiedEmailNotice />}
      <div className="card">
        <h2>My seasons</h2>
        <SeasonHistory />
      </div>
      <div className="card">
        <h2>My leaders this season</h2>
        <p className="muted">
          Playing a variety of leaders earns the Explorer (5 leaders) and Versatile (wins with 3 leaders) badges.
        </p>
        <MyLeaders />
      </div>
      <div className="card">
        <h2>Profile</h2>
        <ProfileForm />
      </div>
      <div className="card">
        <h2>Password</h2>
        <PasswordForm />
      </div>
    </section>
  );
}
