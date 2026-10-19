import { useState, type FormEvent } from 'react';
import type { AdminUpdateMatchInput, Match, MatchOutcome } from '@swu/shared';
import { api, errorMessage } from '../services/api';
import { CardPicker } from './CardPicker';

/** Admin correction of a match's result and decks. Saving a confirmed match recalculates the season. */
export function EditMatchForm({
  match,
  onSaved,
  onCancel,
}: {
  match: Match;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [outcome, setOutcome] = useState<MatchOutcome>(match.outcome);
  const [player1LeaderId, setPlayer1LeaderId] = useState(match.player1.leaderId);
  const [player1BaseId, setPlayer1BaseId] = useState(match.player1.baseId);
  const [player2LeaderId, setPlayer2LeaderId] = useState(match.player2.leaderId);
  const [player2BaseId, setPlayer2BaseId] = useState(match.player2.baseId);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { player1, player2 } = match;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      // Only send what changed: a stored card that is no longer in the catalog can then be kept as it is.
      const changes: AdminUpdateMatchInput = {};
      if (outcome !== match.outcome) changes.outcome = outcome;
      if (player1LeaderId !== match.player1.leaderId) changes.player1LeaderId = player1LeaderId;
      if (player1BaseId !== match.player1.baseId) changes.player1BaseId = player1BaseId;
      if (player2LeaderId !== match.player2.leaderId) changes.player2LeaderId = player2LeaderId;
      if (player2BaseId !== match.player2.baseId) changes.player2BaseId = player2BaseId;
      if (Object.keys(changes).length === 0) {
        onCancel();
        return;
      }
      await api.updateMatch(match.id, changes);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <form className="form report" onSubmit={handleSubmit} aria-label={`Edit match ${player1.displayName} vs ${player2.displayName}`}>
      <div className="report__sides">
        <fieldset>
          <legend>{player1.displayName} (reported)</legend>
          <CardPicker kind="leader" label={`${player1.displayName}'s leader`} value={player1LeaderId} onChange={setPlayer1LeaderId} />
          <CardPicker kind="base" label={`${player1.displayName}'s base`} value={player1BaseId} onChange={setPlayer1BaseId} />
        </fieldset>
        <fieldset>
          <legend>{player2.displayName}</legend>
          <CardPicker kind="leader" label={`${player2.displayName}'s leader`} value={player2LeaderId} onChange={setPlayer2LeaderId} />
          <CardPicker kind="base" label={`${player2.displayName}'s base`} value={player2BaseId} onChange={setPlayer2BaseId} />
        </fieldset>
      </div>
      <label>
        Result
        <select value={outcome} onChange={(e) => setOutcome(e.target.value as MatchOutcome)}>
          <option value="player1">{player1.displayName} won</option>
          <option value="player2">{player2.displayName} won</option>
          <option value="draw">Draw</option>
        </select>
      </label>
      {match.status === 'confirmed' && (
        <p className="muted">Saving recalculates every rating in the season from this match onwards.</p>
      )}
      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="btn btn--primary" disabled={saving}>
          Save changes
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
