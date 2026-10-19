import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { findLeader } from '@swu/shared';
import { PopularLeaders } from '../../src/components/PopularLeaders';
import { api, ApiRequestError } from '../../src/services/api';
import { makeLeaderUsage, makeSeason, mockMediaQuery } from '../support/utils';

const leaders = [
  makeLeaderUsage({ rank: 1, leaderId: 'luke-skywalker-faithful-friend', games: 10, wins: 6, losses: 3, draws: 1, players: 4 }),
  makeLeaderUsage({ rank: 2, leaderId: 'darth-vader-dark-lord-of-the-sith', games: 5, wins: 1, losses: 4, draws: 0, players: 2 }),
];

describe('PopularLeaders', () => {
  it('ranks the season’s most played leaders with their stats', async () => {
    const get = vi.spyOn(api, 'getPopularLeaders').mockResolvedValue({ season: makeSeason(), leaders });
    render(<PopularLeaders limit={5} />);

    const table = await screen.findByRole('table', { name: 'Most played leaders in Season 1' });
    expect(get).toHaveBeenCalledWith(5);
    const luke = within(screen.getByTestId('popular-leader-luke-skywalker-faithful-friend')).getAllByRole('cell');
    expect(luke.map((c) => c.textContent)).toEqual([
      '1',
      `Luke Skywalker${findLeader('luke-skywalker-faithful-friend')!.subtitle.en}`,
      '10',
      '60%',
      '6 / 3 / 1',
      '4',
    ]);
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(screen.getByTestId('popular-leader-luke-skywalker-faithful-friend').querySelector('img')).toHaveAttribute(
      'src',
      '/cards/leaders/luke-skywalker-faithful-friend.webp',
    );
  });

  it('draws usage bars relative to the most played leader', async () => {
    vi.spyOn(api, 'getPopularLeaders').mockResolvedValue({ season: makeSeason(), leaders });
    render(<PopularLeaders />);
    await screen.findByRole('table');
    const bar = (id: string) => screen.getByTestId(`popular-leader-${id}`).querySelector<HTMLElement>('.popular-leaders__bar')!;
    expect(bar('luke-skywalker-faithful-friend').style.width).toBe('100%');
    expect(bar('darth-vader-dark-lord-of-the-sith').style.width).toBe('50%');
  });

  it('shows the id for leaders no longer in the catalog', async () => {
    vi.spyOn(api, 'getPopularLeaders').mockResolvedValue({
      season: makeSeason(),
      leaders: [makeLeaderUsage({ leaderId: 'leia-organa-defiant-princess' })],
    });
    render(<PopularLeaders />);
    expect(await screen.findByText('leia-organa-defiant-princess')).toBeInTheDocument();
  });

  it('says when there are no confirmed matches yet', async () => {
    vi.spyOn(api, 'getPopularLeaders').mockResolvedValue({ season: makeSeason(), leaders: [] });
    render(<PopularLeaders />);
    expect(await screen.findByText('No confirmed matches in Season 1 yet.')).toBeInTheDocument();
  });

  it('stays out of the way without a season, and shows other errors', async () => {
    vi.spyOn(api, 'getPopularLeaders').mockRejectedValueOnce(new ApiRequestError(404, 'Season not found'));
    const { container, unmount } = render(<PopularLeaders />);
    await vi.waitFor(() => expect(api.getPopularLeaders).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
    unmount();

    vi.spyOn(api, 'getPopularLeaders').mockRejectedValueOnce(new ApiRequestError(500, 'Internal server error'));
    render(<PopularLeaders />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Internal server error');
  });

  describe('on phones', () => {
    it('opens a leader’s details from its name', async () => {
      mockMediaQuery(true);
      vi.spyOn(api, 'getPopularLeaders').mockResolvedValue({ season: makeSeason(), leaders });
      render(<PopularLeaders />);
      const user = userEvent.setup();

      expect(await screen.findByText('Tap a leader to see its stats.')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Darth Vader' }));
      const dialog = screen.getByRole('dialog', { name: 'Darth Vader' });
      expect(within(dialog).getByText('Win rate').nextElementSibling).toHaveTextContent('20%');

      await user.click(within(dialog).getByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('also opens from a tap anywhere on the row', async () => {
      mockMediaQuery(true);
      vi.spyOn(api, 'getPopularLeaders').mockResolvedValue({ season: makeSeason(), leaders });
      render(<PopularLeaders />);
      await userEvent.setup().click(await screen.findByText('10'));
      expect(screen.getByRole('dialog', { name: 'Luke Skywalker' })).toBeInTheDocument();
    });
  });

  it('has no buttons or dialog on wide screens', async () => {
    vi.spyOn(api, 'getPopularLeaders').mockResolvedValue({ season: makeSeason(), leaders });
    render(<PopularLeaders />);
    await screen.findByRole('table');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByText('10'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
