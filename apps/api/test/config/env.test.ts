import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config/env.js';

const PRODUCTION = {
  NODE_ENV: 'production',
  JWT_SECRET: 'secret',
  DATABASE_URL: 'postgres://db',
  RESEND_API_KEY: 're_key',
  APP_URL: 'https://swu.example.com',
};

describe('loadConfig', () => {
  it('has development defaults', () => {
    const config = loadConfig({});
    expect(config).toMatchObject({
      port: 3000,
      databaseUrl: 'sqlite:./data/dev.sqlite',
      jwtSecret: 'dev-only-secret',
      isProduction: false,
      loginRateLimit: { windowMinutes: 15, maxPerAccount: 5, maxPerIp: 20 },
      registerRateLimit: { windowMinutes: 60, max: 10 },
      leaderboardMinGames: 3,
      eloKFactor: 32,
      familiarity: { maxBonus: 60, scaleGames: 10 },
      metaLeaderBonus: 50,
      rematch: { freeGames: 3, decay: 0.8, minFactor: 0.2, windowDays: 7 },
      matchAutoConfirmHours: 24,
      alerts: {
        reportBurst: { count: 4, hours: 1 },
        autoConfirmedReports: { count: 3, hours: 168 },
        repeatedOpponent: { count: 6, hours: 24 },
      },
      appUrl: 'http://localhost:5173',
    });
    expect(config.resend).toBeUndefined();
    expect(config.admin).toBeUndefined();
    expect(config.webDistDir).toMatch(/web[\\/]dist$/);
    expect(config.cardsDataDir).toMatch(/api[\\/]data$/);
  });

  it('reads numbers and settings from the environment', () => {
    const config = loadConfig({
      PORT: '8080',
      LOGIN_RATE_WINDOW_MINUTES: '5',
      LOGIN_MAX_FAILED_PER_ACCOUNT: '2',
      LOGIN_MAX_FAILED_PER_IP: '9',
      ELO_K_FACTOR: '24',
      REGISTER_RATE_WINDOW_MINUTES: '30',
      REGISTER_MAX_PER_IP: '3',
      LEADERBOARD_MIN_GAMES: '5',
      MATCH_AUTO_CONFIRM_HOURS: '48',
      FAMILIARITY_MAX_BONUS: '40',
      FAMILIARITY_SCALE_GAMES: '5',
      META_LEADER_BONUS: '25',
      REMATCH_FREE_GAMES: '2',
      REMATCH_DECAY: '0.5',
      REMATCH_MIN_FACTOR: '0.1',
      REMATCH_WINDOW_DAYS: '3',
      ALERT_REPORTS_COUNT: '10',
      ALERT_REPORTS_HOURS: '2',
      ALERT_AUTO_CONFIRMED_COUNT: '5',
      ALERT_AUTO_CONFIRMED_HOURS: '72',
      ALERT_SAME_OPPONENT_COUNT: '8',
      ALERT_SAME_OPPONENT_HOURS: '12',
      WEB_DIST_DIR: '/srv/web',
      CARDS_DATA_DIR: '/srv/cards',
    });
    expect(config.port).toBe(8080);
    expect(config.loginRateLimit).toEqual({ windowMinutes: 5, maxPerAccount: 2, maxPerIp: 9 });
    expect(config.eloKFactor).toBe(24);
    expect(config.registerRateLimit).toEqual({ windowMinutes: 30, max: 3 });
    expect(config.leaderboardMinGames).toBe(5);
    expect(config.matchAutoConfirmHours).toBe(48);
    expect(config.familiarity).toEqual({ maxBonus: 40, scaleGames: 5 });
    expect(config.metaLeaderBonus).toBe(25);
    expect(config.rematch).toEqual({ freeGames: 2, decay: 0.5, minFactor: 0.1, windowDays: 3 });
    expect(config.alerts).toEqual({
      reportBurst: { count: 10, hours: 2 },
      autoConfirmedReports: { count: 5, hours: 72 },
      repeatedOpponent: { count: 8, hours: 12 },
    });
    expect(config.webDistDir).toBe('/srv/web');
    expect(config.cardsDataDir).toBe('/srv/cards');
  });

  it('never uses a negative minimum number of games', () => {
    expect(loadConfig({ LEADERBOARD_MIN_GAMES: '-2' }).leaderboardMinGames).toBe(0);
    expect(loadConfig({ LEADERBOARD_MIN_GAMES: '0' }).leaderboardMinGames).toBe(0);
  });

  it('strips trailing slashes from APP_URL', () => {
    expect(loadConfig({ APP_URL: 'https://swu.example.com//' }).appUrl).toBe('https://swu.example.com');
  });

  it('configures Resend with a default sender', () => {
    expect(loadConfig({ RESEND_API_KEY: 're_key' }).resend).toEqual({
      apiKey: 're_key',
      from: 'SWU Leaderboard <onboarding@resend.dev>',
    });
    expect(loadConfig({ RESEND_API_KEY: 're_key', EMAIL_FROM: 'a@b.co' }).resend?.from).toBe('a@b.co');
  });

  it('only configures the admin when both email and password are set', () => {
    expect(loadConfig({ ADMIN_EMAIL: 'admin@example.com' }).admin).toBeUndefined();
    expect(loadConfig({ ADMIN_EMAIL: 'admin@example.com', ADMIN_PASSWORD: 'pw' }).admin).toEqual({
      email: 'admin@example.com',
      password: 'pw',
      displayName: 'Admin',
    });
  });

  it('accepts a complete production environment', () => {
    expect(loadConfig(PRODUCTION).isProduction).toBe(true);
  });

  it.each(['JWT_SECRET', 'DATABASE_URL', 'RESEND_API_KEY', 'APP_URL'] as const)(
    'requires %s in production',
    (name) => {
      const env: NodeJS.ProcessEnv = { ...PRODUCTION };
      delete env[name];
      expect(() => loadConfig(env)).toThrow(`${name} must be set in production`);
    },
  );
});
