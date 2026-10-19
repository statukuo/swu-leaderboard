import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EditMatchForm } from '../../src/components/EditMatchForm';
import { api, ApiRequestError } from '../../src/services/api';
import { makeMatch, pickCard } from '../support/utils';

describe('EditMatchForm', () => {
  it('pre-fills the match and sends the changed decks', async () => {
    const update = vi.spyOn(api, 'updateMatch').mockResolvedValue({ match: makeMatch() });
    const onSaved = vi.fn();
    render(<EditMatchForm match={makeMatch()} onSaved={onSaved} onCancel={vi.fn()} />);
    const user = userEvent.setup();

    expect(screen.getByLabelText('Result')).toHaveValue('player1');
    expect(screen.getByRole('button', { name: "Kylo's base" })).toHaveAccessibleDescription(/^Command Center/);
    await pickCard(user, "Kylo's base", 'Tarkintown');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    // Only what changed is sent.
    expect(update).toHaveBeenCalledWith('m1', { player2BaseId: 'tarkintown' });
    expect(onSaved).toHaveBeenCalled();
  });

  it('closes without a request when nothing changed', async () => {
    const update = vi.spyOn(api, 'updateMatch');
    const onCancel = vi.fn();
    render(<EditMatchForm match={makeMatch()} onSaved={vi.fn()} onCancel={onCancel} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Save changes' }));
    expect(update).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalled();
  });

  it('keeps a retired card as it is when only the result changes', async () => {
    const update = vi.spyOn(api, 'updateMatch').mockResolvedValue({ match: makeMatch() });
    const m = makeMatch();
    const legacy = { ...m, player1: { ...m.player1, leaderId: 'leia-organa-defiant-princess' } };
    render(<EditMatchForm match={legacy} onSaved={vi.fn()} onCancel={vi.fn()} />);
    const user = userEvent.setup();

    expect(screen.getByRole('button', { name: "Rey's leader" })).toHaveAccessibleDescription(/^Unknown card/);
    await user.selectOptions(screen.getByLabelText('Result'), 'draw');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(update).toHaveBeenCalledWith('m1', { outcome: 'draw' });
  });

  it('only warns about a recalculation for confirmed matches', () => {
    const { rerender } = render(<EditMatchForm match={makeMatch()} onSaved={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByText(/recalculates every rating/)).toBeInTheDocument();
    rerender(<EditMatchForm match={makeMatch({ id: 'p1', status: 'pending' })} onSaved={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.queryByText(/recalculates every rating/)).not.toBeInTheDocument();
  });

  it('shows errors and lets the admin try again or cancel', async () => {
    vi.spyOn(api, 'updateMatch').mockRejectedValue(
      new ApiRequestError(409, 'Discarded, voided and expired matches cannot be edited'),
    );
    const onSaved = vi.fn();
    const onCancel = vi.fn();
    render(<EditMatchForm match={makeMatch()} onSaved={onSaved} onCancel={onCancel} />);
    const user = userEvent.setup();

    await user.selectOptions(screen.getByLabelText('Result'), 'draw');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('cannot be edited');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
    expect(onSaved).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
  });
});
