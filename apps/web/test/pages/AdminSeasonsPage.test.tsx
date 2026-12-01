import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api, ApiRequestError } from '../../src/services/api';
import { makeSeason, makeStanding, makeUser, renderApp } from '../support/utils';

const admin = makeUser({ id: 'admin', role: 'admin' });
const current = makeSeason({ id: 's2', name: 'Season 2', startingRating: 1000 });
const past = makeSeason({ id: 's1', name: 'Season 1', isActive: false, endedAt: '2026-06-01T00:00:00.000Z' });
const standings = [
  makeStanding({ userId: 'u1', displayName: 'Rey', rating: 1300, wins: 3, gamesPlayed: 3 }),
  makeStanding({ rank: 2, userId: 'u2', displayName: 'Finn', rating: 1000 }),
];

function mockSeasons() {
  vi.spyOn(api, 'listSeasons').mockResolvedValue({ seasons: [current, past] });
  return vi.spyOn(api, 'getStandings').mockImplementation(async (id) =>
    id === 's2' ? { season: current, standings, unranked: [], minGames: 3 } : { season: past, standings: [makeStanding({ rating: 1700 })], unranked: [], minGames: 3 },
  );
}

describe('AdminSeasonsPage', () => {
  it('is only for admins', async () => {
    renderApp('/admin/seasons', makeUser());
    expect(await screen.findByTestId('home')).toBeInTheDocument();
  });

  it('shows the current season and its standings', async () => {
    mockSeasons();
    renderApp('/admin/seasons', admin);

    expect(await screen.findByText(/starting rating\s*1000/)).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: 'Standings of Season 2' });
    expect(within(table).getByTestId('standing-Rey')).toHaveTextContent('1Rey1300300');
  });

  it('shows an old season, read-only', async () => {
    const getStandings = mockSeasons();
    renderApp('/admin/seasons', admin);
    const user = userEvent.setup();

    await screen.findByRole('table', { name: 'Standings of Season 2' });
    await user.selectOptions(screen.getByLabelText('Season'), 's1');

    const table = await screen.findByRole('table', { name: 'Standings of Season 1' });
    expect(getStandings).toHaveBeenLastCalledWith('s1');
    expect(within(table).getByText('1700')).toBeInTheDocument();
    expect(within(table).queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
  });

  it('starts a new season after confirmation', async () => {
    mockSeasons();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const start = vi.spyOn(api, 'startSeason').mockResolvedValue({ season: current });
    renderApp('/admin/seasons', admin);
    const user = userEvent.setup();

    const form = await screen.findByRole('form', { name: 'Start new season' });
    await user.type(within(form).getByLabelText('Name'), 'Season 3');
    const rating = within(form).getByLabelText('Starting rating');
    await user.clear(rating);
    await user.type(rating, '1500');
    await user.click(within(form).getByLabelText('Leader familiarity'));
    await user.click(within(form).getByRole('button', { name: 'Start new season' }));

    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('End "Season 2"'));
    expect(start).toHaveBeenCalledWith({ name: 'Season 3', startingRating: 1500, leaderFamiliarity: false });
  });

  it('does nothing when the confirmation is cancelled', async () => {
    mockSeasons();
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const start = vi.spyOn(api, 'startSeason');
    renderApp('/admin/seasons', admin);
    const user = userEvent.setup();

    const form = await screen.findByRole('form', { name: 'Start new season' });
    await user.click(within(form).getByRole('button', { name: 'Start new season' }));
    expect(start).not.toHaveBeenCalled();
  });

  it('has no rating edits: ratings come from the matches', async () => {
    mockSeasons();
    renderApp('/admin/seasons', admin);

    const row = await screen.findByTestId('standing-Rey');
    expect(within(row).queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.getByText(/Ratings are recalculated from the confirmed matches/)).toBeInTheDocument();
  });

  it('renames the current season', async () => {
    mockSeasons();
    const rename = vi.spyOn(api, 'renameSeason').mockResolvedValue({ season: { ...current, name: 'Launch' } });
    renderApp('/admin/seasons', admin);
    const user = userEvent.setup();

    const form = await screen.findByRole('form', { name: 'Rename season' });
    const input = within(form).getByLabelText('Season name');
    await user.clear(input);
    await user.type(input, 'Launch');
    await user.click(within(form).getByRole('button', { name: 'Rename' }));
    expect(rename).toHaveBeenCalledWith('s2', 'Launch');
  });

  it('turns leader familiarity off for the current season after confirmation', async () => {
    mockSeasons();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const update = vi.spyOn(api, 'updateSeason').mockResolvedValue({ season: { ...current, leaderFamiliarity: false } });
    renderApp('/admin/seasons', admin);
    const user = userEvent.setup();

    const toggle = await screen.findByLabelText('Leader familiarity bonus');
    expect(toggle).toBeChecked();
    await user.click(toggle);

    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Turn leader familiarity off for "Season 2"'));
    expect(update).toHaveBeenCalledWith('s2', { leaderFamiliarity: false });
  });

  it('leaves leader familiarity alone when the confirmation is cancelled', async () => {
    mockSeasons();
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const update = vi.spyOn(api, 'updateSeason');
    renderApp('/admin/seasons', admin);
    const user = userEvent.setup();

    await user.click(await screen.findByLabelText('Leader familiarity bonus'));
    expect(update).not.toHaveBeenCalled();
  });

  it('lists unranked players last, without a position', async () => {
    const { rank: _rank, ...finn } = makeStanding({ userId: 'u9', displayName: 'Bodhi', rating: 1300, gamesPlayed: 1 });
    vi.spyOn(api, 'listSeasons').mockResolvedValue({ seasons: [current, past] });
    vi.spyOn(api, 'getStandings').mockResolvedValue({ season: current, standings, unranked: [finn], minGames: 3 });
    renderApp('/admin/seasons', admin);

    const row = await screen.findByTestId('standing-Bodhi');
    const table = screen.getByRole('table', { name: 'Standings of Season 2' });
    expect(within(table).getAllByRole('row').at(-1)).toBe(row);
    expect(row).toHaveClass('seasons__unranked');
    expect(row.querySelector('td')).toHaveTextContent('—');
    expect(row.querySelector('td [title]')).toHaveAttribute('title', 'Fewer than 3 games');
    expect(screen.getByText(/Players with fewer than 3 confirmed games \(no position\) are not shown/)).toBeInTheDocument();
  });

  it('has no unranked note when everyone qualifies', async () => {
    mockSeasons();
    renderApp('/admin/seasons', admin);
    await screen.findByRole('table', { name: 'Standings of Season 2' });
    expect(screen.queryByText(/not shown on the public leaderboard/)).not.toBeInTheDocument();
  });
});
