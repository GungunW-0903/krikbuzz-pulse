/**
 * Runs only against a new local test database with the simulator stopped.
 * This test advances demo through multiple innings, including 501 deliveries.
 */
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import type { MatchScoreboard, BallEvent, LeaderboardEntry } from '../../src/domain/types.js';

const base = new URL(process.env.TARGET_URL ?? 'http://127.0.0.1:4000');
assert.equal(base.hostname, '127.0.0.1');
assert.equal(process.env.NODE_ENV, 'test');
const match = '/api/matches/demo';
async function request(path: string, body?: object, token?: string, expected = 200) {
  const response = await fetch(new URL(path, base), {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body && JSON.stringify(body),
  });
  assert.equal(response.status, expected, path + ' returned ' + response.status);
  return response.json();
}

const initial: MatchScoreboard = (await request(match)).match;
assert.equal(initial.lastSeq, 0, 'Use a fresh database');
const admin = (await request('/api/auth/login', {
  email: process.env.ADMIN_EMAIL ?? 'admin@krikbuzz.live',
  password: process.env.ADMIN_PASSWORD ?? 'Admin@Krikbuzz2026!',
})).token;
const fans = await Promise.all(['Exact', 'Adjacent', 'Late'].map(name =>
  request('/api/auth/signup', { name, email: name + '@test.local', password: 'TestPassword123' }, undefined, 201)
));
const pick = (index: number, bucket: string, status: number) =>
  request(match + '/predictions', { innings: 1, over: 1, bucket }, fans[index].token, status);
const simulate = (event: string, count = 1) => request(match + '/simulate', { event, count }, admin);

await pick(0, '0-5', 201);
await pick(0, '11+', 409);
await pick(1, '6-10', 201);
const wide = await simulate('wide');
assert.equal(wide.scoreboard.legalBalls, 0);
assert.equal(wide.scoreboard.runs, 1);
await pick(2, '0-5', 409);
const over = await simulate('dot', 6);
assert.equal(over.scoreboard.oversDisplay, '1.0');
let board: LeaderboardEntry[] = [];
for (let i = 0; i < 30; i++) {
  board = (await request(match + '/leaderboard')).leaderboard;
  if (board.some(entry => entry.points === 10)) break;
  await new Promise(resolve => setTimeout(resolve, 100));
}
assert.deepEqual(board.map(entry => entry.points), [10, 3]);

let seq = 7;
while (seq < 501) {
  const count = Math.min(6, 501 - seq);
  const result = await simulate('dot', count);
  if (result.scoreboard.status === 'innings_break' || result.scoreboard.status === 'completed') {
    assert(result.scoreboard.summaries.some((s: { innings: number; highlights: string[] }) =>
      s.innings === result.scoreboard.currentInnings && s.highlights.length === 3));
  }
  seq += count;
  assert.equal(result.ball.seq, seq, 'Transition consumed a delivery');
}
const rows: BallEvent[] = (await request(match + '/balls?since=0')).balls;
assert.equal(rows.length, 501);
assert(rows.every((ball, index) => ball.seq === index + 1));
assert(rows[500].cycle > 1);
assert.deepEqual((await request(match + '/balls?since=499')).balls.map((b: BallEvent) => b.seq), [500, 501]);

const received: number[] = [];
await new Promise<void>((resolve, reject) => {
  const ws = new WebSocket('ws://' + base.host + '/ws?matchId=demo&since=0');
  const timeout = setTimeout(() => { ws.terminate(); reject(new Error('Replay timeout')); }, 10000);
  ws.on('error', reject);
  ws.on('message', raw => {
    const message = JSON.parse(raw.toString());
    if (message.type === 'ball') received.push(message.seq);
    if (message.type === 'connected') {
      clearTimeout(timeout);
      ws.close();
      resolve();
    }
  });
});
assert.deepEqual(received, rows.map(b => b.seq));
// A sync on an already-live socket must stage the live writer during replay.
const synced: number[] = [];
await new Promise<void>((resolve, reject) => {
  const ws = new WebSocket('ws://' + base.host + '/ws?matchId=demo');
  const timeout = setTimeout(() => { ws.terminate(); reject(new Error('Live sync timeout')); }, 10000);
  let syncing = false, ack = false;
  ws.on('error', reject);
  ws.on('message', raw => {
    const frame = JSON.parse(raw.toString());
    if (!syncing && frame.type === 'connected') {
      syncing = true;
      ws.send(JSON.stringify({ type: 'sync', since: 0 }));
      void simulate('dot').catch(reject);
    } else if (frame.type === 'ball') synced.push(frame.seq);
    else if (frame.type === 'connected') ack = true;
    if (ack && synced.includes(502)) { clearTimeout(timeout); ws.close(); resolve(); }
  });
});
assert.deepEqual(synced, Array.from({ length: 502 }, (_, index) => index + 1));
console.log('Passed wide lock, 10/3 settlement, cycle transitions and 501-ball REST + WS replay.');

