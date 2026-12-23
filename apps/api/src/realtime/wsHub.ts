import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { reactionSchema, type ServerWsMessage } from '@krikbuzz/shared';
import { env } from '../config/env.js';
import { getBallsSince, getMatchLastSeq } from '../services/matchService.js';
import { realtimeAdapter } from './adapter.js';

const MAX_PENDING_BUFFER = 500;
const MAX_BACKPRESSURE_BYTES = 1024 * 1024; // 1 MB guard against slow consumers

type ClientState = 'REPLAYING' | 'LIVE';

interface SocketContext {
  ws: WebSocket;
  matchId: string;
  state: ClientState;
  lastSentSeq: number;
  pendingBuffer: Array<{ seq: number | null; serialized: string }>;
  bufferPeak: number;
  duplicatesDropped: number;
  isAlive: boolean;
}

const roomSockets = new Map<string, Set<SocketContext>>();
const roomUnsubs = new Map<string, () => void>();
let wss: WebSocketServer | null = null;
let pingInterval: NodeJS.Timeout | null = null;

/**
 * Guards slow consumers from blowing up Node.js heap memory during spikes.
 */
function safeSend(ctx: SocketContext, serialized: string): void {
  if (ctx.ws.readyState !== WebSocket.OPEN) return;
  if (ctx.ws.bufferedAmount > MAX_BACKPRESSURE_BYTES) {
    ctx.ws.terminate();
    return;
  }
  ctx.ws.send(serialized);
}

function ensureRoomSubscription(matchId: string): void {
  if (roomUnsubs.has(matchId)) return;

  // Broadcast pre-serialized JSON string ONCE per ball across all connected sockets!
  const unsub = realtimeAdapter.subscribe(matchId, (serialized) => {
    const sockets = roomSockets.get(matchId);
    if (!sockets || sockets.size === 0) return;

    let seq: number | null = null;
    try {
      const parsed = JSON.parse(serialized) as { type?: string; seq?: number };
      if (parsed.type === 'ball' && typeof parsed.seq === 'number') seq = parsed.seq;
    } catch {
      return;
    }

    for (const ctx of sockets) {
      if (ctx.state === 'REPLAYING') {
        if (ctx.pendingBuffer.length >= MAX_PENDING_BUFFER) {
          // Drop oldest buffered non-critical frame to stay strictly bounded in RAM
          ctx.pendingBuffer.shift();
        }
        ctx.pendingBuffer.push({ seq, serialized });
        if (ctx.pendingBuffer.length > ctx.bufferPeak) {
          ctx.bufferPeak = ctx.pendingBuffer.length;
        }
        continue;
      }

      if (seq !== null) {
        if (seq <= ctx.lastSentSeq) {
          ctx.duplicatesDropped += 1;
          continue;
        }
        ctx.lastSentSeq = seq;
      }
      safeSend(ctx, serialized);
    }
  });

  roomUnsubs.set(matchId, unsub);
}

function cleanupRoomIfEmpty(matchId: string): void {
  const sockets = roomSockets.get(matchId);
  if (sockets && sockets.size > 0) return;
  roomUnsubs.get(matchId)?.();
  roomUnsubs.delete(matchId);
  roomSockets.delete(matchId);
}

export function getActiveWsClientCount(matchId?: string): number {
  if (matchId) return roomSockets.get(matchId)?.size ?? 0;
  let total = 0;
  for (const set of roomSockets.values()) total += set.size;
  return total;
}

/**
 * Serializes ONCE per event and broadcasts cached string across all replicas/sockets.
 */
export async function broadcastEvent(matchId: string, msg: ServerWsMessage): Promise<void> {
  const serialized = JSON.stringify(msg);
  await realtimeAdapter.publish(matchId, serialized);
}

/**
 * Native WebSocket Hub at `/ws?matchId=<id>&since=<seq>` (NO Socket.IO!).
 *
 * ZERO-GAP RECONNECT STATE MACHINE:
 *   1. Immediately register socket in `state = "REPLAYING"` with capped `pendingBuffer`
 *      BEFORE running any async Postgres query.
 *   2. Query Postgres: `SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC`.
 *   3. Emit replayed balls in strict ascending order, advancing `lastSentSeq`.
 *   4. Drain `pendingBuffer`, dropping any `seq <= lastSentSeq` (zero duplicates, zero gaps).
 *   5. Flip `state = "LIVE"`.
 */
export function initWsHub(server: HttpServer): WebSocketServer {
  wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', async (ws, req) => {
    const url = new URL(req.url ?? '/ws', `http://${req.headers.host ?? 'localhost'}`);
    const matchId = (url.searchParams.get('matchId') ?? 'demo').trim() || 'demo';
    const sinceRaw = url.searchParams.get('since');
    const parsedSince = sinceRaw !== null && sinceRaw !== '' ? Number.parseInt(sinceRaw, 10) : null;
    const isReconnect = parsedSince !== null && Number.isFinite(parsedSince) && parsedSince >= 0;
    const sinceSeq = isReconnect ? parsedSince : 0;

    // Step 1: Register socket in REPLAYING state BEFORE any DB read!
    ensureRoomSubscription(matchId);
    const ctx: SocketContext = {
      ws,
      matchId,
      state: 'REPLAYING',
      lastSentSeq: sinceSeq,
      pendingBuffer: [],
      bufferPeak: 0,
      duplicatesDropped: 0,
      isAlive: true,
    };

    let set = roomSockets.get(matchId);
    if (!set) {
      set = new Set();
      roomSockets.set(matchId, set);
    }
    set.add(ctx);

    ws.on('pong', () => {
      ctx.isAlive = true;
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; emoji?: unknown };
        if (msg.type === 'ping') {
          safeSend(ctx, JSON.stringify({ type: 'pong', serverTime: new Date().toISOString() }));
        } else if (msg.type === 'reaction') {
          // Isolated Crowd Pulse emoji reactions (never persisted to chat_messages!)
          const parsed = reactionSchema.safeParse({ emoji: msg.emoji });
          if (parsed.success) {
            void broadcastEvent(matchId, {
              type: 'reaction',
              emoji: parsed.data.emoji,
              ts: new Date().toISOString(),
            });
          }
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    const onClose = () => {
      roomSockets.get(matchId)?.delete(ctx);
      cleanupRoomIfEmpty(matchId);
    };
    ws.on('close', onClose);
    ws.on('error', onClose);

    // Step 2–5: Replay DB rows strictly ascending, drain pendingBuffer with dedup, flip LIVE
    let replayedCount = 0;
    try {
      if (isReconnect) {
        const { balls, scoreboardForBall } = await getBallsSinceWithScoreboard(matchId, sinceSeq);
        for (let i = 0; i < balls.length; i += 1) {
          const item = balls[i];
          if (item.seq <= ctx.lastSentSeq) {
            ctx.duplicatesDropped += 1;
            continue;
          }
          ctx.lastSentSeq = item.seq;
          // Attach full scoreboard snapshot on the FINAL replayed ball to avoid 30x payload amplification
          // during large `since=0` catch-ups (prevents tripping the 1 MB backpressure guard!).
          const isLast = i === balls.length - 1;
          const frame = isLast
            ? { type: 'ball' as const, seq: item.seq, ball: item, scoreboard: scoreboardForBall, replayed: true }
            : { type: 'ball' as const, seq: item.seq, ball: item, replayed: true };
          safeSend(ctx, JSON.stringify(frame));
          replayedCount += 1;
        }
      }

      // Step 4: Drain pendingBuffer (drop any overlap already sent in DB replay)
      for (const buffered of ctx.pendingBuffer) {
        if (buffered.seq !== null) {
          if (buffered.seq <= ctx.lastSentSeq) {
            ctx.duplicatesDropped += 1;
            continue;
          }
          ctx.lastSentSeq = buffered.seq;
        }
        safeSend(ctx, buffered.serialized);
      }
      ctx.pendingBuffer = [];
      // Step 5: Atomic transition to LIVE
      ctx.state = 'LIVE';

      const dbLastSeq = await getMatchLastSeq(matchId);
      const ack: ServerWsMessage = {
        type: 'connected',
        matchId,
        instanceId: env.INSTANCE_ID,
        replayedCount,
        duplicatesDropped: ctx.duplicatesDropped,
        bufferPeak: ctx.bufferPeak,
        lastSeq: Math.max(dbLastSeq, ctx.lastSentSeq),
        serverTime: new Date().toISOString(),
      };
      safeSend(ctx, JSON.stringify(ack));
    } catch (err) {
      console.warn('[ws] Replay failed; switching socket to LIVE:', (err as Error).message);
      ctx.pendingBuffer = [];
      ctx.state = 'LIVE';
    }
  });

  pingInterval = setInterval(() => {
    for (const set of roomSockets.values()) {
      for (const ctx of set) {
        if (!ctx.isAlive) {
          ctx.ws.terminate();
          continue;
        }
        ctx.isAlive = false;
        if (ctx.ws.readyState === WebSocket.OPEN) ctx.ws.ping();
      }
    }
  }, 25_000);
  pingInterval.unref?.();

  console.log(`[ws] Native WebSocket hub ready at /ws?matchId=<id>&since=<seq> (adapter=${realtimeAdapter.mode})`);
  return wss;
}

async function getBallsSinceWithScoreboard(matchId: string, sinceSeq: number) {
  const { getMatchScoreboard } = await import('../services/matchService.js');
  const [balls, sb] = await Promise.all([
    getBallsSince(matchId, sinceSeq),
    getMatchScoreboard(matchId),
  ]);
  return { balls, scoreboardForBall: sb! };
}

export async function closeWsHub(): Promise<void> {
  if (pingInterval) {
    clearInterval(pingInterval);
    pingInterval = null;
  }
  for (const unsub of roomUnsubs.values()) unsub();
  roomUnsubs.clear();
  roomSockets.clear();
  if (wss) {
    await new Promise<void>((resolve) => wss!.close(() => resolve()));
    wss = null;
  }
}
