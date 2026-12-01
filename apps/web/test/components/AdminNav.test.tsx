import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../../src/services/api';
import { makeSeason, makeUser, renderApp } from '../support/utils';

const admin = makeUser({ role: 'admin' });

describe('AdminNav', () => {
  it('switches between the users and seasons sections', async () => {
    vi.spyOn(api, 'listUsers').mockResolvedValue({ users: [] });
    vi.spyOn(api, 'listSeasons').mockResolvedValue({ seasons: [makeSeason()] });
    vi.spyOn(api, 'getStandings').mockResolvedValue({ unranked: [], minGames: 3, season: makeSeason(), standings: [] });
    renderApp('/admin', admin);
    const user = userEvent.setup();

    await screen.findByRole('navigation', { name: 'Admin sections' });
    expect(screen.getByRole('link', { name: 'Users' })).toHaveClass('active');

    await user.click(screen.getByRole('link', { name: 'Seasons' }));
    expect(await screen.findByRole('heading', { name: 'Current season' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Admin sections' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Seasons' })).toHaveClass('active');
  });

  it('links to the alerts section', async () => {
    vi.spyOn(api, 'listUsers').mockResolvedValue({ users: [] });
    vi.spyOn(api, 'listAlerts').mockResolvedValue({ alerts: [] });
    renderApp('/admin', admin);

    await userEvent.setup().click(await screen.findByRole('link', { name: 'Alerts' }));
    expect(await screen.findByText('No open alerts.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Alerts' })).toHaveClass('active');
  });

  it('links to the cards section', async () => {
    vi.spyOn(api, 'listUsers').mockResolvedValue({ users: [] });
    vi.spyOn(api, 'getCardCatalogStatus').mockResolvedValue({
      exists: true,
      leaderCount: 1,
      baseCount: 2,
      updatedAt: 'unknown',
    });
    renderApp('/admin', admin);

    await userEvent.setup().click(await screen.findByRole('link', { name: 'Cards' }));
    expect(await screen.findByRole('heading', { name: 'Card catalog' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cards' })).toHaveClass('active');
  });
});
