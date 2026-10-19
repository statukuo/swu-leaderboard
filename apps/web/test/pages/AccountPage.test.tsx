import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api, ApiRequestError } from '../../src/services/api';
import { makeSeason, makeUser, renderApp } from '../support/utils';

describe('AccountPage', () => {
  it('pre-fills and saves the profile', async () => {
    const update = vi
      .spyOn(api, 'updateProfile')
      .mockResolvedValue({ user: makeUser({ displayName: 'Rey Skywalker' }) });
    renderApp('/account', makeUser());
    const user = userEvent.setup();

    const form = await screen.findByRole('form', { name: 'Profile' });
    const name = within(form).getByLabelText('Display name');
    expect(name).toHaveValue('Rey');
    await user.clear(name);
    await user.type(name, 'Rey Skywalker');
    await user.click(within(form).getByRole('button', { name: 'Save profile' }));

    expect(update).toHaveBeenCalledWith({ displayName: 'Rey Skywalker' });
    expect(await within(form).findByRole('status')).toHaveTextContent('Profile updated');
    // The header reflects the new name.
    expect(screen.getByText('Rey Skywalker', { selector: '.layout__user' })).toBeInTheDocument();
  });

  it('shows an error when the current password is wrong', async () => {
    vi.spyOn(api, 'changePassword').mockRejectedValue(
      new ApiRequestError(400, 'Current password is incorrect'),
    );
    renderApp('/account', makeUser());
    const user = userEvent.setup();

    const form = await screen.findByRole('form', { name: 'Change password' });
    await user.type(within(form).getByLabelText('Current password'), 'wrong');
    await user.type(within(form).getByLabelText('New password'), 'new-password-123');
    await user.click(within(form).getByRole('button', { name: 'Change password' }));

    expect(await within(form).findByRole('alert')).toHaveTextContent('Current password is incorrect');
  });

  it('no longer shows its own email notice: the login page handles resending', async () => {
    renderApp('/account', makeUser({ emailVerified: false }));
    await screen.findByRole('heading', { name: 'My account' });
    expect(screen.queryByRole('region', { name: 'Email not confirmed' })).not.toBeInTheDocument();
  });

  it('shows no position for seasons where the player is not ranked yet', async () => {
    vi.spyOn(api, 'mySeasonResults').mockResolvedValue({
      results: [{ season: makeSeason(), rank: null, rating: 1216, wins: 1, losses: 0, draws: 0, gamesPlayed: 1 }],
    });
    renderApp('/account', makeUser());
    const table = await screen.findByRole('table', { name: 'My seasons' });
    const cell = within(table).getAllByRole('row')[1]!.querySelectorAll('td')[1]!;
    expect(cell).toHaveTextContent('—');
    expect(cell.querySelector('[title]')).toHaveAttribute('title', 'Not enough games to be ranked');
  });

  it('shows the email as fixed', async () => {
    renderApp('/account', makeUser());
    const form = await screen.findByRole('form', { name: 'Profile' });
    const email = within(form).getByLabelText('Email');
    expect(email).toHaveValue('rey@example.com');
    expect(email).toBeDisabled();
    expect(email).toHaveAccessibleDescription('Your email cannot be changed.');
  });

  it('shows a taken display name', async () => {
    vi.spyOn(api, 'updateProfile').mockRejectedValue(new ApiRequestError(409, 'This display name is already taken'));
    renderApp('/account', makeUser());
    const user = userEvent.setup();

    const form = await screen.findByRole('form', { name: 'Profile' });
    await user.clear(within(form).getByLabelText('Display name'));
    await user.type(within(form).getByLabelText('Display name'), 'Kylo');
    await user.click(within(form).getByRole('button', { name: 'Save profile' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('This display name is already taken');
    expect(screen.getByText('Rey', { selector: '.layout__user' })).toBeInTheDocument();
  });

  it('shows the player’s rating in each season', async () => {
    vi.spyOn(api, 'mySeasonResults').mockResolvedValue({
      results: [
        { season: makeSeason({ id: 's2', name: 'Season 2' }), rank: 3, rating: 1250, wins: 4, losses: 2, draws: 1, gamesPlayed: 7 },
        {
          season: makeSeason({ name: 'Season 1', isActive: false, endedAt: '2026-06-01T00:00:00.000Z' }),
          rank: 1,
          rating: 1400,
          wins: 9,
          losses: 0,
          draws: 0,
          gamesPlayed: 9,
        },
      ],
    });
    renderApp('/account', makeUser());

    const table = await screen.findByRole('table', { name: 'My seasons' });
    const rows = within(table).getAllByRole('row').slice(1);
    const cells = (row: HTMLElement) => within(row).getAllByRole('cell').map((c) => c.textContent);
    expect(cells(rows[0]!)).toEqual(['Season 2current', '#3', '1250', '4 / 2 / 1']);
    expect(cells(rows[1]!)).toEqual(['Season 1', '#1', '1400', '9 / 0 / 0']);
    expect(within(rows[1]!).queryByText('current')).not.toBeInTheDocument();
  });

  it('says so when the player has no ratings yet', async () => {
    renderApp('/account', makeUser());
    expect(await screen.findByText('You are not rated in any season yet.')).toBeInTheDocument();
  });

  it('lists the player’s leaders this season, with images', async () => {
    vi.spyOn(api, 'myLeaders').mockResolvedValue({
      leaders: [
        { leaderId: 'luke-skywalker-faithful-friend', games: 4, wins: 3, losses: 1, draws: 0 },
        { leaderId: 'leia-organa-defiant-princess', games: 1, wins: 0, losses: 0, draws: 1 },
      ],
    });
    renderApp('/account', makeUser());

    const table = await screen.findByRole('table', { name: 'My leaders' });
    const [luke, gone] = within(table).getAllByRole('row').slice(1);
    expect(within(luke!).getAllByRole('cell').map((c) => c.textContent)).toEqual([
      'Luke Skywalker, Faithful Friend',
      '4',
      '3 / 1 / 0',
    ]);
    expect(luke!.querySelector('img')).toHaveAttribute('src', '/cards/leaders/luke-skywalker-faithful-friend.webp');
    // A card no longer in the catalog shows its id and no image.
    expect(gone).toHaveTextContent('leia-organa-defiant-princess');
    expect(gone!.querySelector('img')).toBeNull();
    expect(screen.getByText(/Explorer \(5 leaders\) and Versatile \(wins with 3 leaders\)/)).toBeInTheDocument();
  });

  it('says when there are no confirmed matches yet', async () => {
    renderApp('/account', makeUser());
    expect(await screen.findByText('No confirmed matches this season yet.')).toBeInTheDocument();
  });

  it('shows errors loading the leaders', async () => {
    vi.spyOn(api, 'myLeaders').mockRejectedValue(new ApiRequestError(500, 'Internal server error'));
    renderApp('/account', makeUser());
    expect(await screen.findByText('Internal server error')).toBeInTheDocument();
  });
});
