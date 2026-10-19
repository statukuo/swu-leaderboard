import { useCallback, useEffect, useState } from 'react';
import type { Match } from '@swu/shared';
import { api, errorMessage } from '../services/api';
import { AdminNav } from '../components/AdminNav';
import { MatchList } from '../components/MatchList';
import { EditMatchForm } from '../components/EditMatchForm';
import './MatchesPage.less';
import { useNotifications } from '../hooks/useNotifications';

export function AdminMatchesPage() {
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Match | null>(null);

  const load = useCallback(async () => {
    try {
      setMatches((await api.listMatches()).matches);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const { refresh: refreshNotifications } = useNotifications();

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      await Promise.all([load(), refreshNotifications()]);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  function handleVoid(match: Match) {
    const message =
      `Void ${match.player1.displayName} vs ${match.player2.displayName}? ` +
      `Both players get back the rating points this match gave or took.`;
    if (window.confirm(message)) void run(() => api.voidMatch(match.id));
  }

  function renderActions(match: Match) {
    const edit = ['pending', 'disputed', 'confirmed'].includes(match.status) && (
      <button type="button" className="btn btn--small" onClick={() => setEditing(match)}>
        Edit
      </button>
    );
    if (match.status === 'disputed') {
      return (
        <>
          {edit}
          <button
            type="button"
            className="btn btn--primary btn--small"
            onClick={() => void run(() => api.resolveDispute(match.id, 'accept'))}
          >
            Accept result
          </button>
          <button
            type="button"
            className="btn btn--danger btn--small"
            onClick={() => void run(() => api.resolveDispute(match.id, 'discard'))}
          >
            Discard match
          </button>
        </>
      );
    }
    if (match.status === 'confirmed') {
      return (
        <>
          {edit}
          <button type="button" className="btn btn--danger btn--small" onClick={() => handleVoid(match)}>
            Void
          </button>
        </>
      );
    }
    return edit || null;
  }

  return (
    <section>
      <h1>Admin panel</h1>
      <AdminNav />
      {editing && (
        <div className="card">
          <h2>Edit match</h2>
          <EditMatchForm
            key={editing.id}
            match={editing}
            onSaved={() => {
              setEditing(null);
              void Promise.all([load(), refreshNotifications()]);
            }}
            onCancel={() => setEditing(null)}
          />
        </div>
      )}
      <div className="card">
        <h2>Matches this season</h2>
        <p className="muted">
          Disputed matches need your decision: accepting makes the reported result count, discarding drops it. Editing
          or voiding a confirmed match recalculates every rating in the season.
        </p>
        {error && (
          <p className="alert alert--error" role="alert">
            {error}
          </p>
        )}
        {matches ? (
          <MatchList matches={matches} renderActions={renderActions} label="Season matches" />
        ) : (
          !error && <p>Loading…</p>
        )}
      </div>
    </section>
  );
}
