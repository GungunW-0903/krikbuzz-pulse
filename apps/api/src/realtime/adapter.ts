import { Redis } from 'ioredis';
import { env } from '../config/env.js';

export type ChannelHandler = (serializedPayload: string) => void;

export interface RealtimeAdapter {
  readonly mode: 'local' | 'redis';
  init(): Promise<void>;
  subscribe(matchId: string, handler: ChannelHandler): () => void;
  publish(matchId: string, serializedPayload: string): Promise<void>;
  close(): Promise<void>;
}

const channelKey = (matchId: string) => `stadium-radio:match:${matchId}`;

/**
 * Single-node in-memory adapter (`REALTIME_ADAPTER=local`).
 * Prevents burning free-tier Redis Pub/Sub command quotas on single-node deploys.
 */
class LocalRealtimeAdapter implements RealtimeAdapter {
  readonly mode = 'local' as const;
  private listeners = new Map<string, Set<ChannelHandler>>();

  async init(): Promise<void> {
    console.log('[realtime] Using LOCAL in-memory pub/sub adapter (zero Redis command usage).');
  }

  subscribe(matchId: string, handler: ChannelHandler): () => void {
    const key = channelKey(matchId);
    let set = this.listeners.get(key);
    if (!set) {
      set = new Set();
      this.listeners.set(key, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
      if (set && set.size === 0) this.listeners.delete(key);
    };
  }

  async publish(matchId: string, serializedPayload: string): Promise<void> {
    const set = this.listeners.get(channelKey(matchId));
    if (!set) return;
    for (const h of set) h(serializedPayload);
  }

  async close(): Promise<void> {
    this.listeners.clear();
  }
}

/**
 * Redis Pub/Sub adapter (`REALTIME_ADAPTER=redis`) — powers G1 multi-instance fan-out
 * across 2+ API replicas behind Nginx in docker-compose.yml.
 */
class RedisRealtimeAdapter implements RealtimeAdapter {
  readonly mode = 'redis' as const;
  private pub: Redis | null = null;
  private sub: Redis | null = null;
  private listeners = new Map<string, Set<ChannelHandler>>();
  private fallback = new LocalRealtimeAdapter();
  private ready = false;

  async init(): Promise<void> {
    if (!env.REDIS_URL) {
      console.warn('[realtime] REALTIME_ADAPTER=redis but REDIS_URL missing — falling back to local.');
      return;
    }
    try {
      const opts = { maxRetriesPerRequest: 2, lazyConnect: true };
      this.pub = new Redis(env.REDIS_URL, opts);
      this.sub = new Redis(env.REDIS_URL, opts);
      this.pub.on('error', (e) => console.warn('[redis-pub]', e.message));
      this.sub.on('error', (e) => console.warn('[redis-sub]', e.message));
      await Promise.all([this.pub.connect(), this.sub.connect()]);
      await this.sub.psubscribe('stadium-radio:match:*');
      this.sub.on('pmessage', (_pattern, channel, payload) => {
        const set = this.listeners.get(channel);
        if (!set) return;
        for (const h of set) h(payload);
      });
      this.ready = true;
      console.log('[realtime] Connected to REDIS Pub/Sub adapter (G1 active).');
    } catch (err) {
      this.ready = false;
      console.warn('[realtime] Redis unavailable — falling back to local:', (err as Error).message);
    }
  }

  subscribe(matchId: string, handler: ChannelHandler): () => void {
    const key = channelKey(matchId);
    let set = this.listeners.get(key);
    if (!set) {
      set = new Set();
      this.listeners.set(key, set);
    }
    set.add(handler);
    const unsubLocal = this.fallback.subscribe(matchId, handler);
    return () => {
      unsubLocal();
      set?.delete(handler);
      if (set && set.size === 0) this.listeners.delete(key);
    };
  }

  async publish(matchId: string, serializedPayload: string): Promise<void> {
    if (this.ready && this.pub) {
      await this.pub.publish(channelKey(matchId), serializedPayload);
      return;
    }
    await this.fallback.publish(matchId, serializedPayload);
  }

  async close(): Promise<void> {
    this.ready = false;
    await Promise.allSettled([this.pub?.quit(), this.sub?.quit()]);
    this.listeners.clear();
  }
}

export const realtimeAdapter: RealtimeAdapter =
  env.REALTIME_ADAPTER === 'redis' ? new RedisRealtimeAdapter() : new LocalRealtimeAdapter();
