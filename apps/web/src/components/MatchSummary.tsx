import { baseLabel, leaderLabel, type CardLocale, type Match, type MatchSide } from '@swu/shared';
import { formatDelta, formatFamiliarity, formatRematch, MetaBadge } from './MatchList';
import { useCardLocale } from '../hooks/useCardLocale';

function deck(side: MatchSide, locale: CardLocale): string {
  return `${leaderLabel(side.leaderId, locale)} · ${baseLabel(side.baseId, locale)}`;
}

/** One-paragraph description of a reported match, e.g. for a notification. */
export function MatchSummary({ match }: { match: Match }) {
  const locale = useCardLocale();
  const { player1, player2, outcome } = match;
  const result =
    outcome === 'draw'
      ? `${player1.displayName} and ${player2.displayName} drew`
      : `${outcome === 'player1' ? player1.displayName : player2.displayName} won`;

  return (
    <dl className="match-summary">
      <dt>Result</dt>
      <dd>{result}</dd>
      <dt>{player1.displayName}</dt>
      <dd>
        {deck(player1, locale)}
        {player1.metaLeader && <MetaBadge />}
      </dd>
      <dt>{player2.displayName}</dt>
      <dd>
        {deck(player2, locale)}
        {player2.metaLeader && <MetaBadge />}
      </dd>
      <dt>Points</dt>
      <dd>
        {player1.displayName} {formatDelta(player1)} · {player2.displayName} {formatDelta(player2)}
      </dd>
      {formatFamiliarity(player1, player2) && (
        <>
          <dt>Experience</dt>
          <dd>
            {player1.displayName} +{player1.familiarityBonus} · {player2.displayName} +{player2.familiarityBonus}
          </dd>
        </>
      )}
      {formatRematch(match) && (
        <>
          <dt>Rematch</dt>
          <dd>{formatRematch(match)}</dd>
        </>
      )}
      <dt>Reported</dt>
      <dd>{new Date(match.playedAt).toLocaleString()}</dd>
      {match.autoConfirmAt && (
        <>
          <dt>Confirms automatically</dt>
          <dd>{new Date(match.autoConfirmAt).toLocaleString()}</dd>
        </>
      )}
    </dl>
  );
}
