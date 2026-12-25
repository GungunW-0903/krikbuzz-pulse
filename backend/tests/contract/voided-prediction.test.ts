/**
 * Live DB contract test for the closed prediction lifecycle (Step 5):
 *   - Shortened over that STARTED still settles using actual runs scored.
 *   - Future over that NEVER STARTED closes as status="voided" with an
 *     "Over not played" explanation and has zero effect on ranking.
 *
 * Runs only against a loopback test server (NODE_ENV=test) with simulator stopped.
 */
import assert from 'node:assert/strict';
import type { LeaderboardEntry, MatchScoreboard } from '../../src/domain/types.js';

const base = new URL(process.env.TARGET_URL ?? 'http://127.0.0.1:4000');
assert.equal(base.hostname, '127.0.0.1');
assert.equal(process.env.NODE_ENV, 'test');

async function req(path: string, body?: object, token?: string, expected = 200) {
  const res = await fetch(new URL(path, base), {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body && JSON.stringify(body),
  });
  assert.equal(res.status, expected, `${path} returned ${res.status}`);
  return res.json();
}

const admin = (await req('/api/auth/login', {
  email: process.env.ADMIN_EMAIL ?? 'admin@krikbuzz.live',
  password: process.env.ADMIN_PASSWORD ?? 'Admin@Krikbuzz2026!',
})).token as string;

const email = `voided-test-${Date.now()}@test.local`;
const fan = (await req('/api/auth/signup', { name: 'EarlyChase Fan', email, password: 'TestPassword123' }, undefined, 201)).token as string;

const sim = async (event: string, count = 1): Promise<MatchScoreboard> =>
  (await req('/api/matches/demo/simulate', { event, count }, admin)).scoreboard as MatchScoreboard;

// Advance demo cleanly to innings_break with a tiny target (<= 7 runs in innings 2)
let board = (await req('/api/matches/demo')).match as MatchScoreboard;
for (let guard = 0; guard < 30 && board.status !== 'innings_break'; guard += 1) {
  board = await sim('dot', board.status === 'live' ? Math.min(6, Math.max(1, board.oversLimit * 6 - board.legalBalls)) : 1);
}
assert.equal(board.status, 'innings_break', 'Failed to reach innings_break');
assert.equal(board.currentInnings, 1);

// Predict shortened innings 2 over 1 (bucket 11+) AND unplayed innings 2 over 4 (bucket 0-5)
await req('/api/matches/demo/predictions', { innings: 2, over: 1, bucket: '11+' }, fan, 201);
await req('/api/matches/demo/predictions', { innings: 2, over: 4, bucket: '0-5' }, fan, 201);

// Chase target inside over 1 with sixes so innings 2 ends early in over 1 (overs 2-5 never play!)
for (let guard = 0; guard < 6 && board.status !== 'completed'; guard += 1) {
  board = await sim('6', 1);
}
assert.equal(board.status, 'completed', 'Expected chase to complete inside over 1');
assert.equal(board.startedOver, 1, 'Expected chase to finish inside over 1');

const me = (await req('/api/matches/demo/predictions/me', undefined, fan)).predictions as Array<{
  innings: number;
  over: number;
  bucket: string;
  status: string;
  outcomeNote: string | null;
  actual: number | null;
  points: number | null;
}>;

const over1 = me.find((p) => p.innings === 2 && p.over === 1);
const over4 = me.find((p) => p.innings === 2 && p.over === 4);
assert.ok(over1, 'Missing over 1 prediction');
assert.ok(over4, 'Missing over 4 prediction');

assert.equal(over1.status, 'settled', 'Shortened over 1 must settle');
assert.ok(typeof over1.actual === 'number' && over1.actual > 0, 'Shortened over 1 must record actual runs');
assert.ok(typeof over1.points === 'number', 'Shortened over 1 must award scored points');

assert.equal(over4.status, 'voided', 'Unplayed over 4 must be voided');
assert.equal(over4.actual, null, 'Voided over 4 must have null actual');
assert.equal(over4.points, null, 'Voided over 4 must have null points');
assert.match(over4.outcomeNote ?? '', /over not played/i, 'Voided over 4 must explain why');

const lb = (await req('/api/matches/demo/leaderboard')).leaderboard as LeaderboardEntry[];
const fanRow = lb.find((e) => e.name === 'EarlyChase Fan');
assert.ok(fanRow, 'Fan should appear on leaderboard from settled over 1');
assert.equal(fanRow.settledCount, 1, 'Only settled over 1 should count');
assert.equal(fanRow.pendingCount, 0, 'Voided over 4 must not stay pending or affect ranking');
assert.equal(fanRow.points, over1.points, 'Leaderboard points must match over 1 only');

console.log(`Passed voided-prediction contract: over 1 settled (${over1.actual} runs, +${over1.points} pts), over 4 voided ("${over4.outcomeNote}").`);
