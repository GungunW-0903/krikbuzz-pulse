import type {
  AskResponse,
  BallEvent,
  ChatMessageDTO,
  LeaderboardEntry,
  MatchScoreboard,
  PredictionBucket,
  PredictionDTO,
  PublicUser,
  TelemetrySnapshot,
} from '../types';

const RAW_API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
// Enable ?node=api-1|api-2 only on deployments whose reverse proxy exposes /node/* (e.g. Docker nginx).
export const NODE_SWITCHER_ENABLED =
  !RAW_API_BASE && import.meta.env.VITE_ENABLE_NODE_SWITCHER === 'true';

const ALLOWED_NODES = new Set(['api-1', 'api-2']);
export function getSelectedNode(): string | null {
  if (!NODE_SWITCHER_ENABLED) return null;
  try {
    const param = new URLSearchParams(window.location.search).get('node');
    return param && ALLOWED_NODES.has(param) ? param : null;
  } catch {
    return null;
  }
}

const NODE_PREFIX = getSelectedNode() ? `/node/${getSelectedNode()}` : '';
const API_BASE = `${RAW_API_BASE}${NODE_PREFIX}`;
const TOKEN_KEY = 'krikbuzz_pulse_token';

export function getNodeWsPath(): string {
  const node = getSelectedNode();
  return node ? `/node/${node}/ws` : '/ws';
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public data?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function requestWithResponse<T>(path: string, init?: RequestInit): Promise<{ data: T; response: Response }> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string>) ?? {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  let payload: Record<string, unknown>;
  try {
    payload = (await res.json()) as Record<string, unknown>;
  } catch {
    if (res.ok) throw new ApiError(res.status, 'The match service returned an unexpected response. Please retry.');
    payload = {};
  }

  if (!res.ok) {
    throw new ApiError(
      res.status,
      (payload.error as string) ?? `Request failed (${res.status})`,
      payload
    );
  }
  return { data: payload as T, response: res };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const { data } = await requestWithResponse<T>(path, init);
  return data;
}

export interface CacheableResult<T> {
  data: T;
  fromCache: boolean;
  cachedAt: string | null;
}

async function requestWithCacheMeta<T>(path: string, init?: RequestInit): Promise<CacheableResult<T>> {
  const { data, response } = await requestWithResponse<T>(path, init);
  const fromCache = response.headers.get('X-Krikbuzz-Cache') === 'offline';
  const cachedAt = response.headers.get('X-Krikbuzz-Cached-At');
  return { data, fromCache, cachedAt };
}

export const api = {
  getApiBase: () => API_BASE,
  createChase: () => request<{ matchId: string }>('/api/chases', { method: 'POST' }),
  playChase: (id: string) => request<{ lastSeq: number }>(`/api/chases/${id}/play`, { method: 'POST' }),

  signup: (email: string, password: string, name: string) =>
    request<{ token: string; user: PublicUser }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password, name }),
    }),

  login: (email: string, password: string) =>
    request<{ token: string; user: PublicUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  me: () => request<{ user: PublicUser }>('/api/auth/me', { cache: 'no-store' }),

  getMatch: (matchId = 'demo') => request<{ match: MatchScoreboard }>(`/api/matches/${matchId}`),

  getMatchWithMeta: (matchId = 'demo') =>
    requestWithCacheMeta<{ match: MatchScoreboard }>(`/api/matches/${matchId}`),

  getBallsSince: (matchId = 'demo', since = 0) =>
    request<{ balls: BallEvent[]; lastSeq: number }>(`/api/matches/${matchId}/balls?since=${since}`),

  getBallsSinceWithMeta: (matchId = 'demo', since = 0) =>
    requestWithCacheMeta<{ balls: BallEvent[]; lastSeq: number }>(`/api/matches/${matchId}/balls?since=${since}`),

  submitPrediction: (matchId: string, innings: number, over: number, bucket: PredictionBucket) =>
    request<{ prediction: PredictionDTO }>(`/api/matches/${matchId}/predictions`, {
      method: 'POST',
      body: JSON.stringify({ innings, over, bucket }),
    }),

  getMyPredictions: (matchId = 'demo') =>
    request<{ predictions: PredictionDTO[] }>(`/api/matches/${matchId}/predictions/me`, { cache: 'no-store' }),

  getLeaderboard: (matchId = 'demo') =>
    request<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${matchId}/leaderboard`),

  getChat: (matchId = 'demo') => request<{ messages: ChatMessageDTO[] }>(`/api/matches/${matchId}/chat`),

  sendChat: (matchId: string, text: string) =>
    request<{ message: ChatMessageDTO; remainingQuota: number }>(`/api/matches/${matchId}/chat`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  askMatch: (matchId: string, question: string) =>
    request<AskResponse>(`/api/matches/${matchId}/ask`, {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),

  simulateBall: (matchId: string, event?: string) =>
    request<{ simulated: number; ball: BallEvent | null; scoreboard: MatchScoreboard | null }>(
      `/api/matches/${matchId}/simulate`,
      {
        method: 'POST',
        body: JSON.stringify(event ? { event } : {}),
      }
    ),

  getTelemetry: (matchId = 'demo') =>
    request<TelemetrySnapshot>(`/api/matches/${matchId}/telemetry`),

  getVapidKey: () => request<{ enabled: boolean; publicKey: string | null }>('/api/push/vapid-public-key'),

  subscribePush: (matchId: string, subscription: PushSubscriptionJSON) =>
    request<{ subscribed: boolean }>('/api/push/subscribe', {
      method: 'POST',
      body: JSON.stringify({ matchId, subscription }),
    }),

  unsubscribePush: (endpoint: string) =>
    request<{ subscribed: boolean }>('/api/push/unsubscribe', {
      method: 'DELETE',
      body: JSON.stringify({ endpoint }),
    }),
};
