import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BADGES } from '@swu/shared';
import { Leaderboard } from '../../src/components/Leaderboard';
import { api, ApiRequestError } from '../../src/services/api';
import { makeSeason, makeStanding, mockMediaQuery } from '../support/utils';

const standings = [
  makeStanding({ rank: 1, userId: 'u1', displayName: 'Rey', rating: 1250, wins: 3, losses: 1, draws: 0, gamesPlayed: 4, leadersPlayed: 2 }),
  makeStanding({ rank: 2, userId: 'u2', displayName: 'Kylo', rating: 1200, wins: 1, losses: 1, draws: 1, gamesPlayed: 3 }),
  makeStanding({ rank: 3, userId: 'u3', displayName: 'Finn', rating: 1180, wins: 0, losses: 2, draws: 1, gamesPlayed: 3 }),
  makeStanding({ rank: 3, userId: 'u4', displayName: 'Poe', rating: 1180, gamesPlayed: 0 }),
  makeStanding({ rank: 5, userId: 'u5', displayName: 'Rose', rating: 1100, wins: 0, losses: 4, gamesPlayed: 4 }),
];

describe('Leaderboard', () => {
  it('shows the current season’s standings', async () => {
    vi.spyOn(api, 'getLeaderboard').mockResolvedValue({ unranked: [], minGames: 3, season: makeSeason({ name: 'Spark Cup' }), standings });
    render(<Leaderboard />);
    expect(screen.getByText('Loading leaderboard…')).toBeInTheDocument();

    const table = await screen.findByRole('table', { name: 'Leaderboard of Spark Cup' });
    expect(screen.getByRole('heading', { name: 'Spark Cup' })).toBeInTheDocument();
    expect(screen.getByText(`Since ${new Date('2026-01-01T00:00:00.000Z').toLocaleDateString()}`)).toBeInTheDocument();
    expect(within(table).getAllByRole('row')).toHaveLength(standings.length + 1);
    const rey = within(screen.getByTestId('leaderboard-Rey')).getAllByRole('cell').map((c) => c.textContent);
    expect(rey).toEqual(['1', 'Rey', '1250', '4', '2', '3 / 1 / 0']);
    expect(within(table).getByRole('columnheader', { name: 'Leaders' })).toHaveAttribute(
      'title',
      'Different leaders played this season',
    );
  });

  it('marks the top three players who have played', async () => {
    vi.spyOn(api, 'getLeaderboard').mockResolvedValue({ unranked: [], minGames: 3, season: makeSeason(), standings });
    render(<Leaderboard />);
    await screen.findByRole('table');
    expect(screen.getByTestId('leaderboard-Rey')).toHaveClass('leaderboard__top');
    expect(screen.getByTestId('leaderboard-Finn')).toHaveClass('leaderboard__top');
    // Rank 3 but no games yet.
    expect(screen.getByTestId('leaderboard-Poe')).not.toHaveClass('leaderboard__top');
    expect(screen.getByTestId('leaderboard-Rose')).not.toHaveClass('leaderboard__top');
  });

  it('highlights the logged-in player', async () => {
    vi.spyOn(api, 'getLeaderboard').mockResolvedValue({ unranked: [], minGames: 3, season: makeSeason(), standings });
    render(<Leaderboard highlightUserId="u2" />);
    const kylo = await screen.findByTestId('leaderboard-Kylo');
    expect(kylo).toHaveAttribute('aria-current', 'true');
    expect(kylo).toHaveClass('leaderboard__me');
    expect(screen.getByTestId('leaderboard-Rey')).not.toHaveAttribute('aria-current');
  });

  it('says when nobody is rated yet', async () => {
    vi.spyOn(api, 'getLeaderboard').mockResolvedValue({ unranked: [], minGames: 3, season: makeSeason(), standings: [] });
    render(<Leaderboard />);
    expect(await screen.findByText('No players yet.')).toBeInTheDocument();
  });

  it('says when no season is running', async () => {
    vi.spyOn(api, 'getLeaderboard').mockRejectedValue(new ApiRequestError(404, 'Season not found'));
    render(<Leaderboard />);
    expect(await screen.findByText('No season is running right now.')).toBeInTheDocument();
  });

  it('shows other errors', async () => {
    vi.spyOn(api, 'getLeaderboard').mockRejectedValue(new ApiRequestError(500, 'Internal server error'));
    render(<Leaderboard />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Internal server error');
  });

  it('shows variety badges next to the player, explained on hover', async () => {
    vi.spyOn(api, 'getLeaderboard').mockResolvedValue({
      unranked: [],
      minGames: 3,
      season: makeSeason(),
      standings: [makeStanding({ displayName: 'Rey', leadersPlayed: 5, badges: ['explorer', 'versatile'] }), makeStanding({ rank: 2, userId: 'u2', displayName: 'Kylo' })],
    });
    render(<Leaderboard />);
    const rey = await screen.findByTestId('leaderboard-Rey');
    expect(within(rey).getByText('Explorer')).toHaveAttribute('title', BADGES.explorer.description);
    expect(within(rey).getByText('Versatile')).toHaveAttribute('title', BADGES.versatile.description);
    expect(screen.getByTestId('leaderboard-Kylo').querySelector('.badge')).toBeNull();
  });

  it('explains how ratings are adjusted', async () => {
    vi.spyOn(api, 'getLeaderboard').mockResolvedValue({ unranked: [], minGames: 3, season: makeSeason(), standings });
    render(<Leaderboard />);
    expect(await screen.findByText(/Ratings take leader experience into account/)).toHaveTextContent(
      /same opponent many times/,
    );
  });

  describe('on phones', () => {
    it('opens a player’s details from their name or row, instead of showing badges inline', async () => {
      mockMediaQuery(true);
      vi.spyOn(api, 'getLeaderboard').mockResolvedValue({
        unranked: [],
        minGames: 3,
        season: makeSeason(),
        standings: [{ ...standings[0]!, badges: ['explorer'] }, ...standings.slice(1)],
      });
      render(<Leaderboard />);
      const user = userEvent.setup();

      expect(await screen.findByText('Tap a player to see their stats.')).toBeInTheDocument();
      expect(within(screen.getByTestId('leaderboard-Rey')).queryByText('Explorer')).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Rey' }));
      const dialog = screen.getByRole('dialog', { name: 'Rey' });
      expect(within(dialog).getByText('Explorer')).toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: 'Close' }));

      await user.click(within(screen.getByTestId('leaderboard-Kylo')).getByText('1200'));
      expect(screen.getByRole('dialog', { name: 'Kylo' })).toBeInTheDocument();
    });
  });

  describe('players without enough games', () => {
    const { rank: _rank, ...finn } = makeStanding({ userId: 'u9', displayName: 'Bodhi', rating: 1230, gamesPlayed: 1 });

    it('lists them under the table and opens their details', async () => {
      vi.spyOn(api, 'getLeaderboard').mockResolvedValue({ season: makeSeason(), standings, unranked: [finn], minGames: 3 });
      render(<Leaderboard highlightUserId="u9" />);
      const user = userEvent.setup();

      expect(await screen.findByRole('heading', { name: 'On the way' })).toBeInTheDocument();
      expect(screen.queryByTestId('leaderboard-Bodhi')).not.toBeInTheDocument();
      expect(screen.getByText('2 more games')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Bodhi, rating 1230, 1 of 3 games' }));
      const dialog = screen.getByRole('dialog', { name: 'Bodhi' });
      expect(within(dialog).getByText('Unranked')).toBeInTheDocument();
      expect(within(dialog).getByText('2 more confirmed games to appear on the leaderboard.')).toBeInTheDocument();
    });

    it('explains the minimum when nobody is ranked yet', async () => {
      vi.spyOn(api, 'getLeaderboard').mockResolvedValue({ season: makeSeason(), standings: [], unranked: [finn], minGames: 3 });
      render(<Leaderboard />);
      expect(
        await screen.findByText('No one is ranked yet: players need 3 confirmed games to appear here.'),
      ).toBeInTheDocument();
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
    });

    it('uses the singular for a minimum of one game', async () => {
      vi.spyOn(api, 'getLeaderboard').mockResolvedValue({ season: makeSeason(), standings: [], unranked: [finn], minGames: 1 });
      render(<Leaderboard />);
      expect(await screen.findByText('No one is ranked yet: players need 1 confirmed game to appear here.')).toBeInTheDocument();
    });
  });
});
