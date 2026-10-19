import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { UnrankedPlayer } from '@swu/shared';
import { UnrankedPlayers } from '../../src/components/UnrankedPlayers';
import { makeStanding } from '../support/utils';

function unranked(overrides: Partial<UnrankedPlayer> = {}): UnrankedPlayer {
  const { rank: _rank, ...player } = makeStanding(overrides);
  return player;
}

const players = [
  unranked({ userId: 'u1', displayName: 'Finn', rating: 1216, gamesPlayed: 2 }),
  unranked({ userId: 'u2', displayName: 'Poe', rating: 1200, gamesPlayed: 0 }),
];

describe('UnrankedPlayers', () => {
  it('renders nothing when everyone is ranked', () => {
    const { container } = render(<UnrankedPlayers players={[]} minGames={3} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('lists the players on their way, with rating and progress', () => {
    const { container } = render(<UnrankedPlayers players={players} minGames={3} />);
    expect(screen.getByRole('heading', { name: 'On the way' })).toBeInTheDocument();
    expect(screen.getByText('2 players need 3 games to get ranked')).toBeInTheDocument();
    expect(screen.getByLabelText('Finn, rating 1216, 2 of 3 games')).toBeInTheDocument();

    const [finn] = container.querySelectorAll('.unranked__chip');
    expect(finn!.querySelectorAll('.unranked__dot')).toHaveLength(3);
    expect(finn!.querySelectorAll('.unranked__dot--done')).toHaveLength(2);
  });

  it('uses the singular for one player and one game', () => {
    render(<UnrankedPlayers players={[players[0]!]} minGames={1} />);
    expect(screen.getByText('1 player needs 1 game to get ranked')).toBeInTheDocument();
  });

  it('draws a bar instead of dots for a high minimum', () => {
    const { container } = render(<UnrankedPlayers players={[unranked({ gamesPlayed: 4 })]} minGames={10} />);
    expect(container.querySelector('.unranked__dot')).toBeNull();
    expect(container.querySelector('.unranked__progress')).toHaveTextContent('4/10');
    expect(container.querySelector<HTMLElement>('.unranked__bar > span')!.style.width).toBe('40%');
  });

  it('tells the logged-in player how many games they still need', () => {
    const { container } = render(<UnrankedPlayers players={players} minGames={3} highlightUserId="u1" />);
    expect(screen.getByText('1 more game')).toBeInTheDocument();
    expect(container.querySelector('.unranked__chip--me')).toHaveAccessibleName('Finn, rating 1216, 2 of 3 games');
  });

  it('opens a player’s details when selectable', async () => {
    const onSelect = vi.fn();
    render(<UnrankedPlayers players={players} minGames={3} onSelect={onSelect} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Poe, rating 1200, 0 of 3 games' }));
    expect(onSelect).toHaveBeenCalledWith(players[1]);
  });

  it('shows plain chips without a handler', () => {
    render(<UnrankedPlayers players={players} minGames={3} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
