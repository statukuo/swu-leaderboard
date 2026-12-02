import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { AspectIcon } from '../../src/components/AspectIcon';
import { FilterSelect, type FilterOption } from '../../src/components/FilterSelect';

const aspects: FilterOption[] = [
  { value: '', label: 'All aspects' },
  { value: 'Vigilance', label: 'Vigilance', icon: <AspectIcon aspect="Vigilance" /> },
  { value: 'Command', label: 'Command', icon: <AspectIcon aspect="Command" /> },
  { value: 'none', label: 'No aspect' },
];

const places: FilterOption[] = [
  { value: '', label: 'All locations' },
  ...['Takodana', 'Tatooine', 'Starkiller Base', 'Starlight Beacon'].map((l) => ({ value: l, label: l })),
];

function Harness({ options = aspects, onParentKey = () => {} }: { options?: FilterOption[]; onParentKey?: (key: string) => void }) {
  const [value, setValue] = useState('');
  return (
    <div onKeyDown={(e) => onParentKey(e.key)}>
      <FilterSelect label="Filter" value={value} options={options} onChange={setValue} />
      <output data-testid="value">{value}</output>
      <button type="button">Elsewhere</button>
    </div>
  );
}

const combobox = () => screen.getByRole('combobox', { name: 'Filter' });
const active = () => document.getElementById(combobox().getAttribute('aria-activedescendant') ?? '');
const value = () => screen.getByTestId('value').textContent;

describe('FilterSelect', () => {
  it('shows the chosen option with its icon and opens a list on click', async () => {
    render(<Harness />);
    const user = userEvent.setup();
    expect(combobox()).toHaveTextContent('All aspects');
    expect(combobox()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    await user.click(combobox());
    expect(combobox()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('option', { name: 'All aspects' })).toHaveAttribute('aria-selected', 'true');

    await user.click(screen.getByRole('option', { name: 'Command' }));
    expect(value()).toBe('Command');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(combobox()).toHaveTextContent('Command');
    expect(combobox().querySelector('img.aspect-icon')?.getAttribute('src')).toMatch(/command\.webp$/);
    expect(combobox()).toHaveFocus();
  });

  it('works with the keyboard: arrows, Home, End, Enter and Space', async () => {
    render(<Harness />);
    const user = userEvent.setup();
    combobox().focus();

    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(active()).toHaveTextContent('All aspects');
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(active()).toHaveTextContent('Command');
    await user.keyboard('{End}');
    expect(active()).toHaveTextContent('No aspect');
    await user.keyboard('{ArrowDown}'); // stays on the last option
    expect(active()).toHaveTextContent('No aspect');
    await user.keyboard('{Home}{ArrowDown}{Enter}');
    expect(value()).toBe('Vigilance');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    // Reopening starts on the chosen option; Space opens and picks too.
    await user.keyboard(' ');
    expect(active()).toHaveTextContent('Vigilance');
    await user.keyboard('{ArrowUp} ');
    expect(value()).toBe('');
  });

  it('jumps to options by typing their first letters, like a native select', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      render(<Harness options={places} />);
      const user = userEvent.setup();
      await user.click(combobox());

      await user.keyboard('t');
      expect(active()).toHaveTextContent('Takodana');
      vi.setSystemTime(Date.now() + 1000);
      await user.keyboard('t'); // the same letter again moves to the next match
      expect(active()).toHaveTextContent('Tatooine');
      vi.setSystemTime(Date.now() + 1000);

      // Letters typed quickly add up, spaces included.
      await user.keyboard('starl');
      expect(active()).toHaveTextContent('Starlight Beacon');
      vi.setSystemTime(Date.now() + 1000);
      await user.keyboard('{Escape}');

      // With the list closed, typing picks straight away.
      await user.keyboard('starkiller b');
      expect(value()).toBe('Starkiller Base');
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('lines up labels with an empty slot when only some options have icons, and adds none when no option has one', async () => {
    const { unmount } = render(<Harness />);
    const user = userEvent.setup();
    await user.click(combobox());
    expect(screen.getByRole('option', { name: 'All aspects' }).querySelector('.filter-select__no-icon')).not.toBeNull();
    unmount();

    render(<Harness options={places} />);
    await user.click(combobox());
    expect(screen.getByRole('listbox').querySelector('.filter-select__no-icon')).toBeNull();
  });

  it('closes the list on Escape without letting the key reach the dialog around it', async () => {
    const parentKey = vi.fn();
    render(<Harness onParentKey={parentKey} />);
    const user = userEvent.setup();
    await user.click(combobox());

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(parentKey).not.toHaveBeenCalledWith('Escape');
    expect(value()).toBe('');

    // With the list closed, Escape is left alone (so it can close the dialog).
    await user.keyboard('{Escape}');
    expect(parentKey).toHaveBeenCalledWith('Escape');
  });

  it('closes without choosing on a click outside or Tab', async () => {
    render(<Harness />);
    const user = userEvent.setup();
    await user.click(combobox());
    await user.click(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    await user.click(combobox());
    await user.keyboard('{ArrowDown}{Tab}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(value()).toBe('');
  });
});
