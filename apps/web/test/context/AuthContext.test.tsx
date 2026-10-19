import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthProvider } from '../../src/context/AuthContext';
import { useAuth } from '../../src/hooks/useAuth';
import { api, ApiRequestError } from '../../src/services/api';
import { makeUser } from '../support/utils';

function Probe() {
  const { user, loading, login, logout, setUser } = useAuth();
  if (loading) return <p>loading</p>;
  return (
    <>
      <p>user: {user?.displayName ?? 'none'}</p>
      <button onClick={() => void login({ email: 'rey@example.com', password: 'long-password' }).catch(() => {})}>
        login
      </button>
      <button onClick={() => void logout()}>logout</button>
      <button onClick={() => setUser(makeUser({ displayName: 'Renamed' }))}>rename</button>
    </>
  );
}

function renderProvider() {
  return render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
}

describe('AuthProvider', () => {
  it('loads the session on start', async () => {
    vi.spyOn(api, 'me').mockResolvedValue({ user: makeUser() });
    renderProvider();
    expect(screen.getByText('loading')).toBeInTheDocument();
    expect(await screen.findByText('user: Rey')).toBeInTheDocument();
  });

  it('treats a failed session check as logged out', async () => {
    vi.spyOn(api, 'me').mockRejectedValue(new ApiRequestError(401, 'Not authenticated'));
    renderProvider();
    expect(await screen.findByText('user: none')).toBeInTheDocument();
  });

  it('logs in, updates and logs out the user', async () => {
    vi.spyOn(api, 'me').mockRejectedValue(new ApiRequestError(401, 'Not authenticated'));
    const login = vi.spyOn(api, 'login').mockResolvedValue({ user: makeUser() });
    const logout = vi.spyOn(api, 'logout').mockResolvedValue(undefined);
    renderProvider();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'login' }));
    expect(await screen.findByText('user: Rey')).toBeInTheDocument();
    expect(login).toHaveBeenCalledWith({ email: 'rey@example.com', password: 'long-password' });

    await user.click(screen.getByRole('button', { name: 'rename' }));
    expect(screen.getByText('user: Renamed')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'logout' }));
    expect(await screen.findByText('user: none')).toBeInTheDocument();
    expect(logout).toHaveBeenCalled();
  });

  it('stays logged out when the login fails', async () => {
    vi.spyOn(api, 'me').mockRejectedValue(new ApiRequestError(401, 'Not authenticated'));
    vi.spyOn(api, 'login').mockRejectedValue(new ApiRequestError(401, 'Invalid email or password'));
    renderProvider();

    await userEvent.setup().click(await screen.findByRole('button', { name: 'login' }));
    await waitFor(() => expect(api.login).toHaveBeenCalled());
    expect(screen.getByText('user: none')).toBeInTheDocument();
  });
});
