import type { Migration } from 'kysely/migration';
import type { DatabaseKind } from '../database.js';
import { createUsers } from './001_create_users.js';
import { createSeasonsAndRatings } from './002_create_seasons_and_ratings.js';
import { createMatches } from './003_create_matches.js';
import { addMatchConfirmation } from './004_add_match_confirmation.js';
import { autoConfirmAndUniqueNames } from './005_auto_confirm_and_unique_names.js';
import { addUserDeactivation } from './006_add_user_deactivation.js';
import { createAlerts } from './007_create_alerts.js';
import { addLeaderFamiliarity } from './008_add_leader_familiarity.js';
import { addRematchDampening } from './009_add_rematch_dampening.js';
import { addSeasonLeaderFamiliarity } from './010_add_season_leader_familiarity.js';
import { createMetaLeaders } from './011_create_meta_leaders.js';

/** All migrations, in order. Add new ones at the end with the next number; never edit one that has shipped. */
export function migrations(kind: DatabaseKind): Record<string, Migration> {
  return {
    '001_create_users': createUsers(kind),
    '002_create_seasons_and_ratings': createSeasonsAndRatings(kind),
    '003_create_matches': createMatches(kind),
    '004_add_match_confirmation': addMatchConfirmation(kind),
    '005_auto_confirm_and_unique_names': autoConfirmAndUniqueNames(kind),
    '006_add_user_deactivation': addUserDeactivation(kind),
    '007_create_alerts': createAlerts(kind),
    '008_add_leader_familiarity': addLeaderFamiliarity(kind),
    '009_add_rematch_dampening': addRematchDampening(kind),
    '010_add_season_leader_familiarity': addSeasonLeaderFamiliarity(kind),
    '011_create_meta_leaders': createMetaLeaders(kind),
  };
}
