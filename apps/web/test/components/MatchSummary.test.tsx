import { describe, expect, it, vi } from 'vitest';
import { findBase, findLeader } from '@swu/shared';
import { render, screen } from '@testing-library/react';
import { MatchSummary } from '../../src/components/MatchSummary';
import { makeMatch } from '../support/utils';

describe('MatchSummary', () => {
  it('names the winner and both decks', () => {
    render(<MatchSummary match={makeMatch({ outcome: 'player2' })} />);
    expect(screen.getByText('Kylo won')).toBeInTheDocument();
    expect(screen.getByText('Luke Skywalker, Faithful Friend · Echo Base')).toBeInTheDocument();
    expect(screen.getByText('Darth Vader, Dark Lord of the Sith · Command Center')).toBeInTheDocument();
  });

  it('describes draws', () => {
    render(<MatchSummary match={makeMatch({ outcome: 'draw' })} />);
    expect(screen.getByText('Rey and Kylo drew')).toBeInTheDocument();
  });

  it('shows both players’ points', () => {
    render(<MatchSummary match={makeMatch()} />);
    expect(screen.getByText('Rey 1200 → 1216 (+16) · Kylo 1200 → 1184 (-16)')).toBeInTheDocument();
  });

  it('says when a pending match confirms itself', () => {
    const autoConfirmAt = '2026-02-02T00:00:00.000Z';
    const { rerender } = render(<MatchSummary match={makeMatch({ status: 'pending', autoConfirmAt })} />);
    expect(screen.getByText('Confirms automatically')).toBeInTheDocument();
    expect(screen.getByText(new Date(autoConfirmAt).toLocaleString())).toBeInTheDocument();

    rerender(<MatchSummary match={makeMatch()} />);
    expect(screen.queryByText('Confirms automatically')).not.toBeInTheDocument();
  });
});

describe('MatchSummary in Spanish', () => {
  it('names the cards in the browser language', () => {
    vi.stubGlobal('navigator', { language: 'es-ES' });
    try {
      render(<MatchSummary match={makeMatch()} />);
      const luke = findLeader('luke-skywalker-faithful-friend')!;
      const echo = findBase('echo-base')!;
      expect(screen.getAllByText(`${luke.name.es}, ${luke.subtitle.es} · ${echo.name.es}`, { exact: false }).length).toBeGreaterThan(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('MatchSummary experience', () => {
  it('lists both players’ hidden bonuses when there were any', () => {
    const m = makeMatch();
    const { rerender } = render(
      <MatchSummary match={{ ...m, player1: { ...m.player1, familiarityBonus: 24 }, player2: { ...m.player2, familiarityBonus: 0 } }} />,
    );
    expect(screen.getByText('Experience')).toBeInTheDocument();
    expect(screen.getByText('Rey +24 · Kylo +0')).toBeInTheDocument();

    rerender(<MatchSummary match={makeMatch()} />);
    expect(screen.queryByText('Experience')).not.toBeInTheDocument();
  });
});

describe('MatchSummary rematch', () => {
  it('shows the rematch reduction when there was one', () => {
    const { rerender } = render(<MatchSummary match={makeMatch({ rematchGames: 3, pointsPercent: 80 })} />);
    expect(screen.getByText('Rematch')).toBeInTheDocument();
    expect(screen.getByText('Rematch (game 4 recently): points ×80%')).toBeInTheDocument();
    rerender(<MatchSummary match={makeMatch()} />);
    expect(screen.queryByText('Rematch')).not.toBeInTheDocument();
  });
});
