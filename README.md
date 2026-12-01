# SWU Leaderboard

Monorepo (npm workspaces), TypeScript everywhere.

| Path | What |
| --- | --- |
| `apps/api` | Express 5 API with SQL via Kysely (Postgres in production, SQLite in development). In production it also serves the built web app. |
| `apps/web` | React 19 + Vite + Less SPA. |
| `packages/shared` | Types and constants shared by API and web. |
| `e2e` | Playwright acceptance tests against the real app and an in-memory SQLite database. |

### Folder layout

Code is grouped by layer. Each app's `test/` folder mirrors its `src/` folder: the tests for `src/x/y.ts` live in `test/x/y.test.ts`. Shared test setup lives in `test/support/`.

```
apps/api/src/
  app.ts, server.ts   Express app factory and process entry point
  config/             environment config
  routes/             URL to middleware + controller wiring (index.ts mounts /api)
  controllers/        parse and validate the request, call services, shape the response
  services/           business rules (auth, users, email verification, mailer, seed)
  db/                 connection (Postgres or SQLite), table types, migrations
  repositories/       all SQL queries, returning models
  models/             domain types and row mapping
  middleware/         auth, rate limiting, error handler
  validators/         Zod request schemas
  templates/          email templates
  utils/              small helpers (HttpError, password hashing, JWT)
  types/              shared TypeScript types

apps/web/src/
  App.tsx, main.tsx   routes and entry point
  pages/              one component per route, with its .less file next to it
  components/         shared UI (Layout, RequireAuth)
  context/            React context providers
  hooks/              custom hooks (useAuth)
  services/           API client
  styles/             global Less and variables

e2e/
  specs/              one spec per feature (landing, registration, login, account, admin, seasons, matches)
  support/            test server (with test-only /__e2e routes to reset data, read emails, create users), fixtures and helpers
```

## Features (iteration 1)

- Visitors see a landing page prompting them to create an account.
- Display names are unique (ignoring case). Emails cannot be changed once the account exists.
- **Users are never deleted**, because deleting would also delete their matches and change other players' ratings at the next recalculation. Admins **deactivate** accounts instead: the user can no longer log in, is not offered as an opponent, is left out of live standings and new seasons, and their email and display name get a `legacy_` prefix so new accounts can use them. Their matches and ratings stay as they were.
- Sign-ups are rate limited per IP (10 per hour by default, `REGISTER_MAX_PER_IP` / `REGISTER_RATE_WINDOW_MINUTES`); over the limit the user sees "Please try again later".
- Registering creates a **pending** `player` account and emails a confirmation link (valid 24h). The user must confirm their email before an admin can approve the account, and cannot log in until approved. A new link can be requested from the sign-up confirmation screen, the login page ("Didn't get the confirmation email?", no password needed) and the page of an expired link; admins can also resend it or mark the email as confirmed from Admin → Users.
- When an admin approves an account, the user gets an "account approved" email.
- Logged-in users see an empty home page and an **Account** panel (edit email / display name, change password).
- Admins also get an **Admin** panel: filter users by status, approve / reject requests, edit display name, role and status, deactivate users. Admins cannot demote, reject or deactivate themselves.
- Auth uses a JWT in an `httpOnly` cookie. The user is reloaded on each request, so role and status changes apply immediately.
- **Seasons and ELO ratings**: every approved player has a rating in the active season (starting at 1200 by default). Admins can start a new season from **Admin → Seasons**, which ends the current one and resets every approved player to the new season's starting rating. Ended seasons are kept read-only as history. Players see their rating, rank and record for each season on their Account page. Players approved mid-season join the active season at its starting rating. The first season is created on first start.
- **Leader familiarity**: when a game is rated, each player gets a hidden bonus for the confirmed games they already played with that leader this season: `60 × (1 − e^(−games/10))`, so about +24 after 5 games and +38 after 10 (`FAMILIARITY_MAX_BONUS`, `FAMILIARITY_SCALE_GAMES`; set the max to 0 to turn it off everywhere). Admins can also turn it on or off per season in Admin → Seasons (when starting a season, or for the current one); changing it recalculates the whole season. The bonus only changes the expected result: a specialist who beats someone new to their leader gains fewer points, and an upset by the newcomer gains more; equally experienced players cancel out. Matches show the bonuses used ("Leader experience: +38 vs +4").
- Both adjustments reset every season: a new season starts everyone with no leader experience and no rematch history.
- **META leaders**: admins pick a global list of META leaders in Admin → META; the list is public (`GET /api/leaderboard/meta`) and shown on the home page. Playing a META leader gives a hidden rating bonus of `META_LEADER_BONUS` points (default 50, 0 turns it off) that works like leader familiarity: a META player beating a non-META one gains fewer points, an upset gains more, and two META leaders cancel out. Each match records whether its leaders were META when it was reported, so changing the list only affects later matches (an admin changing a match's leader re-checks that leader against the current list). Matches show a META tag on those leaders.
- **Rematch dampening**: games against an opponent you already played a lot recently are worth fewer points. Counting confirmed games between the two players in the last 7 days (same season), the first 3 count fully, then each game's points are ×0.8 once more (×0.8, ×0.64, ×0.51, …) down to ×0.2. It applies to both players, so the loser also loses less and ratings stay zero-sum. Settings: `REMATCH_FREE_GAMES`, `REMATCH_DECAY` (1 turns it off), `REMATCH_MIN_FACTOR`, `REMATCH_WINDOW_DAYS`. Matches show it ("Rematch (game 5 recently): points ×64%").
- **Minimum games**: a player appears in a season's standings once they have 3 confirmed games (`LEADERBOARD_MIN_GAMES`); positions are counted among ranked players only. Everyone else is listed under the table as **On the way**, with their rating and progress towards the minimum (tap a name for details). Admins see all players in Admin → Seasons, unranked ones without a position.
- **Most played leaders**: the home page (public) also ranks the current season's leaders by games played in confirmed matches, with win rate, W / L / D and how many players used each (`GET /api/leaderboard/leaders?limit=10`).
- **Variety recognition**: the leaderboard shows how many different leaders each player used this season, with the **Explorer** (5+ leaders played) and **Versatile** (wins with 3+ leaders) badges. The account page lists the player's record per leader.
- **Ratings are always calculated from the matches.** The season is replayed from scratch (every player at the starting rating, confirmed matches applied in report order) whenever a match is confirmed, edited or voided, so every later match's points update too. Ratings cannot be edited by hand; admins correct a match instead.
- **Match reporting** (**Matches** page): a player reports a game with their leader and base, the opponent (any approved player), the opponent's leader and base, and the result (win, loss or draw). The points are calculated at report time from both players' current ratings (K factor 32, `ELO_K_FACTOR`) and shown, but the match starts as **pending** and does not count yet.
- **Confirmation**: the opponent sees the match in their **Notifications** (bell in the header, with a count) and chooses **Confirm** or **Report**. Confirming makes it count. Reporting marks it **disputed** (warning icon): it does not count and admins are notified. A pending match the opponent does not answer **confirms itself after 24 hours** (`MATCH_AUTO_CONFIRM_HOURS`), checked every 5 minutes.
- **Admin decisions**: admins see disputed matches in their notifications and in **Admin → Matches**, and can **Accept result** or **Discard match**. They can also **edit** a match's result and decks, or **void** a confirmed match. Voided and discarded matches are kept for the record.
- **Suspicious activity alerts** for admins (in their notifications and in **Admin → Alerts**): a player reporting 4+ matches within an hour, 3+ of a player's reports auto-confirmed within 7 days, or the same two players playing 6+ matches within 24 hours. Thresholds are configurable (`ALERT_*` in `.env.example`). New activity updates an open alert instead of creating duplicates; after an admin dismisses one, it only comes back once a full window has passed.
- Notifications are derived from match status, so they disappear once handled; nothing is emailed. When a new season starts, its unconfirmed and disputed matches expire.
- Leaders and bases are picked from a card catalog by searching (English or Spanish name, subtitle, set, aspect) or by clicking the card image. Card names follow the browser language (Spanish for `es-*`, English otherwise).
- Failed logins are rate limited: 5 per IP + email and 20 per IP within 15 minutes (configurable via `LOGIN_*` env vars). Successful logins don't count. Counters are in memory, so they reset on restart and assume a single instance.
- The first admin is created on startup from `ADMIN_EMAIL` / `ADMIN_PASSWORD` if no user with that email exists.

## Local development

```sh
cp .env.example .env
npm install
npm run dev                 # API on :3000, web on :5173 (proxies /api)
```

Open http://localhost:5173 and log in with the admin from `.env`.

The development database is a SQLite file at `apps/api/data/dev.sqlite`, created and migrated on start. Delete the file to start over.

### Sample data

```sh
npm run db:seed             # fill the dev database with sample players, seasons and matches
npm run db:seed -- --reset  # replace the sample data (refuses without it once matches exist)
```

`scripts/seed-dev.ts` creates 14 players with made-up usernames (`<username>@dev.test`, password `password123`, e.g. `nightowl_88@dev.test`), pending, unconfirmed, rejected and deactivated sign-ups, an ended Season 1 and an active Season 2 with about 270 matches (confirmed, auto-confirmed, pending, disputed, discarded, voided) and a couple of suspicious-activity alerts. Accounts that are not `@dev.test`, like your own admin, are kept. It only runs against SQLite.

### Database

- `DATABASE_URL` picks the database: `sqlite:<file>` (or `sqlite::memory:`) or `postgres://...`.
- The API runs pending migrations on every start. Migrations live in `apps/api/src/db/migrations/`. Add a new numbered file and register it in `index.ts`; never edit one that has shipped.
- Queries are written once with Kysely and run on both databases. Booleans are written as 0/1 and timestamps as ISO strings so both behave the same.
- To try Postgres locally: `docker compose up -d`, then `DATABASE_URL=postgres://postgres:postgres@localhost:5432/swu npm run dev`.

Without `RESEND_API_KEY`, emails (including confirmation links) are printed in the API console.

## Card catalog

Leaders and bases (names and text in English and Spanish, set, aspects, HP, images) come from the official Star Wars: Unlimited card database. Sync them manually, e.g. when a new set is released:

```sh
npm run cards:fetch                 # update the data, download missing images
npm run cards:fetch -- --force      # re-download every image
npm run cards:fetch -- --no-images  # data only
```

The script (`scripts/fetch-cards.ts`, not part of the API) regenerates `packages/shared/src/cards.data.ts` and writes 300 px WebP images to `apps/web/public/cards/`. Only the original printing of each card is kept (no alternate art, no reprints). Card ids are slugs of the English name, e.g. `luke-skywalker-faithful-friend`; matches store them, so they stay stable between syncs. When a later set reuses a base name, that base gets a set suffix (`mos-eisley-hmw`). Card names, text and images are © Lucasfilm Ltd. / Fantasy Flight Games.

## Tests

```sh
npm test            # unit + API integration tests (Vitest; API uses in-memory SQLite)
npm run test:e2e    # Playwright acceptance tests (builds web, boots app on :4173)
npm run typecheck
```

To run the API tests against Postgres (what production uses):

```sh
docker compose up -d
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/swu_test npm test -w @swu/api
CI=1 E2E_DATABASE_URL=postgres://postgres:postgres@localhost:5432/swu_e2e npm run test:e2e   # needs an empty swu_e2e database
```

First Playwright run: `npx playwright install chromium`.

## Deploying to Railway

1. Create a project and add the **PostgreSQL** database service.
2. Add a service from this repo. Railway picks up `railway.json` and builds the `Dockerfile`; health check is `/api/health`.
3. Set variables on the app service:
   - `DATABASE_URL` = `${{Postgres.DATABASE_URL}}` (reference variable; tables are created on first start)
   - `JWT_SECRET` = long random string
   - `ADMIN_EMAIL`, `ADMIN_PASSWORD` (and optionally `ADMIN_DISPLAY_NAME`) for the first admin
   - `APP_URL` = `https://${{RAILWAY_PUBLIC_DOMAIN}}` (used for links in emails)
   - `RESEND_API_KEY` from https://resend.com, and `EMAIL_FROM` with an address on a domain you verified in Resend. Without a verified domain Resend only lets you send from `onboarding@resend.dev` to your own address.
   - `NODE_ENV=production` is already set in the image; `PORT` is injected by Railway.
4. Generate a public domain for the service (before the first deploy, so `APP_URL` resolves).

After the first deploy you can remove `ADMIN_PASSWORD`; the admin is only created when missing.
