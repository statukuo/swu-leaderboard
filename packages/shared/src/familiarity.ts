/**
 * Leader familiarity: a player who has played a leader many times has an edge over someone trying it for the
 * first time. When the expected result of a game is calculated, each player's rating gets a hidden bonus for
 * their experience with the leader they used. Only the expected result changes: a specialist who beats a
 * newcomer gains fewer points (they were expected to win), and an upset by the newcomer gains more. Two players
 * equally familiar with their leaders cancel out. Total rating stays the same (what one wins, the other loses).
 * Experience is counted per season: everyone starts every season with no familiarity bonus.
 */

export interface FamiliarityConfig {
  /** Most points of hidden bonus a player can get for experience with a leader. */
  maxBonus: number;
  /** How quickly the bonus grows: after this many games a player has ~63% of the maximum. */
  scaleGames: number;
}

export const DEFAULT_FAMILIARITY: FamiliarityConfig = { maxBonus: 60, scaleGames: 10 };

/** Hidden rating bonus for having played a leader `games` times before. 0 games gives 0. */
export function familiarityBonus(games: number, config: FamiliarityConfig = DEFAULT_FAMILIARITY): number {
  if (games <= 0 || config.maxBonus <= 0 || config.scaleGames <= 0) return 0;
  return Math.round(config.maxBonus * (1 - Math.exp(-games / config.scaleGames)));
}

/** Variety recognition, per season. */
export const BADGES = {
  explorer: { label: 'Explorer', description: 'Played 5 or more different leaders this season', leaders: 5 },
  versatile: { label: 'Versatile', description: 'Won with 3 or more different leaders this season', leaders: 3 },
} as const;

export type BadgeId = keyof typeof BADGES;

export function badgesFor(stats: { leadersPlayed: number; leadersWonWith: number }): BadgeId[] {
  const badges: BadgeId[] = [];
  if (stats.leadersPlayed >= BADGES.explorer.leaders) badges.push('explorer');
  if (stats.leadersWonWith >= BADGES.versatile.leaders) badges.push('versatile');
  return badges;
}
