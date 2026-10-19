import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AlertDescription, alertTitle } from '../../src/components/AlertDescription';
import { makeAlert } from '../support/utils';

describe('alertTitle', () => {
  it('describes each kind of alert', () => {
    expect(alertTitle(makeAlert({ count: 5, windowHours: 1 }))).toBe('Rey reported 5 matches within an hour');
    expect(alertTitle(makeAlert({ type: 'auto_confirmed_reports', count: 3, windowHours: 168 }))).toBe(
      "3 of Rey's reports were auto-confirmed within 7 days",
    );
    expect(
      alertTitle(
        makeAlert({ type: 'repeated_opponent', otherPlayer: { id: 'u2', displayName: 'Kylo' }, count: 6, windowHours: 24 }),
      ),
    ).toBe('Rey and Kylo played 6 matches within 24 hours');
  });

  it('writes windows in hours, or days for whole days from two days up', () => {
    const within = (windowHours: number) => alertTitle(makeAlert({ windowHours })).replace('Rey reported 5 matches within ', '');
    expect(within(1)).toBe('an hour');
    expect(within(2)).toBe('2 hours');
    expect(within(24)).toBe('24 hours');
    expect(within(48)).toBe('2 days');
    expect(within(36)).toBe('36 hours');
  });

  it('copes with a missing other player', () => {
    expect(alertTitle(makeAlert({ type: 'repeated_opponent', otherPlayer: null }))).toContain('a deactivated player');
  });
});

describe('AlertDescription', () => {
  it('explains the alert and when it was seen', () => {
    render(<AlertDescription alert={makeAlert({ type: 'repeated_opponent' })} />);
    expect(screen.getByText(/farm rating points/)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`First seen ${escape(new Date('2026-03-01T10:00:00.000Z').toLocaleString())}`))).toBeInTheDocument();
    expect(screen.queryByText(/last activity/)).not.toBeInTheDocument();
  });

  it('mentions the last activity when there was more', () => {
    render(<AlertDescription alert={makeAlert({ updatedAt: '2026-03-01T12:00:00.000Z' })} />);
    expect(screen.getByText(/last activity/)).toHaveTextContent(new Date('2026-03-01T12:00:00.000Z').toLocaleString());
  });
});

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
