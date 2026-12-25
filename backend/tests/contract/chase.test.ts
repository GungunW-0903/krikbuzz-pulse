import assert from 'node:assert/strict';
import WebSocket from 'ws';
import type { BallEvent, MatchScoreboard } from '../../src/domain/types.js';

const base = new URL(process.env.TARGET_URL ?? 'http://127.0.0.1:4000');
assert.equal(base.hostname, '127.0.0.1');
assert.equal(process.env.NODE_ENV, 'test');
async function request(path: string, method = 'GET') {
  const res = await fetch(new URL(path, base), { method });
  assert.ok(res.ok, `${method} ${path}: ${res.status}`);
  return res.json();
}

const { matchId } = await request('/api/chases', 'POST');
const path = '/api/matches/' + matchId;
const snapshot = async (): Promise<MatchScoreboard> => (await request(path)).match;
const before = await snapshot();
assert.deepEqual([before.runsNeeded, before.ballsRemaining], [23, 12]);

// An observer stays connected while a second fan is away. Explicit since=0
// exercises recovery from a match in which the fan has seen no deliveries yet.
function readOver(play?: () => Promise<void>): Promise<BallEvent[]> {
  const url = new URL('/ws', base);
  url.protocol = 'ws:';
  url.search = new URLSearchParams({ matchId, since: '0' }).toString();
  const ws = new WebSocket(url);
  return new Promise((resolve, reject) => {
    const balls: BallEvent[] = [];
    let acknowledged = false;
    const timeout = setTimeout(() => { ws.terminate(); reject(new Error('Chase replay timed out')); }, 30000);
    ws.on('close', () => clearTimeout(timeout));
    ws.on('error', reject);
    ws.on('message', raw => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'connected') {
        acknowledged = true;
        if (play) void play().catch(reject);
      }
      if (msg.type === 'ball') {
        assert.equal(Boolean(msg.replayed), !play);
        balls.push(msg.ball);
      }
      if (acknowledged && balls.length === 7) { ws.close(); resolve(balls); }
    });
  });
}

const play = () => request('/api/chases/' + matchId + '/play', 'POST');
const live = await readOver(async () => { await Promise.all([play(), play()]); });
await play();
const replay = await readOver();
const figures = (b: BallEvent) => [b.seq, b.label, b.inningsRuns, b.inningsWickets, b.legalBalls];
assert.deepEqual(replay.map(figures), live.map(figures));
assert.deepEqual(live.map(b => b.seq), [1, 2, 3, 4, 5, 6, 7]);
assert.deepEqual(live.map(b => b.label), ['WD', '4', '0', '1', '0', '2', 'W']);
const after = await snapshot();
assert.deepEqual([after.runs, after.wickets, after.runsNeeded, after.ballsRemaining], [8, 1, 15, 6]);
assert.equal(after.turningPoint?.seq, 7);
assert.equal((await fetch(new URL('/api/chases/demo/play', base), { method: 'POST' })).status, 404);
console.log('Scripted chase passed: seven matching live/replayed deliveries and a cited last-ball wicket.');
