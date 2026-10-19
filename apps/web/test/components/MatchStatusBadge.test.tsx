import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MatchStatusBadge } from '../../src/components/MatchStatusBadge';

describe('MatchStatusBadge', () => {
  it('renders nothing for confirmed matches', () => {
    const { container } = render(<MatchStatusBadge status="confirmed" />);
    expect(container).toBeEmptyDOMElement();
  });

  it.each([
    ['pending', 'Awaiting confirmation'],
    ['rejected', 'Discarded'],
    ['voided', 'Voided'],
    ['expired', 'Expired'],
  ] as const)('labels %s matches', (status, label) => {
    render(<MatchStatusBadge status={status} />);
    expect(screen.getByTestId('match-status')).toHaveTextContent(label);
    expect(screen.getByTestId('match-status').querySelector('svg')).toBeNull();
  });

  it('adds a warning icon to disputed matches', () => {
    render(<MatchStatusBadge status="disputed" />);
    expect(screen.getByTestId('match-status')).toHaveTextContent('Disputed');
    expect(screen.getByTestId('match-status').querySelector('svg')).not.toBeNull();
  });

  it('notes matches that confirmed themselves', () => {
    render(<MatchStatusBadge status="confirmed" confirmedBy="auto" />);
    expect(screen.getByTestId('match-status')).toHaveTextContent('Auto-confirmed');
  });

  it('shows nothing for matches confirmed by a person', () => {
    const { container } = render(<MatchStatusBadge status="confirmed" confirmedBy="admin" />);
    expect(container).toBeEmptyDOMElement();
  });
});
