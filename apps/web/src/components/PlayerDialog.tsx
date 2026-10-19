import { useId } from 'react';
import { BADGES, type Standing } from '@swu/shared';
import { Modal } from './Modal';
import './PlayerDialog.less';

/** Popup with a player's full line in the standings. Used on phones, where the table only shows rank and rating. */
export function PlayerDialog({ standing, onClose }: { standing: Standing | null; onClose: () => void }) {
  const titleId = useId();
  const s = standing;
  const winRate = s && s.gamesPlayed > 0 ? `${Math.round((s.wins / s.gamesPlayed) * 100)}%` : '—';

  return (
    <Modal open={s !== null} onClose={onClose} labelledBy={titleId}>
      {s && (
        <div className="player-dialog__body">
          <div className="modal-header">
            <span className={`leaderboard__medal${s.rank <= 3 && s.gamesPlayed > 0 ? ` leaderboard__medal--${s.rank}` : ''}`}>
              {s.rank}
            </span>
            <h2 id={titleId} className="player-dialog__name">
              {s.displayName}
            </h2>
            <button type="button" className="btn btn--small" aria-label="Close" onClick={onClose}>
              ✕
            </button>
          </div>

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
