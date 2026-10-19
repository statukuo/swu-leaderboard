import type { MatchConfirmedBy, MatchStatus } from '@swu/shared';
import { WarningIcon } from './icons';

const LABELS: Record<Exclude<MatchStatus, 'confirmed'>, string> = {
  pending: 'Awaiting confirmation',
  disputed: 'Disputed',
  rejected: 'Discarded',
  voided: 'Voided',
  expired: 'Expired',
};

/** A label for every status except plain confirmed (a warning icon for disputes, a note for auto-confirmed). */
export function MatchStatusBadge({
  status,
  confirmedBy,
}: {
  status: MatchStatus;
  confirmedBy?: MatchConfirmedBy | null;
}) {
  if (status === 'confirmed') {
    return confirmedBy === 'auto' ? (
      <span className="match-status match-status--auto" data-testid="match-status">
        Auto-confirmed
      </span>
    ) : null;
  }
  return (
    <span className={`match-status match-status--${status}`} data-testid="match-status">
      {status === 'disputed' && <WarningIcon />}
      {LABELS[status]}
    </span>
  );
}
