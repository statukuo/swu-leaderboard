/** Result of a game from player A's point of view. */
export type GameScore = 1 | 0.5 | 0;

export const DEFAULT_K_FACTOR = 32;

/** Probability (0..1) that A beats B. */
export function expectedScore(ratingA: number, ratingB: number): number {
  return 1 / (1 + 10 ** ((ratingB - ratingA) / 400));
}

/**
 * New ratings after one game between A and B, rounded to whole points.
 * `scoreA` is 1 when A wins, 0.5 for a draw and 0 when A loses.
 *
 * `advantageA` / `advantageB` are hidden rating bonuses (e.g. leader familiarity) used only to work out the
 * expected result: a player with an advantage is expected to do better, so gains less for winning and loses more
 * for losing. The real ratings are what change, and both players' changes still add up to zero.
 */
export function rateGame(
  ratingA: number,
  ratingB: number,
  scoreA: GameScore,
  kFactor = DEFAULT_K_FACTOR,
  { advantageA = 0, advantageB = 0 }: { advantageA?: number; advantageB?: number } = {},
): { ratingA: number; ratingB: number } {
  const delta = Math.round(kFactor * (scoreA - expectedScore(ratingA + advantageA, ratingB + advantageB)));
  return { ratingA: ratingA + delta, ratingB: ratingB - delta };
}
