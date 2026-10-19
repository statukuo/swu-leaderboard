import type { RequestHandler } from 'express';
import { toPublicSeason } from '../models/season.model.js';
import {
  getLeaderUsage,
  getPlayerLeaders,
  getPlayerResults,
  getStandings,
  listSeasons,
  renameSeason,
  startNewSeason,
} from '../services/season.service.js';
import { startSeasonSchema, updateSeasonSchema } from '../validators/season.validator.js';
import type { AppContext } from '../types/context.js';

type SeasonParams = { id: string };

export function seasonController(ctx: AppContext) {
  // --- Any logged-in user ---

  const list: RequestHandler = async (_req, res) => {
    res.json({ seasons: (await listSeasons(ctx)).map(toPublicSeason) });
  };

  const standings: RequestHandler<SeasonParams> = async (req, res) => {
    res.json(await getStandings(req.params.id, ctx));
  };

  /** Public: the active season's standings (display names and numbers only). */
  const leaderboard: RequestHandler = async (_req, res) => {
    res.json(await getStandings('current', ctx));
  };

  /** Public: the active season's most played leaders. `?limit=` (1–50, default 10). */
  const popularLeaders: RequestHandler = async (req, res) => {
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
    res.json(await getLeaderUsage('current', limit, ctx));
  };

  const myResults: RequestHandler = async (req, res) => {
    res.json({ results: await getPlayerResults(req.user!.id, ctx) });
  };

  const myLeaders: RequestHandler = async (req, res) => {
    const season = typeof req.query.season === 'string' && req.query.season ? req.query.season : 'current';
    res.json({ leaders: await getPlayerLeaders(req.user!.id, season, ctx) });
  };

  // --- Admin ---

  const start: RequestHandler = async (req, res) => {
    const season = await startNewSeason(startSeasonSchema.parse(req.body), ctx);
    res.status(201).json({ season: toPublicSeason(season) });
  };

  const rename: RequestHandler<SeasonParams> = async (req, res) => {
    const { name } = updateSeasonSchema.parse(req.body);
    res.json({ season: toPublicSeason(await renameSeason(req.params.id, name, ctx)) });
  };

  return { list, standings, leaderboard, popularLeaders, myResults, myLeaders, start, rename };
}
