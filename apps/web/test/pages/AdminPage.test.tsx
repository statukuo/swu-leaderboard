import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api, ApiRequestError } from '../../src/services/api';
import { makeUser, renderApp } from '../support/utils';

const admin = makeUser({ id: 'admin', email: 'admin@example.com', displayName: 'Admin', role: 'admin' });
const pending = makeUser({ id: 'p1', email: 'new@example.com', displayName: 'Newbie', status: 'pending' });

describe('AdminPage', () => {
  it('lists pending users by default and approves one', async () => {
    const list = vi
      .spyOn(api, 'listUsers')
      .mockResolvedValueOnce({ users: [pending] })
      .mockResolvedValueOnce({ users: [] });
    const approve = vi.spyOn(api, 'approveUser').mockResolvedValue({ user: { ...pending, status: 'approved' } });
    renderApp('/admin', admin);
    const user = userEvent.setup();

    const row = await screen.findByTestId('user-row-new@example.com');
    expect(list).toHaveBeenCalledWith('pending');

    await user.click(within(row).getByRole('button', { name: 'Approve' }));
    expect(approve).toHaveBeenCalledWith('p1');
    expect(await screen.findByText('No users.')).toBeInTheDocument();
  });

  it('switches filter to all', async () => {
    const list = vi.spyOn(api, 'listUsers').mockResolvedValue({ users: [admin, pending] });
    renderApp('/admin', admin);
    const user = userEvent.setup();

    await screen.findByTestId('user-row-admin@example.com');
    await user.click(screen.getByRole('button', { name: 'all' }));
    expect(list).toHaveBeenLastCalledWith(undefined);
  });

  it('does not offer deactivate on your own row and locks your role', async () => {
    vi.spyOn(api, 'listUsers').mockResolvedValue({ users: [admin] });
    renderApp('/admin', admin);
    const user = userEvent.setup();

    const row = await screen.findByTestId('user-row-admin@example.com');
    expect(within(row).queryByRole('button', { name: 'Deactivate' })).not.toBeInTheDocument();
    await user.click(within(row).getByRole('button', { name: 'Edit' }));
    const form = screen.getByRole('form', { name: 'Edit admin@example.com' });
    expect(within(form).getByLabelText('Role')).toBeDisabled();
  });

  it('edits a user role', async () => {
    vi.spyOn(api, 'listUsers').mockResolvedValue({ users: [pending] });
    const update = vi.spyOn(api, 'updateUser').mockResolvedValue({ user: { ...pending, role: 'admin' } });
    renderApp('/admin', admin);
    const user = userEvent.setup();

    const row = await screen.findByTestId('user-row-new@example.com');
    await user.click(within(row).getByRole('button', { name: 'Edit' }));
    const form = screen.getByRole('form', { name: 'Edit new@example.com' });
    await user.selectOptions(within(form).getByLabelText('Role'), 'admin');
    await user.click(within(form).getByRole('button', { name: 'Save' }));

    expect(update).toHaveBeenCalledWith('p1', {
      displayName: 'Newbie',
      role: 'admin',
      status: 'pending',
    });
  });

  it('has no email field when editing a user', async () => {
    vi.spyOn(api, 'listUsers').mockResolvedValue({ users: [pending] });
    renderApp('/admin', admin);
    const user = userEvent.setup();

    await user.click(within(await screen.findByTestId('user-row-new@example.com')).getByRole('button', { name: 'Edit' }));
    const form = screen.getByRole('form', { name: 'Edit new@example.com' });
    expect(within(form).queryByLabelText('Email')).not.toBeInTheDocument();
  });

  it('deactivates a user after confirmation, explaining what happens', async () => {
    vi.spyOn(api, 'listUsers').mockResolvedValueOnce({ users: [pending] }).mockResolvedValue({ users: [] });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const deactivate = vi.spyOn(api, 'deactivateUser').mockResolvedValue({ user: pending });
    renderApp('/admin', admin);
    const user = userEvent.setup();

    const row = await screen.findByTestId('user-row-new@example.com');
    await user.click(within(row).getByRole('button', { name: 'Deactivate' }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Deactivate Newbie?'));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Their matches and ratings are kept'));
    expect(deactivate).toHaveBeenCalledWith('p1');
    expect(await screen.findByText('No users.')).toBeInTheDocument();
  });

  it('keeps the user when the deactivation is cancelled', async () => {
    vi.spyOn(api, 'listUsers').mockResolvedValue({ users: [pending] });
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const deactivate = vi.spyOn(api, 'deactivateUser');
    renderApp('/admin', admin);

    const row = await screen.findByTestId('user-row-new@example.com');
    await userEvent.setup().click(within(row).getByRole('button', { name: 'Deactivate' }));
    expect(deactivate).not.toHaveBeenCalled();
  });

  it('lists deactivated accounts without any actions', async () => {
    const gone = makeUser({
      id: 'g1',
      email: 'legacy_kylo@example.com',
      displayName: 'legacy_Kylo',
      deactivatedAt: '2026-05-01T00:00:00.000Z',
    });
    const list = vi.spyOn(api, 'listUsers').mockResolvedValue({ users: [gone] });
    renderApp('/admin', admin);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'deactivated' }));
    expect(list).toHaveBeenLastCalledWith('deactivated');

    const row = await screen.findByTestId('user-row-legacy_kylo@example.com');
    expect(row).toHaveTextContent('deactivated');
    expect(row).toHaveTextContent(`Deactivated ${new Date('2026-05-01T00:00:00.000Z').toLocaleDateString()}`);
    expect(within(row).queryAllByRole('button')).toHaveLength(0);
  });

  it('disables approve until the user confirms their email', async () => {
    const unverified = makeUser({ id: 'u2', email: 'new@example.com', status: 'pending', emailVerified: false });
    vi.spyOn(api, 'listUsers').mockResolvedValue({ users: [unverified] });
    renderApp('/admin', admin);

    const row = await screen.findByTestId('user-row-new@example.com');
    expect(within(row).getByText('email not confirmed')).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Approve' })).toBeDisabled();
    expect(within(row).getByRole('button', { name: 'Reject' })).toBeEnabled();
  });

  it('rejects a pending user', async () => {
    vi.spyOn(api, 'listUsers').mockResolvedValueOnce({ users: [pending] }).mockResolvedValueOnce({ users: [] });
    const reject = vi.spyOn(api, 'rejectUser').mockResolvedValue({ user: { ...pending, status: 'rejected' } });
    renderApp('/admin', admin);

    const row = await screen.findByTestId('user-row-new@example.com');
    await userEvent.setup().click(within(row).getByRole('button', { name: 'Reject' }));
    expect(reject).toHaveBeenCalledWith('p1');
    expect(await screen.findByText('No users.')).toBeInTheDocument();
  });

  it('shows errors from actions and keeps the list', async () => {
    vi.spyOn(api, 'listUsers').mockResolvedValue({ users: [pending] });
    vi.spyOn(api, 'approveUser').mockRejectedValue(
      new ApiRequestError(400, 'This user has not confirmed their email yet'),
    );
    renderApp('/admin', admin);

    const row = await screen.findByTestId('user-row-new@example.com');
    await userEvent.setup().click(within(row).getByRole('button', { name: 'Approve' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This user has not confirmed their email yet');
    expect(screen.getByTestId('user-row-new@example.com')).toBeInTheDocument();
  });
});
