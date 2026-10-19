import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api, ApiRequestError } from '../../src/services/api';
import { makeUser, renderApp } from '../support/utils';

describe('RegisterPage', () => {
  it('submits the form and tells the user to wait for approval', async () => {
    const register = vi.spyOn(api, 'register').mockResolvedValue({ user: makeUser({ status: 'pending' }) });
    renderApp('/register', null);
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), 'rey@example.com');
    await user.type(screen.getByLabelText('Display name'), 'Rey');
    await user.type(screen.getByLabelText('Password'), 'long-password');
    await user.click(screen.getByRole('button', { name: 'Request account' }));

    expect(register).toHaveBeenCalledWith({
      email: 'rey@example.com',
      displayName: 'Rey',
      password: 'long-password',
    });
    expect(await screen.findByRole('status')).toHaveTextContent(/admin needs to approve/);
  });

  it('shows the server error', async () => {
    vi.spyOn(api, 'register').mockRejectedValue(new ApiRequestError(409, 'Email already in use'));
    renderApp('/register', null);
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), 'rey@example.com');
    await user.type(screen.getByLabelText('Display name'), 'Rey');
    await user.type(screen.getByLabelText('Password'), 'long-password');
    await user.click(screen.getByRole('button', { name: 'Request account' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Email already in use');
  });

  it('offers to resend the confirmation email after signing up', async () => {
    vi.spyOn(api, 'register').mockResolvedValue({ user: makeUser({ status: 'pending', emailVerified: false }) });
    const resend = vi.spyOn(api, 'resendVerification').mockResolvedValue(undefined);
    renderApp('/register', null);
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), 'jyn@example.com');
    await user.type(screen.getByLabelText('Display name'), 'Jyn');
    await user.type(screen.getByLabelText('Password'), 'long-password');
    await user.click(screen.getByRole('button', { name: 'Request account' }));

    expect(await screen.findByRole('heading', { name: "Didn't get the email?" })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Resend confirmation email' }));
    expect(resend).toHaveBeenCalledWith('jyn@example.com');
  });
});
