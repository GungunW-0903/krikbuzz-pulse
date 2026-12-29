import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { env } from '../config/env.js';
import { logInfo, logWarn } from '../lib/logger.js';
import { publishMatchEvent, publishWsPresence, subscribeMatchChannel } from '../lib/redis.js';
import { telemetry } from '../lib/telemetry.js';
import { getBallsSince, getMatchLastSeq, getMatchOldestBall } from '../services/matchService.js';
import { wakeSimulator } from '../simulator/matchSimulator.js';
import type { ServerWsMessage } from '../domain/types.js';
import { CatchUpBuffer } from './catchupBuffer.js';

interface ClientEntry {
  ws: WebSocket;
  matchId: string;
  buffer: CatchUpBuffer;
  isAlive: boolean;
}

const clientsByMatch = new Map<string, Set<ClientEntry>>();
const roomUnsubscribes = new Map<string, () => void>();
let wss: WebSocketServer | null = null;
let heartbeatTimer: NodeJS.Timeout | null = null;

function ensureRoomSubscription(matchId: string): void {
  if (roomUnsubscribes.has(matchId)) return;

  const unsubscribe = subscribeMatchChannel(matchId, (_channel, rawPayload) => {
    const clients = clientsByMatch.get(matchId);
    if (!clients || clients.size === 0) return;

    let parsed: ServerWsMessage;
    try {
      parsed = JSON.parse(rawPayload) as ServerWsMessage;
    } catch {
      return;
    }

    const fanoutStart = performance.now();
    // Reuse the single pre-serialized JSON string across ALL clients (100K-scale habit!)
    for (const client of clients) {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.buffer.onLiveEvent(parsed, rawPayload);
      }
    }
    if (parsed.type === 'ball') {
      telemetry.fanoutLatency.record(performance.now() - fanoutStart);
    }
  });

  roomUnsubscribes.set(matchId, unsubscribe);
}

function maybeCleanupRoom(matchId: string): void {
  const clients = clientsByMatch.get(matchId);
  if (clients && clients.size > 0) return;
  const unsub = roomUnsubscribes.get(matchId);
  if (unsub) {
    unsub();
    roomUnsubscribes.delete(matchId);
  }
  clientsByMatch.delete(matchId);
}

function updateActiveClientCount(): void {
  let total = 0;
  for (const set of clientsByMatch.values()) {
    total += set.size;
  }
  telemetry.activeWsClients = total;
  void publishWsPresence(total);
}

const MAX_BUFFERED_BYTES = 1_048_576; // 1 MB slow-consumer guard

function safeSend(ws: WebSocket, serialized: string): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  if (ws.bufferedAmount > MAX_BUFFERED_BYTES) {
    // Never silently skip a ball and then deliver a later sequence.
    ws.close(1013, 'Reconnect from your last received sequence');
    return;
  }
  ws.send(serialized);
}

export async function broadcastMatchEvent(matchId: string, event: ServerWsMessage): Promise<void> {
  const serialized = JSON.stringify(event);
  await publishMatchEvent(matchId, serialized);
}

export function initWsHub(server: HttpServer): WebSocketServer {
  wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', async (ws, req) => {
    const url = new URL(req.url ?? '/ws', `http://${req.headers.host ?? 'localhost'}`);
    const matchId = (url.searchParams.get('matchId') ?? 'demo').trim() || 'demo';
    const sinceParam = url.searchParams.get('since');
    const parsedSince = sinceParam !== null && sinceParam !== '' ? Number.parseInt(sinceParam, 10) : null;
    const isReconnect = parsedSince !== null && Number.isFinite(parsedSince) && parsedSince >= 0;
    const sinceSeq = isReconnect ? parsedSince : 0;

    // 1. Register room subscription & CatchUpBuffer FIRST (before DB query!)
    ensureRoomSubscription(matchId);
    const buffer = new CatchUpBuffer(sinceSeq, (serialized) => safeSend(ws, serialized));
    const entry: ClientEntry = { ws, matchId, buffer, isAlive: true };

    let room = clientsByMatch.get(matchId);
    if (!room) {
      room = new Set();
      clientsByMatch.set(matchId, room);
    }
    const prevClients = telemetry.activeWsClients;
    room.add(entry);
    updateActiveClientCount();
    wakeSimulator('ws_connect');
    // Wake the leader simulator over Redis when a follower node (or first local viewer) connects.
    if (prevClients === 0 || !env.ENABLE_SIMULATOR) {
      void publishMatchEvent('__wake__', JSON.stringify({ type: 'wake', at: Date.now() }));
    }

    ws.on('pong', () => {
      entry.isAlive = true;
    });

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; since?: number };
        if (msg.type === 'ping') {
          safeSend(ws, JSON.stringify({ type: 'pong', serverTime: new Date().toISOString() }));
        } else if (msg.type === 'sync' && typeof msg.since === 'number' && Number.isSafeInteger(msg.since) && msg.since >= 0) {
          if (replaying) {
            ws.close(1013, 'Sync already in progress; reconnect with since');
            return;
          }
          entry.buffer = new CatchUpBuffer(msg.since, serialized => safeSend(ws, serialized));
          await replay(true);
        }
      } catch {
        // Ignore malformed client frames without crashing the socket
      }
    });

    const cleanup = () => {
      const currentRoom = clientsByMatch.get(matchId);
      currentRoom?.delete(entry);
      maybeCleanupRoom(matchId);
      updateActiveClientCount();
    };
    ws.on('close', cleanup);
    ws.on('error', cleanup);

    let replaying = false;
    async function replay(readHistory: boolean) {
      replaying = true;
      const buffer = entry.buffer;
      try {
        const catchupStart = performance.now();
        let replayedCount = 0;

        if (readHistory) {
          // Freeze the high-water mark after subscribing. Bound DB and socket memory
          // for a phone that has been offline through many complete match cycles.
          const through = await getMatchLastSeq(matchId);
          const oldest = through > 0 ? await getMatchOldestBall(matchId) : null;
          if (oldest && buffer.skipPrunedRange(oldest.seq)) {
            safeSend(
              ws,
              JSON.stringify({
                type: 'match_reset',
                reason: 'history_pruned',
                matchId,
                seq: oldest.seq - 1,
                cycle: oldest.cycle,
                resultText: null,
              })
            );
          }
          while (buffer.lastSeq < through && ws.readyState === WebSocket.OPEN) {
            const batch = await getBallsSince(matchId, buffer.lastSeq, 128, through);
            if (!batch.length || batch.some((ball, i) => ball.seq !== buffer.lastSeq + i + 1)) throw new Error('Replay gap');
            replayedCount += buffer.replayFromDb(batch.map(ball => ({ type: 'ball', seq: ball.seq, ball })));
            if (ws.bufferedAmount > MAX_BUFFERED_BYTES / 2) {
              await new Promise<void>((resolve, reject) => ws.ping(undefined, undefined, err => err ? reject(err) : resolve()));
            }
          }
          const catchupMs = performance.now() - catchupStart;
          telemetry.catchupLatency.record(catchupMs);
          telemetry.replaysServed += 1;
          telemetry.totalReplayedBalls += replayedCount;
        }

        // 3. Drain staging buffer (deduplicating overlap) & flip atomically to LIVE
        const dbLastSeq = readHistory ? buffer.lastSeq : await getMatchLastSeq(matchId);
        const drained = buffer.flushToLive();
        const effectiveLastSeq = Math.max(dbLastSeq, buffer.lastSeq);

        const ack: ServerWsMessage = {
          type: 'connected',
          matchId,
          instanceId: env.INSTANCE_ID,
          replayedCount: replayedCount + drained,
          lastSeq: effectiveLastSeq,
          serverTime: new Date().toISOString(),
        };
        safeSend(ws, JSON.stringify(ack));
      } catch (err) {
        logWarn('ws', 'Catch-up replay failed; requesting reconnect', {
          matchId,
          sinceSeq: buffer.sinceSeq,
          error: err instanceof Error ? err.message : String(err),
        });
        ws.close(1011, 'Replay interrupted');
      } finally {
        replaying = false;
      }
    }
    await replay(isReconnect);
  });

  // Periodic WebSocket heartbeat to evict dead sockets quickly
  heartbeatTimer = setInterval(() => {
    if (!wss) return;
    if (telemetry.activeWsClients > 0) {
      void publishWsPresence(telemetry.activeWsClients);
    }
    for (const room of clientsByMatch.values()) {
      for (const client of room) {
        if (!client.isAlive) {
          client.ws.terminate();
          continue;
        }
        client.isAlive = false;
        if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.ping();
        }
      }
    }
  }, 25_000);
  heartbeatTimer.unref?.();

  logInfo('ws', 'Native WebSocket hub listening at /ws?matchId=<id>&since=<seq>', {
    instanceId: env.INSTANCE_ID,
  });
  return wss;
}

export async function closeWsHub(): Promise<void> {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  for (const unsub of roomUnsubscribes.values()) unsub();
  roomUnsubscribes.clear();
  clientsByMatch.clear();
  updateActiveClientCount();

  if (wss) {
    await new Promise<void>((resolve) => wss!.close(() => resolve()));
    wss = null;
  }
}
