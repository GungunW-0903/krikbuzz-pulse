/**
 * Stadium Radio Phase 1 Contract Test Suite (M1–M4)
 * Usage: TARGET_URL=http://localhost:4000 npm run test:contract
 */
import WebSocket from 'ws';

const BASE = (process.env.TARGET_URL ?? 'http://localhost:4000').replace(/\/$/, '');
const WS_BASE = BASE.replace(/^http/, 'ws');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? 'admin@krikbuzz.live';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'Admin@StadiumRadio2026!';

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`CONTRACT FAIL: ${msg}`);
}

async function req(path: string, init?: RequestInit) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

async function main() {
  console.log(`Testing Stadium Radio API contract (M1–M4) against ${BASE}`);

  // 1. Health
  const h = await req('/api/health');
  assert(h.status === 200 && h.json.status === 'ok', 'GET /api/health must return 200 { status: "ok" }');
  console.log('  ✓ GET /api/health');

  // 2. Signup forces role="fan", duplicate -> 409, bad input -> 400
  const email = `sr-${Date.now()}@test.local`;
  const bad = await req('/api/auth/signup', { method: 'POST', body: JSON.stringify({ email: 'not-email' }) });
  assert(bad.status === 400, `Invalid signup must return 400 (got ${bad.status})`);

  const su = await req('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'Password123', name: 'Commuter One', role: 'admin' }),
  });
  assert(su.status === 201 && typeof su.json.token === 'string', 'Signup must return 201 + token');
  assert((su.json.user as { role: string }).role === 'fan', 'Signup MUST force role="fan"');
  const fanToken = su.json.token as string;

  const dup = await req('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'Password123', name: 'Dup' }),
  });
  assert(dup.status === 409, `Duplicate signup must return 409 (got ${dup.status})`);

  const badLogin = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'WrongPassword!' }),
  });
  assert(badLogin.status === 401, `Bad login must return 401 (got ${badLogin.status})`);
  console.log('  ✓ Auth signup/login (400 / 201 fan-forced / 409 dup / 401 invalid)');

  // 3. RBAC on /simulate (401 unauth, 403 fan, 200 deterministic admin)
  const s401 = await req('/api/matches/demo/simulate', { method: 'POST', body: '{}' });
  assert(s401.status === 401, `Unauth simulate must return 401 (got ${s401.status})`);
  const s403 = await req('/api/matches/demo/simulate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanToken}` },
    body: '{}',
  });
  assert(s403.status === 403, `Fan simulate must return 403 (got ${s403.status})`);

  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  assert(adminLogin.status === 200, 'Admin login must succeed');
  const adminToken = adminLogin.json.token as string;

  // Deterministic wide test (does NOT increment legalBalls!)
  const before = ((await req('/api/matches')).json.matches as Array<{ id: string; legalBalls: number; lastSeq: number }>).find((m) => m.id === 'demo')!;
  const wd = await req('/api/matches/demo/simulate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ extraType: 'wide' }),
  });
  assert(wd.status === 200, 'Admin deterministic WD must return 200');
  const wdSb = wd.json.scoreboard as { legalBalls: number; lastSeq: number };
  assert(wdSb.legalBalls === before.legalBalls && wdSb.lastSeq > before.lastSeq, 'WD must increment seq but NOT legalBalls');
  console.log('  ✓ POST /api/matches/demo/simulate RBAC (401/403/200) + deterministic WD invariant');

  // 4. Predictions: concurrent double-submit MUST yield one 201 + one 409!
  const matchRes = await req('/api/matches/demo');
  const sb = matchRes.json.match as { innings: number; completedOvers: number; oversLimit: number };
  const targetOver = Math.min(sb.oversLimit, sb.completedOvers + 2);
  const badBucket = await req('/api/matches/demo/predictions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ innings: sb.innings, over: targetOver, bucket: '99+' }),
  });
  assert(badBucket.status === 400, `Invalid bucket must return 400 (got ${badBucket.status})`);

  const [p1, p2] = await Promise.all([
    req('/api/matches/demo/predictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: sb.innings, over: targetOver, bucket: '6-10' }),
    }),
    req('/api/matches/demo/predictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: sb.innings, over: targetOver, bucket: '11+' }),
    }),
  ]);
  const codes = [p1.status, p2.status].sort();
  assert(codes[0] === 201 && codes[1] === 409, `Concurrent double-submit must yield [201, 409], got [${codes.join(', ')}]`);
  console.log('  ✓ Predictions validation (400) + concurrent DB UNIQUE double-submit ([201, 409])');

  // 5. Fan Chat: AI moderation HTTP 422 (never persisted!) + sliding-window 5/10s HTTP 429 + Retry-After (M5)
  const badChat = await req('/api/matches/demo/chat', {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ text: 'you are a fucking idiot' }),
  });
  assert(
    badChat.status === 422 && badChat.json.code === 'MODERATION_BLOCKED',
    `Abusive chat must return 422 MODERATION_BLOCKED (got ${badChat.status} ${JSON.stringify(badChat.json)})`
  );
  const chatHistoryAfterBlock = await req('/api/matches/demo/chat');
  assert(
    !(chatHistoryAfterBlock.json.messages as Array<{ text: string }>).some((m) => m.text.includes('fucking')),
    'Blocked message MUST NOT be persisted in chat_messages'
  );

  let got429 = false;
  let retryAfterHeader: string | null = null;
  for (let i = 0; i < 7; i += 1) {
    const r = await fetch(`${BASE}/api/matches/demo/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ text: `Go Mavericks cheer #${i + 1}!` }),
    });
    if (r.status === 429) {
      got429 = true;
      retryAfterHeader = r.headers.get('retry-after');
      break;
    }
  }
  assert(got429 && Boolean(retryAfterHeader), `Chat must return 429 with Retry-After header (got429=${got429}, retryAfter=${retryAfterHeader})`);
  console.log(`  ✓ M5 Chat moderation (422 MODERATION_BLOCKED, not persisted) + rate limit (429, Retry-After: ${retryAfterHeader}s)`);

  // 6. Ask the Match: grounded SQL answer + meta + out-of-scope refusal (M6b)
  const askGrounded = await req('/api/matches/demo/ask', {
    method: 'POST',
    body: JSON.stringify({ question: 'Who is the top scorer?' }),
  });
  const askMeta = askGrounded.json.meta as { intent?: string; verified?: boolean; source?: string };
  assert(
    askGrounded.status === 200 &&
      typeof askGrounded.json.answer === 'string' &&
      askMeta?.intent === 'top_scorers' &&
      askMeta?.verified === true,
    `Grounded /ask failed: ${JSON.stringify(askGrounded)}`
  );

  const askRefuse = await req('/api/matches/demo/ask', {
    method: 'POST',
    body: JSON.stringify({ question: 'What is the weather in Mumbai today?' }),
  });
  const refuseMeta = askRefuse.json.meta as { source?: string; verified?: boolean };
  assert(
    askRefuse.status === 200 && refuseMeta?.source === 'refusal' && refuseMeta?.verified === true,
    `Out-of-scope /ask must refuse cleanly: ${JSON.stringify(askRefuse)}`
  );
  console.log('  ✓ M6b Ask the Match (grounded SQL + verified meta + out-of-scope refusal)');

  // 7. Leaderboard + balls?since=0 + WS zero-gap replay
  const lb = await req('/api/matches/demo/leaderboard');
  assert(lb.status === 200 && Array.isArray(lb.json.leaderboard), 'GET /leaderboard must return array');

  const balls = await req('/api/matches/demo/balls?since=0');
  assert(balls.status === 200 && Array.isArray(balls.json.balls), 'GET /balls?since=0 must return { balls: [] }');

  const seqs: number[] = [];
  await new Promise<void>((resolve, reject) => {
    const ws = new WebSocket(`${WS_BASE}/ws?matchId=demo&since=0`);
    const timer = setTimeout(() => { ws.terminate(); reject(new Error('WS timeout')); }, 5000);
    ws.on('message', (data) => {
      const m = JSON.parse(data.toString()) as { type: string; seq?: number };
      if (m.type === 'ball' && typeof m.seq === 'number') seqs.push(m.seq);
      if (m.type === 'connected') { clearTimeout(timer); ws.close(); resolve(); }
    });
    ws.on('error', reject);
  });
  for (let i = 1; i < seqs.length; i += 1) {
    assert(seqs[i] > seqs[i - 1], `WS replay seq must strictly increase (${seqs.join(',')})`);
  }
  console.log(`  ✓ WS /ws?matchId=demo&since=0 (${seqs.length} balls strictly ordered, zero duplicates)`);

  console.log('\nALL M1–M6 CONTRACT CHECKS PASSED!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
