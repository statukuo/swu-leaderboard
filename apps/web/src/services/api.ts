import type {
  AdminUpdateMatchInput,
  Alert,
  LeaderRecord,
  AdminUpdateUserInput,
  DisputeDecision,
  Notification,
  ErrorCode,
  ChangePasswordInput,
  LoginInput,
  Match,
  Player,
  PlayerCardUsage,
  ReportMatchInput,
  PublicUser,
  RegisterInput,
  Season,
  SeasonLeaderUsage,
  SeasonResult,
  SeasonStandings,
  StartSeasonInput,
  UpdateSeasonInput,
  MetaLeaders,
  UpdateProfileInput,
  UserListFilter,
  UserStatus,
} from '@swu/shared';

export class ApiRequestError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: ErrorCode,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as { error?: string; code?: ErrorCode };
  if (!res.ok) {
    throw new ApiRequestError(res.status, data.error ?? `Request failed (${res.status})`, data.code);
  }
  return data as T;
}

type UserResponse = { user: PublicUser };

export const api = {
  register: (input: RegisterInput) => request<UserResponse>('POST', '/auth/register', input),
  login: (input: LoginInput) => request<UserResponse>('POST', '/auth/login', input),
  logout: () => request<void>('POST', '/auth/logout'),
  me: () => request<UserResponse>('GET', '/auth/me'),
  verifyEmail: (token: string) => request<UserResponse>('POST', '/auth/verify-email', { token }),
  resendVerification: (email: string) => request<void>('POST', '/auth/resend-verification', { email }),

  updateProfile: (input: UpdateProfileInput) => request<UserResponse>('PATCH', '/account', input),
  /** The logged-in player's record per leader in a season ("current" by default). */
  myLeaders: (season = 'current') =>
    request<{ leaders: LeaderRecord[] }>('GET', `/account/leaders?season=${encodeURIComponent(season)}`),
  mySeasonResults: () => request<{ results: SeasonResult[] }>('GET', '/account/seasons'),
  changePassword: (input: ChangePasswordInput) => request<void>('PUT', '/account/password', input),

  listUsers: (status?: UserListFilter) =>
    request<{ users: PublicUser[] }>('GET', `/admin/users${status ? `?status=${status}` : ''}`),
  approveUser: (id: string) => request<UserResponse>('POST', `/admin/users/${id}/approve`),
  rejectUser: (id: string) => request<UserResponse>('POST', `/admin/users/${id}/reject`),
  updateUser: (id: string, input: AdminUpdateUserInput) =>
    request<UserResponse>('PATCH', `/admin/users/${id}`, input),
  /** Admin: send a new confirmation link to a pending, unconfirmed account. */
  adminResendVerification: (id: string) => request<void>('POST', `/admin/users/${id}/resend-verification`),
  /** Admin: mark an account's email as confirmed without the link. */
  adminConfirmEmail: (id: string) => request<UserResponse>('POST', `/admin/users/${id}/confirm-email`),
  deactivateUser: (id: string) => request<UserResponse>('POST', `/admin/users/${id}/deactivate`),

  listPlayers: () => request<{ players: Player[] }>('GET', '/players'),
  /** Leaders and bases a player has used, most played first. */
  playerCards: (id: string) => request<PlayerCardUsage>('GET', `/players/${encodeURIComponent(id)}/cards`),
  /** Matches of a season ("current" by default), optionally only the logged-in player's. */
  listMatches: (options: { season?: string; mine?: boolean } = {}) => {
    const params = new URLSearchParams({ season: options.season ?? 'current' });
    if (options.mine) params.set('mine', 'true');
    return request<{ matches: Match[] }>('GET', `/matches?${params.toString()}`);
  },
  reportMatch: (input: ReportMatchInput) => request<{ match: Match }>('POST', '/matches', input),
  confirmMatch: (id: string) => request<{ match: Match }>('POST', `/matches/${id}/confirm`),
  disputeMatch: (id: string) => request<{ match: Match }>('POST', `/matches/${id}/dispute`),
  listNotifications: () => request<{ notifications: Notification[] }>('GET', '/notifications'),
  resolveDispute: (id: string, decision: DisputeDecision) =>
    request<{ match: Match }>('POST', `/admin/matches/${id}/resolve`, { decision }),
  voidMatch: (id: string) => request<void>('POST', `/admin/matches/${id}/void`),
  listAlerts: (status: 'open' | 'dismissed' | 'all' = 'open') =>
    request<{ alerts: Alert[] }>('GET', `/admin/alerts?status=${status}`),
  dismissAlert: (id: string) => request<{ alert: Alert }>('POST', `/admin/alerts/${id}/dismiss`),
  updateMatch: (id: string, input: AdminUpdateMatchInput) =>
    request<{ match: Match }>('PATCH', `/admin/matches/${id}`, input),

  getCardCatalogStatus: () =>
    request<{ exists: boolean; leaderCount: number; baseCount: number; updatedAt: string }>('GET', '/admin/cards/status'),
  syncCardCatalog: () =>
    request<{ leaderCount: number; baseCount: number; updatedAt: string; imagesFailed: string[]; locationsFailed: string | null }>(
      'POST',
      '/admin/cards/sync',
    ),

  /** Public: the current season's standings. 404 when no season is running. */
  getLeaderboard: () => request<SeasonStandings>('GET', '/leaderboard'),
  /** Public: the current season's most played leaders. 404 when no season is running. */
  getPopularLeaders: (limit = 10) => request<SeasonLeaderUsage>('GET', `/leaderboard/leaders?limit=${limit}`),
  /** Public: the leaders the admin marked as META. */
  getMetaLeaders: () => request<MetaLeaders>('GET', '/leaderboard/meta'),
  setMetaLeaders: (leaderIds: string[]) => request<MetaLeaders>('PUT', '/admin/meta-leaders', { leaderIds }),
  listSeasons: () => request<{ seasons: Season[] }>('GET', '/seasons'),
  /** `seasonId` can be "current". */
  getStandings: (seasonId: string) => request<SeasonStandings>('GET', `/seasons/${seasonId}/standings`),
  startSeason: (input: StartSeasonInput) => request<{ season: Season }>('POST', '/admin/seasons', input),
  renameSeason: (id: string, name: string) => request<{ season: Season }>('PATCH', `/admin/seasons/${id}`, { name }),
  updateSeason: (id: string, input: UpdateSeasonInput) =>
    request<{ season: Season }>('PATCH', `/admin/seasons/${id}`, input),
};

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Something went wrong';
}
