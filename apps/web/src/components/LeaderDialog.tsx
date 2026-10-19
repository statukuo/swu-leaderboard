import { useId } from 'react';
import { findLeader, type LeaderUsage } from '@swu/shared';
import { useCardLocale } from '../hooks/useCardLocale';
import { Modal } from './Modal';
import './LeaderDialog.less';

/** Popup with a leader's full line in the most played ranking. Used on phones, where the table only shows the leader. */
export function LeaderDialog({ usage, onClose }: { usage: LeaderUsage | null; onClose: () => void }) {
  const locale = useCardLocale();
  const titleId = useId();
  const leader = usage ? findLeader(usage.leaderId) : undefined;
  const winRate = usage && usage.games > 0 ? `${Math.round((usage.wins / usage.games) * 100)}%` : '—';

  return (
    <Modal open={usage !== null} onClose={onClose} labelledBy={titleId}>
      {usage && (
        <div className="leader-dialog__body">
          <div className="modal-header">
            <span className="leader-dialog__rank">#{usage.rank}</span>
            <h2 id={titleId}>{leader ? leader.name[locale] : usage.leaderId}</h2>
            <button type="button" className="btn btn--small" aria-label="Close" onClick={onClose}>
              ✕
            </button>
          </div>
          {leader && (
            <p className="leader-dialog__subtitle">
              {leader.subtitle[locale]}
              <span className="aspects" title={leader.aspects.join(', ')}>
                {leader.aspects.map((aspect, i) => (
                  <span key={`${aspect}-${i}`} className={`aspect aspect--${aspect.toLowerCase()}`} />
                ))}
              </span>
              <span className="muted leader-dialog__set">
                {leader.set.name} · #{leader.number}
              </span>
            </p>
          )}
          {leader?.image && <img className="leader-dialog__image" src={leader.image} alt="" />}

          <dl className="modal-stats">
            <div>
              <dt>Games</dt>
              <dd>{usage.games}</dd>
            </div>
            <div>
              <dt>Win rate</dt>
              <dd>{winRate}</dd>
            </div>
            <div>
              <dt>Players</dt>
              <dd>{usage.players}</dd>
            </div>
            <div>
              <dt>Wins</dt>
              <dd className="leaderboard__wins">{usage.wins}</dd>
            </div>
            <div>
              <dt>Losses</dt>
              <dd className="leaderboard__losses">{usage.losses}</dd>
            </div>
            <div>
              <dt>Draws</dt>
              <dd>{usage.draws}</dd>
            </div>
          </dl>
        </div>
      )}
    </Modal>
  );
}
