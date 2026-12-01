import type { ReactNode } from 'react';
import { baseLabel, leaderLabel, type Match, type MatchSide } from '@swu/shared';
import { MatchStatusBadge } from './MatchStatusBadge';
import { useCardLocale } from '../hooks/useCardLocale';

interface Props {
  matches: Match[];
  /** Show each match from this player's side: their result and rating change. */
  perspectiveUserId?: string;
  /** Extra buttons per match (e.g. admin decisions). */
  renderActions?: (match: Match) => ReactNode;
  label: string;
}

/** "1200 → 1216 (+16)". */
export function formatDelta(side: MatchSide): string {
  if (side.ratingBefore === null || side.ratingAfter === null) return '—';
  return `${side.ratingBefore} → ${side.ratingAfter} (${formatPoints(side)})`;
}

/** "Leader experience: +38 vs +4" when it played a part, otherwise null. */
export function formatFamiliarity(me: MatchSide, them: MatchSide): string | null {
  if (me.familiarityBonus === null || them.familiarityBonus === null) return null;
  if (me.familiarityBonus === 0 && them.familiarityBonus === 0) return null;
  return `Leader experience: +${me.familiarityBonus} vs +${them.familiarityBonus}`;
}

/** "Rematch (game 5 recently): points ×64%" when rematch dampening reduced the points, otherwise null. */
export function formatRematch(match: Match): string | null {
  if (match.pointsPercent === null || match.rematchGames === null || match.pointsPercent >= 100) return null;
  return `Rematch (game ${match.rematchGames + 1} recently): points ×${match.pointsPercent}%`;
}

/** "+16" / "-16". */
export function formatPoints(side: MatchSide): string {
  if (side.ratingBefore === null || side.ratingAfter === null) return '—';
  const delta = side.ratingAfter - side.ratingBefore;
  return `${delta >= 0 ? '+' : ''}${delta}`;
}

/** Marks a leader that was META when the match was reported. */
export function MetaBadge() {
  return (
    <span className="badge" title="META leader when the match was reported: hidden rating bonus">
      META
    </span>
  );
}

function Deck({ side }: { side: MatchSide }) {
  const locale = useCardLocale();
  return (
    <>
      <strong>{side.displayName}</strong>
      <div className="muted">
        {leaderLabel(side.leaderId, locale)}
        {side.metaLeader && <MetaBadge />} · {baseLabel(side.baseId, locale)}
      </div>
    </>
  );
}

/** Orients a match so `userId` is on the left. */
function orient(match: Match, userId?: string): { me: MatchSide; them: MatchSide; won: boolean | null } {
  const flipped = userId !== undefined && match.player2.userId === userId;
  const me = flipped ? match.player2 : match.player1;
  const them = flipped ? match.player1 : match.player2;
  const won = match.outcome === 'draw' ? null : (match.outcome === 'player1') !== flipped;
  return { me, them, won };
}

export function MatchList({ matches, perspectiveUserId, renderActions, label }: Props) {
  if (matches.length === 0) return <p>No matches yet.</p>;

  return (
    <div className="table-wrap">
      <table className="table" aria-label={label}>
        <thead>
          <tr>
            <th>Date</th>
            <th>{perspectiveUserId ? 'You' : 'Reported by'}</th>
            <th>Result</th>
            <th>Opponent</th>
            <th>Rating</th>
            {renderActions && <th />}
          </tr>
        </thead>
        <tbody>
          {matches.map((match) => {
            const { me, them, won } = orient(match, perspectiveUserId);
            const result = won === null ? 'draw' : won ? 'win' : 'loss';
            const resultText = perspectiveUserId
              ? { win: 'Win', loss: 'Loss', draw: 'Draw' }[result]
              : { win: `${me.displayName} won`, loss: `${them.displayName} won`, draw: 'Draw' }[result];
            return (
              <tr key={match.id} data-testid={`match-${match.id}`} className={`match-row match-row--${match.status}`}>
                <td>{new Date(match.playedAt).toLocaleDateString()}</td>
                <td>
                  <Deck side={me} />
                </td>
                <td>
                  <span className={`result result--${perspectiveUserId ? result : 'draw'}`}>{resultText}</span>
                  <div>
                    <MatchStatusBadge status={match.status} confirmedBy={match.confirmedBy} />
                  </div>
                </td>
                <td>
                  <Deck side={them} />
                </td>
                <td className={match.status === 'confirmed' ? undefined : 'muted'}>
                  {perspectiveUserId ? (
                    formatDelta(me)
                  ) : (
                    <>
                      <div>{formatDelta(me)}</div>
                      <div>{formatDelta(them)}</div>
                    </>
                  )}
                  {formatRematch(match) && (
                    <div className="muted" title="Games against the same opponent in a short time are worth fewer points">
                      {formatRematch(match)}
                    </div>
                  )}
                  {formatFamiliarity(me, them) && (
                    <div className="muted" title="Hidden bonus for games already played with the leader">
                      {formatFamiliarity(me, them)}
                    </div>
                  )}
                </td>
                {renderActions && (
                  <td>
                    <div className="actions">{renderActions(match)}</div>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
