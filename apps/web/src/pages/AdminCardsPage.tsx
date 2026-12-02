import { useEffect, useState } from 'react';
import { api, errorMessage } from '../services/api';
import { AdminNav } from '../components/AdminNav';

type CardStatus = { exists: boolean; leaderCount: number; baseCount: number; updatedAt: string };

export function AdminCardsPage() {
  const [status, setStatus] = useState<CardStatus | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    api.getCardCatalogStatus().then(setStatus).catch(() => null);
  }, []);

  async function handleSync() {
    if (!window.confirm('Fetch the latest card catalog from the official database? This may take ~30 seconds.')) return;
    setSyncing(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api.syncCardCatalog();
      setStatus({ exists: true, leaderCount: result.leaderCount, baseCount: result.baseCount, updatedAt: result.updatedAt });
      const problems = [
        result.imagesFailed.length > 0 && `${result.imagesFailed.length} image(s) failed to download`,
        result.locationsFailed && 'base locations could not be fetched from swu-db.com (kept the previous ones)',
      ].filter(Boolean);
      if (problems.length > 0) {
        setError(`Sync done, but ${problems.join(' and ')}. Check server logs.`);
      } else {
        setNotice(`Synced: ${result.leaderCount} leaders, ${result.baseCount} bases.`);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSyncing(false);
    }
  }

  const updatedLabel =
    status?.updatedAt && status.updatedAt !== 'never' && status.updatedAt !== 'unknown'
      ? new Date(status.updatedAt).toLocaleString()
      : status?.updatedAt ?? '…';

  return (
    <section className="admin">
      <h1>Admin panel</h1>
      <AdminNav />

      <h2>Card catalog</h2>
      <p>
        {status
          ? `${status.leaderCount} leaders · ${status.baseCount} bases · last synced ${updatedLabel}`
          : 'Loading…'}
      </p>
      <button
        type="button"
        className="btn btn--primary btn--small"
        onClick={handleSync}
        disabled={syncing}
      >
        {syncing ? 'Syncing…' : 'Sync now'}
      </button>

      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="alert alert--success" role="status">
          {notice}
        </p>
      )}
    </section>
  );
}
