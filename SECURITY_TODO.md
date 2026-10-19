# Security & integrity TODO

Findings from code reviews on 2026-10-16 and 2026-10-17. Line references are from that snapshot. Code has
changed since then (e.g. `elo.ts`, `recalculation.service.ts`, new `familiarity.ts` / `variety.service.ts`), so
re-check each item against the current code before fixing it. Tick items off or delete them when done.

Priority: **P1** fix first · **P2** important · **P3** hardening / minor.

## P1

- [ ] **S3. Weak or example secrets accepted in production.** `apps/api/src/config/env.ts` accepts any
  `JWT_SECRET` (including `change-me-to-a-long-random-string` from `.env.example`) and any `ADMIN_PASSWORD`
  (`change-me-please`). A known secret lets anyone forge an admin token, and user ids are public (S5).
  Fix: in production, refuse to start with the example values or a `JWT_SECRET` shorter than 32 characters.
- [ ] **S1. Admins can act on their own matches.** `match.service.ts` `resolveDispute`, `updateMatch`,
  `voidMatch` don't check whether the admin played in the match: an admin can accept their own disputed win, flip
  a confirmed loss to a win, or void their losses. Fix: reject when the admin is `player1` or `player2`.
- [ ] **N1. Auto-confirm farms wins against inactive players.** Anyone can report a fake win against any active
  player; if the victim doesn't open the app within `MATCH_AUTO_CONFIRM_HOURS` (24h), it counts. Alerts (007) only
  detect it after the fact. Fix: add `users.last_seen_at` (updated in `requireAuth`, throttled ~5 min). In
  `confirmOverdueMatches`, auto-confirm only if the opponent was seen after `played_at`; otherwise escalate to
  admins (`disputed` or a new `unanswered` status).
- [ ] **N2. A deactivated or rejected opponent can't dispute, so their pending matches always auto-confirm.**
  The test `admin.routes.test.ts` "lets the deactivated player's pending matches still be answered" only covers a
  deactivated *reporter*. Fix: N1's last-seen check covers it; also expire or escalate pending matches when a user
  is deactivated or rejected.
- [ ] **#6 / S10. No limits on match reports.** `POST /matches` has no rate limit or cap. Spam floods victims'
  notifications, feeds N1, and each report takes the season lock. Fix: cap open pending reports per reporter
  (e.g. 5) and per pair (e.g. 2), checked inside the `reportMatch` transaction; also rate-limit
  confirm/dispute/`PATCH /account`.

- [ ] **F1. Leader choice is reporter-controlled and now moves points (review 2026-10-19).** Since leader
  familiarity (migration 008), each side's leader changes the expected result. The reporter picks *both* leaders.
  Reporting their own leader as one they never use (bonus 0) and the opponent's as their most-played (bonus up to
  60) gives about +3 points on a win and about -3 fewer on a loss (equal ratings, K=32: 19 instead of 16, -13
  instead of -16). Opponents rarely check the decks, and auto-confirm makes it stick. Fake reports with a rival's
  main leader also pump the rival's familiarity, so they gain less and lose more afterwards. Fix: the opponent
  picks or confirms their own leader on confirm; or ignore familiarity unless each side set its own leader.

## P2

- [ ] **F5. Heavier unauthenticated and per-request work.** `GET /api/leaderboard` (public, no limit) now loads
  every confirmed match of the season (`seasonVariety`). `GET /account/seasons` loads all matches for *every*
  season. Each recalculation also groups all matches of all other seasons (`leaderGamesOutsideSeason`) while
  holding the season lock. Fix: cache standings and variety; invalidate on recalculation; rate-limit the public
  endpoint.
- [ ] **S2. No audit log of admin actions.** Void, edit, resolve, approve, reject, deactivate, role change and
  season start aren't recorded with who did them. Fix: an `admin_actions` table written in the same transaction.
- [ ] **#20. Any admin can demote or deactivate any other admin**, including the seeded one. Consider protecting
  the owner account or requiring a second admin.
- [ ] **#3 / A1. Collusion and staying under alert thresholds.** Defaults allow 3 reports an hour, 2
  auto-confirmed wins a week and 5 games a day with the same opponent without any alert. Manual collusion never
  trips `auto_confirmed_reports`. Fix: the N1 / #6 caps, plus a cap on games per pair counted for rating
  (per day or season).
- [ ] **A2. A dismissed alert silences the player for a whole window.** `alert.service.ts` `raise()` skips new
  alerts until `windowHours` after the dismissed alert's `created_at` (up to 7 days for auto-confirm). Fix: count
  only activity after `dismissed_at` and re-raise when it reaches the threshold again.
- [ ] **A3. Season-end auto-confirms aren't checked.** `startNewSeason` calls `confirmOverdueMatches` but never
  `checkAfterAutoConfirm`, and the season is read-only afterwards.
- [ ] **S4. No rate limit on password change.** With a stolen session cookie, `PUT /account/password` lets an
  attacker brute-force `currentPassword` without limit. Fix: rate-limit it like login.
- [ ] **#16. JWTs can't be revoked.** Tokens last 7 days and survive logout and password change. Fix: add a
  `token_version` (or `password_changed_at`) to users, put it in the JWT and check it in `requireAuth`.
- [ ] **S6. Unverified sign-ups lock real owners out of their email.** Registering someone else's email leaves a
  pending account forever; the owner can't register and there's no reset. Resend can bomb the inbox (IP rotation
  bypasses the 3 per 15 min limit). Fix: delete unverified accounts after the 24h link expires.
- [ ] **S7. No password reset at all.** Add an email-based reset flow (reuse the verification token pattern).
- [ ] **N5. Admin seeding.** `seed.service.ts`: deactivating the seeded admin renames its email to `legacy_…`,
  so the next restart re-creates the admin from `ADMIN_PASSWORD`. If players hold both `Admin` and
  `Admin (admin)`, the second create throws and startup crash-loops. Fix: skip seeding when any admin exists;
  never throw on a name clash.
- [ ] **N3. An admin edit to a pending match doesn't restart the auto-confirm timer.** The timer runs from
  `played_at`; flipping a 23h-old pending result lets it auto-confirm before the opponent sees it. Fix: reset the
  timer (separate `reported_at` / `auto_confirm_at`) on edit.
- [ ] **N4 / #10. Admin void/edit racing a season start.** `assertSeasonActive` runs before the transaction;
  `voidMatch` and `updateMatch` can change and recalculate a just-ended season. Fix: re-check that the season is
  active inside the transaction, after `seasons.lock`.
- [ ] **S13. Resend sends mail to `legacy_` addresses (review 2026-10-19).** `emailVerification.service.ts`
  `resendEmailVerification` only checks `!emailVerified`, so for a deactivated, never-confirmed account anyone can
  POST its `legacy_<email>` and the app emails a real third-party mailbox (`legacy_john@gmail.com`). Now easier to
  find: the login page has an open "Didn't get the confirmation email?" form. Fix: skip `deactivatedAt` users there
  (the new admin resend already refuses them).
- [ ] **S5. The public leaderboard exposes user ids.** `GET /api/leaderboard` returns `Standing.userId` to anyone.
  Fix: omit ids publicly; consider whether names and ratings should be public; add caching or a rate limit.

## P3

- [ ] **S8. No security headers.** Add helmet: CSP, `frame-ancestors 'none'`, nosniff, Referrer-Policy, HSTS.
- [ ] **S9. `trust proxy 1` is hard-coded** (`app.ts`). Outside Railway's single proxy, clients can fake
  `X-Forwarded-For` and bypass all IP rate limits. Make it configurable. Rate-limit counters are in memory per
  instance (#19); use a shared store if scaled out.
- [ ] **N6 / S11. Display-name impersonation.** Uniqueness is `lower()` + trim only. Look-alike letters,
  zero-width and bidi characters (U+202E), double spaces and `legacy_` prefixes all pass. Renames are unlimited and
  freed names can be claimed immediately. Fix: NFKC-normalise, reject control/format characters and the
  `legacy_` prefix, limit rename frequency.
- [ ] **#17. Account enumeration.** Register answers 409 for taken emails and names; login is faster for unknown
  emails (no bcrypt).
- [ ] **N8 / S10. Full-season recalculation under one lock.** Every confirm, void, edit and auto-confirm replays
  the season while holding the season row lock; reports wait on it and the pool has 10 connections.
- [ ] **N7. Retroactive reordering.** Late confirmations or disputes resolved later slot in at report time and
  change the ratings of players who weren't in that match. Document it in the UI, or bound how late a match can
  count.
- [ ] **A4. Duplicate open alerts.** `raise()` checks then creates outside a transaction, and there's no unique
  index for open alerts.
- [ ] **A5. Victims appear in `repeated_opponent` alerts.** Show who reported each match so admins don't act
  against the victim.
- [ ] **A6. Config numbers aren't validated.** `Number(env.X)` can give NaN or 0. A bad `ALERT_*` value disables
  that alert or fires it on every report; a bad `MATCH_AUTO_CONFIRM_HOURS` makes `toISOString()` throw, breaking
  auto-confirm and `startNewSeason`. Fix: validate the config with Zod at startup.
- [x] **#8. Rounding can create a point.** Fixed 2026-10-19: `rateGame` rounds the delta once. Leftover: at an
  exact .5, `Math.round` always favours player1 (the reporter). Negligible; only with odd K.
- [ ] **F2. Familiarity never decays and spans seasons.** Players who main one leader are permanently expected to
  do better (they gain less and lose more), which rewards rotating leaders. A design decision, but it is the
  incentive F1 exploits.
- [ ] **F3. The "hidden" bonus is public.** `leaderGames` and `familiarityBonus` are in every match JSON
  (`toPublicMatch` spreads the player), so players can plan around them. Drop them for non-admins if hidden is
  intended.
- [ ] **F4. Badges come from self-reported leaders.** Explorer and Versatile and the public `leadersPlayed` can be
  farmed with a colluder or fake auto-confirmed reports (F1, N1). Cosmetic, but shown on the public leaderboard.
- [ ] **F6. Malformed `FAMILIARITY_*` config breaks ratings.** A NaN `maxBonus` passes the `<= 0` guard and returns
  NaN, so ratings become NaN, the database write fails, and the startup recalculation throws (crash loop). Huge
  values are accepted too. Part of A6: validate the config.
- [ ] **F7. Deploying 008 changes every active-season rating.** The startup recalculation (N9) applies familiarity
  to the whole active season on the first start. Warn players and back up first.
- [ ] **F8. Recalculating an ended season counts games from later seasons.** `leaderGamesOutsideSeason` uses
  `season_id != seasonId`, so future seasons count. Only reachable through the N4 race today.
- [ ] **#9. No rating floor or ceiling from games.** `RATING_MIN`/`RATING_MAX` only apply to a season's starting
  rating.
- [ ] **N9. The first start after an upgrade rewrites ratings.** `server.ts` recalculates the active season on
  every start. Check production data before deploying a change to the rating rules.
- [ ] **S12. Minor.** Logout can be forced cross-site (`POST /auth/logout`); bcrypt only uses the first 72 bytes
  (the validator allows 128 characters); `/api/health` shows whether the database is down; the cookie doesn't use
  the `__Host-` prefix.

## Tests to add

- [ ] Auto-confirm vs an opponent who wasn't seen / was deactivated / was rejected (N1, N2)
- [ ] Report caps per reporter and per pair (#6)
- [ ] Admin acting on their own match is rejected (S1)
- [ ] Admin edit to a pending match resets the timer (N3)
- [ ] Void/edit racing a season start (N4)
- [ ] Seeding after the admin is deactivated, or with both names taken (N5)
- [ ] Alert service: re-raise after dismissal, season-end path (A2, A3). Basic threshold and endpoint tests were
  added 2026-10-19 (A7 mostly done).
- [ ] Reporter-chosen leaders can't skew points (F1); familiarity config validation (F6)
- [ ] Display-name normalisation (N6)
- [ ] Production refuses weak secrets (S3)
- [ ] Public resend skips deactivated accounts (S13)
