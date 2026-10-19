import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { api } from '../../src/services/api';
import { makeLeaderUsage, makeSeason, makeStanding, makeUser, renderApp } from '../support/utils';

describe('HomePage', () => {
  it('shows the leaderboard with the player’s own row highlighted', async () => {
    vi.spyOn(api, 'getLeaderboard').mockResolvedValue({
      unranked: [],
      minGames: 3,
      season: makeSeason(),
      standings: [
        makeStanding({ userId: 'u2', displayName: 'Kylo', rating: 1216 }),
        makeStanding({ rank: 2, userId: 'u1', displayName: 'Rey', rating: 1184 }),
      ],
    });
    renderApp('/', makeUser({ id: 'u1' }));

    expect(await screen.findByTestId('leaderboard-Rey')).toHaveAttribute('aria-current', 'true');
    expect(screen.getByTestId('leaderboard-Kylo')).not.toHaveAttribute('aria-current');
  });

  it('also shows the most played leaders', async () => {
    vi.spyOn(api, 'getPopularLeaders').mockResolvedValue({ season: makeSeason(), leaders: [makeLeaderUsage()] });
    renderApp('/', makeUser());
    expect(await screen.findByRole('table', { name: 'Most played leaders in Season 1' })).toBeInTheDocument();
  });
});
