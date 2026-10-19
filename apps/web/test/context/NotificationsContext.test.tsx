import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Notification, PublicUser } from '@swu/shared';
import { AuthContext, type AuthState } from '../../src/context/AuthContext';
import { NotificationsProvider } from '../../src/context/NotificationsContext';
import { useNotifications } from '../../src/hooks/useNotifications';
import { api } from '../../src/services/api';
import { makeMatch, makeUser } from '../support/utils';

function notification(id: string): Notification {
  return { id, type: 'match_to_confirm', createdAt: '2026-02-01T00:00:00.000Z', match: makeMatch({ id }) };
}

function Probe() {
  const { notifications, refresh } = useNotifications();
  return (
    <>
      <p>count: {notifications.length}</p>
      <button onClick={() => void refresh()}>refresh</button>
    </>
  );
}

function renderProvider(user: PublicUser | null) {
  const auth: AuthState = { user, loading: false, login: vi.fn(), logout: vi.fn(), setUser: vi.fn() };
  const tree = (u: PublicUser | null) => (
    <AuthContext.Provider value={{ ...auth, user: u }}>
      <NotificationsProvider>
        <Probe />
      </NotificationsProvider>
    </AuthContext.Provider>
  );
  const result = render(tree(user));
  return { ...result, setUser: (u: PublicUser | null) => result.rerender(tree(u)) };
}

describe('NotificationsProvider', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not load anything when logged out', () => {
    const list = vi.spyOn(api, 'listNotifications');
    renderProvider(null);
    expect(screen.getByText('count: 0')).toBeInTheDocument();
    expect(list).not.toHaveBeenCalled();
  });

  it('loads notifications for the logged-in user and refreshes on demand', async () => {
    const list = vi
      .spyOn(api, 'listNotifications')
      .mockResolvedValueOnce({ notifications: [notification('a')] })
      .mockResolvedValueOnce({ notifications: [notification('a'), notification('b')] });
    renderProvider(makeUser());

    expect(await screen.findByText('count: 1')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'refresh' }));
    expect(await screen.findByText('count: 2')).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('polls every minute', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const list = vi.spyOn(api, 'listNotifications').mockResolvedValue({ notifications: [] });
    renderProvider(makeUser());
    await waitFor(() => expect(list).toHaveBeenCalledTimes(1));

    act(() => vi.advanceTimersByTime(60_000));
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
  });

  it('keeps the last list when a refresh fails', async () => {
    vi.spyOn(api, 'listNotifications')
      .mockResolvedValueOnce({ notifications: [notification('a')] })
      .mockRejectedValueOnce(new Error('offline'));
    renderProvider(makeUser());

    expect(await screen.findByText('count: 1')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'refresh' }));
    await waitFor(() => expect(api.listNotifications).toHaveBeenCalledTimes(2));
    expect(screen.getByText('count: 1')).toBeInTheDocument();
  });

  it('clears notifications on logout', async () => {
    vi.spyOn(api, 'listNotifications').mockResolvedValue({ notifications: [notification('a')] });
    const { setUser } = renderProvider(makeUser());
    expect(await screen.findByText('count: 1')).toBeInTheDocument();

    setUser(null);
    expect(await screen.findByText('count: 0')).toBeInTheDocument();
  });
});
