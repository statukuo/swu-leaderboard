/**
 * Rematch dampening: games against an opponent you have played a lot recently are worth fewer points, so rating
 * cannot be farmed by playing the same person over and over. The first `freeGames` games between two players
 * within the window count fully; after that each game's points are multiplied by `decay` once more, down to
 * `minFactor`. The factor applies to both players, so the loser also loses less and ratings stay zero-sum.
 * Only games in the same season count, so a new season starts every pair from zero.
 */

export interface RematchConfig {
  /** Earlier games between the pair (within the window) that do not reduce points. */
  freeGames: number;
  /** Multiplier applied once more for every game beyond the free ones. */
  decay: number;
  /** Smallest multiplier. */
  minFactor: number;
  /** Only games this many days before count. */
  windowDays: number;
}

export const DEFAULT_REMATCH: RematchConfig = { freeGames: 3, decay: 0.8, minFactor: 0.2, windowDays: 7 };

/**
 * Points multiplier (0..1) for a game when the two players already played `earlierGames` confirmed games against
 * each other within the window. 0–2 earlier games (with the defaults) give 1.
 */
export function rematchFactor(earlierGames: number, config: RematchConfig = DEFAULT_REMATCH): number {
  const extra = earlierGames - config.freeGames + 1;
  if (extra <= 0) return 1;
  return Math.max(config.minFactor, config.decay ** extra);
}
