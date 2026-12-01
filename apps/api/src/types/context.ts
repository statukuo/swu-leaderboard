import type { Config } from '../config/env.js';
import type { Db } from '../db/schema.js';
import type { Mailer } from '../services/mailer.service.js';
import { UserRepository } from '../repositories/user.repository.js';
import { SeasonRepository } from '../repositories/season.repository.js';
import { PlayerRatingRepository } from '../repositories/playerRating.repository.js';
import { MatchRepository } from '../repositories/match.repository.js';
import { AlertRepository } from '../repositories/alert.repository.js';
import { MetaLeaderRepository } from '../repositories/metaLeader.repository.js';

export interface Repositories {
  users: UserRepository;
  seasons: SeasonRepository;
  ratings: PlayerRatingRepository;
  matches: MatchRepository;
  alerts: AlertRepository;
  metaLeaders: MetaLeaderRepository;
}

/** Dependencies shared by routes, controllers and services. */
export interface AppContext extends Repositories {
  config: Config;
  mailer: Mailer;
  db: Db;
}

export function createRepositories(db: Db): Repositories {
  return {
    users: new UserRepository(db),
    seasons: new SeasonRepository(db),
    ratings: new PlayerRatingRepository(db),
    matches: new MatchRepository(db),
    alerts: new AlertRepository(db),
    metaLeaders: new MetaLeaderRepository(db),
  };
}

/** Runs `fn` in a database transaction, with repositories bound to it. */
export function inTransaction<T>(ctx: AppContext, fn: (repos: Repositories) => Promise<T>): Promise<T> {
  return ctx.db.transaction().execute((trx) => fn(createRepositories(trx)));
}
