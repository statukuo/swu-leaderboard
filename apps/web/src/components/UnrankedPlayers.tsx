import type { UnrankedPlayer } from '@swu/shared';
import './UnrankedPlayers.less';

interface Props {
  players: UnrankedPlayer[];
  minGames: number;
  /** Highlights this player's chip ("1 more game"). */
  highlightUserId?: string;
  /** Makes the chips buttons that open the player's details. */
  onSelect?: (player: UnrankedPlayer) => void;
}

/** Up to this many required games, progress is drawn as dots; above, as a small bar with "n/m". */
const MAX_DOTS = 6;

/** Players who have not played enough games to be ranked yet, as a strip of chips with progress dots. */
export function UnrankedPlayers({ players, minGames, highlightUserId, onSelect }: Props) {
  if (players.length === 0) return null;

  return (
    <section className="unranked" aria-labelledby="unranked-title">
      <div className="unranked__header">
        <h3 id="unranked-title">On the way</h3>
        <span className="muted">
          {players.length} {players.length === 1 ? 'player needs' : 'players need'} {minGames}{' '}
          {minGames === 1 ? 'game' : 'games'} to get ranked
        </span>
      </div>
      <ul className="unranked__list">
        {players.map((p) => {
          const missing = Math.max(0, minGames - p.gamesPlayed);
          const isMe = p.userId === highlightUserId;
          const label = `${p.displayName}, rating ${p.rating}, ${p.gamesPlayed} of ${minGames} games`;
          const content = (
            <>
              <span className="unranked__name">{p.displayName}</span>
              <span className="unranked__rating">{p.rating}</span>
              {minGames <= MAX_DOTS ? (
                <span className="unranked__dots" aria-hidden="true">
                  {Array.from({ length: minGames }, (_, i) => (
                    <span key={i} className={i < p.gamesPlayed ? 'unranked__dot unranked__dot--done' : 'unranked__dot'} />
                  ))}
                </span>
              ) : (
                <span className="unranked__progress" aria-hidden="true">
                  <span className="unranked__bar">
                    <span style={{ width: `${(Math.min(p.gamesPlayed, minGames) / minGames) * 100}%` }} />
                  </span>
                  {p.gamesPlayed}/{minGames}
                </span>
              )}
              {isMe && (
                <span className="unranked__me">
                  {missing} more {missing === 1 ? 'game' : 'games'}
                </span>
              )}
            </>
          );
          return (
            <li key={p.userId}>
              {onSelect ? (
                <button
                  type="button"
                  className={`unranked__chip${isMe ? ' unranked__chip--me' : ''}`}
                  aria-label={label}
                  aria-haspopup="dialog"
                  onClick={() => onSelect(p)}
                >
                  {content}
                </button>
              ) : (
                <span className={`unranked__chip${isMe ? ' unranked__chip--me' : ''}`} aria-label={label}>
                  {content}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
