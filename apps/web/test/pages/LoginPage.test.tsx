import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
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
    expect(await screen.findByRole('status')).toHaveTextContent(
      'If jyn@example.com has an account waiting for confirmation, a new link is on its way.',
    );
    // It can be sent again.
    expect(screen.getByRole('button', { name: 'Send it again' })).toBeInTheDocument();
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

  it('lets anyone ask for a new link without logging in', async () => {
    const resend = vi.spyOn(api, 'resendVerification').mockResolvedValue(undefined);
    renderApp('/login', null);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: "Didn't get the confirmation email?" }));
    const form = screen.getByRole('form', { name: 'Resend confirmation email' });
    await user.type(within(form).getByLabelText('Email'), 'jyn@example.com');
    await user.click(within(form).getByRole('button', { name: 'Send me a new link' }));

    expect(resend).toHaveBeenCalledWith('jyn@example.com');
    expect(await within(form).findByRole('status')).toHaveTextContent(/If jyn@example.com has an account/);
  });

  it('hides the separate resend box once the login itself asks to confirm the email', async () => {
    vi.spyOn(api, 'login').mockRejectedValue(
      new ApiRequestError(403, 'Please confirm your email address first.', 'EMAIL_NOT_VERIFIED'),
    );
    renderApp('/login', null);
    const user = userEvent.setup();
    expect(await screen.findByRole('button', { name: "Didn't get the confirmation email?" })).toBeInTheDocument();

    await user.type(screen.getByLabelText('Email'), 'jyn@example.com');
    await user.type(screen.getByLabelText('Password'), 'long-password');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    await screen.findByRole('button', { name: 'Resend confirmation email' });
    expect(screen.queryByRole('button', { name: "Didn't get the confirmation email?" })).not.toBeInTheDocument();
  });
});
