import type {
  AskResponseMeta,
  BallEvent,
  LeaderboardEntry,
  PredictionBucket,
  PublicUser,
  ScoreboardSnapshot,
} from '@krikbuzz/shared';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '');
const TOKEN_KEY = 'stadium_radio_token';
const CACHE_KEY = 'stadium_radio_offline_snapshot';

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}

export function setToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch { /* ignore */ }
}

export function saveOfflineCache(scoreboard: ScoreboardSnapshot, balls: BallEvent[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ scoreboard, balls: balls.slice(-100), savedAt: Date.now() }));
  } catch { /* ignore quota */ }
}

export function loadOfflineCache(): { scoreboard: ScoreboardSnapshot; balls: BallEvent[]; savedAt: number } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public body: Record<string, unknown> = {}) {
    super(message);
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string>) ?? {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  let data: Record<string, unknown> = {};
  try { data = await res.json(); } catch { data = {}; }
  if (!res.ok) {
    throw new ApiError(res.status, (data.error as string) ?? `HTTP ${res.status}`, data);
  }
  return data as T;
}

export interface ChatItem {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  userRole: 'fan' | 'admin';
  text: string;
  createdAt: string;
}

export interface InningsSummaryItem {
  innings: 1 | 2;
  cycle: number;
  headline: string;
  highlights: string[];
  source: 'llm' | 'fallback';
}

export interface TelemetryPayload {
  instanceId: string;
  adapter: 'local' | 'redis';
  activeClients: number;
  lastSeq: number;
  ai: {
    geminiCalls: number;
    groqCalls: number;
    quotaShieldHits: number;
    fallbackCalls: number;
    verificationRejects: number;
    moderationBlocks: number;
  };
}

export const api = {
  signup: (email: string, password: string, name: string) =>
    req<{ token: string; user: PublicUser }>('/api/auth/signup', { method: 'POST', body: JSON.stringify({ email, password, name }) }),
  login: (email: string, password: string) =>
    req<{ token: string; user: PublicUser }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  me: () => req<{ user: PublicUser }>('/api/auth/me'),
  getMatches: () => req<{ matches: ScoreboardSnapshot[] }>('/api/matches'),
  getMatch: (id = 'demo') => req<{ match: ScoreboardSnapshot }>(`/api/matches/${id}`),
  getBallsSince: (id = 'demo', since = 0) => req<{ balls: BallEvent[]; lastSeq: number }>(`/api/matches/${id}/balls?since=${since}`),
  getLeaderboard: (id = 'demo') => req<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${id}/leaderboard`),
  getMyPredictions: (id = 'demo') => req<{ predictions: Array<{ id: string; innings: number; over: number; bucket: PredictionBucket; actual_runs: number | null; points: number | null }> }>(`/api/matches/${id}/predictions/me`),
  submitPrediction: (id: string, innings: number, over: number, bucket: PredictionBucket) =>
    req<{ prediction: unknown }>(`/api/matches/${id}/predictions`, { method: 'POST', body: JSON.stringify({ innings, over, bucket }) }),
  getChat: (id = 'demo') => req<{ messages: ChatItem[] }>(`/api/matches/${id}/chat`),
  sendChat: (id: string, text: string) =>
    req<{ message: ChatItem; remaining: number }>(`/api/matches/${id}/chat`, { method: 'POST', body: JSON.stringify({ text }) }),
  ask: (id: string, question: string) =>
    req<{ answer: string; meta: AskResponseMeta }>(`/api/matches/${id}/ask`, { method: 'POST', body: JSON.stringify({ question }) }),
  getSummaries: (id = 'demo') => req<{ summaries: InningsSummaryItem[] }>(`/api/matches/${id}/summaries`),
  getTelemetry: (id = 'demo') => req<TelemetryPayload>(`/api/matches/${id}/telemetry`),
  simulate: (id: string, payload: Record<string, unknown> = {}) =>
    req<{ scoreboard: ScoreboardSnapshot }>(`/api/matches/${id}/simulate`, { method: 'POST', body: JSON.stringify(payload) }),
  getVapidKey: () => req<{ enabled: boolean; publicKey: string | null }>('/api/push/vapid-public-key'),
  subscribePush: (matchId: string, subscription: PushSubscriptionJSON) =>
    req<{ subscribed: boolean; enabled: boolean }>('/api/push/subscribe', {
      method: 'POST',
      body: JSON.stringify({ matchId, subscription }),
    }),
  unsubscribePush: (endpoint: string) =>
    req<{ subscribed: boolean }>('/api/push/unsubscribe', {
      method: 'DELETE',
      body: JSON.stringify({ endpoint }),
    }),
};

export function getWsUrl(matchId: string, since: number): string {
  const configured = (process.env.NEXT_PUBLIC_WS_URL ?? '').replace(/\/$/, '');
  const origin = configured
    ? configured
    : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`;
  return `${origin}/ws?matchId=${encodeURIComponent(matchId)}&since=${encodeURIComponent(String(since))}`;
}
