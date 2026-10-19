import { useEffect, useState } from 'react';
import { findLeader, type LeaderUsage, type SeasonLeaderUsage } from '@swu/shared';
import { SMALL_SCREEN, useMediaQuery } from '../hooks/useMediaQuery';
import { LeaderDialog } from './LeaderDialog';
import { api, ApiRequestError, errorMessage } from '../services/api';
import { useCardLocale } from '../hooks/useCardLocale';
import './PopularLeaders.less';

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; data: SeasonLeaderUsage }
  | { kind: 'no-season' }
  | { kind: 'error'; message: string };

function percent(part: number, total: number): string {
  return total === 0 ? '—' : `${Math.round((part / total) * 100)}%`;
}

/** The current season's most played leaders, across all players. Public: works logged in or not. */
export function PopularLeaders({ limit = 10 }: { limit?: number }) {
  const locale = useCardLocale();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [selected, setSelected] = useState<LeaderUsage | null>(null);
  // Phones only show the position and the leader; tapping a row opens the details.
  const compact = useMediaQuery(SMALL_SCREEN);

  useEffect(() => {
    api
      .getPopularLeaders(limit)
      .then((data) => setState({ kind: 'ready', data }))
      .catch((err: unknown) =>
        setState(
          err instanceof ApiRequestError && err.status === 404
            ? { kind: 'no-season' }
            : { kind: 'error', message: errorMessage(err) },
        ),
      );
  }, [limit]);

  // Without a season the leaderboard already says so.
  if (state.kind === 'loading' || state.kind === 'no-season') return null;
  if (state.kind === 'error') {
    return (
      <p className="alert alert--error" role="alert">
        {state.message}
      </p>
    );
  }

  const { season, leaders } = state.data;
  const mostGames = leaders[0]?.games ?? 0;

  return (
    <section className="popular-leaders card" aria-labelledby="popular-leaders-title">
      <h2 id="popular-leaders-title">Most played leaders</h2>
      {leaders.length === 0 ? (
        <p>No confirmed matches in {season.name} yet.</p>
      ) : (
        <div className="table-wrap">
          <table className="table" aria-label={`Most played leaders in ${season.name}`}>
            <thead>
              <tr>
                <th className="num">#</th>
                <th>Leader</th>
                <th className="num popular-leaders__optional">Games</th>
                <th className="num popular-leaders__optional">Win rate</th>
                <th className="num popular-leaders__optional">W / L / D</th>
                <th className="num popular-leaders__optional">Players</th>
              </tr>
            </thead>
            <tbody>
              {leaders.map((usage) => {
                const leader = findLeader(usage.leaderId);
                return (
                  <tr
                    key={usage.leaderId}
                    data-testid={`popular-leader-${usage.leaderId}`}
                    className={compact ? 'popular-leaders__row--clickable' : undefined}
                    // The whole row opens the details on phones; the name button keeps it keyboard accessible.
                    onClick={compact ? () => setSelected(usage) : undefined}
                  >
                    <td className="num popular-leaders__rank">{usage.rank}</td>
                    <td>
                      <div className="popular-leaders__leader">
                        {leader?.image && <img src={leader.image} alt="" loading="lazy" />}
                        <span className="popular-leaders__name">
                          <strong>
                            {compact ? (
                              <button
                                type="button"
                                className="popular-leaders__name-button"
                                aria-haspopup="dialog"
                                onClick={() => setSelected(usage)}
                              >
                                {leader ? leader.name[locale] : usage.leaderId}
                              </button>
                            ) : leader ? (
                              leader.name[locale]
                            ) : (
                              usage.leaderId
                            )}
                            {leader && leader.aspects.length > 0 && (
                              <span className="aspects" title={leader.aspects.join(', ')}>
                                {leader.aspects.map((aspect, i) => (
                                  <span key={`${aspect}-${i}`} className={`aspect aspect--${aspect.toLowerCase()}`} />
                                ))}
                              </span>
                            )}
                          </strong>
                          {leader?.subtitle[locale] && <span className="muted">{leader.subtitle[locale]}</span>}
                          <span
                            className="popular-leaders__bar"
                            style={{ width: `${Math.max(4, (usage.games / mostGames) * 100)}%` }}
                            aria-hidden="true"
                          />
                        </span>
                      </div>
                    </td>
                    <td className="num popular-leaders__optional">{usage.games}</td>
                    <td className="num popular-leaders__optional">{percent(usage.wins, usage.games)}</td>
                    <td className="num popular-leaders__optional">
                      {usage.wins} / {usage.losses} / {usage.draws}
                    </td>
                    <td className="num popular-leaders__optional">{usage.players}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {compact && leaders.length > 0 && <p className="muted popular-leaders__hint">Tap a leader to see its stats.</p>}
      <LeaderDialog usage={selected} onClose={() => setSelected(null)} />
    </section>
  );
}
