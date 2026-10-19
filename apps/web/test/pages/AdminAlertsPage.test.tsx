import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api, ApiRequestError } from '../../src/services/api';
import { makeAlert, makeUser, renderApp } from '../support/utils';

const admin = makeUser({ id: 'admin', displayName: 'Boss', role: 'admin' });

describe('AdminAlertsPage', () => {
  it('is only for admins', async () => {
    renderApp('/admin/alerts', makeUser());
    expect(await screen.findByTestId('home')).toBeInTheDocument();
  });

  it('lists open alerts and dismisses one', async () => {
    const list = vi
      .spyOn(api, 'listAlerts')
      .mockResolvedValueOnce({ alerts: [makeAlert()] })
      .mockResolvedValue({ alerts: [] });
    const dismiss = vi.spyOn(api, 'dismissAlert').mockResolvedValue({ alert: makeAlert() });
    const notifications = vi.spyOn(api, 'listNotifications').mockResolvedValue({ notifications: [] });
    renderApp('/admin/alerts', admin);

    const card = await screen.findByRole('article', { name: 'Rey reported 5 matches within an hour' });
    expect(list).toHaveBeenCalledWith('open');
    await userEvent.setup().click(within(card).getByRole('button', { name: 'Dismiss' }));

    expect(dismiss).toHaveBeenCalledWith('a1');
    expect(await screen.findByText('No open alerts.')).toBeInTheDocument();
    // The bell is refreshed too.
    expect(notifications.mock.calls.length).toBeGreaterThan(1);
  });

  it('shows who dismissed an alert, without a dismiss button', async () => {
    const list = vi.spyOn(api, 'listAlerts').mockResolvedValue({
      alerts: [
        makeAlert({
          dismissedAt: '2026-03-02T00:00:00.000Z',
          dismissedBy: { id: 'admin', displayName: 'Boss' },
        }),
      ],
    });
    renderApp('/admin/alerts', admin);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'dismissed' }));
    expect(list).toHaveBeenLastCalledWith('dismissed');
    const card = await screen.findByRole('article', { name: 'Rey reported 5 matches within an hour' });
    expect(card).toHaveTextContent(`Dismissed ${new Date('2026-03-02T00:00:00.000Z').toLocaleString()} by Boss`);
    expect(within(card).queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument();
    expect(card.querySelector('svg')).toBeNull();
  });

  it('has empty states per filter', async () => {
    vi.spyOn(api, 'listAlerts').mockResolvedValue({ alerts: [] });
    renderApp('/admin/alerts', admin);
    const user = userEvent.setup();

    expect(await screen.findByText('No open alerts.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'all' }));
    expect(await screen.findByText('No alerts.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'all' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows errors', async () => {
    vi.spyOn(api, 'listAlerts').mockResolvedValue({ alerts: [makeAlert()] });
    vi.spyOn(api, 'dismissAlert').mockRejectedValue(new ApiRequestError(409, 'This alert was already dismissed'));
    renderApp('/admin/alerts', admin);

    const card = await screen.findByRole('article', { name: 'Rey reported 5 matches within an hour' });
    await userEvent.setup().click(within(card).getByRole('button', { name: 'Dismiss' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This alert was already dismissed');
  });
});
