import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { Match, MatchResult, Player, PlayerCardUsage } from '@swu/shared';
import { api, errorMessage } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { CardPicker } from '../components/CardPicker';
import { MatchList, formatPoints } from '../components/MatchList';
import { ResultSlider } from '../components/ResultSlider';
import './MatchesPage.less';

function ReportMatchForm({ onReported }: { onReported: (match: Match) => void }) {
  const { user } = useAuth();
  const [players, setPlayers] = useState<Player[]>([]);
  const [leaderId, setLeaderId] = useState('');
  const [baseId, setBaseId] = useState('');
  const [opponentId, setOpponentId] = useState('');
  const [opponentLeaderId, setOpponentLeaderId] = useState('');
  const [opponentBaseId, setOpponentBaseId] = useState('');
  // Draw is preselected; the player moves the switch to Win or Lose.
  const [result, setResult] = useState<MatchResult>('draw');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Cards each side played before go to the top of the pickers. Nice to have, so failures are ignored.
  const [myCards, setMyCards] = useState<PlayerCardUsage | null>(null);
  const [opponentCards, setOpponentCards] = useState<PlayerCardUsage | null>(null);

  const loadMyCards = useCallback(() => {
    api
      .playerCards(user!.id)
      .then(setMyCards)
      .catch(() => undefined);
  }, [user]);

  useEffect(() => {
    api
      .listPlayers()
      .then((res) => setPlayers(res.players.filter((p) => p.id !== user!.id)))
      .catch((err: unknown) => setError(errorMessage(err)));
    loadMyCards();
  }, [user, loadMyCards]);

  useEffect(() => {
    setOpponentCards(null);
    if (!opponentId) return;
    let current = true;
    api
      .playerCards(opponentId)
      .then((usage) => current && setOpponentCards(usage))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [opponentId]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!leaderId || !baseId || !opponentLeaderId || !opponentBaseId) {
      setError('Choose both leaders and both bases.');
      return;
    }
    setSuccess(null);
    setSubmitting(true);
    try {
      const { match } = await api.reportMatch({
        leaderId,
        baseId,
        opponentId,
        opponentLeaderId,
        opponentBaseId,
        result,
      });
      setSuccess(
        `Match reported: ${formatPoints(match.player1)} for you. It counts once ${match.player2.displayName} ` +
          `confirms it${match.autoConfirmAt ? `, or automatically on ${new Date(match.autoConfirmAt).toLocaleString()}` : ''}.`,
      );
      // Players usually keep their deck between games; the opponent side starts over.
      setOpponentId('');
      setOpponentLeaderId('');
      setOpponentBaseId('');
      setResult('draw');
      loadMyCards();
      onReported(match);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="form report" onSubmit={handleSubmit} aria-label="Report match">
      <div className="report__sides">
        <fieldset>
          <legend>Your deck</legend>
          <CardPicker
            kind="leader"
            label="Your leader"
            value={leaderId}
            onChange={setLeaderId}
            usage={myCards?.leaders}
          />
          <CardPicker kind="base" label="Your base" value={baseId} onChange={setBaseId} usage={myCards?.bases} />
        </fieldset>
        <fieldset>
          <legend>Opponent</legend>
          <label>
            Opponent
            <select
              aria-label="Opponent"
              value={opponentId}
              onChange={(e) => setOpponentId(e.target.value)}
              required
            >
              <option value="" disabled>
                Choose a player…
              </option>
              {players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.displayName}
                </option>
              ))}
            </select>
          </label>
          <CardPicker
            kind="leader"
            label="Opponent's leader"
            value={opponentLeaderId}
            onChange={setOpponentLeaderId}
            usage={opponentCards?.leaders}
          />
          <CardPicker
            kind="base"
            label="Opponent's base"
            value={opponentBaseId}
            onChange={setOpponentBaseId}
            usage={opponentCards?.bases}
          />
        </fieldset>
      </div>

      <ResultSlider value={result} onChange={setResult} />

      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="alert alert--success" role="status">
          {success}
        </p>
      )}
      <div>
        <button type="submit" className="btn btn--primary" disabled={submitting}>
          Report match
        </button>
      </div>
    </form>
  );
}

export function MatchesPage() {
  const { user } = useAuth();
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setMatches((await api.listMatches({ mine: true })).matches);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section>
      <h1>Report game</h1>
      <div className="card">
        <h2>Report a match</h2>
        <ReportMatchForm onReported={() => void load()} />
      </div>
      <div className="card">
        <h2>My matches this season</h2>
        {error && (
          <p className="alert alert--error" role="alert">
            {error}
          </p>
        )}
        {matches ? (
          <MatchList matches={matches} perspectiveUserId={user!.id} label="My matches" />
        ) : (
          !error && <p>Loading…</p>
        )}
      </div>
    </section>
  );
}
