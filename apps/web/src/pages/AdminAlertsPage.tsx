import { useCallback, useEffect, useState } from 'react';
import type { Alert } from '@swu/shared';
import { api, errorMessage } from '../services/api';
import { AdminNav } from '../components/AdminNav';
import { AlertDescription, alertTitle } from '../components/AlertDescription';
import { WarningIcon } from '../components/icons';
import { useNotifications } from '../hooks/useNotifications';
import './AdminPage.less';

type Filter = 'open' | 'dismissed' | 'all';
const FILTERS: Filter[] = ['open', 'dismissed', 'all'];

export function AdminAlertsPage() {
  const [filter, setFilter] = useState<Filter>('open');
  const [alerts, setAlerts] = useState<Alert[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { refresh: refreshNotifications } = useNotifications();

  const load = useCallback(async () => {
    setError(null);
    try {
      setAlerts((await api.listAlerts(filter)).alerts);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleDismiss(alert: Alert) {
    setError(null);
    try {
      await api.dismissAlert(alert.id);
      await Promise.all([load(), refreshNotifications()]);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <section>
      <h1>Admin panel</h1>
      <AdminNav />
      <div className="admin__filters" role="group" aria-label="Filter alerts">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            className={`btn btn--small${f === filter ? ' admin__filter--active' : ''}`}
            aria-pressed={f === filter}
            onClick={() => setFilter(f)}
          >
            {f}
          </button>
        ))}
      </div>
      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}
      {!alerts ? (
        !error && <p>Loading…</p>
      ) : alerts.length === 0 ? (
        <p>No {filter === 'all' ? '' : `${filter} `}alerts.</p>
      ) : (
        alerts.map((alert) => (
          <article key={alert.id} className="card notification" aria-label={alertTitle(alert)}>
            <h2 className="notification__title">
              {!alert.dismissedAt && <WarningIcon className="notification__warning" />}
              {alertTitle(alert)}
            </h2>
            <AlertDescription alert={alert} />
            {alert.dismissedAt ? (
              <p className="muted">
                Dismissed {new Date(alert.dismissedAt).toLocaleString()}
                {alert.dismissedBy && ` by ${alert.dismissedBy.displayName}`}
              </p>
            ) : (
              <button type="button" className="btn" onClick={() => void handleDismiss(alert)}>
                Dismiss
              </button>
            )}
          </article>
        ))
      )}
    </section>
  );
}
