/**
 * Live REST + WebSocket Contract Suite
 * Usage: TARGET_URL=http://localhost:4000 npm run test:contract
 */
import WebSocket from 'ws';

const BASE = (process.env.TARGET_URL ?? 'http://localhost:4000').replace(/\/$/, '');
const WS_BASE = BASE.replace(/^http/, 'ws');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? 'admin@krikbuzz.live';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'Admin@Krikbuzz2026!';

function assert(cond: unknown, message: string): void {
  if (!cond) throw new Error(`CONTRACT FAIL: ${message}`);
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
  console.log(`Testing Krikbuzz Pulse contract against ${BASE}`);

  // 1. Health
  const health = await req('/api/health');
  assert(health.status === 200 && health.json.status === 'ok', 'GET /api/health must return { status: "ok" }');
  console.log('  ✓ GET /api/health');

  // 2. Signup forces fan role even if role:"admin" is injected!
  const email = `contract-${Date.now()}@test.local`;
  const signup = await req('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'TestPassword123', name: 'Contract Tester', role: 'admin' }),
  });
  assert(signup.status === 201 && typeof signup.json.token === 'string', 'Signup must return 201 + token');
  const fanUser = signup.json.user as { role: string };
  assert(fanUser.role === 'fan', 'Signup must force role="fan"');
  const fanToken = signup.json.token as string;
  console.log('  ✓ POST /api/auth/signup (role enforced to fan)');

  // 3. Login
  const login = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'TestPassword123' }),
  });
  assert(login.status === 200 && typeof login.json.token === 'string', 'Login must return 200 + token');
  console.log('  ✓ POST /api/auth/login');

  // 4. Simulate RBAC (401 unauth, 403 fan, 200 admin)
  const simUnauth = await req('/api/matches/demo/simulate', { method: 'POST' });
  assert(simUnauth.status === 401, `Unauth simulate must return 401 (got ${simUnauth.status})`);
  const simFan = await req('/api/matches/demo/simulate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanToken}` },
  });
  assert(simFan.status === 403, `Fan simulate must return 403 (got ${simFan.status})`);
  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  assert(adminLogin.status === 200, 'Admin login must succeed');
  const adminToken = adminLogin.json.token as string;
  const simAdmin = await req('/api/matches/demo/simulate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ event: '4' }),
  });
  assert(simAdmin.status === 200, `Admin simulate must return 200 (got ${simAdmin.status})`);
  console.log('  ✓ POST /api/matches/demo/simulate RBAC (401 / 403 / 200)');

  // 5. Matches & balls since
  const matches = await req('/api/matches');
  assert(matches.status === 200 && Array.isArray(matches.json.matches), 'GET /api/matches must return array');
  assert(
    (matches.json.matches as Array<{ id: string }>).some((m) => m.id === 'demo'),
    'Matches list must include id="demo"'
  );
  const balls = await req('/api/matches/demo/balls?since=0');
  assert(balls.status === 200 && Array.isArray(balls.json.balls), 'GET /balls?since=0 must return { balls: [] }');
  console.log('  ✓ GET /api/matches & /balls?since=0');

  const history = balls.json.balls as { seq: number }[];
  assert(history.length > 0 && history.every((b, i) => b.seq === i + 1), 'REST history must be contiguous');
  const board = await req('/api/matches/demo/leaderboard');
  assert(board.status === 200 && Array.isArray(board.json.leaderboard), 'Missing leaderboard');

  // 6. Predictions locking & duplicate 409
  const sb = (await req('/api/matches/demo')).json.match as { status: string; currentInnings: number; nextPredictableOver: number | null; startedOver: number };
  if (sb.startedOver >= 1) {
    const locked = await req('/api/matches/demo/predictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: sb.currentInnings, over: sb.startedOver, bucket: '6-10' }),
    });
    assert(locked.status === 409, `Started over prediction must return 409 (got ${locked.status})`);
  }
  if (sb.nextPredictableOver !== null) {
    const p1 = await req('/api/matches/demo/predictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: sb.status === 'innings_break' ? 2 : sb.currentInnings, over: sb.nextPredictableOver, bucket: '6-10' }),
    });
    assert(p1.status === 201, `Valid prediction must return 201 (got ${p1.status})`);
    const p2 = await req('/api/matches/demo/predictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: sb.status === 'innings_break' ? 2 : sb.currentInnings, over: sb.nextPredictableOver, bucket: '11+' }),
    });
    assert(p2.status === 409, `Duplicate prediction must return 409 (got ${p2.status})`);
  }
  console.log('  ✓ POST /api/matches/demo/predictions (lock & duplicate 409)');

  // 7. Chat moderation 422 & sliding-window rate limit 429
  const abuse = await req('/api/matches/demo/chat', {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ text: 'you are a fucking idiot' }),
  });
  assert(abuse.status === 422, `Abusive chat must return HTTP 422 (got ${abuse.status})`);

  let got429 = false;
  for (let i = 0; i < 7; i += 1) {
    const r = await req('/api/matches/demo/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ text: `Great shot number ${i + 1}!` }),
    });
    if (r.status === 429) {
      got429 = true;
      break;
    }
  }
  assert(got429, 'Chat must enforce 5 msgs / 10s rate limit with HTTP 429');
  console.log('  ✓ POST /api/matches/demo/chat (422 moderation + 429 rate limit)');

  // 8. Ask the match (grounded + out-of-scope refusal)
  const ask1 = await req('/api/matches/demo/ask', {
    method: 'POST',
    body: JSON.stringify({ question: 'Who is the top scorer?' }),
  });
  assert(ask1.status === 200 && typeof ask1.json.answer === 'string', 'Ask must return { answer }');
  const ask2 = await req('/api/matches/demo/ask', {
    method: 'POST',
    body: JSON.stringify({ question: 'What is the weather and humidity in Mumbai right now?' }),
  });
  assert(ask2.status === 200 && ask2.json.refused === true, 'Out-of-scope Ask must return refused=true');
  console.log('  ✓ POST /api/matches/demo/ask (grounded + out-of-scope refusal)');

  // 9. WebSocket reconnect replay strictly ordered
  const replayedSeqs: number[] = [];
  await new Promise<void>((resolve, reject) => {
    const ws = new WebSocket(`${WS_BASE}/ws?matchId=demo&since=0`);
    const timeout = setTimeout(() => {
      ws.terminate();
      reject(new Error('WS replay timed out'));
    }, 6000);
    ws.on('message', (data) => {
      const msg = JSON.parse(data.toString()) as { type: string; seq?: number };
      if (msg.type === 'ball' && typeof msg.seq === 'number') {
        replayedSeqs.push(msg.seq);
      } else if (msg.type === 'connected') {
        clearTimeout(timeout);
        ws.close();
        resolve();
      }
    });
    ws.on('error', reject);
  });
  assert(replayedSeqs.length > 0 && replayedSeqs[0] === 1, 'Replay must start at sequence 1');
  for (let i = 1; i < replayedSeqs.length; i += 1) {
    assert(replayedSeqs[i] === replayedSeqs[i - 1] + 1, `WS seq must be strictly increasing (${replayedSeqs.join(',')})`);
  }
  console.log(`  ✓ WS /ws?matchId=demo&since=0 (${replayedSeqs.length} balls strictly ordered)`);

  console.log('\nALL CONTRACT CHECKS PASSED!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
