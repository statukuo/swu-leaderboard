import { useEffect, useState } from 'react';
import { BADGES, type SeasonStandings, type Standing, type UnrankedPlayer } from '@swu/shared';
import { SMALL_SCREEN, useMediaQuery } from '../hooks/useMediaQuery';
import { PlayerDialog } from './PlayerDialog';
import { UnrankedPlayers } from './UnrankedPlayers';
import { api, ApiRequestError, errorMessage } from '../services/api';
import './Leaderboard.less';

type State = { kind: 'loading' } | { kind: 'ready'; data: SeasonStandings } | { kind: 'no-season' } | { kind: 'error'; message: string };

/** The current season's standings. Public: works logged in or not. */
export function Leaderboard({ highlightUserId }: { highlightUserId?: string }) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [selected, setSelected] = useState<Standing | UnrankedPlayer | null>(null);
  // Phones only show rank, name and rating; tapping a name opens the details.
  const compact = useMediaQuery(SMALL_SCREEN);

  useEffect(() => {
    api
      .getLeaderboard()
      .then((data) => setState({ kind: 'ready', data }))
      .catch((err: unknown) =>
        setState(
          err instanceof ApiRequestError && err.status === 404
            ? { kind: 'no-season' }
            : { kind: 'error', message: errorMessage(err) },
        ),
      );
  }, []);

  if (state.kind === 'loading') return <p>Loading leaderboard…</p>;
  if (state.kind === 'no-season') return <p>No season is running right now.</p>;
  if (state.kind === 'error') {
    return (
      <p className="alert alert--error" role="alert">
        {state.message}
      </p>
    );
  }

  const { season, standings, unranked, minGames } = state.data;
  return (
    <section className="leaderboard card" aria-labelledby="leaderboard-title">
      <div className="leaderboard__header">
        <h2 id="leaderboard-title">{season.name}</h2>
        <span className="muted">Since {new Date(season.startedAt).toLocaleDateString()}</span>
      </div>
      {standings.length === 0 ? (
        <p>
          {unranked.length === 0
            ? 'No players yet.'
            : `No one is ranked yet: players need ${minGames} confirmed ${minGames === 1 ? 'game' : 'games'} to appear here.`}
        </p>
      ) : (
        <div className="table-wrap">
          <table className="table" aria-label={`Leaderboard of ${season.name}`}>
            <thead>
              <tr>
                <th className="num">#</th>
                <th>Player</th>
                <th className="num">Rating</th>
                <th className="num leaderboard__optional">Played</th>
                <th className="num leaderboard__optional" title="Different leaders played this season">
                  Leaders
                </th>
                <th className="num leaderboard__optional">W / L / D</th>
              </tr>
            </thead>
            <tbody>
              {standings.map((s) => {
                const classes = [
                  s.rank <= 3 && s.gamesPlayed > 0 ? 'leaderboard__top' : '',
                  s.userId === highlightUserId ? 'leaderboard__me' : '',
                  compact ? 'leaderboard__row--clickable' : '',
                ]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <tr
                    key={s.userId}
                    className={classes || undefined}
                    aria-current={s.userId === highlightUserId ? 'true' : undefined}
                    data-testid={`leaderboard-${s.displayName}`}
                    // The whole row opens the details on phones; the name button keeps it keyboard accessible.
                    onClick={compact ? () => setSelected(s) : undefined}
                  >
                    <td className="num leaderboard__rank">
                      <span
                        className={
                          s.rank <= 3 && s.gamesPlayed > 0
                            ? `leaderboard__medal leaderboard__medal--${s.rank}`
                            : 'leaderboard__medal'
                        }
                      >
                        {s.rank}
                      </span>
                    </td>
                    <td className="leaderboard__player">
                      {compact ? (
                        <button
                          type="button"
                          className="leaderboard__name-button"
                          aria-haspopup="dialog"
                          onClick={() => setSelected(s)}
                        >
                          {s.displayName}
                        </button>
                      ) : (
                        <>
                          {s.displayName}
                          {s.badges.map((b) => (
                            <span key={b} className="badge leaderboard__badge" title={BADGES[b].description}>
                              {BADGES[b].label}
                            </span>
                          ))}
                        </>
                      )}
                    </td>
                    <td className="num leaderboard__rating">{s.rating}</td>
                    <td className="num leaderboard__optional">{s.gamesPlayed}</td>
                    <td className="num leaderboard__optional">{s.leadersPlayed}</td>
                    <td className="num leaderboard__record leaderboard__optional">
                      <span className="leaderboard__wins">{s.wins}</span> /{' '}
                      <span className="leaderboard__losses">{s.losses}</span> / {s.draws}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {compact && standings.length > 0 && <p className="muted leaderboard__hint">Tap a player to see their stats.</p>}
      <UnrankedPlayers players={unranked} minGames={minGames} highlightUserId={highlightUserId} onSelect={setSelected} />
      <PlayerDialog standing={selected} minGames={minGames} onClose={() => setSelected(null)} />
      <p className="muted leaderboard__note">
        Ratings take leader experience into account: beating someone with a leader you play a lot earns fewer points
        than winning with a leader you are still learning, especially against a player who knows their leader well.
        Playing the same opponent many times in a short period also makes each game worth fewer points.
      </p>
    </section>
  );
}
