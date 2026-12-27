import { Redis } from 'ioredis';
import { env } from '../config/env.js';
import { SlidingWindowLimiter, type RateLimitResult } from '../domain/rateLimit.js';
import { logInfo, logWarn } from './logger.js';

export type PubSubHandler = (channel: string, message: string) => void;

const CHANNEL_PREFIX = 'krikbuzz:match:';
const memoryLimiters = new Map<string, SlidingWindowLimiter>();

function getMemoryLimiter(maxEvents: number, windowMs: number): SlidingWindowLimiter {
  const key = `${maxEvents}:${windowMs}`;
  let limiter = memoryLimiters.get(key);
  if (!limiter) {
    limiter = new SlidingWindowLimiter(maxEvents, windowMs);
    memoryLimiters.set(key, limiter);
  }
  return limiter;
}

let pubClient: Redis | null = null;
let subClient: Redis | null = null;
let redisReady = false;
const localSubscribers = new Map<string, Set<PubSubHandler>>();

export function matchChannel(matchId: string): string {
  return `${CHANNEL_PREFIX}${matchId}`;
}

export function getRedisMode(): 'redis' | 'memory' {
  return redisReady ? 'redis' : 'memory';
}

export async function initRedisBridge(): Promise<void> {
  if (!env.REDIS_URL) {
    logInfo('redis', 'REDIS_URL not set — running in single-instance memory pub/sub mode.');
    return;
  }

  try {
    const commonOpts = {
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
      lazyConnect: true,
      retryStrategy: (times: number) => Math.min(times * 250, 3000),
    };

    pubClient = new Redis(env.REDIS_URL, commonOpts);
    subClient = new Redis(env.REDIS_URL, commonOpts);

    pubClient.on('error', (err) => logWarn('redis-pub', err.message));
    subClient.on('error', (err) => logWarn('redis-sub', err.message));
    const markDisconnected = () => { redisReady = false; };
    pubClient.on('close', markDisconnected);
    pubClient.on('end', markDisconnected);
    pubClient.on('reconnecting', markDisconnected);
    subClient.on('close', markDisconnected);
    subClient.on('end', markDisconnected);
    pubClient.on('ready', () => { if (subClient?.status === 'ready') redisReady = true; });
    subClient.on('ready', () => { if (pubClient?.status === 'ready') redisReady = true; });

    await Promise.all([pubClient.connect(), subClient.connect()]);

    subClient.on('message', (channel, payload) => {
      const handlers = localSubscribers.get(channel);
      if (!handlers) return;
      for (const h of handlers) {
        h(channel, payload);
      }
    });

    await subClient.psubscribe(`${CHANNEL_PREFIX}*`);
    subClient.on('pmessage', (_pattern, channel, payload) => {
      const handlers = localSubscribers.get(channel);
      if (!handlers) return;
      for (const h of handlers) {
        h(channel, payload);
      }
    });

    redisReady = true;
    logInfo('redis', 'Connected to Redis pub/sub & ZSET sliding-window limiter (G1 active).', {
      instanceId: env.INSTANCE_ID,
    });
  } catch (err) {
    redisReady = false;
    logWarn('redis', 'Redis unavailable — gracefully falling back to in-memory pub/sub & limiter.', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export function subscribeMatchChannel(matchId: string, handler: PubSubHandler): () => void {
  const channel = matchChannel(matchId);
  let set = localSubscribers.get(channel);
  if (!set) {
    set = new Set();
    localSubscribers.set(channel, set);
  }
  set.add(handler);
  return () => {
    set?.delete(handler);
    if (set && set.size === 0) {
      localSubscribers.delete(channel);
    }
  };
}

/**
 * Publishes an event to all nodes subscribed to this match.
 * - With Redis: PUBLISH fans out across api-1, api-2, ... (G1).
 * - Without Redis: dispatches directly to local listeners in-process.
 */
export async function publishMatchEvent(matchId: string, payload: string): Promise<void> {
  const channel = matchChannel(matchId);
  if (redisReady && pubClient) {
    try {
      await pubClient.publish(channel, payload);
      return;
    } catch (err) {
      logWarn('redis-pub', 'Publish failed, dispatching locally', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  const handlers = localSubscribers.get(channel);
  if (handlers) {
    for (const h of handlers) {
      h(channel, payload);
    }
  }
}

/**
 * Atomic sliding-window rate limiter using Redis ZSET when available
 * (5 messages / 10 seconds), with pure in-memory fallback.
 */
export async function checkChatRateLimit(
  userId: string,
  matchId: string,
  maxEvents = 5,
  windowMs = 10_000
): Promise<RateLimitResult> {
  const key = `rl:chat:${matchId}:${userId}`;
  const now = Date.now();

  if (redisReady && pubClient) {
    try {
      const cutoff = now - windowMs;
      const member = `${now}-${Math.random().toString(36).slice(2, 8)}`;

      // Atomic Lua script: prune old timestamps, check count, conditionally add
      const lua = `
        redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[1])
        local count = redis.call('ZCARD', KEYS[1])
        if count >= tonumber(ARGV[3]) then
          local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
          return {0, count, oldest[2] or ARGV[2]}
        end
        redis.call('ZADD', KEYS[1], ARGV[2], ARGV[4])
        redis.call('PEXPIRE', KEYS[1], ARGV[5])
        return {1, count + 1, ARGV[2]}
      `;

      const res = (await pubClient.eval(
        lua,
        1,
        key,
        String(cutoff),
        String(now),
        String(maxEvents),
        member,
        String(windowMs + 1000)
      )) as [number, number, string];

      const allowed = Number(res[0]) === 1;
      const count = Number(res[1]);
      if (!allowed) {
        const oldestMs = Number(res[2]);
        const retryAfterMs = Math.max(1, oldestMs + windowMs - now);
        return { allowed: false, remaining: 0, retryAfterMs, count };
      }
      return {
        allowed: true,
        remaining: Math.max(0, maxEvents - count),
        retryAfterMs: 0,
        count,
      };
    } catch (err) {
      logWarn('redis-rl', 'ZSET rate limit error — using memory limiter', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return getMemoryLimiter(maxEvents, windowMs).check(key, now);
}

const PRESENCE_KEY = 'krikbuzz:presence:ws';
const PRESENCE_TTL_MS = 40_000;

/**
 * Publishes this instance's active WebSocket viewer presence to Redis so the
 * commentary outbox worker on any node knows if fans are connected elsewhere (G1).
 */
export async function publishWsPresence(activeClients: number): Promise<void> {
  if (!redisReady || !pubClient) return;
  try {
    if (activeClients > 0) {
      await pubClient.hset(PRESENCE_KEY, env.INSTANCE_ID, String(Date.now() + PRESENCE_TTL_MS));
    } else {
      await pubClient.hdel(PRESENCE_KEY, env.INSTANCE_ID);
    }
  } catch {
    // Non-critical presence hint; commentary still falls back safely.
  }
}

export async function hasActiveClusterWsClients(): Promise<boolean> {
  if (!redisReady || !pubClient) return false;
  try {
    const entries = await pubClient.hgetall(PRESENCE_KEY);
    const now = Date.now();
    return Object.values(entries).some((expiresAt) => Number(expiresAt) > now);
  } catch {
    return false;
  }
}

export async function closeRedisBridge(): Promise<void> {
  redisReady = false;
  await Promise.allSettled([
    pubClient ? pubClient.quit() : Promise.resolve(),
    subClient ? subClient.quit() : Promise.resolve(),
  ]);
  pubClient = null;
  subClient = null;
}
