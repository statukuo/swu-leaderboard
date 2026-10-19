import type { Alert } from '@swu/shared';

function hours(windowHours: number): string {
  if (windowHours % 24 === 0 && windowHours >= 48) return `${windowHours / 24} days`;
  return windowHours === 1 ? 'an hour' : `${windowHours} hours`;
}

/** Short title for an alert, e.g. "Rey reported 5 matches within an hour". */
export function alertTitle(alert: Alert): string {
  const name = alert.player.displayName;
  switch (alert.type) {
    case 'report_burst':
      return `${name} reported ${alert.count} matches within ${hours(alert.windowHours)}`;
    case 'auto_confirmed_reports':
      return `${alert.count} of ${name}'s reports were auto-confirmed within ${hours(alert.windowHours)}`;
    case 'repeated_opponent':
      return `${name} and ${alert.otherPlayer?.displayName ?? 'a deactivated player'} played ${alert.count} matches within ${hours(alert.windowHours)}`;
  }
}

const EXPLANATIONS: Record<Alert['type'], string> = {
  report_burst: 'Real games take a while; many reports in a short time can mean made-up results.',
  auto_confirmed_reports:
    'These matches counted only because the opponent never answered. Check the opponents really played them.',
  repeated_opponent: 'Many games between the same two players can be used to farm rating points.',
};

export function AlertDescription({ alert }: { alert: Alert }) {
  return (
    <>
      <p>{EXPLANATIONS[alert.type]}</p>
      <p className="muted">
        First seen {new Date(alert.createdAt).toLocaleString()}
        {alert.updatedAt !== alert.createdAt && ` · last activity ${new Date(alert.updatedAt).toLocaleString()}`}. Review
        their matches in Admin → Matches.
      </p>
    </>
  );
}
