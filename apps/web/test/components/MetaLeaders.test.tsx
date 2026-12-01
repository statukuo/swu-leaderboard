import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MetaLeaders } from '../../src/components/MetaLeaders';
import { api } from '../../src/services/api';

describe('MetaLeaders', () => {
  it('shows the META leaders in order', async () => {
    vi.spyOn(api, 'getMetaLeaders').mockResolvedValue({
      leaderIds: ['darth-vader-dark-lord-of-the-sith', 'luke-skywalker-faithful-friend'],
    });
    render(<MetaLeaders />);

    expect(await screen.findByRole('heading', { name: 'META leaders' })).toBeInTheDocument();
    const items = screen.getAllByRole('listitem');
    expect(items.map((i) => i.getAttribute('data-testid'))).toEqual([
      'meta-leader-darth-vader-dark-lord-of-the-sith',
      'meta-leader-luke-skywalker-faithful-friend',
    ]);
    expect(items[0]).toHaveTextContent('Darth Vader');
  });

  it('shows nothing when the list is empty or fails to load', async () => {
    const get = vi.spyOn(api, 'getMetaLeaders').mockResolvedValue({ leaderIds: [] });
    const { container, unmount } = render(<MetaLeaders />);
    await vi.waitFor(() => expect(get).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
    unmount();

    vi.spyOn(api, 'getMetaLeaders').mockRejectedValue(new Error('down'));
    const failed = render(<MetaLeaders />);
    await new Promise((r) => setTimeout(r, 0));
    expect(failed.container).toBeEmptyDOMElement();
  });
});
