import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api, ApiRequestError } from '../../src/services/api';
import { makeUser, renderApp } from '../support/utils';

describe('VerifyEmailPage', () => {
  it('confirms the token from the link exactly once', async () => {
    const verify = vi.spyOn(api, 'verifyEmail').mockResolvedValue({ user: makeUser({ status: 'pending' }) });
    renderApp('/verify-email?token=abc123', null);

    expect(await screen.findByRole('status')).toHaveTextContent(/admin will review your account/);
    expect(verify).toHaveBeenCalledTimes(1);
    expect(verify).toHaveBeenCalledWith('abc123');
  });

  it('shows the error for an expired link', async () => {
    vi.spyOn(api, 'verifyEmail').mockRejectedValue(
      new ApiRequestError(400, 'This verification link is invalid or has expired'),
    );
    renderApp('/verify-email?token=old', null);
    expect(await screen.findByRole('alert')).toHaveTextContent(/invalid or has expired/);
  });

  it('handles a link without a token', async () => {
    const verify = vi.spyOn(api, 'verifyEmail');
    renderApp('/verify-email', null);
    expect(await screen.findByRole('alert')).toHaveTextContent(/incomplete/);
    expect(verify).not.toHaveBeenCalled();
  });

  it('updates the logged-in user after confirming a changed email', async () => {
    vi.spyOn(api, 'verifyEmail').mockResolvedValue({ user: makeUser({ emailVerified: true }) });
    renderApp('/verify-email?token=abc', makeUser({ emailVerified: false }));
    await screen.findByRole('status');
    await userEvent.setup().click(screen.getByRole('link', { name: 'Continue' }));
    expect(await screen.findByRole('heading', { name: 'My account' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Email not confirmed' })).not.toBeInTheDocument();
  });

  it('lets the user ask for a new link from an expired one', async () => {
    vi.spyOn(api, 'verifyEmail').mockRejectedValue(new ApiRequestError(400, 'This verification link is invalid or has expired'));
    const resend = vi.spyOn(api, 'resendVerification').mockResolvedValue(undefined);
    renderApp('/verify-email?token=old', null);
    const user = userEvent.setup();

    expect(await screen.findByRole('heading', { name: 'Get a new link' })).toBeInTheDocument();
    const form = screen.getByRole('form', { name: 'Resend confirmation email' });
    await user.type(within(form).getByLabelText('Email'), 'jyn@example.com');
    await user.click(within(form).getByRole('button', { name: 'Send me a new link' }));
    expect(resend).toHaveBeenCalledWith('jyn@example.com');
  });
});
