import type { AlertType } from '@swu/shared';
import type { Match } from '../models/match.model.js';
import type { AlertWithNames } from '../models/alert.model.js';
import { HttpError } from '../utils/httpError.js';
import type { AppContext } from '../types/context.js';

const HOUR_MS = 60 * 60 * 1000;

/**
 * Opens an alert, or adds to the open one with the same type and players. After an admin dismisses an alert,
 * the same activity only raises a new one once a full window has passed since the dismissed alert was created,
 * so a dismissal is not undone by the very next report.
 */
async function raise(
  type: AlertType,
  userId: string,
  otherUserId: string | null,
  count: number,
  windowHours: number,
  ctx: AppContext,
): Promise<void> {
  const latest = await ctx.alerts.findLatest(type, userId, otherUserId);
  if (latest && !latest.dismissedAt) {
    if (count > latest.count) await ctx.alerts.touch(latest.id, count);
    return;
  }
  if (latest && Date.now() - latest.createdAt.getTime() < windowHours * HOUR_MS) return;
  await ctx.alerts.create({ type, userId, otherUserId, count, windowHours });
}

/** Never lets a failed check break the action that triggered it. */
async function safely(check: () => Promise<void>): Promise<void> {
  try {
    await check();
  } catch (err) {
    console.error('Suspicious activity check failed', err);
  }
}

/** Checks a reporter's report rate and how often they play the same opponent. Call after a report. */
export async function checkAfterReport(match: Match, ctx: AppContext, now = new Date()): Promise<void> {
  const { reportBurst, repeatedOpponent } = ctx.config.alerts;
  const reporter = match.player1.userId;
  const opponent = match.player2.userId;

  await safely(async () => {
    const reports = await ctx.matches.countReportedSince(reporter, new Date(now.getTime() - reportBurst.hours * HOUR_MS));
    if (reports >= reportBurst.count) await raise('report_burst', reporter, null, reports, reportBurst.hours, ctx);
  });

  await safely(async () => {
    const since = new Date(now.getTime() - repeatedOpponent.hours * HOUR_MS);
    const games = await ctx.matches.countBetweenSince(reporter, opponent, since);
    if (games >= repeatedOpponent.count) {
      // The pair is stored in a fixed order so A-vs-B and B-vs-A share one alert.
      const [a, b] = [reporter, opponent].sort();
      await raise('repeated_opponent', a!, b!, games, repeatedOpponent.hours, ctx);
    }
  });
}

/** Checks how many of these reporters' matches were confirmed only by the timeout. Call after auto-confirming. */
export async function checkAfterAutoConfirm(reporterIds: string[], ctx: AppContext, now = new Date()): Promise<void> {
  const { autoConfirmedReports } = ctx.config.alerts;
  const since = new Date(now.getTime() - autoConfirmedReports.hours * HOUR_MS);
  for (const reporter of new Set(reporterIds)) {
    await safely(async () => {
      const count = await ctx.matches.countAutoConfirmedReportsSince(reporter, since);
      if (count >= autoConfirmedReports.count) {
        await raise('auto_confirmed_reports', reporter, null, count, autoConfirmedReports.hours, ctx);
      }
    });
  }
}

export function listAlerts(filter: { open?: boolean }, ctx: AppContext): Promise<AlertWithNames[]> {
  return ctx.alerts.list(filter);
}

export async function dismissAlert(id: string, adminId: string, ctx: AppContext): Promise<AlertWithNames> {
  const alert = await ctx.alerts.findById(id);
  if (!alert) throw new HttpError(404, 'Alert not found');
  if (!(await ctx.alerts.dismiss(id, adminId))) throw new HttpError(409, 'This alert was already dismissed');
  return (await ctx.alerts.list({ ids: [id] }))[0]!;
}
