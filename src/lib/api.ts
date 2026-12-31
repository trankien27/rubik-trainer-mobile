import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  AlgPracticeStateResponse,
  AuthResponse,
  DailyChallengeStateDto,
  DailySolveItemDto,
  FriendsOverviewDto,
  GlobalLeaderboardEntryDto,
  LlComboSolveDto,
  LlComboStateResponse,
  PlayerAnalyticsResponse,
  SessionDto,
  SessionSolvesResponse,
  SolveDto,
  SolvePenalty,
  UserDto,
  UserSearchItemDto,
} from '../types/api';

const TOKEN_KEY = 'rt_mobile_token';
const REFRESH_KEY = 'rt_mobile_refresh_token';

export const API_BASE_URL = 'https://rubik-trainer-be.fly.dev';

let cachedToken: string | null = null;
let cachedRefresh: string | null = null;
let inFlightRefresh: Promise<string | null> | null = null;

function decodeBase64Url(input: string): string {
  const base64 = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  if (typeof globalThis.atob === 'function') {
    return globalThis.atob(padded);
  }
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
  let output = '';
  for (let i = 0; i < padded.length; i += 4) {
    const c1 = chars.indexOf(padded[i]);
    const c2 = chars.indexOf(padded[i + 1]);
    const c3 = chars.indexOf(padded[i + 2]);
    const c4 = chars.indexOf(padded[i + 3]);
    const n = (c1 << 18) | (c2 << 12) | ((c3 & 63) << 6) | (c4 & 63);
    output += String.fromCharCode((n >> 16) & 255);
    if (c3 !== 64) output += String.fromCharCode((n >> 8) & 255);
    if (c4 !== 64) output += String.fromCharCode(n & 255);
  }
  return output;
}

function isJwtExpiringSoon(token: string, bufferSec = 120): boolean {
  try {
    const payloadPart = token.split('.')[1];
    if (!payloadPart) return false;
    const payload = JSON.parse(decodeBase64Url(payloadPart)) as { exp?: number };
    if (!payload.exp) return false;
    const nowSec = Math.floor(Date.now() / 1000);
    return payload.exp - nowSec <= bufferSec;
  } catch {
    return false;
  }
}

export async function initApiStorage(): Promise<{ hasToken: boolean }> {
  const [token, refresh] = await Promise.all([
    AsyncStorage.getItem(TOKEN_KEY),
    AsyncStorage.getItem(REFRESH_KEY),
  ]);
  cachedToken = token;
  cachedRefresh = refresh;
  return { hasToken: Boolean(token || refresh) };
}

export function getStoredToken(): string | null {
  return cachedToken;
}

export async function setAuthTokens(token: string, refreshToken?: string | null): Promise<void> {
  cachedToken = token;
  await AsyncStorage.setItem(TOKEN_KEY, token);
  if (refreshToken) {
    cachedRefresh = refreshToken;
    await AsyncStorage.setItem(REFRESH_KEY, refreshToken);
  }
}

export async function clearAuthTokens(): Promise<void> {
  cachedToken = null;
  cachedRefresh = null;
  await Promise.all([AsyncStorage.removeItem(TOKEN_KEY), AsyncStorage.removeItem(REFRESH_KEY)]);
}

// Single-flight refresh lock so parallel 401s never rotate/invalidate each other's refresh token
export async function refreshAccessToken(): Promise<string | null> {
  if (inFlightRefresh) return inFlightRefresh;

  const refreshToUse = cachedRefresh;
  if (!refreshToUse) return null;

  inFlightRefresh = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: refreshToUse }),
      });

      if (!res.ok) {
        // Only clear tokens if the refresh token we sent is still the current one and server explicitly rejected it
        if ((res.status === 401 || res.status === 403) && cachedRefresh === refreshToUse) {
          await clearAuthTokens();
        }
        return null;
      }

      const data = (await res.json()) as AuthResponse;
      if (!data?.token) return null;
      await setAuthTokens(data.token, data.refreshToken ?? refreshToUse);
      return data.token;
    } catch {
      // Network error / Fly.io cold start -> DO NOT wipe tokens!
      return null;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

export async function ensureFreshAccessToken(): Promise<string> {
  if (cachedToken && !isJwtExpiringSoon(cachedToken, 120)) {
    return cachedToken;
  }
  const refreshed = await refreshAccessToken();
  return refreshed ?? cachedToken ?? '';
}

async function request<T>(path: string, options: RequestInit = {}, allowRetry = true): Promise<T> {
  // Only bypass refresh for auth endpoints that don't use an access token (NOT /api/auth/me!)
  const isAuthBypass =
    path.startsWith('/api/auth/login') ||
    path.startsWith('/api/auth/register') ||
    path.startsWith('/api/auth/refresh') ||
    path.startsWith('/api/auth/logout');

  let token = cachedToken;
  if (
    !isAuthBypass &&
    ((!token && cachedRefresh) || (token && cachedRefresh && isJwtExpiringSoon(token, 90)))
  ) {
    const fresh = await refreshAccessToken();
    if (fresh) token = fresh;
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });

  if (res.status === 401 && allowRetry && !isAuthBypass && cachedRefresh) {
    const nextToken = await refreshAccessToken();
    if (nextToken) return request<T>(path, options, false);
  }

  if (!res.ok) {
    let msg = `Lỗi HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data?.message) msg = data.message;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  // Auth
  login: (body: { emailOrUsername: string; password: string }) =>
    request<AuthResponse>('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  register: (body: { email: string; username: string; displayName: string; password: string }) =>
    request<AuthResponse>('/api/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  logout: () =>
    request<void>('/api/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refreshToken: cachedRefresh }),
    }),
  me: () => request<UserDto>('/api/auth/me'),

  // Sessions & Solves
  getSessions: () => request<SessionDto[]>('/api/sessions'),
  createSession: (name: string, eventType = '333') =>
    request<SessionDto>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify({ name, eventType }),
    }),
  getSessionSolves: (sessionId: string) =>
    request<SessionSolvesResponse>(`/api/solves/session/${sessionId}`),
  createSolve: (body: {
    sessionId: string;
    rawMs: number;
    penalty: SolvePenalty;
    scramble: string;
    comment?: string;
    inspectionMs?: number | null;
  }) => request<SolveDto>('/api/solves', { method: 'POST', body: JSON.stringify(body) }),
  updateSolve: (id: string, body: { penalty: SolvePenalty }) =>
    request<SolveDto>(`/api/solves/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteSolve: (id: string) => request<void>(`/api/solves/${id}`, { method: 'DELETE' }),

  // Daily Ao5
  getDailyChallenge: () => request<DailyChallengeStateDto>('/api/daily'),
  submitDailyChallenge: (solves: DailySolveItemDto[]) =>
    request<DailyChallengeStateDto>('/api/daily/submit', {
      method: 'POST',
      body: JSON.stringify({ solves }),
    }),

  // Leaderboard
  getGlobalLeaderboard: (metric: 'single' | 'ao5' | 'ao12', eventType = '333') =>
    request<GlobalLeaderboardEntryDto[]>(
      `/api/leaderboard/global?metric=${metric}&eventType=${eventType}`
    ),

  // CFOP & ZBLL Alg Practice
  getAlgPracticeState: () => request<AlgPracticeStateResponse>('/api/alg-practice/state'),
  createAlgPracticeSolve: (body: {
    caseId: string;
    category: 'f2l' | 'oll' | 'pll' | 'zbll';
    rawMs: number;
    penalty: SolvePenalty;
  }) =>
    request<unknown>('/api/alg-practice/solves', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  setAlgLearned: (
    caseId: string,
    body: { category: 'f2l' | 'oll' | 'pll' | 'zbll'; learned: boolean }
  ) =>
    request<void>(`/api/alg-practice/learned/${encodeURIComponent(caseId)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  // LL Combo Trainer (OLL + PLL)
  getLlComboState: () => request<LlComboStateResponse>('/api/ll-combos/state'),
  createLlComboSolve: (body: {
    ollCaseId: string;
    pllCaseId: string;
    setupScramble: string;
    rawMs: number;
    inspectionMs?: number | null;
    penalty: SolvePenalty;
  }) =>
    request<LlComboSolveDto>('/api/ll-combos/solves', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateLlComboSolve: (id: string, body: { penalty: SolvePenalty }) =>
    request<LlComboSolveDto>(`/api/ll-combos/solves/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  deleteLlComboSolve: (id: string) =>
    request<void>(`/api/ll-combos/solves/${id}`, { method: 'DELETE' }),

  // Player Analytics
  getPlayerAnalytics: (eventType = '333', range = '30d', sessionId?: string | null) => {
    const qs = new URLSearchParams({ eventType, range });
    if (sessionId) qs.set('sessionId', sessionId);
    return request<PlayerAnalyticsResponse>(`/api/analytics/me?${qs.toString()}`);
  },

  // Friends & Online Invites
  getFriends: () => request<FriendsOverviewDto>('/api/friends'),
  searchUsers: (q: string) =>
    request<UserSearchItemDto[]>(`/api/friends/search?q=${encodeURIComponent(q.trim())}`),
  sendFriendRequest: (body: { targetUserId?: string; username?: string }) =>
    request<{ status: string; message: string }>('/api/friends/request', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  acceptFriendRequest: (friendshipId: string) =>
    request<{ status: string }>(`/api/friends/requests/${friendshipId}/accept`, {
      method: 'POST',
    }),
  declineFriendRequest: (friendshipId: string) =>
    request<void>(`/api/friends/requests/${friendshipId}/decline`, {
      method: 'POST',
    }),
  removeFriend: (friendUserId: string) =>
    request<void>(`/api/friends/${friendUserId}`, {
      method: 'DELETE',
    }),
};
