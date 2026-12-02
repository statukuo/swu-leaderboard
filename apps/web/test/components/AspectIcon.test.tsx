import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { ASPECTS } from '@swu/shared';
import { AllAspectsIcon, AspectIcon } from '../../src/components/AspectIcon';

describe('AspectIcon', () => {
  it('shows the official icon for every aspect, hidden from screen readers', () => {
    for (const aspect of ASPECTS) {
      const { container, unmount } = render(<AspectIcon aspect={aspect} />);
      const img = container.querySelector('img')!;
      expect(img.getAttribute('src'), aspect).toMatch(new RegExp(`${aspect.toLowerCase()}\\.webp$`));
      expect(img).toHaveAttribute('alt', '');
      unmount();
    }
  });

  it('has a combined icon for "All aspects"', () => {
    const img = render(<AllAspectsIcon />).container.querySelector('img')!;
    // Small SVGs are inlined as data URLs by Vite.
    expect(img.getAttribute('src')).toMatch(/^data:image\/svg\+xml|all\.svg$/);
    expect(img).toHaveAttribute('alt', '');
  });

  it('renders nothing for an unknown aspect', () => {
    expect(render(<AspectIcon aspect="Mystery" />).container).toBeEmptyDOMElement();
  });
});
