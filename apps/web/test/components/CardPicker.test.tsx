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

  it('lists leaders newest set first, after the played ones, keeping card number order within a set; bases keep the catalog order', async () => {
    const usage = [{ id: 'luke-skywalker-faithful-friend', games: 2, lastPlayedAt: '2026-01-01T00:00:00.000Z' }];
    const { unmount } = render(<CardPicker kind="leader" label="Your leader" value="" onChange={() => {}} usage={usage} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Your leader' }));
    const shown = within(screen.getByRole('dialog')).getAllByRole('button', { pressed: false });

    expect(shown[0]).toHaveAccessibleName('Luke Skywalker, Faithful Friend');
    // The catalog is in release order: its sets, newest first.
    const releaseOrder = [...new Set(LEADERS.map((l) => l.set.code))];
    const byName = new Map(LEADERS.map((l) => [`${l.name.en}, ${l.subtitle.en}`, l]));
    const rest = shown.slice(1).map((o) => byName.get(o.getAttribute('aria-label')!.split(', ').slice(0, 2).join(', '))!);
    expect([...new Set(rest.map((l) => l.set.code))]).toEqual([...releaseOrder].reverse());
    for (const code of releaseOrder) {
      const numbers = rest.filter((l) => l.set.code === code).map((l) => l.number);
      expect(numbers, code).toEqual([...numbers].sort((x, y) => x - y));
    }
    unmount();

    render(<Harness kind="base" />);
    await user.click(screen.getByRole('button', { name: 'Your base' }));
    const bases = within(screen.getByRole('dialog')).getAllByRole('button', { pressed: false });
    expect(bases).toHaveLength(BASES.length);
    BASES.forEach((b, i) => expect(bases[i]!.getAttribute('aria-label')).toMatch(new RegExp(`^${b.name.en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}, `)));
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

  it('describes bases by location, set, HP and aspects', async () => {
    const echo = findBase('echo-base')!;
    render(<Harness kind="base" initial="echo-base" />);
    expect(screen.getByRole('button', { name: 'Your base' })).toHaveAccessibleDescription(
      new RegExp(`^Echo Base\\s*Hoth · ${echo.set.code} · ${echo.hp} HP · ${echo.aspects.join(', ')}$`),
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

  describe('base filters', () => {
    async function openBases() {
      render(<Harness kind="base" />);
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Your base' }));
      const dialog = screen.getByRole('dialog', { name: 'Your base' });
      return { user, dialog, options: () => within(dialog).queryAllByRole('button', { pressed: false }) };
    }

    async function choose(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, filter: string, name: string) {
      await user.click(within(dialog).getByRole('combobox', { name: filter }));
      await user.click(within(dialog).getByRole('option', { name }));
    }

    it('give leaders an aspect filter with all six aspects, and no location filter', async () => {
      render(<Harness kind="leader" />);
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Your leader' }));
      const dialog = screen.getByRole('dialog', { name: 'Your leader' });
      const options = () => within(dialog).queryAllByRole('button', { pressed: false });

      expect(within(dialog).queryByRole('combobox', { name: 'Location' })).not.toBeInTheDocument();
      await user.click(within(dialog).getByRole('combobox', { name: 'Aspect' }));
      const aspectOptions = within(within(dialog).getByRole('listbox', { name: 'Aspect' })).getAllByRole('option');
      expect(aspectOptions.map((o) => o.textContent!.replace('✓', ''))).toEqual([
        'All aspects',
        'Vigilance',
        'Command',
        'Aggression',
        'Cunning',
        'Villainy',
        'Heroism',
      ]);
      expect(aspectOptions.every((o) => o.querySelector('img.aspect-icon'))).toBe(true);

      // Leaders have two aspects: either one matches.
      await user.click(within(dialog).getByRole('option', { name: 'Heroism' }));
      expect(options()).toHaveLength(LEADERS.filter((l) => l.aspects.includes('Heroism')).length);
      await user.type(within(dialog).getByRole('searchbox'), 'luke faithful');
      expect(options().map((o) => o.getAttribute('aria-label'))).toEqual(['Luke Skywalker, Faithful Friend']);
    });

    it('list the aspects in game order, plus bases without one, and the locations A to Z', async () => {
      const { user, dialog } = await openBases();

      await user.click(within(dialog).getByRole('combobox', { name: 'Aspect' }));
      const aspectOptions = within(within(dialog).getByRole('listbox', { name: 'Aspect' })).getAllByRole('option');
      expect(aspectOptions.map((o) => o.textContent)).toEqual(['All aspects✓', 'Vigilance', 'Command', 'Aggression', 'Cunning', 'No aspect']);
      // Each aspect has its icon, "All aspects" has the combined one, "No aspect" has none.
      expect(aspectOptions.map((o) => o.querySelector('img.aspect-icon')?.getAttribute('src') ?? null)).toEqual([
        expect.stringMatching(/^data:image\/svg\+xml|all\.svg$/),
        expect.stringMatching(/vigilance\.webp$/),
        expect.stringMatching(/command\.webp$/),
        expect.stringMatching(/aggression\.webp$/),
        expect.stringMatching(/cunning\.webp$/),
        null,
      ]);

      await user.click(within(dialog).getByRole('combobox', { name: 'Location' }));
      expect(within(dialog).queryByRole('listbox', { name: 'Aspect' })).not.toBeInTheDocument();
      const locationOptions = within(within(dialog).getByRole('listbox', { name: 'Location' })).getAllByRole('option');
      expect(locationOptions.some((o) => o.querySelector('svg'))).toBe(false);
      const locationLabels = locationOptions.map((o) => o.textContent!.replace('✓', ''));
      expect(locationLabels[0]).toBe('All locations');
      const places = [...new Set(BASES.map((b) => b.location).filter(Boolean))];
      expect(locationLabels.slice(1)).toEqual([...places].sort((a, b) => a!.localeCompare(b!)));
    });

    it('filter by aspect, by location, and together with the search', async () => {
      const { user, dialog, options } = await openBases();
      const count = (n: number) => within(dialog).getByText(`${n} ${n === 1 ? 'base' : 'bases'}`);

      await choose(user, dialog, 'Aspect', 'Command');
      expect(within(dialog).getByRole('combobox', { name: 'Aspect' })).toHaveTextContent('Command');
      const command = BASES.filter((b) => b.aspects.includes('Command'));
      expect(options()).toHaveLength(command.length);
      expect(count(command.length)).toBeInTheDocument();

      await choose(user, dialog, 'Location', 'Hoth');
      const commandHoth = command.filter((b) => b.location === 'Hoth');
      expect(commandHoth.map((b) => b.id)).toContain('echo-base');
      expect(options()).toHaveLength(commandHoth.length);

      await choose(user, dialog, 'Aspect', 'All aspects');
      expect(options()).toHaveLength(BASES.filter((b) => b.location === 'Hoth').length);

      await user.type(within(dialog).getByRole('searchbox'), 'echo base sor');
      expect(options().map((o) => o.getAttribute('aria-label'))).toEqual([expect.stringMatching(/^Echo Base, Hoth/)]);
    });

    it('find bases without an aspect', async () => {
      const { user, dialog, options } = await openBases();
      await choose(user, dialog, 'Aspect', 'No aspect');
      expect(options()).toHaveLength(BASES.filter((b) => b.aspects.length === 0).length);
      expect(options()[0]).toHaveAccessibleName(/^Lake Country/);
    });

    it('let Enter pick the only base left after filtering', async () => {
      const { user, dialog } = await openBases();
      await choose(user, dialog, 'Location', 'Hoth');
      await choose(user, dialog, 'Aspect', 'Command');
      await user.click(within(dialog).getByRole('searchbox'));
      await user.keyboard('{Enter}');
      expect(screen.getByTestId('value')).toHaveTextContent('echo-base');
    });

    it('reset when the picker closes', async () => {
      const { user, dialog, options } = await openBases();
      await choose(user, dialog, 'Location', 'Hoth');
      await user.click(within(dialog).getByRole('button', { name: 'Close' }));
      await user.click(screen.getByRole('button', { name: 'Your base' }));

      expect(within(dialog).getByRole('combobox', { name: 'Aspect' })).toHaveTextContent('All aspects');
      expect(within(dialog).getByRole('combobox', { name: 'Location' })).toHaveTextContent('All locations');
      expect(options()).toHaveLength(BASES.length);
    });
  });
});
