import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Notification } from '@swu/shared';
import { api, ApiRequestError } from '../../src/services/api';
import { makeAlert, makeMatch, makeUser, renderApp } from '../support/utils';

const kylo = makeUser({ id: 'u2', displayName: 'Kylo' });

function toConfirm(id = 'm1'): Notification {
  return {
    id: `match_to_confirm:${id}`,
    type: 'match_to_confirm',
    createdAt: '2026-02-01T00:00:00.000Z',
    match: makeMatch({ id, status: 'pending' }),
  };
}

function disputed(): Notification {
  return {
    id: 'match_disputed:m9',
    type: 'match_disputed',
    createdAt: '2026-02-01T00:00:00.000Z',
    match: makeMatch({ id: 'm9', status: 'disputed' }),
  };
}

describe('NotificationsPage', () => {
  it('needs login', async () => {
    renderApp('/notifications', null);
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });

  it('has an empty state', async () => {
    renderApp('/notifications', kylo);
    expect(await screen.findByText('Nothing to do right now.')).toBeInTheDocument();
  });

  it('confirms a match and refreshes the list and the bell', async () => {
    const list = vi
      .spyOn(api, 'listNotifications')
      .mockResolvedValueOnce({ notifications: [toConfirm()] })
      .mockResolvedValue({ notifications: [] });
    const confirm = vi.spyOn(api, 'confirmMatch').mockResolvedValue({ match: makeMatch() });
    renderApp('/notifications', kylo);
    const user = userEvent.setup();

    const card = await screen.findByRole('article', { name: 'Rey reported a match against you' });
    expect(within(card).getByText('Rey won')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Notifications (1)' })).toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: 'Confirm' }));
    expect(confirm).toHaveBeenCalledWith('m1');
    expect(await screen.findByText('Nothing to do right now.')).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('link', { name: 'Notifications' })).toBeInTheDocument();
  });

  it('reports a problem with a match', async () => {
    vi.spyOn(api, 'listNotifications')
      .mockResolvedValueOnce({ notifications: [toConfirm()] })
      .mockResolvedValue({ notifications: [] });
    const dispute = vi.spyOn(api, 'disputeMatch').mockResolvedValue({ match: makeMatch({ status: 'disputed' }) });
    renderApp('/notifications', kylo);

    const card = await screen.findByRole('article', { name: 'Rey reported a match against you' });
    await userEvent.setup().click(within(card).getByRole('button', { name: 'Report' }));
    expect(dispute).toHaveBeenCalledWith('m1');
  });

  it('shows errors and keeps the card', async () => {
    vi.spyOn(api, 'listNotifications').mockResolvedValue({ notifications: [toConfirm()] });
    vi.spyOn(api, 'confirmMatch').mockRejectedValue(new ApiRequestError(409, 'This match was already handled'));
    renderApp('/notifications', kylo);

    const card = await screen.findByRole('article', { name: 'Rey reported a match against you' });
    await userEvent.setup().click(within(card).getByRole('button', { name: 'Confirm' }));
    expect(await within(card).findByRole('alert')).toHaveTextContent('already handled');
  });

  it('lets admins decide disputed matches, with a warning icon', async () => {
    vi.spyOn(api, 'listNotifications')
      .mockResolvedValueOnce({ notifications: [disputed()] })
      .mockResolvedValue({ notifications: [] });
    const resolve = vi.spyOn(api, 'resolveDispute').mockResolvedValue({ match: makeMatch({ status: 'rejected' }) });
    renderApp('/notifications', makeUser({ role: 'admin' }));

    const card = await screen.findByRole('article', {
      name: 'Kylo reported a problem with a match reported by Rey',
    });
    expect(card.querySelector('svg')).not.toBeNull();
    expect(within(card).queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument();

    await userEvent.setup().click(within(card).getByRole('button', { name: 'Discard match' }));
    expect(resolve).toHaveBeenCalledWith('m9', 'discard');
  });

  it('shows admins suspicious-activity alerts and lets them dismiss one', async () => {
    const alert: Notification = { id: 'suspicious_activity:a1', type: 'suspicious_activity', createdAt: '2026-03-01T10:00:00.000Z', alert: makeAlert() };
    vi.spyOn(api, 'listNotifications').mockResolvedValueOnce({ notifications: [alert] }).mockResolvedValue({ notifications: [] });
    const dismiss = vi.spyOn(api, 'dismissAlert').mockResolvedValue({ alert: makeAlert({ dismissedAt: '2026-03-02T00:00:00.000Z' }) });
    renderApp('/notifications', makeUser({ role: 'admin' }));

    const card = await screen.findByRole('article', { name: 'Rey reported 5 matches within an hour' });
    expect(within(card).getByText(/many reports in a short time/)).toBeInTheDocument();
    expect(card.querySelector('svg')).not.toBeNull();
    await userEvent.setup().click(within(card).getByRole('button', { name: 'Dismiss' }));

    expect(dismiss).toHaveBeenCalledWith('a1');
    expect(await screen.findByText('Nothing to do right now.')).toBeInTheDocument();
  });

  it('keeps the alert and shows the error when dismissing fails', async () => {
    const alert: Notification = { id: 'suspicious_activity:a1', type: 'suspicious_activity', createdAt: '2026-03-01T10:00:00.000Z', alert: makeAlert() };
    vi.spyOn(api, 'listNotifications').mockResolvedValue({ notifications: [alert] });
    vi.spyOn(api, 'dismissAlert').mockRejectedValue(new ApiRequestError(409, 'This alert was already dismissed'));
    renderApp('/notifications', makeUser({ role: 'admin' }));

    const card = await screen.findByRole('article', { name: 'Rey reported 5 matches within an hour' });
    await userEvent.setup().click(within(card).getByRole('button', { name: 'Dismiss' }));
    expect(await within(card).findByRole('alert')).toHaveTextContent('This alert was already dismissed');
    expect(within(card).getByRole('button', { name: 'Dismiss' })).toBeEnabled();
  });
});
