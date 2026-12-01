import { render, screen, within } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import type { Alert, LeaderUsage, Match, PublicUser, Season, Standing } from '@swu/shared';
import { App } from '../../src/App';
import { AuthProvider } from '../../src/context/AuthContext';
import { api, ApiRequestError } from '../../src/services/api';

export function makeSeason(overrides: Partial<Season> = {}): Season {
  return {
    id: 's1',
    name: 'Season 1',
    startingRating: 1200,
    startedAt: '2026-01-01T00:00:00.000Z',
    endedAt: null,
    isActive: true,
    leaderFamiliarity: true,
    ...overrides,
  };
}

export function makeStanding(overrides: Partial<Standing> = {}): Standing {
  return {
    rank: 1,
    userId: 'u1',
    displayName: 'Rey',
    rating: 1200,
    wins: 0,
    losses: 0,
    draws: 0,
    gamesPlayed: 0,
    leadersPlayed: 0,
    badges: [],
    ...overrides,
  };
}

export function makeMatch(overrides: Partial<Match> = {}): Match {
  return {
    id: 'm1',
    seasonId: 's1',
    playedAt: '2026-02-01T00:00:00.000Z',
    outcome: 'player1',
    status: 'confirmed',
    confirmedAt: '2026-02-01T01:00:00.000Z',
    confirmedBy: 'opponent',
    autoConfirmAt: null,
    rematchGames: 0,
    pointsPercent: 100,
    player1: {
      userId: 'u1',
      displayName: 'Rey',
      leaderId: 'luke-skywalker-faithful-friend',
      baseId: 'echo-base',
      ratingBefore: 1200,
      ratingAfter: 1216,
      leaderGames: 0,
      familiarityBonus: 0,
      metaLeader: false,
    },
    player2: {
      userId: 'u2',
      displayName: 'Kylo',
      leaderId: 'darth-vader-dark-lord-of-the-sith',
      baseId: 'command-center',
      ratingBefore: 1200,
      ratingAfter: 1184,
      leaderGames: 0,
      familiarityBonus: 0,
      metaLeader: false,
    },
    ...overrides,
  };
}

export function makeAlert(overrides: Partial<Alert> = {}): Alert {
  return {
    id: 'a1',
    type: 'report_burst',
    player: { id: 'u1', displayName: 'Rey' },
    otherPlayer: null,
    count: 5,
    windowHours: 1,
    createdAt: '2026-03-01T10:00:00.000Z',
    updatedAt: '2026-03-01T10:00:00.000Z',
    dismissedAt: null,
    dismissedBy: null,
    ...overrides,
  };
}

export function makeUser(overrides: Partial<PublicUser> = {}): PublicUser {
  return {
    id: 'u1',
    email: 'rey@example.com',
    displayName: 'Rey',
    role: 'player',
    status: 'approved',
    emailVerified: true,
    deactivatedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

/** Renders the full app at `route` with the session API returning `user` (or 401 when null). */
export function renderApp(route: string, user: PublicUser | null) {
  // Pages load these on mount; tests that care mock them before calling renderApp.
  if (!vi.isMockFunction(api.mySeasonResults)) vi.spyOn(api, 'mySeasonResults').mockResolvedValue({ results: [] });
  if (!vi.isMockFunction(api.myLeaders)) vi.spyOn(api, 'myLeaders').mockResolvedValue({ leaders: [] });
  if (!vi.isMockFunction(api.getPopularLeaders)) {
    vi.spyOn(api, 'getPopularLeaders').mockResolvedValue({ season: makeSeason(), leaders: [] });
  }
  if (!vi.isMockFunction(api.getMetaLeaders)) vi.spyOn(api, 'getMetaLeaders').mockResolvedValue({ leaderIds: [] });
  if (!vi.isMockFunction(api.getLeaderboard)) {
    vi.spyOn(api, 'getLeaderboard').mockResolvedValue({ unranked: [], minGames: 3, season: makeSeason(), standings: [] });
  }
  if (!vi.isMockFunction(api.listNotifications)) {
    vi.spyOn(api, 'listNotifications').mockResolvedValue({ notifications: [] });
  }

  if (user) {
    vi.spyOn(api, 'me').mockResolvedValue({ user });
  } else {
    vi.spyOn(api, 'me').mockRejectedValue(new ApiRequestError(401, 'Not authenticated'));
  }
  return render(
    <MemoryRouter initialEntries={[route]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

/**
 * Picks a card in a CardPicker: opens the picker labelled `label`, searches for `search` and clicks the card whose
 * accessible name starts with `cardName`.
 */
export async function pickCard(
  user: ReturnType<typeof userEvent.setup>,
  label: string,
  cardName: string,
  search = cardName.replace(/,/g, ''),
  container: HTMLElement = document.body,
) {
  await user.click(within(container).getByRole('button', { name: label }));
  const dialog = screen.getByRole('dialog', { name: label });
  await user.type(within(dialog).getByRole('searchbox'), search);
  const escaped = cardName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  await user.click(within(dialog).getByRole('button', { name: new RegExp(`^${escaped}(,|$)`) }));
}

/**
 * Makes window.matchMedia report `matches` for every query, or decide per query with a function. jsdom has no
 * matchMedia, so components using useMediaQuery see "no match" (desktop) unless a test calls this.
 * Returns a function that changes the answer and notifies listeners, like resizing the window.
 */
export function mockMediaQuery(matches: boolean | ((query: string) => boolean)) {
  let decide = typeof matches === 'function' ? matches : () => matches;
  const lists: { query: string; listeners: Set<() => void>; list: MediaQueryList }[] = [];
  vi.stubGlobal('matchMedia', (query: string) => {
    const entry = { query, listeners: new Set<() => void>() } as (typeof lists)[number];
    entry.list = {
      get matches() {
        return decide(query);
      },
      media: query,
      addEventListener: (_: string, fn: () => void) => entry.listeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => entry.listeners.delete(fn),
    } as unknown as MediaQueryList;
    lists.push(entry);
    return entry.list;
  });
  return (next: boolean | ((query: string) => boolean)) => {
    decide = typeof next === 'function' ? next : () => next;
    for (const entry of lists) entry.listeners.forEach((fn) => fn());
  };
}

export function makeLeaderUsage(overrides: Partial<LeaderUsage> = {}): LeaderUsage {
  return {
    rank: 1,
    leaderId: 'luke-skywalker-faithful-friend',
    games: 10,
    wins: 6,
    losses: 3,
    draws: 1,
    players: 4,
    ...overrides,
  };
}
