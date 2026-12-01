import { useEffect, useState } from 'react';
import { findLeader } from '@swu/shared';
import { api } from '../services/api';
import { useCardLocale } from '../hooks/useCardLocale';
import './MetaLeaders.less';

/**
 * The leaders the admin marked as META. Public: works logged in or not. Hidden while the list is empty (or fails to
 * load: it's secondary to the leaderboard).
 */
export function MetaLeaders() {
  const locale = useCardLocale();
  const [leaderIds, setLeaderIds] = useState<string[]>([]);

  useEffect(() => {
    api
      .getMetaLeaders()
      .then((res) => setLeaderIds(res.leaderIds))
      .catch(() => setLeaderIds([]));
  }, []);

  if (leaderIds.length === 0) return null;

  return (
    <section className="meta-leaders card" aria-labelledby="meta-leaders-title">
      <h2 id="meta-leaders-title">META leaders</h2>
      <p className="muted">
        The strongest leaders right now. Players using one are expected to win more, so they earn fewer points for a
        win, and beating them is worth more.
      </p>
      <ul className="meta-leaders__list">
        {leaderIds.map((id) => {
          const leader = findLeader(id);
          return (
            <li key={id} className="meta-leaders__item" data-testid={`meta-leader-${id}`}>
              {leader?.image && <img src={leader.image} alt="" loading="lazy" />}
              <strong>{leader ? leader.name[locale] : id}</strong>
              {leader?.subtitle[locale] && <span className="muted">{leader.subtitle[locale]}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
