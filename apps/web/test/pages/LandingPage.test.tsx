import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { LandingPage } from '../../src/pages/LandingPage';
import { api } from '../../src/services/api';
import { makeLeaderUsage, makeSeason, makeStanding } from '../support/utils';

describe('LandingPage', () => {
  it('invites visitors to create an account or log in', () => {
    vi.spyOn(api, 'getLeaderboard').mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, 'getPopularLeaders').mockReturnValue(new Promise(() => {}));
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Climb the leaderboard' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create account' })).toHaveAttribute('href', '/register');
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
  });

  it('shows the public leaderboard to visitors', async () => {
    vi.spyOn(api, 'getPopularLeaders').mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, 'getLeaderboard').mockResolvedValue({
      season: makeSeason(),
      standings: [makeStanding({ displayName: 'Rey', rating: 1250, wins: 3, gamesPlayed: 3 })],
    });
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('table', { name: 'Leaderboard of Season 1' })).toBeInTheDocument();
    expect(screen.getByTestId('leaderboard-Rey')).toHaveTextContent('1250');
  });

  it('fans out leader cards in the hero and shows the most played leaders', async () => {
    vi.spyOn(api, 'getLeaderboard').mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, 'getPopularLeaders').mockResolvedValue({ season: makeSeason(), leaders: [makeLeaderUsage()] });
    const { container } = render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    );
    const cards = container.querySelectorAll('.landing__card');
    expect(cards.length).toBeGreaterThan(0);
    expect(cards[0]).toHaveAttribute('src', '/cards/leaders/luke-skywalker-faithful-friend.webp');
    expect(container.querySelector('.landing__cards')).toHaveAttribute('aria-hidden', 'true');
    expect(await screen.findByRole('heading', { name: 'Most played leaders' })).toBeInTheDocument();
  });
});
