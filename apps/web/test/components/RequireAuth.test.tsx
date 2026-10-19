import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { PublicUser } from '@swu/shared';
import { AuthContext, type AuthState } from '../../src/context/AuthContext';
import { RequireAuth } from '../../src/components/RequireAuth';
import { makeUser } from '../support/utils';

function renderGuarded(user: PublicUser | null, role?: 'admin') {
  const auth: AuthState = { user, loading: false, login: vi.fn(), logout: vi.fn(), setUser: vi.fn() };
  return render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={['/secret']}>
        <Routes>
          <Route path="/" element={<p>home</p>} />
          <Route path="/login" element={<p>login</p>} />
          <Route
            path="/secret"
            element={
              <RequireAuth role={role}>
                <p>secret</p>
              </RequireAuth>
            }
          />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe('RequireAuth', () => {
  it('sends logged-out users to the login page', () => {
    renderGuarded(null);
    expect(screen.getByText('login')).toBeInTheDocument();
    expect(screen.queryByText('secret')).not.toBeInTheDocument();
  });

  it('shows the page to any logged-in user when no role is needed', () => {
    renderGuarded(makeUser());
    expect(screen.getByText('secret')).toBeInTheDocument();
  });

  it('sends users without the role home', () => {
    renderGuarded(makeUser({ role: 'player' }), 'admin');
    expect(screen.getByText('home')).toBeInTheDocument();
  });

  it('shows the page to users with the role', () => {
    renderGuarded(makeUser({ role: 'admin' }), 'admin');
    expect(screen.getByText('secret')).toBeInTheDocument();
  });
});
