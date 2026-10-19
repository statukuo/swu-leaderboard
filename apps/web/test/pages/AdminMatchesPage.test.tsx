import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../../src/services/api';
import { makeMatch, makeUser, renderApp } from '../support/utils';

const admin = makeUser({ id: 'admin', role: 'admin' });

describe('AdminMatchesPage', () => {
  it('is only for admins', async () => {
    renderApp('/admin/matches', makeUser());
    expect(await screen.findByTestId('home')).toBeInTheDocument();
  });

  it('lists the season’s matches and voids one after confirmation', async () => {
    const list = vi
      .spyOn(api, 'listMatches')
      .mockResolvedValueOnce({ matches: [makeMatch()] })
      .mockResolvedValueOnce({ matches: [] });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const voidMatch = vi.spyOn(api, 'voidMatch').mockResolvedValue(undefined);
    renderApp('/admin/matches', admin);
    const user = userEvent.setup();

    const row = await screen.findByTestId('match-m1');
    expect(list).toHaveBeenCalledWith();
    expect(row).toHaveTextContent('Rey won');
    await user.click(within(row).getByRole('button', { name: 'Void' }));

    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Void Rey vs Kylo?'));
    expect(voidMatch).toHaveBeenCalledWith('m1');
    expect(await screen.findByText('No matches yet.')).toBeInTheDocument();
  });

  it('keeps the match when the confirmation is cancelled', async () => {
    vi.spyOn(api, 'listMatches').mockResolvedValue({ matches: [makeMatch()] });
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const voidMatch = vi.spyOn(api, 'voidMatch');
    renderApp('/admin/matches', admin);

    await userEvent.setup().click(within(await screen.findByTestId('match-m1')).getByRole('button', { name: 'Void' }));
    expect(voidMatch).not.toHaveBeenCalled();
  });

  it('decides disputed matches and only offers void for confirmed ones', async () => {
    const disputed = makeMatch({ id: 'd1', status: 'disputed' });
    const pending = makeMatch({ id: 'p1', status: 'pending' });
    vi.spyOn(api, 'listMatches').mockResolvedValue({ matches: [disputed, pending] });
    const resolve = vi.spyOn(api, 'resolveDispute').mockResolvedValue({ match: { ...disputed, status: 'confirmed' } });
    renderApp('/admin/matches', admin);
    const user = userEvent.setup();

    const row = await screen.findByTestId('match-d1');
    expect(within(row).queryByRole('button', { name: 'Void' })).not.toBeInTheDocument();
    // Pending matches can only be edited.
    expect(within(screen.getByTestId('match-p1')).getAllByRole('button').map((b) => b.textContent)).toEqual(['Edit']);

    await user.click(within(row).getByRole('button', { name: 'Accept result' }));
    expect(resolve).toHaveBeenCalledWith('d1', 'accept');
    await user.click(within(row).getByRole('button', { name: 'Discard match' }));
    expect(resolve).toHaveBeenLastCalledWith('d1', 'discard');
  });

  it('offers no actions on matches that no longer count', async () => {
    vi.spyOn(api, 'listMatches').mockResolvedValue({
      matches: [makeMatch({ id: 'v1', status: 'voided' }), makeMatch({ id: 'x1', status: 'expired' })],
    });
    renderApp('/admin/matches', admin);
    expect(within(await screen.findByTestId('match-v1')).queryAllByRole('button')).toHaveLength(0);
    expect(within(screen.getByTestId('match-x1')).queryAllByRole('button')).toHaveLength(0);
  });

  it('edits a match and reloads the list', async () => {
    const list = vi
      .spyOn(api, 'listMatches')
      .mockResolvedValueOnce({ matches: [makeMatch()] })
      .mockResolvedValue({ matches: [makeMatch({ outcome: 'draw' })] });
    const update = vi.spyOn(api, 'updateMatch').mockResolvedValue({ match: makeMatch({ outcome: 'draw' }) });
    renderApp('/admin/matches', admin);
    const user = userEvent.setup();

    await user.click(within(await screen.findByTestId('match-m1')).getByRole('button', { name: 'Edit' }));
    const form = screen.getByRole('form', { name: 'Edit match Rey vs Kylo' });
    expect(within(form).getByText(/recalculates every rating in the season/)).toBeInTheDocument();
    await user.selectOptions(within(form).getByLabelText('Result'), 'draw');
    await user.click(within(form).getByRole('button', { name: 'Save changes' }));

    expect(update).toHaveBeenCalledWith('m1', { outcome: 'draw' });
    expect(await screen.findByTestId('match-m1')).toHaveTextContent('Draw');
    expect(screen.queryByRole('form', { name: 'Edit match Rey vs Kylo' })).not.toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
  });
});
