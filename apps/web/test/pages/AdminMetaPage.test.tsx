import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../../src/services/api';
import { makeUser, pickCard, renderApp } from '../support/utils';

const admin = makeUser({ id: 'admin', role: 'admin' });
const LUKE = 'luke-skywalker-faithful-friend';
const VADER = 'darth-vader-dark-lord-of-the-sith';

describe('AdminMetaPage', () => {
  it('is only for admins', async () => {
    renderApp('/admin/meta', makeUser());
    expect(await screen.findByTestId('home')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Admin panel' })).not.toBeInTheDocument();
  });

  it('adds a leader to the META list', async () => {
    vi.spyOn(api, 'getMetaLeaders').mockResolvedValue({ leaderIds: [VADER] });
    const set = vi.spyOn(api, 'setMetaLeaders').mockResolvedValue({ leaderIds: [VADER, LUKE] });
    renderApp('/admin/meta', admin);
    const user = userEvent.setup();

    const list = await screen.findByRole('list', { name: 'META leaders' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    await pickCard(user, 'Add a META leader', 'Luke Skywalker, Faithful Friend');

    expect(set).toHaveBeenCalledWith([VADER, LUKE]);
    expect(await screen.findByTestId(`meta-leader-${LUKE}`)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'META' })).toHaveAttribute('aria-current', 'page');
  });

  it('removes a leader', async () => {
    vi.spyOn(api, 'getMetaLeaders').mockResolvedValue({ leaderIds: [VADER, LUKE] });
    const set = vi.spyOn(api, 'setMetaLeaders').mockResolvedValue({ leaderIds: [LUKE] });
    renderApp('/admin/meta', admin);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: /Remove Darth Vader/ }));
    expect(set).toHaveBeenCalledWith([LUKE]);
    await vi.waitFor(() => expect(screen.queryByTestId(`meta-leader-${VADER}`)).not.toBeInTheDocument());
  });

  it('says when there are no META leaders, and shows errors', async () => {
    vi.spyOn(api, 'getMetaLeaders').mockResolvedValue({ leaderIds: [] });
    vi.spyOn(api, 'setMetaLeaders').mockRejectedValue(new Error('Unknown leader: x'));
    renderApp('/admin/meta', admin);
    const user = userEvent.setup();

    expect(await screen.findByText('No META leaders yet.')).toBeInTheDocument();
    await pickCard(user, 'Add a META leader', 'Luke Skywalker, Faithful Friend');
    expect(await screen.findByRole('alert')).toHaveTextContent('Unknown leader: x');
  });
});
