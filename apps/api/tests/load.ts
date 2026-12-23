/**
 * M3 Load & Zero-Gap Reconnect Replay Test (`npm run test:load`)
 * Usage: TARGET_URL=http://127.0.0.1:4100 npm run test:load
 *
 * 1. Spawns 50 concurrent raw native WebSocket clients on `/ws?matchId=demo`.
 * 2. Measures fan-out spread across ALL 50 clients (p50 / p95 / p99 / max ms; SLA < 1000 ms).
 * 3. Disconnects 10 clients mid-match, lets live balls commit, reconnects those 10 with
 *    `?since=<lastSeq>`, and verifies strict ascending ZERO-GAP, ZERO-DUPLICATE replay!
 */
import WebSocket from 'ws';

const BASE = (process.env.TARGET_URL ?? 'http://127.0.0.1:4100').replace(/\/$/, '');
const WS_BASE = BASE.replace(/^http/, 'ws');
const CLIENTS = Number(process.env.CLIENTS ?? 50);
const DISCONNECT_COUNT = Math.min(10, CLIENTS);

function percentile(samples: number[], p: number): number {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

interface ClientTracker {
  id: number;
  ws: WebSocket;
  connected: boolean;
  lastSeq: number;
  received: Map<number, number>;
}

async function openSocket(id: number, since?: number): Promise<ClientTracker> {
  const qs = since !== undefined ? `&since=${since}` : '';
  const ws = new WebSocket(`${WS_BASE}/ws?matchId=demo${qs}`);
  const tracker: ClientTracker = { id, ws, connected: false, lastSeq: since ?? 0, received: new Map() };

  await new Promise<void>((resolve) => {
    const done = () => resolve();
    const timer = setTimeout(done, 5000);
    ws.on('open', () => {
      tracker.connected = true;
    });
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; seq?: number; lastSeq?: number };
        if (msg.type === 'ball' && typeof msg.seq === 'number') {
          tracker.received.set(msg.seq, performance.now());
          if (msg.seq > tracker.lastSeq) tracker.lastSeq = msg.seq;
        } else if (msg.type === 'connected') {
          if (typeof msg.lastSeq === 'number' && since === undefined) {
            tracker.lastSeq = Math.max(tracker.lastSeq, msg.lastSeq);
          }
          clearTimeout(timer);
          done();
        }
      } catch {
        // ignore
      }
    });
    ws.on('error', () => {
      clearTimeout(timer);
      done();
    });
  });

  return tracker;
}

async function main() {
  console.log(`[loadtest] Spawning ${CLIENTS} concurrent native WS clients against ${WS_BASE}/ws?matchId=demo ...`);
  const clients = await Promise.all(Array.from({ length: CLIENTS }, (_, i) => openSocket(i)));
  const connected = clients.filter((c) => c.connected);
  console.log(`[loadtest] Connected: ${connected.length}/${CLIENTS}. Observing live fan-out for 9s...`);

  await new Promise((r) => setTimeout(r, 9000));

  // Measure fan-out spread per ball across ALL connected clients
  const seenSeqs = new Set<number>();
  for (const c of connected) {
    for (const seq of c.received.keys()) seenSeqs.add(seq);
  }

  const spreads: number[] = [];
  let fullDeliveryBalls = 0;
  for (const seq of Array.from(seenSeqs).sort((a, b) => a - b)) {
    const arrivals = connected.map((c) => c.received.get(seq)).filter((t): t is number => t !== undefined);
    if (arrivals.length === connected.length && connected.length > 0) {
      fullDeliveryBalls += 1;
      spreads.push(Math.max(...arrivals) - Math.min(...arrivals));
    }
  }

  const p50 = percentile(spreads, 50);
  const p95 = percentile(spreads, 95);
  const p99 = percentile(spreads, 99);
  const max = spreads.length > 0 ? Number(Math.max(...spreads).toFixed(2)) : 0;

  console.log(
    `[loadtest] Live fan-out: ${fullDeliveryBalls}/${seenSeqs.size} balls reached ALL ${connected.length} clients`
  );
  console.log(`[loadtest] Spread ms -> p50: ${p50}ms | p95: ${p95}ms | p99: ${p99}ms | max: ${max}ms (SLA < 1000ms)`);

  // Phase 2: Disconnect 10 clients mid-match, wait for new balls, reconnect with ?since=<lastSeq>
  const dropGroup = connected.slice(0, DISCONNECT_COUNT);
  const dropSeqs = dropGroup.map((c) => c.lastSeq);
  console.log(`[loadtest] Disconnecting ${DISCONNECT_COUNT} clients mid-match (seq ~${Math.min(...dropSeqs)}-${Math.max(...dropSeqs)})...`);
  for (const c of dropGroup) c.ws.close();

  await new Promise((r) => setTimeout(r, 7000));

  const targetMatch = (await (await fetch(`${BASE}/api/matches/demo`)).json()) as { match: { lastSeq: number } };
  const serverLatest = targetMatch.match.lastSeq;

  let totalGaps = 0;
  let totalDups = 0;
  let totalReplayed = 0;

  await Promise.all(
    dropGroup.map(async (oldClient, idx) => {
      const since = dropSeqs[idx];
      const replayedSeqs: number[] = [];
      const ws = new WebSocket(`${WS_BASE}/ws?matchId=demo&since=${since}`);
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => { ws.terminate(); resolve(); }, 5000);
        ws.on('message', (raw) => {
          const msg = JSON.parse(raw.toString()) as { type?: string; seq?: number };
          if (msg.type === 'ball' && typeof msg.seq === 'number') {
            replayedSeqs.push(msg.seq);
          } else if (msg.type === 'connected') {
            clearTimeout(timer);
            ws.close();
            resolve();
          }
        });
        ws.on('error', () => { clearTimeout(timer); resolve(); });
      });

      const uniq = new Set(replayedSeqs);
      totalDups += replayedSeqs.length - uniq.size;
      totalReplayed += uniq.size;

      for (let i = 1; i < replayedSeqs.length; i += 1) {
        if (replayedSeqs[i] <= replayedSeqs[i - 1]) totalGaps += 1;
      }
      for (let s = since + 1; s <= serverLatest; s += 1) {
        if (!uniq.has(s)) totalGaps += 1;
      }
    })
  );

  for (const c of connected.slice(DISCONNECT_COUNT)) c.ws.close();

  console.log(
    `[loadtest] Reconnect replay (${DISCONNECT_COUNT} clients -> seq #${serverLatest}): totalReplayed=${totalReplayed} | gaps=${totalGaps} | duplicates=${totalDups}`
  );

  if (connected.length < CLIENTS || fullDeliveryBalls === 0 || max >= 1000 || totalGaps > 0 || totalDups > 0) {
    console.error('[loadtest] FAILED SLA!');
    process.exitCode = 1;
  } else {
    console.log('[loadtest] PASSED — 50-client <1s fan-out + zero-gap/zero-dup replay verified!');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
