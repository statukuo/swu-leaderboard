import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { makeUser, renderApp } from '../support/utils';

describe('NotFoundPage', () => {
  it('is shown for unknown routes, with a way back', async () => {
    renderApp('/does-not-exist', null);
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back home' })).toHaveAttribute('href', '/');
  });

  it('keeps the layout for logged-in users', async () => {
    renderApp('/nope', makeUser());
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Account' })).toBeInTheDocument();
  });
});
