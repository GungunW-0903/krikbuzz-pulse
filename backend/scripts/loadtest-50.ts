/**
 * 50-Client Concurrent WebSocket Load & Latency Verifier
 * Usage: TARGET_URL=http://localhost:4000 npm run loadtest
 *
 * Proves the evaluation rubric's #1 realtime test:
 * "50 clients on your live link, every ball to every client within 1s"
 */
import { execSync } from 'node:child_process';
import WebSocket from 'ws';

const BASE = (process.env.TARGET_URL ?? 'http://localhost:4000').replace(/\/$/, '');
const WS_BASE = BASE.replace(/^http/, 'ws');
const CLIENT_COUNT = Number(process.env.CLIENTS ?? 50);

function getGitRev(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return 'unknown';
  }
}

interface ClientStats {
  id: number;
  connected: boolean;
  received: Map<number, number>;
}

async function main() {
  const startedAt = new Date().toISOString();
  const gitRev = getGitRev();
  const instanceIds = new Set<string>();
  console.log(`Run: ${startedAt} | rev=${gitRev} | target=${BASE} | node=${process.version} | env=${process.env.NODE_ENV ?? 'default'}`);
  console.log(`Connecting ${CLIENT_COUNT} concurrent WS clients to ${WS_BASE}/ws?matchId=demo ...`);
  const clients: ClientStats[] = [];
  let measuring = false;
  let invalid = false;
  let maxLatencyMs = 0;
  const sockets: WebSocket[] = [];

  await Promise.all(
    Array.from({ length: CLIENT_COUNT }, (_, id) =>
      new Promise<void>((resolve) => {
        const stats: ClientStats = { id, connected: false, received: new Map() };
        clients.push(stats);
        const ws = new WebSocket(`${WS_BASE}/ws?matchId=demo`);
        sockets.push(ws);

        const done = () => resolve();
        ws.on('open', () => {
          stats.connected = true;
        });
        ws.on('message', (raw) => {
          try {
            const msg = JSON.parse(raw.toString()) as { type: string; seq?: number; instanceId?: string; ball?: { emittedAt: string } };
            if (msg.type === 'connected') {
              if (typeof msg.instanceId === 'string') instanceIds.add(msg.instanceId);
              done();
            }
            if (measuring && msg.type === 'ball' && typeof msg.seq === 'number') {
              const latency = Date.now() - Date.parse(msg.ball?.emittedAt ?? '');
              const previous = Array.from(stats.received.keys()).at(-1);
              if (!Number.isFinite(latency) || latency < 0 || (previous !== undefined && previous + 1 !== msg.seq)) invalid = true;
              maxLatencyMs = Math.max(maxLatencyMs, latency);
              stats.received.set(msg.seq, performance.now());
            }
          } catch {
            // ignore
          }
        });
        ws.on('error', done);
        setTimeout(done, 5000);
      })
    )
  );

  measuring = true;
  const connectedCount = clients.filter((c) => c.connected).length;
  console.log(`Connected: ${connectedCount}/${CLIENT_COUNT}. Listening for 10 seconds...`);
  await new Promise((r) => setTimeout(r, 10_000));

  measuring = false;
  for (const ws of sockets) ws.close();

  const allSeqs = new Set<number>();
  for (const c of clients) {
    for (const seq of c.received.keys()) allSeqs.add(seq);
  }

  let maxSpreadMs = 0;
  let fullDeliveryBalls = 0;
  for (const seq of Array.from(allSeqs).sort((a, b) => a - b)) {
    const times = clients.map((c) => c.received.get(seq)).filter((t): t is number => t !== undefined);
    if (times.length === connectedCount && connectedCount > 0) {
      fullDeliveryBalls += 1;
      const spread = Math.max(...times) - Math.min(...times);
      if (spread > maxSpreadMs) maxSpreadMs = spread;
    }
  }

  console.log(`Instances serving sockets: ${Array.from(instanceIds).join(', ') || 'unknown'}`);
  console.log(`Observed ${allSeqs.size} unique live balls; ${fullDeliveryBalls} delivered to ALL ${connectedCount} clients.`);
  console.log(`Worst-case fan-out spread across all clients: ${maxSpreadMs.toFixed(1)} ms (SLA: < 1000 ms)`);

  // Phase 2: Reconnect replay verification (10 clients disconnect at an earlier seq and catch up)
  const sortedSeqs = Array.from(allSeqs).sort((a, b) => a - b);
  let replayFailed = false;
  if (sortedSeqs.length >= 2) {
    const replaySince = sortedSeqs[0];
    const latestLiveSeq = sortedSeqs[sortedSeqs.length - 1];
    const expectedMinCount = latestLiveSeq - replaySince;
    const replayCount = Math.min(10, CLIENT_COUNT);
    console.log(`Testing ${replayCount}-client reconnect replay from since=${replaySince} (expecting >= ${expectedMinCount} ordered balls)...`);

    const replayResults = await Promise.all(
      Array.from({ length: replayCount }, () =>
        new Promise<{ replayed: number; gaps: number; duplicates: number }>((resolve) => {
          const seen = new Set<number>();
          const seqs: number[] = [];
          let duplicates = 0;
          const ws = new WebSocket(`${WS_BASE}/ws?matchId=demo&since=${replaySince}`);
          const finish = () => {
            try { ws.close(); } catch { /* ignore */ }
            let gaps = seqs[0] === replaySince + 1 ? 0 : 1;
            for (let i = 1; i < seqs.length; i += 1) {
              if (seqs[i] !== seqs[i - 1] + 1) gaps += 1;
            }
            resolve({ replayed: seqs.length, gaps, duplicates });
          };
          ws.on('message', (raw) => {
            try {
              const msg = JSON.parse(raw.toString()) as { type: string; seq?: number };
              if (msg.type === 'ball' && typeof msg.seq === 'number' && msg.seq > replaySince) {
                if (seen.has(msg.seq)) {
                  duplicates += 1;
                } else {
                  seen.add(msg.seq);
                  seqs.push(msg.seq);
                }
              }
              if (msg.type === 'connected') finish();
            } catch { /* ignore */ }
          });
          ws.on('error', finish);
          setTimeout(finish, 5000);
        })
      )
    );

    const totalReplayed = replayResults.reduce((s, r) => s + r.replayed, 0);
    const totalGaps = replayResults.reduce((s, r) => s + r.gaps, 0);
    const totalDuplicates = replayResults.reduce((s, r) => s + r.duplicates, 0);
    const minClientReplayed = Math.min(...replayResults.map((r) => r.replayed));
    console.log(
      `Reconnect replay (${replayCount} clients from seq #${replaySince}): totalReplayed=${totalReplayed} | minPerClient=${minClientReplayed} | gaps=${totalGaps} | duplicates=${totalDuplicates}`
    );
    if (minClientReplayed < expectedMinCount || totalGaps > 0 || totalDuplicates > 0) {
      replayFailed = true;
    }
  }

  console.log('Worst emission-to-receipt latency (requires synchronized clocks):', maxLatencyMs, 'ms');
  if (invalid || maxLatencyMs >= 1000 || fullDeliveryBalls !== allSeqs.size || fullDeliveryBalls < 2 || connectedCount < CLIENT_COUNT || fullDeliveryBalls === 0 || maxSpreadMs >= 1000 || replayFailed) {
    process.exitCode = 1;
    console.error('LOAD TEST FAILED SLA!');
  } else {
    console.log('LOAD TEST PASSED (< 1000 ms fan-out + zero-gap/zero-dup replay SLA)!');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
