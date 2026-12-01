import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { BASES, LEADERS, findBase, findLeader } from '@swu/shared';
import { CardPicker } from '../../src/components/CardPicker';

function Harness({ kind, initial = '' }: { kind: 'leader' | 'base'; initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <CardPicker kind={kind} label={kind === 'leader' ? 'Your leader' : 'Your base'} value={value} onChange={setValue} />
      <output data-testid="value">{value}</output>
    </>
  );
}

const luke = findLeader('luke-skywalker-faithful-friend')!;

describe('CardPicker', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists played cards first, most played first, with how often they were played', async () => {
    const usage = [
      { id: 'darth-vader-dark-lord-of-the-sith', games: 4, lastPlayedAt: '2026-01-02T00:00:00.000Z' },
      { id: 'luke-skywalker-faithful-friend', games: 1, lastPlayedAt: '2026-01-01T00:00:00.000Z' },
    ];
    render(<CardPicker kind="leader" label="Your leader" value="" onChange={() => {}} usage={usage} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Your leader' }));
    const dialog = screen.getByRole('dialog', { name: 'Your leader' });

    const options = within(dialog).getAllByRole('button', { pressed: false });
    expect(options).toHaveLength(LEADERS.length);
    expect(options[0]).toHaveAccessibleName('Darth Vader, Dark Lord of the Sith');
    expect(options[0]).toHaveTextContent('Played 4 times');
    expect(options[1]).toHaveAccessibleName('Luke Skywalker, Faithful Friend');
    expect(options[1]).toHaveTextContent('Played 1 time');
    expect(options[2]).not.toHaveTextContent(/Played/);

    // Still first among search results.
    await user.type(within(dialog).getByRole('searchbox'), 'skywalker');
    expect(within(dialog).getAllByRole('button', { pressed: false })[0]).toHaveAccessibleName(
      'Luke Skywalker, Faithful Friend',
    );
  });

  it('shows a placeholder until a card is chosen', () => {
    render(<Harness kind="leader" />);
    expect(screen.getByRole('button', { name: 'Your leader' })).toHaveAccessibleDescription('Choose a leader…');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens a searchable list of every card and picks one', async () => {
    render(<Harness kind="leader" />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Your leader' }));
    const dialog = screen.getByRole('dialog', { name: 'Your leader' });
    expect(within(dialog).getByRole('searchbox', { name: 'Search Your leader' })).toHaveFocus();
    expect(within(dialog).getByText(`${LEADERS.length} leaders`)).toBeInTheDocument();

    await user.type(within(dialog).getByRole('searchbox'), 'luke faithful');
    await user.click(within(dialog).getByRole('button', { name: 'Luke Skywalker, Faithful Friend' }));

    expect(screen.getByTestId('value')).toHaveTextContent('luke-skywalker-faithful-friend');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // Name and subtitle are on two lines (a <br>), so the description has no space between them.
    expect(screen.getByRole('button', { name: 'Your leader' })).toHaveAccessibleDescription(
      /^Luke Skywalker\s*Faithful Friend$/,
    );
  });

  it('searches Spanish names, sets and aspects, ignoring accents and case', async () => {
    render(<Harness kind="leader" />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Your leader' }));
    const dialog = screen.getByRole('dialog', { name: 'Your leader' });
    const search = within(dialog).getByRole('searchbox');
    const options = () => within(dialog).queryAllByRole('button', { pressed: false }).map((b) => b.getAttribute('aria-label'));

    await user.type(search, luke.subtitle.es.toUpperCase());
    expect(options()).toContain('Luke Skywalker, Faithful Friend');

    await user.clear(search);
    await user.type(search, `${luke.set.code} ${luke.aspects[0]}`);
    expect(options()).toContain('Luke Skywalker, Faithful Friend');

    await user.clear(search);
    await user.type(search, 'zzz-no-such-card');
    expect(within(dialog).getByText('0 leaders')).toBeInTheDocument();
  });

  it('picks the only match with Enter', async () => {
    render(<Harness kind="base" />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Your base' }));
    // "echo base" alone also finds Echo Caverns, whose Spanish name is "Cavernas de la Base Eco".
    await user.type(within(screen.getByRole('dialog', { name: 'Your base' })).getByRole('searchbox'), 'echo base sor{Enter}');
    expect(screen.getByTestId('value')).toHaveTextContent('echo-base');
  });

  it('does nothing on Enter while several cards match', async () => {
    render(<Harness kind="base" />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Your base' }));
    await user.type(within(screen.getByRole('dialog', { name: 'Your base' })).getByRole('searchbox'), 'a{Enter}');
    expect(screen.getByTestId('value')).toBeEmptyDOMElement();
    expect(screen.getByRole('dialog', { name: 'Your base' })).toBeInTheDocument();
  });

  it('describes bases by set, HP and aspects', async () => {
    const echo = findBase('echo-base')!;
    render(<Harness kind="base" initial="echo-base" />);
    expect(screen.getByRole('button', { name: 'Your base' })).toHaveAccessibleDescription(
      new RegExp(`^Echo Base\\s*${echo.set.code} · ${echo.hp} HP · ${echo.aspects.join(', ')}$`),
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'Your base' }));
    expect(within(screen.getByRole('dialog')).getByText(`${BASES.length} bases`)).toBeInTheDocument();
  });

  it('marks the current card and closes without changing it', async () => {
    render(<Harness kind="leader" initial="luke-skywalker-faithful-friend" />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Your leader' }));
    const dialog = screen.getByRole('dialog', { name: 'Your leader' });
    expect(within(dialog).getByRole('button', { name: 'Luke Skywalker, Faithful Friend' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.type(within(dialog).getByRole('searchbox'), 'vader');
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('value')).toHaveTextContent('luke-skywalker-faithful-friend');

    // The search starts over next time.
    await user.click(screen.getByRole('button', { name: 'Your leader' }));
    expect(within(screen.getByRole('dialog')).getByRole('searchbox')).toHaveValue('');
  });

  it('shows card images and hides ones that fail to load', async () => {
    const { container } = render(<Harness kind="leader" initial="luke-skywalker-faithful-friend" />);
    const img = container.querySelector('.card-picker__current img')!;
    expect(img).toHaveAttribute('src', luke.image);
    img.dispatchEvent(new Event('error'));
    await vi.waitFor(() => expect(container.querySelector('.card-picker__current img')).toBeNull());
  });

  it('uses Spanish card names for Spanish browsers', () => {
    vi.stubGlobal('navigator', { language: 'es-ES' });
    render(<Harness kind="leader" initial="luke-skywalker-faithful-friend" />);
    expect(screen.getByRole('button', { name: 'Your leader' })).toHaveAccessibleDescription(
      new RegExp(`^${luke.name.es}\\s*${luke.subtitle.es}$`),
    );
  });

  it('shows a stored card that is no longer in the catalog as unknown, keeping its id', () => {
    render(<Harness kind="leader" initial="leia-organa-defiant-princess" />);
    expect(screen.getByRole('button', { name: 'Your leader' })).toHaveAccessibleDescription(
      /^Unknown card\s*leia-organa-defiant-princess \(not in the card list\)$/,
    );
  });
});
