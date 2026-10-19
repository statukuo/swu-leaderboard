import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../../src/services/api';
import { makeMatch, makeUser, mockMediaQuery, renderApp } from '../support/utils';

describe('Layout', () => {
  it('hides the admin link from players', async () => {
    renderApp('/', makeUser());
    await screen.findByRole('link', { name: 'Account' });
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument();
  });

  it('shows the admin link to admins', async () => {
    renderApp('/', makeUser({ role: 'admin' }));
    expect(await screen.findByRole('link', { name: 'Admin' })).toBeInTheDocument();
  });

  it('logging out from a protected page lands on the landing page', async () => {
    vi.spyOn(api, 'logout').mockResolvedValue(undefined);
    renderApp('/account', makeUser());
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Log out' }));
    expect(await screen.findByRole('heading', { name: 'Climb the leaderboard' })).toBeInTheDocument();
  });

  it('links logged-in players to the leaderboard and the report game page', async () => {
    renderApp('/', makeUser());
    expect(await screen.findByRole('link', { name: 'Report game' })).toHaveAttribute('href', '/matches');
    expect(screen.getByRole('link', { name: 'Leaderboard' })).toHaveAttribute('href', '/');
  });

  it('shows how many notifications are waiting', async () => {
    vi.spyOn(api, 'listNotifications').mockResolvedValue({
      notifications: [
        { id: 'n1', type: 'match_to_confirm', createdAt: '2026-02-01T00:00:00.000Z', match: makeMatch() },
        { id: 'n2', type: 'match_to_confirm', createdAt: '2026-02-01T00:00:00.000Z', match: makeMatch({ id: 'm2' }) },
      ],
    });
    renderApp('/', makeUser());
    expect(await screen.findByRole('link', { name: 'Notifications (2)' })).toHaveAttribute('href', '/notifications');
  });

  it('shows the bell without a count when there is nothing to do', async () => {
    renderApp('/', makeUser());
    const bell = await screen.findByRole('link', { name: 'Notifications' });
    expect(bell).not.toHaveTextContent(/\d/);
  });

  it('has a home link with a full name and the fan-made notice', async () => {
    renderApp('/', null);
    expect(await screen.findByRole('link', { name: 'SWU Leaderboard, home' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('contentinfo')).toHaveTextContent('Not affiliated with or endorsed by Lucasfilm');
  });

  it('shows visitors the leaderboard, log in and sign up links', async () => {
    renderApp('/', null);
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Leaderboard' })).toHaveAttribute('href', '/');
    expect(within(nav).getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
    expect(within(nav).getByRole('link', { name: 'Create account' })).toHaveAttribute('href', '/register');
    expect(screen.queryByRole('link', { name: /^Notifications/ })).not.toBeInTheDocument();
  });

  describe('on narrow screens', () => {
    it('keeps the navigation in a closed slide-in menu that keyboards cannot reach', async () => {
      mockMediaQuery(true);
      renderApp('/', makeUser());
      const toggle = await screen.findByRole('button', { name: 'Menu' });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(toggle).toHaveAttribute('aria-controls', 'main-nav');
      expect(document.getElementById('main-nav')).toHaveAttribute('inert');
      // The bell stays in the bar, outside the menu.
      const bells = screen.getAllByRole('link', { name: 'Notifications' });
      expect(bells.some((link) => !document.getElementById('main-nav')!.contains(link))).toBe(true);
    });

    it('opens the menu, focuses it and locks the page scroll', async () => {
      mockMediaQuery(true);
      vi.spyOn(api, 'listNotifications').mockResolvedValue({
        notifications: [{ id: 'n1', type: 'match_to_confirm', createdAt: '2026-02-01T00:00:00.000Z', match: makeMatch() }],
      });
      renderApp('/', makeUser({ role: 'admin' }));
      const user = userEvent.setup();

      await user.click(await screen.findByRole('button', { name: 'Menu' }));
      const nav = screen.getByRole('navigation', { name: 'Main' });
      expect(screen.getByRole('button', { name: 'Menu' })).toHaveAttribute('aria-expanded', 'true');
      expect(nav).not.toHaveAttribute('inert');
      expect(nav).toHaveClass('layout__nav--open');
      expect(document.body.style.overflow).toBe('hidden');
      expect(within(nav).getByRole('button', { name: 'Close menu' })).toHaveFocus();
      // The menu has its own notifications entry, with the count.
      expect(within(nav).getByRole('link', { name: /Notifications\s*1/ })).toHaveAttribute('href', '/notifications');
      expect(within(nav).getByRole('link', { name: 'Admin' })).toBeInTheDocument();
    });

    it('closes with Escape, the close button or the backdrop, returning focus to the toggle', async () => {
      mockMediaQuery(true);
      const { container } = renderApp('/', makeUser());
      const user = userEvent.setup();
      const toggle = await screen.findByRole('button', { name: 'Menu' });

      await user.click(toggle);
      await user.keyboard('{Escape}');
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(toggle).toHaveFocus();
      expect(document.body.style.overflow).toBe('');

      await user.click(toggle);
      await user.click(screen.getByRole('button', { name: 'Close menu' }));
      expect(toggle).toHaveAttribute('aria-expanded', 'false');

      await user.click(toggle);
      fireEvent.click(container.querySelector('.layout__backdrop')!);
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
    });

    it('closes after following a link', async () => {
      mockMediaQuery(true);
      vi.spyOn(api, 'listPlayers').mockResolvedValue({ players: [] });
      vi.spyOn(api, 'listMatches').mockResolvedValue({ matches: [] });
      renderApp('/', makeUser());
      const user = userEvent.setup();

      await user.click(await screen.findByRole('button', { name: 'Menu' }));
      await user.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Report game' }));
      expect(await screen.findByRole('heading', { name: 'Report game' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Menu' })).toHaveAttribute('aria-expanded', 'false');
    });

    it('closes when the screen gets wide enough for the full bar', async () => {
      const resize = mockMediaQuery(true);
      renderApp('/', makeUser());
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Menu' }));

      act(() => resize(false));
      const nav = screen.getByRole('navigation', { name: 'Main' });
      expect(nav).not.toHaveAttribute('inert');
      expect(nav).not.toHaveClass('layout__nav--open');
      expect(screen.queryByRole('button', { name: 'Close menu' })).not.toBeInTheDocument();
    });
  });

  it('has no menu header or inert navigation on wide screens', async () => {
    renderApp('/', makeUser());
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(nav).not.toHaveAttribute('inert');
    expect(screen.queryByRole('button', { name: 'Close menu' })).not.toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: /^Notifications/ })).not.toBeInTheDocument();
  });
});
