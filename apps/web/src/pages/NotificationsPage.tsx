import { useState } from 'react';
import type { Notification } from '@swu/shared';
import { api, errorMessage } from '../services/api';
import { useNotifications } from '../hooks/useNotifications';
import { MatchSummary } from '../components/MatchSummary';
import { WarningIcon } from '../components/icons';
import { AlertDescription, alertTitle } from '../components/AlertDescription';

type MatchNotification = Extract<Notification, { match: unknown }>;
type AlertNotification = Extract<Notification, { alert: unknown }>;

function title(notification: MatchNotification): string {
  const { player1, player2 } = notification.match;
  return notification.type === 'match_to_confirm'
    ? `${player1.displayName} reported a match against you`
    : `${player2.displayName} reported a problem with a match reported by ${player1.displayName}`;
}

/** Runs a notification action and reloads the list; shows the error and stays put if it fails. */
function useAction(onDone: () => Promise<void>) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    setBusy(true);
    try {
      await action();
      await onDone();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return { error, busy, run };
}

function AlertCard({ notification, onDone }: { notification: AlertNotification; onDone: () => Promise<void> }) {
  const { error, busy, run } = useAction(onDone);
  const { alert } = notification;
  return (
    <article className="card notification" aria-label={alertTitle(alert)}>
      <h2 className="notification__title">
        <WarningIcon className="notification__warning" />
        {alertTitle(alert)}
      </h2>
      <AlertDescription alert={alert} />
      <button type="button" className="btn" disabled={busy} onClick={() => run(() => api.dismissAlert(alert.id))}>
        Dismiss
      </button>
      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}
    </article>
  );
}

function MatchCard({ notification, onDone }: { notification: MatchNotification; onDone: () => Promise<void> }) {
  const { error, busy, run } = useAction(onDone);
  const { match } = notification;

  return (
    <article className="card notification" aria-label={title(notification)}>
      <h2 className="notification__title">
        {notification.type === 'match_disputed' && <WarningIcon className="notification__warning" />}
        {title(notification)}
      </h2>
      <MatchSummary match={match} />
      {notification.type === 'match_to_confirm' ? (
        <>
          <p className="muted">
            Confirm if this is right. Report it if something is wrong: the points will not count and an admin will
            check it. If you do nothing, the match confirms itself at the time shown.
          </p>
          <div className="actions">
            <button type="button" className="btn btn--primary" disabled={busy} onClick={() => run(() => api.confirmMatch(match.id))}>
              Confirm
            </button>
            <button type="button" className="btn btn--danger" disabled={busy} onClick={() => run(() => api.disputeMatch(match.id))}>
              Report
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="muted">
            These points do not count yet. Accepting makes the match count (the season is recalculated); discarding
            drops it. To change the result or decks first, use Admin → Matches.
          </p>
          <div className="actions">
            <button
              type="button"
              className="btn btn--primary"
              disabled={busy}
              onClick={() => run(() => api.resolveDispute(match.id, 'accept'))}
            >
              Accept result
            </button>
            <button
              type="button"
              className="btn btn--danger"
              disabled={busy}
              onClick={() => run(() => api.resolveDispute(match.id, 'discard'))}
            >
              Discard match
            </button>
          </div>
        </>
      )}
      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}
    </article>
  );
}

export function NotificationsPage() {
  const { notifications, refresh } = useNotifications();

  return (
    <section>
      <h1>Notifications</h1>
      {notifications.length === 0 ? (
        <p>Nothing to do right now.</p>
      ) : (
        notifications.map((n) =>
          n.type === 'suspicious_activity' ? (
            <AlertCard key={n.id} notification={n} onDone={refresh} />
          ) : (
            <MatchCard key={n.id} notification={n} onDone={refresh} />
          ),
        )
      )}
    </section>
  );
}
