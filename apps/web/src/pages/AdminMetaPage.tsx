import { useEffect, useState } from 'react';
import { findLeader } from '@swu/shared';
import { api, errorMessage } from '../services/api';
import { AdminNav } from '../components/AdminNav';
import { CardPicker } from '../components/CardPicker';
import { useCardLocale } from '../hooks/useCardLocale';
import '../components/MetaLeaders.less';

/** Admin: pick the META leaders. Changes are saved straight away and only affect matches reported afterwards. */
export function AdminMetaPage() {
  const locale = useCardLocale();
  const [leaderIds, setLeaderIds] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getMetaLeaders()
      .then((res) => setLeaderIds(res.leaderIds))
      .catch((err: unknown) => setError(errorMessage(err)));
  }, []);

  async function save(next: string[]) {
    setError(null);
    setSaving(true);
    try {
      setLeaderIds((await api.setMetaLeaders(next)).leaderIds);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="meta-leaders">
      <h1>Admin panel</h1>
      <AdminNav />

      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}

      <div className="card">
        <h2>META leaders</h2>
        <p className="muted">
          Playing a META leader gives a hidden rating bonus, like leader experience: a META player gains fewer points
          for a win and loses more for a loss, and two META leaders cancel out. Each match remembers whether its leaders
          were META when it was reported, so changes here only affect matches reported from now on. The list is public.
        </p>

        {leaderIds && (
          <>
            <div className="form">
              <CardPicker
                kind="leader"
                label="Add a META leader"
                value=""
                onChange={(id) => {
                  if (!saving && !leaderIds.includes(id)) void save([...leaderIds, id]);
                }}
              />
            </div>

            {leaderIds.length === 0 ? (
              <p>No META leaders yet.</p>
            ) : (
              <ul className="meta-leaders__list" aria-label="META leaders">
                {leaderIds.map((id) => {
                  const leader = findLeader(id);
                  const name = leader ? leader.name[locale] : id;
                  return (
                    <li key={id} className="meta-leaders__item" data-testid={`meta-leader-${id}`}>
                      {leader?.image && <img src={leader.image} alt="" loading="lazy" />}
                      <strong>{name}</strong>
                      {leader?.subtitle[locale] && <span className="muted">{leader.subtitle[locale]}</span>}
                      <div className="meta-leaders__actions">
                        <button
                          type="button"
                          className="btn btn--small btn--danger"
                          disabled={saving}
                          aria-label={`Remove ${name}`}
                          onClick={() => void save(leaderIds.filter((l) => l !== id))}
                        >
                          Remove
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </div>
    </section>
  );
}
