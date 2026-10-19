import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { findLeader } from '@swu/shared';
import { LeaderDialog } from '../../src/components/LeaderDialog';
import { makeLeaderUsage } from '../support/utils';

const luke = findLeader('luke-skywalker-faithful-friend')!;

describe('LeaderDialog', () => {
  it('shows nothing without a leader', () => {
    render(<LeaderDialog usage={null} onClose={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows the leader’s card and stats', () => {
    render(<LeaderDialog usage={makeLeaderUsage({ rank: 3 })} onClose={vi.fn()} />);
    const dialog = screen.getByRole('dialog', { name: 'Luke Skywalker' });
    expect(within(dialog).getByText('#3')).toBeInTheDocument();
    expect(within(dialog).getByText(luke.subtitle.en, { exact: false })).toBeInTheDocument();
    expect(within(dialog).getByText(`${luke.set.name} · #${luke.number}`)).toBeInTheDocument();
    expect(dialog.querySelector('img')).toHaveAttribute('src', luke.image);
    const stat = (label: string) => within(dialog).getByText(label).nextElementSibling?.textContent;
    expect(stat('Games')).toBe('10');
    expect(stat('Win rate')).toBe('60%');
    expect(stat('Players')).toBe('4');
    expect(stat('Draws')).toBe('1');
  });

  it('falls back to the id for a leader no longer in the catalog', () => {
    render(<LeaderDialog usage={makeLeaderUsage({ leaderId: 'leia-organa-defiant-princess' })} onClose={vi.fn()} />);
    const dialog = screen.getByRole('dialog', { name: 'leia-organa-defiant-princess' });
    expect(dialog.querySelector('img')).toBeNull();
  });

  it('closes with its button', async () => {
    const onClose = vi.fn();
    render(<LeaderDialog usage={makeLeaderUsage()} onClose={onClose} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  });
});
