import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ResendVerification } from '../../src/components/ResendVerification';
import { api, ApiRequestError } from '../../src/services/api';

describe('ResendVerification', () => {
  describe('with a known email', () => {
    it('is a single button that sends a new link to that address', async () => {
      const resend = vi.spyOn(api, 'resendVerification').mockResolvedValue(undefined);
      render(<ResendVerification email="jyn@example.com" />);
      const user = userEvent.setup();

      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Resend confirmation email' }));
      expect(resend).toHaveBeenCalledWith('jyn@example.com');
      expect(await screen.findByRole('status')).toHaveTextContent(
        'If jyn@example.com has an account waiting for confirmation, a new link is on its way.',
      );

      await user.click(screen.getByRole('button', { name: 'Send it again' }));
      expect(resend).toHaveBeenCalledTimes(2);
    });

    it('uses a custom label', () => {
      render(<ResendVerification email="jyn@example.com" label="Send me a new link" />);
      expect(screen.getByRole('button', { name: 'Send me a new link' })).toBeInTheDocument();
    });
  });

  describe('without an email', () => {
    it('asks for the address first', async () => {
      const resend = vi.spyOn(api, 'resendVerification').mockResolvedValue(undefined);
      render(<ResendVerification />);
      const user = userEvent.setup();
      const form = screen.getByRole('form', { name: 'Resend confirmation email' });

      // The address is required.
      await user.click(within(form).getByRole('button', { name: 'Resend confirmation email' }));
      expect(resend).not.toHaveBeenCalled();

      await user.type(within(form).getByLabelText('Email'), 'cassian@example.com');
      await user.click(within(form).getByRole('button', { name: 'Resend confirmation email' }));
      expect(resend).toHaveBeenCalledWith('cassian@example.com');
      expect(await within(form).findByRole('status')).toHaveTextContent(/If cassian@example.com has an account/);
    });
  });

  it('never says whether the address has an account', async () => {
    vi.spyOn(api, 'resendVerification').mockResolvedValue(undefined);
    render(<ResendVerification email="ghost@example.com" />);
    await userEvent.setup().click(screen.getByRole('button'));
    expect(await screen.findByRole('status')).toHaveTextContent(/^If ghost@example.com has an account/);
  });

  it('shows errors, e.g. the rate limit', async () => {
    vi.spyOn(api, 'resendVerification').mockRejectedValue(
      new ApiRequestError(429, 'Too many verification emails requested. Try again in 15 minutes.'),
    );
    render(<ResendVerification email="jyn@example.com" />);
    await userEvent.setup().click(screen.getByRole('button'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many verification emails requested.');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Resend confirmation email' })).toBeEnabled();
  });
});
