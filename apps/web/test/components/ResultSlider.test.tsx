import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { MatchResult } from '@swu/shared';
import { ResultSlider } from '../../src/components/ResultSlider';

function Harness({ initial = 'draw' as MatchResult | '', onChange = vi.fn() }) {
  const [value, setValue] = useState<MatchResult | ''>(initial);
  return (
    <ResultSlider
      value={value}
      onChange={(v) => {
        setValue(v);
        onChange(v);
      }}
    />
  );
}

describe('ResultSlider', () => {
  it('offers win, draw and lose as one radio group', () => {
    render(<Harness />);
    const group = screen.getByRole('group', { name: 'Result' });
    expect(group).toBeInTheDocument();
    expect(screen.getAllByRole('radio').map((r) => r.getAttribute('value'))).toEqual(['win', 'draw', 'loss']);
    expect(screen.getByLabelText('Draw')).toBeChecked();
  });

  it('reports the choice and moves the thumb to it', async () => {
    const onChange = vi.fn();
    const { container } = render(<Harness onChange={onChange} />);
    const thumb = () => container.querySelector<HTMLElement>('.result-slider__thumb');
    expect(thumb()!.style.transform).toBe('translateX(100%)');

    await userEvent.setup().click(screen.getByLabelText('Lose'));
    expect(onChange).toHaveBeenCalledWith('loss');
    expect(screen.getByLabelText('Lose')).toBeChecked();
    expect(thumb()!.style.transform).toBe('translateX(200%)');
    expect(container.querySelector('.result-slider__track')).toHaveAttribute('data-value', 'loss');
  });

  it('works with the arrow keys', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const user = userEvent.setup();
    await user.click(screen.getByLabelText('Draw'));
    await user.keyboard('{ArrowLeft}');
    expect(onChange).toHaveBeenLastCalledWith('win');
  });

  it('has no thumb before anything is chosen', () => {
    const { container } = render(<Harness initial="" />);
    expect(container.querySelector('.result-slider__thumb')).toBeNull();
    expect(screen.getAllByRole('radio').some((r) => (r as HTMLInputElement).checked)).toBe(false);
  });
});
