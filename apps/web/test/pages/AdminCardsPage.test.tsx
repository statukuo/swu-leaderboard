import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api, ApiRequestError } from '../../src/services/api';
import { makeUser, renderApp } from '../support/utils';

const admin = makeUser({ id: 'admin', role: 'admin' });
const SYNCED_AT = '2026-11-30T10:00:00.000Z';

function mockStatus(overrides: Partial<Awaited<ReturnType<typeof api.getCardCatalogStatus>>> = {}) {
  return vi.spyOn(api, 'getCardCatalogStatus').mockResolvedValue({
    exists: true,
    leaderCount: 250,
    baseCount: 90,
    updatedAt: SYNCED_AT,
    ...overrides,
  });
}

describe('AdminCardsPage', () => {
  it('is only for admins', async () => {
    const status = mockStatus();
    renderApp('/admin/cards', makeUser());
    expect(await screen.findByTestId('home')).toBeInTheDocument();
    expect(status).not.toHaveBeenCalled();
  });

  it('shows the catalog status', async () => {
    mockStatus();
    renderApp('/admin/cards', admin);

    expect(await screen.findByText('Loading…')).toBeInTheDocument();
    expect(
      await screen.findByText(`250 leaders · 90 bases · last synced ${new Date(SYNCED_AT).toLocaleString()}`),
    ).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Admin sections' })).toBeInTheDocument();
  });

  it.each(['never', 'unknown'])('shows "%s" as is when there is no sync date', async (updatedAt) => {
    mockStatus({ exists: updatedAt !== 'never', leaderCount: 0, baseCount: 0, updatedAt });
    renderApp('/admin/cards', admin);
    expect(await screen.findByText(`0 leaders · 0 bases · last synced ${updatedAt}`)).toBeInTheDocument();
  });

  it('stays on loading when the status request fails', async () => {
    const status = vi.spyOn(api, 'getCardCatalogStatus').mockRejectedValue(new ApiRequestError(500, 'Boom'));
    renderApp('/admin/cards', admin);
    await vi.waitFor(() => expect(status).toHaveBeenCalled());
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('syncs after confirmation and shows the new counts', async () => {
    mockStatus({ exists: false, leaderCount: 0, baseCount: 0, updatedAt: 'never' });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    let finish!: (value: Awaited<ReturnType<typeof api.syncCardCatalog>>) => void;
    const sync = vi.spyOn(api, 'syncCardCatalog').mockReturnValue(new Promise((resolve) => (finish = resolve)));
    renderApp('/admin/cards', admin);
    const user = userEvent.setup();

    await screen.findByText(/last synced never/);
    await user.click(screen.getByRole('button', { name: 'Sync now' }));

    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Fetch the latest card catalog'));
    expect(sync).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Syncing…' })).toBeDisabled();

    finish({ leaderCount: 260, baseCount: 95, updatedAt: SYNCED_AT, imagesFailed: [], locationsFailed: null });

    expect(await screen.findByRole('status')).toHaveTextContent('Synced: 260 leaders, 95 bases.');
    expect(screen.getByText(`260 leaders · 95 bases · last synced ${new Date(SYNCED_AT).toLocaleString()}`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sync now' })).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('does nothing when the confirmation is cancelled', async () => {
    mockStatus();
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const sync = vi.spyOn(api, 'syncCardCatalog');
    renderApp('/admin/cards', admin);

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Sync now' }));
    expect(sync).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sync now' })).toBeEnabled();
  });

  it('warns when some images failed to download', async () => {
    mockStatus();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.spyOn(api, 'syncCardCatalog').mockResolvedValue({
      leaderCount: 260,
      baseCount: 95,
      updatedAt: SYNCED_AT,
      imagesFailed: ['a.webp: 404', 'b.webp: 404'],
      locationsFailed: null,
    });
    renderApp('/admin/cards', admin);

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Sync now' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sync done, but 2 image(s) failed to download. Check server logs.',
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText(/^260 leaders · 95 bases/)).toBeInTheDocument();
  });

  it('warns when base locations could not be fetched, alone or with failed images', async () => {
    mockStatus();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const result = { leaderCount: 260, baseCount: 95, updatedAt: SYNCED_AT, imagesFailed: [], locationsFailed: 'GET … failed: 503' };
    vi.spyOn(api, 'syncCardCatalog')
      .mockResolvedValueOnce(result)
      .mockResolvedValueOnce({ ...result, imagesFailed: ['a.webp: 404'] });
    renderApp('/admin/cards', admin);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Sync now' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sync done, but base locations could not be fetched from swu-db.com (kept the previous ones). Check server logs.',
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Sync now' }));
    expect(await screen.findByText(/1 image\(s\) failed to download and base locations could not be fetched/)).toBeInTheDocument();
  });

  it('shows the error when the sync fails and clears it on the next try', async () => {
    mockStatus();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.spyOn(api, 'syncCardCatalog')
      .mockRejectedValueOnce(new ApiRequestError(500, 'Upstream card database is down'))
      .mockResolvedValue({ leaderCount: 1, baseCount: 1, updatedAt: SYNCED_AT, imagesFailed: [], locationsFailed: null });
    renderApp('/admin/cards', admin);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Sync now' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Upstream card database is down');
    expect(screen.getByText(/^250 leaders · 90 bases/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sync now' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Sync now' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Synced: 1 leaders, 1 bases.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
