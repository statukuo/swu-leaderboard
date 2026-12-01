import { describe, expect, it, vi } from 'vitest';
import { findBase, findLeader } from '@swu/shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MatchList, formatDelta, formatFamiliarity, formatPoints, formatRematch } from '../../src/components/MatchList';
import { makeMatch } from '../support/utils';

function cells() {
  return within(screen.getAllByRole('row')[1]!).getAllByRole('cell').map((c) => c.textContent);
}

describe('MatchList', () => {
  it('shows a match from the reporter’s side', () => {
    render(<MatchList matches={[makeMatch()]} perspectiveUserId="u1" label="Matches" />);
    const [, me, result, them, rating] = cells();
    expect(me).toBe('ReyLuke Skywalker, Faithful Friend · Echo Base');
    expect(result).toBe('Win');
    expect(them).toBe('KyloDarth Vader, Dark Lord of the Sith · Command Center');
    expect(rating).toBe('1200 → 1216 (+16)');
  });

  it('marks a leader that was META when the match was reported', () => {
    const match = makeMatch();
    render(
      <MatchList matches={[{ ...match, player2: { ...match.player2, metaLeader: true } }]} perspectiveUserId="u1" label="Matches" />,
    );
    const [, me, , them] = cells();
    expect(me).not.toContain('META');
    expect(them).toBe('KyloDarth Vader, Dark Lord of the SithMETA · Command Center');
  });

  it('flips the match for the opponent', () => {
    render(<MatchList matches={[makeMatch()]} perspectiveUserId="u2" label="Matches" />);
    const [, me, result, them, rating] = cells();
    expect(me).toMatch(/^Kylo/);
    expect(result).toBe('Loss');
    expect(them).toMatch(/^Rey/);
    expect(rating).toBe('1200 → 1184 (-16)');
  });

  it('shows draws and the winner without a perspective', () => {
    render(
      <MatchList
        matches={[makeMatch({ id: 'a', outcome: 'player2' }), makeMatch({ id: 'b', outcome: 'draw' })]}
        label="Matches"
      />,
    );
    expect(within(screen.getByTestId('match-a')).getByText('Kylo won')).toBeInTheDocument();
    expect(within(screen.getByTestId('match-b')).getByText('Draw')).toBeInTheDocument();
  });

  it('renders per-match actions when given', async () => {
    const onClick = vi.fn();
    const match = makeMatch();
    render(
      <MatchList
        matches={[match]}
        renderActions={(m) => (
          <button type="button" onClick={() => onClick(m)}>
            Act
          </button>
        )}
        label="Matches"
      />,
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'Act' }));
    expect(onClick).toHaveBeenCalledWith(match);
  });

  it('shows the status of unconfirmed matches and no rating change', () => {
    const pending = makeMatch({
      status: 'pending',
      player1: { ...makeMatch().player1, ratingBefore: null, ratingAfter: null },
    });
    render(<MatchList matches={[pending]} perspectiveUserId="u1" label="Matches" />);
    const [, , result, , rating] = cells();
    expect(result).toBe('WinAwaiting confirmation');
    expect(rating).toBe('—');
  });

  it('marks disputed matches with a warning', () => {
    render(<MatchList matches={[makeMatch({ status: 'disputed' })]} label="Matches" />);
    const status = screen.getByTestId('match-status');
    expect(status).toHaveTextContent('Disputed');
    expect(status.querySelector('svg')).not.toBeNull();
  });

  it('has an empty state', () => {
    render(<MatchList matches={[]} label="Matches" />);
    expect(screen.getByText('No matches yet.')).toBeInTheDocument();
  });

  it('marks auto-confirmed matches', () => {
    render(<MatchList matches={[makeMatch({ confirmedBy: 'auto' })]} perspectiveUserId="u1" label="Matches" />);
    expect(screen.getByTestId('match-status')).toHaveTextContent('Auto-confirmed');
  });

  it('shows the points of pending matches, which do not count yet', () => {
    render(<MatchList matches={[makeMatch({ status: 'pending' })]} perspectiveUserId="u1" label="Matches" />);
    expect(screen.getByText('1200 → 1216 (+16)')).toHaveClass('muted');
  });
});

describe('formatPoints', () => {
  it('signs the rating change and handles missing ratings', () => {
    const side = makeMatch().player2;
    expect(formatPoints(side)).toBe('-16');
    expect(formatPoints(makeMatch().player1)).toBe('+16');
    expect(formatPoints({ ...side, ratingBefore: null })).toBe('—');
    expect(formatDelta({ ...side, ratingAfter: side.ratingBefore })).toBe('1200 → 1200 (+0)');
  });
});

describe('MatchList in Spanish', () => {
  it('names the cards in the browser language', () => {
    vi.stubGlobal('navigator', { language: 'es-ES' });
    try {
      render(<MatchList matches={[makeMatch()]} perspectiveUserId="u1" label="Matches" />);
      const luke = findLeader('luke-skywalker-faithful-friend')!;
      const echo = findBase('echo-base')!;
      expect(screen.getAllByText(`${luke.name.es}, ${luke.subtitle.es} · ${echo.name.es}`, { exact: false }).length).toBeGreaterThan(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('leader experience', () => {
  function withExperience(me: number, them: number) {
    const m = makeMatch();
    return { ...m, player1: { ...m.player1, leaderGames: 8, familiarityBonus: me }, player2: { ...m.player2, leaderGames: 1, familiarityBonus: them } };
  }

  it('shows the hidden bonuses from the viewer’s side', () => {
    render(<MatchList matches={[withExperience(33, 6)]} perspectiveUserId="u2" label="Matches" />);
    const note = screen.getByText('Leader experience: +6 vs +33');
    expect(note).toHaveAttribute('title', 'Hidden bonus for games already played with the leader');
  });

  it('hides the line when neither player had any, or for older matches without the data', () => {
    expect(formatFamiliarity(makeMatch().player1, makeMatch().player2)).toBeNull();
    expect(formatFamiliarity({ ...makeMatch().player1, familiarityBonus: null }, makeMatch().player2)).toBeNull();
    expect(formatFamiliarity({ ...makeMatch().player1, familiarityBonus: 12 }, makeMatch().player2)).toBe(
      'Leader experience: +12 vs +0',
    );
    render(<MatchList matches={[makeMatch()]} perspectiveUserId="u1" label="Matches" />);
    expect(screen.queryByText(/Leader experience/)).not.toBeInTheDocument();
  });
});

describe('rematch dampening', () => {
  it('notes reduced points from repeated games against the same opponent', () => {
    const damped = makeMatch({ rematchGames: 4, pointsPercent: 64 });
    expect(formatRematch(damped)).toBe('Rematch (game 5 recently): points ×64%');
    render(<MatchList matches={[damped]} perspectiveUserId="u1" label="Matches" />);
    expect(screen.getByText('Rematch (game 5 recently): points ×64%')).toHaveAttribute(
      'title',
      'Games against the same opponent in a short time are worth fewer points',
    );
  });

  it('says nothing when the game counted fully, or for older matches without the data', () => {
    expect(formatRematch(makeMatch())).toBeNull();
    expect(formatRematch(makeMatch({ rematchGames: null, pointsPercent: null }))).toBeNull();
    render(<MatchList matches={[makeMatch()]} perspectiveUserId="u1" label="Matches" />);
    expect(screen.queryByText(/Rematch/)).not.toBeInTheDocument();
  });

  it('has as many header cells as cells per row', () => {
    render(<MatchList matches={[makeMatch()]} perspectiveUserId="u1" label="Matches" />);
    const [header, row] = screen.getAllByRole('row');
    expect(header!.querySelectorAll('th')).toHaveLength(row!.querySelectorAll('td').length);
  });
});
