import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type {
  AlgPracticeStateResponse,
  AuthResponse,
  DailyChallengeStateDto,
  DailySolveItemDto,
  GlobalLeaderboardEntryDto,
  SessionDto,
  SessionSolvesResponse,
  SolveDto,
  SolvePenalty,
  UserDto,
} from '../types/api';

const TOKEN_KEY = 'rt_mobile_token';
const REFRESH_KEY = 'rt_mobile_refresh_token';
const API_URL_KEY = 'rt_mobile_api_url';

const DEFAULT_API_URL =
  process.env.EXPO_PUBLIC_API_URL ||
  (Platform.OS === 'android' ? 'http://10.0.2.2:5162' : 'http://localhost:5162');

let cachedApiBase = DEFAULT_API_URL;
let cachedToken: string | null = null;
let cachedRefresh: string | null = null;

export async function initApiStorage(): Promise<{ apiUrl: string; hasToken: boolean }> {
  const [url, token, refresh] = await Promise.all([
    AsyncStorage.getItem(API_URL_KEY),
    AsyncStorage.getItem(TOKEN_KEY),
    AsyncStorage.getItem(REFRESH_KEY),
  ]);
  if (url) cachedApiBase = url.replace(/\/+$/, '');
  cachedToken = token;
  cachedRefresh = refresh;
  return { apiUrl: cachedApiBase, hasToken: Boolean(token || refresh) };
}

export function getApiBaseUrl(): string {
  return cachedApiBase;
}

export async function setApiBaseUrl(url: string): Promise<void> {
  const clean = url.trim().replace(/\/+$/, '') || DEFAULT_API_URL;
  cachedApiBase = clean;
  await AsyncStorage.setItem(API_URL_KEY, clean);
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

async function refreshAccessToken(): Promise<string | null> {
  if (!cachedRefresh) return null;
  try {
    const res = await fetch(`${cachedApiBase}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: cachedRefresh }),
    });
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) await clearAuthTokens();
      return null;
    }
    const data = (await res.json()) as AuthResponse;
    if (!data?.token) return null;
    await setAuthTokens(data.token, data.refreshToken ?? cachedRefresh);
    return data.token;
  } catch {
    return null;
  }
}

async function request<T>(path: string, options: RequestInit = {}, allowRetry = true): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (cachedToken) headers.Authorization = `Bearer ${cachedToken}`;

  const res = await fetch(`${cachedApiBase}${path}`, { ...options, headers });

  if (res.status === 401 && allowRetry && cachedRefresh && !path.startsWith('/api/auth/')) {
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
  getSessionSolves: (sessionId: string) =>
    request<SessionSolvesResponse>(`/api/solves/session/${sessionId}`),
  createSolve: (body: {
    sessionId: string;
    rawMs: number;
    penalty: SolvePenalty;
    scramble: string;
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

  // CFOP Alg Practice
  getAlgPracticeState: () => request<AlgPracticeStateResponse>('/api/alg-practice/state'),
  setAlgLearned: (caseId: string, body: { category: 'f2l' | 'oll' | 'pll'; learned: boolean }) =>
    request<void>(`/api/alg-practice/learned/${encodeURIComponent(caseId)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
};
