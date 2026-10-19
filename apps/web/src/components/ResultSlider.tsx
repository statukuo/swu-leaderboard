import { useId } from 'react';
import type { MatchResult } from '@swu/shared';
import './ResultSlider.less';

const OPTIONS: { value: MatchResult; label: string }[] = [
  { value: 'win', label: 'Win' },
  { value: 'draw', label: 'Draw' },
  { value: 'loss', label: 'Lose' },
];

/**
 * Three-position switch for the match result, from the reporting player's point of view. Built on native radio
 * buttons (visually hidden), so arrow keys and screen readers work as usual; a coloured thumb slides to the choice.
 */
export function ResultSlider({ value, onChange }: { value: MatchResult | ''; onChange: (value: MatchResult) => void }) {
  const name = useId();
  const index = OPTIONS.findIndex((o) => o.value === value);

  return (
    <fieldset className="result-slider">
      <legend>Result</legend>
      <div className="result-slider__track" data-value={value || undefined}>
        {index >= 0 && (
          <span className="result-slider__thumb" style={{ transform: `translateX(${index * 100}%)` }} aria-hidden="true" />
        )}
        {OPTIONS.map((option) => (
          <label key={option.value} className="result-slider__option">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
