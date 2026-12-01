import { describe, expect, it, vi } from 'vitest';
import { api, ApiRequestError } from '../../src/services/api';

function mockFetch(status: number, body?: unknown) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(body === undefined ? null : JSON.stringify(body), { status }),
  );
}

describe('api', () => {
  it('sends JSON and returns the parsed body', async () => {
    const fetchMock = mockFetch(200, { user: { id: '1' } });
    const res = await api.login({ email: 'a@b.co', password: 'pw' });

    expect(res).toEqual({ user: { id: '1' } });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/auth/login');
    expect(init).toMatchObject({ method: 'POST', body: JSON.stringify({ email: 'a@b.co', password: 'pw' }) });
  });

  it('throws ApiRequestError with the server message', async () => {
    mockFetch(403, { error: 'Admin access required' });
    await expect(api.listUsers()).rejects.toEqual(new ApiRequestError(403, 'Admin access required'));
  });

  it('handles 204 responses', async () => {
    mockFetch(204);
    await expect(api.logout()).resolves.toBeUndefined();
  });

  it('adds the status filter to the query string', async () => {
    const fetchMock = mockFetch(200, { users: [] });
    await api.listUsers('pending');
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/admin/users?status=pending');
  });

  it('calls the season endpoints', async () => {
    const fetchMock = mockFetch(200, {});
    await api.getStandings('current');
    await api.startSeason({ name: 'S2', startingRating: 1000 });
    await api.renameSeason('s1', 'Spring');

    expect(fetchMock.mock.calls.map(([url, init]) => [url, init?.method])).toEqual([
      ['/api/seasons/current/standings', 'GET'],
      ['/api/admin/seasons', 'POST'],
      ['/api/admin/seasons/s1', 'PATCH'],
    ]);
  });

  it('sends admin match corrections', async () => {
    const fetchMock = mockFetch(200, { match: {} });
    await api.updateMatch('m1', { outcome: 'draw' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/admin/matches/m1');
    expect(init).toMatchObject({ method: 'PATCH', body: JSON.stringify({ outcome: 'draw' }) });
  });

  it('calls the admin card catalog endpoints', async () => {
    const fetchMock = mockFetch(200, { leaderCount: 1 });
    await expect(api.getCardCatalogStatus()).resolves.toEqual({ leaderCount: 1 });
    await api.syncCardCatalog();
    expect(fetchMock.mock.calls.map(([url, init]) => [url, init?.method, init?.body])).toEqual([
      ['/api/admin/cards/status', 'GET', undefined],
      ['/api/admin/cards/sync', 'POST', undefined],
    ]);
  });

  it('builds the matches query', async () => {
    const fetchMock = mockFetch(200, { matches: [] });
    await api.listMatches();
    await api.listMatches({ season: 's1', mine: true });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/matches?season=current',
      '/api/matches?season=s1&mine=true',
    ]);
  });

  it('calls the confirmation and admin decision endpoints', async () => {
    const fetchMock = mockFetch(200, {});
    await api.confirmMatch('m1');
    await api.disputeMatch('m1');
    await api.resolveDispute('m1', 'discard');
    await api.listNotifications();

    expect(fetchMock.mock.calls.map(([url, init]) => [url, init?.method, init?.body])).toEqual([
      ['/api/matches/m1/confirm', 'POST', undefined],
      ['/api/matches/m1/dispute', 'POST', undefined],
      ['/api/admin/matches/m1/resolve', 'POST', JSON.stringify({ decision: 'discard' })],
      ['/api/notifications', 'GET', undefined],
    ]);
  });

  it('deactivates users instead of deleting them', async () => {
    const fetchMock = mockFetch(200, { user: {} });
    await api.deactivateUser('u1');
    expect(fetchMock.mock.calls[0]!.slice(0, 1)).toEqual(['/api/admin/users/u1/deactivate']);
    expect(fetchMock.mock.calls[0]![1]?.method).toBe('POST');
    expect('deleteUser' in api).toBe(false);
  });

  it('calls the alert endpoints', async () => {
    const fetchMock = mockFetch(200, { alerts: [] });
    await api.listAlerts();
    await api.listAlerts('dismissed');
    await api.dismissAlert('a1');
    expect(fetchMock.mock.calls.map(([url, init]) => [url, init?.method])).toEqual([
      ['/api/admin/alerts?status=open', 'GET'],
      ['/api/admin/alerts?status=dismissed', 'GET'],
      ['/api/admin/alerts/a1/dismiss', 'POST'],
    ]);
  });

  it('fetches the public leaderboard', async () => {
    const fetchMock = mockFetch(200, { season: {}, standings: [] });
    await api.getLeaderboard();
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/leaderboard');
  });

  it('fetches the player’s leaders for a season', async () => {
    const fetchMock = mockFetch(200, { leaders: [] });
    await api.myLeaders();
    await api.myLeaders('s 1');
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/account/leaders?season=current',
      '/api/account/leaders?season=s%201',
    ]);
  });

  it('fetches the most played leaders', async () => {
    const fetchMock = mockFetch(200, { season: {}, leaders: [] });
    await api.getPopularLeaders();
    await api.getPopularLeaders(3);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/leaderboard/leaders?limit=10', '/api/leaderboard/leaders?limit=3']);
  });

  it('calls the admin email endpoints', async () => {
    const fetchMock = mockFetch(200, { user: {} });
    await api.adminResendVerification('u1');
    await api.adminConfirmEmail('u1');
    expect(fetchMock.mock.calls.map(([url, init]) => [url, init?.method])).toEqual([
      ['/api/admin/users/u1/resend-verification', 'POST'],
      ['/api/admin/users/u1/confirm-email', 'POST'],
    ]);
    expect('resendMyVerification' in api).toBe(false);
  });
});
