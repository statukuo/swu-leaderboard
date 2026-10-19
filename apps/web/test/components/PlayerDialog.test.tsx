import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BADGES } from '@swu/shared';
import { PlayerDialog } from '../../src/components/PlayerDialog';
import { makeStanding } from '../support/utils';

describe('PlayerDialog', () => {
  it('shows nothing without a player', () => {
    render(<PlayerDialog standing={null} minGames={3} onClose={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows the player’s full line, badges and win rate', () => {
    const standing = makeStanding({
      rank: 2,
      displayName: 'Rey',
      rating: 1250,
      wins: 3,
      losses: 1,
      draws: 0,
      gamesPlayed: 4,
      leadersPlayed: 5,
      badges: ['explorer'],
    });
    const { container } = render(<PlayerDialog standing={standing} minGames={3} onClose={vi.fn()} />);
    const dialog = screen.getByRole('dialog', { name: 'Rey' });

    expect(within(dialog).getByText('1250')).toBeInTheDocument();
    const stat = (label: string) => within(dialog).getByText(label).nextElementSibling?.textContent;
    expect(stat('Played')).toBe('4');
    expect(stat('Wins')).toBe('3');
    expect(stat('Losses')).toBe('1');
    expect(stat('Draws')).toBe('0');
    expect(stat('Win rate')).toBe('75%');
    expect(stat('Leaders')).toBe('5');
    expect(within(dialog).getByText('Explorer')).toBeInTheDocument();
    expect(within(dialog).getByText(BADGES.explorer.description)).toBeInTheDocument();
    expect(container.querySelector('.leaderboard__medal--2')).not.toBeNull();
  });

  it('has no medal or win rate before any game', () => {
    const { container } = render(<PlayerDialog standing={makeStanding({ gamesPlayed: 0 })} minGames={3} onClose={vi.fn()} />);
    expect(within(screen.getByRole('dialog')).getByText('Win rate').nextElementSibling).toHaveTextContent('—');
    expect(container.querySelector('[class*="leaderboard__medal--"]')).toBeNull();
    expect(container.querySelector('.player-dialog__badges')).toBeNull();
  });

  it('closes with its button', async () => {
    const onClose = vi.fn();
    render(<PlayerDialog standing={makeStanding()} minGames={3} onClose={onClose} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('shows unranked players without a position, with the games still needed', () => {
    const { rank: _rank, ...unranked } = makeStanding({ displayName: 'Finn', gamesPlayed: 1, wins: 1 });
    const { container } = render(<PlayerDialog standing={unranked} minGames={3} onClose={vi.fn()} />);
    const dialog = screen.getByRole('dialog', { name: 'Finn' });
    expect(within(dialog).getByText('Unranked')).toBeInTheDocument();
    expect(within(dialog).getByText('2 more confirmed games to appear on the leaderboard.')).toBeInTheDocument();
    expect(container.querySelector('.leaderboard__medal')).toBeNull();
  });

  it('says "1 more game" in the singular', () => {
    const { rank: _rank, ...unranked } = makeStanding({ gamesPlayed: 2 });
    render(<PlayerDialog standing={unranked} minGames={3} onClose={vi.fn()} />);
    expect(screen.getByText('1 more confirmed game to appear on the leaderboard.')).toBeInTheDocument();
  });

  it('does not mention missing games for ranked players', () => {
    render(<PlayerDialog standing={makeStanding()} minGames={3} onClose={vi.fn()} />);
    expect(screen.queryByText(/to appear on the leaderboard/)).not.toBeInTheDocument();
  });
});
