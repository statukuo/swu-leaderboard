import { useId } from 'react';
import { BADGES, type Standing, type UnrankedPlayer } from '@swu/shared';
import { Modal } from './Modal';
import './PlayerDialog.less';

/**
 * Popup with a player's full line in the standings: used on phones, where the table only shows rank and rating,
 * and for players who are not ranked yet.
 */
export function PlayerDialog({
  standing,
  minGames,
  onClose,
}: {
  standing: Standing | UnrankedPlayer | null;
  minGames: number;
  onClose: () => void;
}) {
  const titleId = useId();
  const s = standing;
  const rank = s && 'rank' in s ? s.rank : null;
  const missing = s ? Math.max(0, minGames - s.gamesPlayed) : 0;
  const winRate = s && s.gamesPlayed > 0 ? `${Math.round((s.wins / s.gamesPlayed) * 100)}%` : '—';

  return (
    <Modal open={s !== null} onClose={onClose} labelledBy={titleId}>
      {s && (
        <div className="player-dialog__body">
          <div className="modal-header">
            {rank !== null ? (
              <span className={`leaderboard__medal${rank <= 3 && s.gamesPlayed > 0 ? ` leaderboard__medal--${rank}` : ''}`}>
                {rank}
              </span>
            ) : (
              <span className="badge player-dialog__unranked">Unranked</span>
            )}
            <h2 id={titleId} className="player-dialog__name">
              {s.displayName}
            </h2>
            <button type="button" className="btn btn--small" aria-label="Close" onClick={onClose}>
              ✕
            </button>
          </div>

          {rank === null && (
            <p className="muted player-dialog__missing">
              {missing} more confirmed {missing === 1 ? 'game' : 'games'} to appear on the leaderboard.
            </p>
          )}

          <p className="player-dialog__rating">
            <span className="player-dialog__rating-value">{s.rating}</span>
            <span className="player-dialog__rating-label">rating</span>
          </p>

          <dl className="modal-stats">
            <div>
              <dt>Played</dt>
              <dd>{s.gamesPlayed}</dd>
            </div>
            <div>
              <dt>Wins</dt>
              <dd className="leaderboard__wins">{s.wins}</dd>
            </div>
            <div>
              <dt>Losses</dt>
              <dd className="leaderboard__losses">{s.losses}</dd>
            </div>
            <div>
              <dt>Draws</dt>
              <dd>{s.draws}</dd>
            </div>
            <div>
              <dt>Win rate</dt>
              <dd>{winRate}</dd>
            </div>
            <div>
              <dt>Leaders</dt>
              <dd>{s.leadersPlayed}</dd>
            </div>
          </dl>

          {s.badges.length > 0 && (
            <ul className="player-dialog__badges">
              {s.badges.map((b) => (
                <li key={b}>
                  <span className="badge">{BADGES[b].label}</span>
                  <span className="muted">{BADGES[b].description}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Modal>
  );
}
