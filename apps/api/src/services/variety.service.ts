import { badgesFor, type BadgeId, type LeaderRecord, type LeaderUsage } from '@swu/shared';
import type { Match } from '../models/match.model.js';
import type { AppContext } from '../types/context.js';

/** One player's leader variety in a season, from its confirmed matches. */
export interface PlayerVariety {
  leadersPlayed: number;
  leadersWonWith: number;
  badges: BadgeId[];
  records: LeaderRecord[];
}

const EMPTY: PlayerVariety = { leadersPlayed: 0, leadersWonWith: 0, badges: [], records: [] };

/** Per-player leader records (games, W/L/D per leader) and badges for a list of confirmed matches. */
export function varietyByPlayer(matches: Match[]): Map<string, PlayerVariety> {
  const records = new Map<string, Map<string, LeaderRecord>>();
  const record = (userId: string, leaderId: string): LeaderRecord => {
    let byLeader = records.get(userId);
    if (!byLeader) records.set(userId, (byLeader = new Map()));
    let entry = byLeader.get(leaderId);
    if (!entry) byLeader.set(leaderId, (entry = { leaderId, games: 0, wins: 0, losses: 0, draws: 0 }));
    return entry;
  };

  for (const match of matches) {
    const sides = [
      { side: match.player1, won: match.outcome === 'player1' },
      { side: match.player2, won: match.outcome === 'player2' },
    ];
    for (const { side, won } of sides) {
      const entry = record(side.userId, side.leaderId);
      entry.games++;
      if (match.outcome === 'draw') entry.draws++;
      else if (won) entry.wins++;
      else entry.losses++;
    }
  }

  const result = new Map<string, PlayerVariety>();
  for (const [userId, byLeader] of records) {
    const list = [...byLeader.values()].sort((a, b) => b.games - a.games || b.wins - a.wins);
    const stats = { leadersPlayed: list.length, leadersWonWith: list.filter((r) => r.wins > 0).length };
    result.set(userId, { ...stats, badges: badgesFor(stats), records: list });
  }
  return result;
}

export async function seasonVariety(seasonId: string, ctx: AppContext): Promise<Map<string, PlayerVariety>> {
  return varietyByPlayer(await ctx.matches.listConfirmedInReportOrder(seasonId));
}

export function varietyOf(variety: Map<string, PlayerVariety>, userId: string): PlayerVariety {
  return variety.get(userId) ?? EMPTY;
}

/**
 * Leaders ranked by how often they were played in a list of confirmed matches (both sides of every match count).
 * Ties on games are broken by wins; leaders with the same number of games share a rank.
 */
export function leaderUsage(matches: Match[], limit: number): LeaderUsage[] {
  const usage = new Map<string, Omit<LeaderUsage, 'rank' | 'players'> & { players: Set<string> }>();
  for (const match of matches) {
    const sides = [
      { side: match.player1, won: match.outcome === 'player1' },
      { side: match.player2, won: match.outcome === 'player2' },
    ];
    for (const { side, won } of sides) {
      let entry = usage.get(side.leaderId);
      if (!entry) {
        entry = { leaderId: side.leaderId, games: 0, wins: 0, losses: 0, draws: 0, players: new Set() };
        usage.set(side.leaderId, entry);
      }
      entry.games++;
      entry.players.add(side.userId);
      if (match.outcome === 'draw') entry.draws++;
      else if (won) entry.wins++;
      else entry.losses++;
    }
  }

  const sorted = [...usage.values()].sort((a, b) => b.games - a.games || b.wins - a.wins);
  return sorted.slice(0, limit).map((entry) => ({
    ...entry,
    players: entry.players.size,
    rank: sorted.findIndex((e) => e.games === entry.games) + 1,
  }));
}
