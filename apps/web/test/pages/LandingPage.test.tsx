import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { LEADERS } from '@swu/shared';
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
      unranked: [],
      minGames: 3,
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
    // Five random leaders from the catalog, all different.
    const images = [...container.querySelectorAll('.landing__card')].map((img) => img.getAttribute('src'));
    expect(images).toHaveLength(5);
    expect(new Set(images).size).toBe(5);
    const catalog = new Set(LEADERS.map((l) => l.image));
    expect(images.every((src) => catalog.has(src!))).toBe(true);
    expect(container.querySelector('.landing__cards')).toHaveAttribute('aria-hidden', 'true');
    expect(await screen.findByRole('heading', { name: 'Most played leaders' })).toBeInTheDocument();
  });

  it('fans the hero cards out around the middle one', () => {
    vi.spyOn(api, 'getLeaderboard').mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, 'getPopularLeaders').mockReturnValue(new Promise(() => {}));
    const { container } = render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    );
    const offsets = [...container.querySelectorAll<HTMLElement>('.landing__card')].map((img) => img.style.getPropertyValue('--i'));
    expect(offsets).toEqual(['-2', '-1', '0', '1', '2']);
  });
});
