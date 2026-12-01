import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  DEFAULT_STARTING_RATING,
  RATING_MAX,
  RATING_MIN,
  type Season,
  type SeasonStandings,
} from '@swu/shared';
import { api, errorMessage } from '../services/api';
import { AdminNav } from '../components/AdminNav';
import './AdminSeasonsPage.less';

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString();
}

function seasonLabel(season: Season): string {
  return season.isActive
    ? `${season.name} (current)`
    : `${season.name} (${formatDate(season.startedAt)} – ${formatDate(season.endedAt!)})`;
}

function StartSeasonForm({ current, onStarted }: { current: Season | null; onStarted: () => void }) {
  const [name, setName] = useState('');
  const [startingRating, setStartingRating] = useState(String(DEFAULT_STARTING_RATING));
  const [leaderFamiliarity, setLeaderFamiliarity] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const message = current
      ? `End "${current.name}" and start a new season? Every player's rating resets to ${startingRating}. ` +
        `The current standings are kept as history.`
      : `Start a new season with every player at ${startingRating}?`;
    if (!window.confirm(message)) return;
    setError(null);
    try {
      await api.startSeason({ name: name.trim() || undefined, startingRating: Number(startingRating), leaderFamiliarity });
      setName('');
      onStarted();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <form className="form form--inline" onSubmit={handleSubmit} aria-label="Start new season">
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Season N" maxLength={60} />
      </label>
      <label>
        Starting rating
        <input
          type="number"
          value={startingRating}
          onChange={(e) => setStartingRating(e.target.value)}
          min={RATING_MIN}
          max={RATING_MAX}
          step={1}
          required
        />
      </label>
      <label className="seasons__checkbox">
        <input
          type="checkbox"
          checked={leaderFamiliarity}
          onChange={(e) => setLeaderFamiliarity(e.target.checked)}
        />
        Leader familiarity
      </label>
      <button type="submit" className="btn btn--primary">
        Start new season
      </button>
      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function RenameSeasonForm({ season, onRenamed }: { season: Season; onRenamed: () => void }) {
  const [name, setName] = useState(season.name);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.renameSeason(season.id, name);
      onRenamed();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <form className="form form--inline" onSubmit={handleSubmit} aria-label="Rename season">
      <label>
        Season name
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
      </label>
      <button type="submit" className="btn btn--small" disabled={name.trim() === season.name}>
        Rename
      </button>
      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

const FAMILIARITY_HELP =
  'Players who often use the same leader are expected to win more with it: they gain fewer points for a win and ' +
  'lose more for a loss.';

function LeaderFamiliarityToggle({ season, onChanged }: { season: Season; onChanged: () => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleChange(enabled: boolean) {
    const message =
      `Turn leader familiarity ${enabled ? 'on' : 'off'} for "${season.name}"? ` +
      'Every confirmed match of the season is recalculated, so ratings can change.';
    if (!window.confirm(message)) return;
    setError(null);
    setSaving(true);
    try {
      await api.updateSeason(season.id, { leaderFamiliarity: enabled });
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="form">
      <label className="seasons__checkbox" title={FAMILIARITY_HELP}>
        <input
          type="checkbox"
          checked={season.leaderFamiliarity}
          disabled={saving}
          onChange={(e) => void handleChange(e.target.checked)}
        />
        Leader familiarity bonus
      </label>
      <p className="seasons__meta">{FAMILIARITY_HELP}</p>
      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Ratings are calculated from the confirmed matches; correct a match in Admin → Matches to change them.
 * Admins see everyone: players below the minimum number of games are listed last, without a position.
 */
function StandingsTable({ data }: { data: SeasonStandings }) {
  const rows = [...data.standings, ...data.unranked.map((p) => ({ ...p, rank: null }))];
  if (rows.length === 0) return <p>No players in this season.</p>;

  return (
    <>
      <div className="table-wrap">
        <table className="table" aria-label={`Standings of ${data.season.name}`}>
          <thead>
            <tr>
              <th className="num">#</th>
              <th>Player</th>
              <th className="num">Rating</th>
              <th className="num">W</th>
              <th className="num">L</th>
              <th className="num">D</th>
              <th className="num">Games</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr
                key={s.userId}
                data-testid={`standing-${s.displayName}`}
                className={s.rank === null ? 'seasons__unranked' : undefined}
              >
                <td className="num">{s.rank ?? <span title={`Fewer than ${data.minGames} games`}>—</span>}</td>
                <td>{s.displayName}</td>
                <td className="num">{s.rating}</td>
                <td className="num">{s.wins}</td>
                <td className="num">{s.losses}</td>
                <td className="num">{s.draws}</td>
                <td className="num">{s.gamesPlayed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.unranked.length > 0 && (
        <p className="muted">
          Players with fewer than {data.minGames} confirmed games (no position) are not shown on the public
          leaderboard yet.
        </p>
      )}
    </>
  );
}

export function AdminSeasonsPage() {
  const [seasons, setSeasons] = useState<Season[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [standings, setStandings] = useState<SeasonStandings | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSeasons = useCallback(async () => {
    try {
      const res = await api.listSeasons();
      setSeasons(res.seasons);
      setSelectedId((id) =>
        id && res.seasons.some((s) => s.id === id) ? id : (res.seasons[0]?.id ?? null),
      );
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void loadSeasons();
  }, [loadSeasons]);

  useEffect(() => {
    if (!selectedId) return;
    setStandings(null);
    api
      .getStandings(selectedId)
      .then(setStandings)
      .catch((err: unknown) => setError(errorMessage(err)));
  }, [selectedId]);

  const current = seasons?.find((s) => s.isActive) ?? null;

  async function handleSettingsChanged() {
    await loadSeasons();
    if (selectedId) setStandings(await api.getStandings(selectedId).catch(() => null));
  }

  async function handleStarted() {
    setSelectedId(null);
    await loadSeasons();
  }

  return (
    <section className="seasons">
      <h1>Admin panel</h1>
      <AdminNav />

      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}

      <div className="card">
        <h2>Current season</h2>
        {current ? (
          <>
            <p className="seasons__meta">
              <strong>{current.name}</strong> · started {formatDate(current.startedAt)} · starting rating{' '}
              {current.startingRating}
            </p>
            <RenameSeasonForm key={current.id + current.name} season={current} onRenamed={loadSeasons} />
            <LeaderFamiliarityToggle season={current} onChanged={handleSettingsChanged} />
          </>
        ) : (
          seasons && <p>No season is running.</p>
        )}
      </div>

      <div className="card">
        <h2>New season</h2>
        <p className="seasons__meta">Ends the current season and resets every approved player to the starting rating.</p>
        <StartSeasonForm current={current} onStarted={handleStarted} />
      </div>

      <div className="card">
        <h2>Standings</h2>
        <p className="seasons__meta">
          Ratings are recalculated from the confirmed matches. To correct one, edit or void the match in Admin → Matches.
        </p>
        {seasons && seasons.length > 0 && (
          <div className="form seasons__picker">
            <label>
              Season
              <select value={selectedId ?? ''} onChange={(e) => setSelectedId(e.target.value)}>
                {seasons.map((s) => (
                  <option key={s.id} value={s.id}>
                    {seasonLabel(s)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        {standings ? (
          <StandingsTable data={standings} />
        ) : (
          selectedId && <p>Loading…</p>
        )}
      </div>
    </section>
  );
}
