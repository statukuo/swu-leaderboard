import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export interface Config {
  port: number;
  /** postgres://... in production, sqlite:<file> in development. */
  databaseUrl: string;
  jwtSecret: string;
  isProduction: boolean;
  webDistDir: string;
  /**
   * Directory that holds cards.json and cards/ images, served at /cards and /api/cards/catalog.
   * Override with CARDS_DATA_DIR. Defaults to apps/api/data/ so it lives in the API layer,
   * independent of the web build. Mount a persistent volume here to survive redeployments.
   */
  cardsDataDir: string;
  loginRateLimit: { windowMinutes: number; maxPerAccount: number; maxPerIp: number };
  /** Sign-ups allowed per IP address in the window. */
  registerRateLimit: { windowMinutes: number; max: number };
  /** Confirmed games a player needs in a season to appear in its standings. */
  leaderboardMinGames: number;
  /** ELO K factor: the most points a single game can move a rating. */
  eloKFactor: number;
  /** Hidden rating bonus for experience with a leader (see packages/shared/src/familiarity.ts). */
  familiarity: { maxBonus: number; scaleGames: number };
  /** Hidden rating bonus for playing a leader on the admin's META list (see rateMatch in services/recalculation.service.ts). */
  metaLeaderBonus: number;
  /** Fewer points for games against the same opponent (see packages/shared/src/rematch.ts). */
  rematch: { freeGames: number; decay: number; minFactor: number; windowDays: number };
  /** A pending match confirms itself this many hours after it was reported. */
  matchAutoConfirmHours: number;
  /** Suspicious activity: an admin alert is raised when a count reaches `count` within `hours`. */
  alerts: {
    reportBurst: { count: number; hours: number };
    autoConfirmedReports: { count: number; hours: number };
    repeatedOpponent: { count: number; hours: number };
  };
  /** Public URL of the web app, used for links in emails. */
  appUrl: string;
  /** Unset means emails are printed to the console instead of sent (not allowed in production). */
  resend?: { apiKey: string; from: string };
  admin?: { email: string; password: string; displayName: string };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const isProduction = env.NODE_ENV === 'production';
  const jwtSecret = env.JWT_SECRET ?? (isProduction ? undefined : 'dev-only-secret');
  if (!jwtSecret) {
    throw new Error('JWT_SECRET must be set in production');
  }
  const databaseUrl = env.DATABASE_URL ?? (isProduction ? undefined : 'sqlite:./data/dev.sqlite');
  if (!databaseUrl) {
    throw new Error('DATABASE_URL must be set in production');
  }

  if (isProduction && !env.RESEND_API_KEY) {
    throw new Error('RESEND_API_KEY must be set in production');
  }
  if (isProduction && !env.APP_URL) {
    throw new Error('APP_URL must be set in production');
  }

  return {
    port: Number(env.PORT ?? 3000),
    databaseUrl,
    jwtSecret,
    isProduction,
    webDistDir: env.WEB_DIST_DIR ?? path.resolve(here, '../../../web/dist'),
    cardsDataDir: env.CARDS_DATA_DIR ?? path.resolve(here, '../../data'),
    loginRateLimit: {
      windowMinutes: Number(env.LOGIN_RATE_WINDOW_MINUTES ?? 15),
      maxPerAccount: Number(env.LOGIN_MAX_FAILED_PER_ACCOUNT ?? 5),
      maxPerIp: Number(env.LOGIN_MAX_FAILED_PER_IP ?? 20),
    },
    registerRateLimit: {
      windowMinutes: Number(env.REGISTER_RATE_WINDOW_MINUTES ?? 60),
      max: Number(env.REGISTER_MAX_PER_IP ?? 10),
    },
    leaderboardMinGames: Math.max(0, Number(env.LEADERBOARD_MIN_GAMES ?? 3)),
    eloKFactor: Number(env.ELO_K_FACTOR ?? 32),
    familiarity: {
      maxBonus: Number(env.FAMILIARITY_MAX_BONUS ?? 60),
      scaleGames: Number(env.FAMILIARITY_SCALE_GAMES ?? 10),
    },
    metaLeaderBonus: Number(env.META_LEADER_BONUS ?? 50),
    rematch: {
      freeGames: Number(env.REMATCH_FREE_GAMES ?? 3),
      decay: Number(env.REMATCH_DECAY ?? 0.8),
      minFactor: Number(env.REMATCH_MIN_FACTOR ?? 0.2),
      windowDays: Number(env.REMATCH_WINDOW_DAYS ?? 7),
    },
    matchAutoConfirmHours: Number(env.MATCH_AUTO_CONFIRM_HOURS ?? 24),
    alerts: {
      reportBurst: {
        count: Number(env.ALERT_REPORTS_COUNT ?? 4),
        hours: Number(env.ALERT_REPORTS_HOURS ?? 1),
      },
      autoConfirmedReports: {
        count: Number(env.ALERT_AUTO_CONFIRMED_COUNT ?? 3),
        hours: Number(env.ALERT_AUTO_CONFIRMED_HOURS ?? 7 * 24),
      },
      repeatedOpponent: {
        count: Number(env.ALERT_SAME_OPPONENT_COUNT ?? 6),
        hours: Number(env.ALERT_SAME_OPPONENT_HOURS ?? 24),
      },
    },
    appUrl: (env.APP_URL ?? 'http://localhost:5173').replace(/\/+$/, ''),
    resend: env.RESEND_API_KEY
      ? { apiKey: env.RESEND_API_KEY, from: env.EMAIL_FROM ?? 'SWU Leaderboard <onboarding@resend.dev>' }
      : undefined,
    admin:
      env.ADMIN_EMAIL && env.ADMIN_PASSWORD
        ? {
            email: env.ADMIN_EMAIL,
            password: env.ADMIN_PASSWORD,
            displayName: env.ADMIN_DISPLAY_NAME ?? 'Admin',
          }
        : undefined,
  };
}
