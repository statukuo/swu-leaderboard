import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api, ApiRequestError } from '../../src/services/api';
import { makeUser, renderApp } from '../support/utils';

describe('LoginPage', () => {
  it('logs in and lands on the home page', async () => {
    vi.spyOn(api, 'login').mockResolvedValue({ user: makeUser() });
    renderApp('/login', null);
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), 'rey@example.com');
    await user.type(screen.getByLabelText('Password'), 'long-password');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByTestId('home')).toBeInTheDocument();
  });

  it('shows the pending-approval message', async () => {
    vi.spyOn(api, 'login').mockRejectedValue(
      new ApiRequestError(403, 'Your account is pending approval by an admin'),
    );
    renderApp('/login', null);
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), 'rey@example.com');
    await user.type(screen.getByLabelText('Password'), 'long-password');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/pending approval/);
  });

  it('offers to resend the confirmation email', async () => {
    vi.spyOn(api, 'login').mockRejectedValue(
      new ApiRequestError(403, 'Please confirm your email address first.', 'EMAIL_NOT_VERIFIED'),
    );
    const resend = vi.spyOn(api, 'resendVerification').mockResolvedValue(undefined);
    renderApp('/login', null);
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), 'jyn@example.com');
    await user.type(screen.getByLabelText('Password'), 'long-password');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    await user.click(await screen.findByRole('button', { name: 'Resend confirmation email' }));

    expect(resend).toHaveBeenCalledWith('jyn@example.com');
    expect(await screen.findByRole('status')).toHaveTextContent(/new confirmation link/);
  });

  it('does not offer a resend for other login errors', async () => {
    vi.spyOn(api, 'login').mockRejectedValue(new ApiRequestError(401, 'Invalid email or password'));
    renderApp('/login', null);
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), 'jyn@example.com');
    await user.type(screen.getByLabelText('Password'), 'long-password');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: 'Resend confirmation email' })).not.toBeInTheDocument();
  });
});
