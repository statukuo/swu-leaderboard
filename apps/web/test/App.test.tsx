import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { makeUser, renderApp } from './support/utils';

describe('App routing', () => {
  it('shows the landing page with a create-account prompt when logged out', async () => {
    renderApp('/', null);
    expect(await screen.findByRole('heading', { name: 'Climb the leaderboard' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Create account' }).length).toBeGreaterThan(0);
  });

  it('shows the leaderboard home page when logged in', async () => {
    renderApp('/', makeUser());
    const home = await screen.findByTestId('home');
    expect(within(home).getByRole('heading', { name: 'Leaderboard' })).toBeInTheDocument();
    expect(await within(home).findByRole('heading', { name: 'Season 1' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Create account' })).not.toBeInTheDocument();
  });

  it('redirects players away from /admin', async () => {
    renderApp('/admin', makeUser());
    expect(await screen.findByTestId('home')).toBeInTheDocument();
  });

  it('redirects logged-out users from /account to the login page', async () => {
    renderApp('/account', null);
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });

  it.each(['/login', '/register'])('sends logged-in users from %s to the home page', async (route) => {
    renderApp(route, makeUser());
    expect(await screen.findByTestId('home')).toBeInTheDocument();
  });
});
