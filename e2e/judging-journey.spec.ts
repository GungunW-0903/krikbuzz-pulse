import { expect, test, type APIRequestContext } from '@playwright/test';

const API_BASE = (process.env.E2E_API_URL ?? 'http://127.0.0.1:4000').replace(/\/$/, '');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? 'admin@krikbuzz.live';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'Admin@Krikbuzz2026!';

async function adminToken(request: APIRequestContext) {
  const res = await request.post(`${API_BASE}/api/auth/login`, {
    data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  });
  expect(res.ok()).toBeTruthy();
  const body = (await res.json()) as { token: string };
  return body.token;
}

async function ensureDemoBall(request: APIRequestContext, token: string, count = 2) {
  const matchRes = await request.get(`${API_BASE}/api/matches/demo`);
  const { match } = (await matchRes.json()) as { match: { lastSeq: number; legalBalls: number } };
  if (match.legalBalls < 2 || match.lastSeq < 2) {
    await request.post(`${API_BASE}/api/matches/demo/simulate`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { event: '4', count },
    });
  }
}

test('scripted chase reconnects with chase equation and focused wicket delivery', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Open scripted chase/i }).click();
  await expect(page).toHaveURL(/\?chase=chase-/);
  await expect(page.getByText('CONNECTED', { exact: false })).toBeVisible();
  await expect(page.getByText('23', { exact: true }).first()).toBeVisible();

  await page.getByRole('button', { name: /^Miss an over$/i }).click();
  const recap = page.locator('#replay-recap');
  await expect(recap).toBeVisible({ timeout: 25_000 });
  await expect(recap).toContainText('23 off 12');
  await expect(recap).toContainText('15 off 6');
  await expect(recap).toContainText('8/1');

  await page.getByRole('button', { name: /View wicket #7/i }).click();
  await expect(page.locator('#ball-seq-7')).toBeFocused();
});

test('Ask citation works across tabs and handles match-cycle reset gracefully', async ({ page, request, isMobile }) => {
  const token = await adminToken(request);
  await ensureDemoBall(request, token, 2);

  await page.goto('/');
  await expect(page.getByText(/LIVE/i).first()).toBeVisible();

  // Open Ask panel (mobile bottom nav vs desktop rail)
  if (isMobile) {
    await page.getByRole('button', { name: /Ask/i }).last().click();
  } else {
    await page.getByRole('button', { name: /Ask AI/i }).click();
  }

  await page.getByRole('button', { name: 'Who is the top scorer?' }).click();
  const citeBtn = page.getByRole('button', { name: /Jump to delivery \d+/i }).first();
  await expect(citeBtn).toBeVisible();
  const ariaLabel = (await citeBtn.getAttribute('aria-label')) ?? '';
  const citedSeq = Number(ariaLabel.match(/\d+/)?.[0]);
  expect(citedSeq).toBeGreaterThan(0);

  // Switch away and back — Ask history must survive
  if (isMobile) {
    await page.getByRole('button', { name: /Chat/i }).last().click();
    await page.getByRole('button', { name: /Ask/i }).last().click();
  } else {
    await page.getByRole('button', { name: /^Chat$/i }).click();
    await page.getByRole('button', { name: /Ask AI/i }).click();
  }
  await expect(page.getByText(/Q: Who is the top scorer\?/i)).toBeVisible();

  // Jump to cited delivery and verify focus
  await page.getByRole('button', { name: new RegExp(`Jump to delivery ${citedSeq}`) }).first().click();
  await expect(page.locator(`#ball-seq-${citedSeq}`)).toBeFocused();

  // Desktop-only: advance match through a cycle reset and verify old citation is labelled & handled safely
  if (!isMobile) {
    const matchRes = await request.get(`${API_BASE}/api/matches/demo`);
    const before = ((await matchRes.json()) as { match: { cycle: number; status: string; oversLimit: number; currentInnings: number } }).match;
    const startCycle = before.cycle;
    // Fast-forward through the current cycle up to 30 chunks of 6 balls
    for (let i = 0; i < 30; i += 1) {
      const simRes = await request.post(`${API_BASE}/api/matches/demo/simulate`, {
        headers: { Authorization: `Bearer ${token}` },
        data: { event: 'dot', count: 6 },
      });
      if (!simRes.ok()) {
        // Retry if live simulator committed a ball concurrently (409)
        if (simRes.status() === 409) continue;
        throw new Error(`simulate failed with ${simRes.status()}`);
      }
      const simBody = (await simRes.json()) as { scoreboard?: { cycle: number } };
      if (simBody.scoreboard && simBody.scoreboard.cycle > startCycle) break;
    }

    await expect(page.getByText('Previous cycle')).toBeVisible({ timeout: 15_000 });
    const oldCite = page.getByRole('button', { name: new RegExp(`Delivery ${citedSeq} from an earlier match cycle`) }).first();
    await expect(oldCite).toBeVisible();
    await oldCite.click();
    await expect(page.getByText(new RegExp(`Delivery #${citedSeq} is from an earlier match cycle`))).toBeVisible();
  }
});

test('keyboard navigation opens full scorecard and Engine Room cleanly', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Keyboard shortcuts target desktop view');
  await page.goto('/');
  await expect(page.getByText(/LIVE/i).first()).toBeVisible();

  await page.getByRole('button', { name: /Full scorecard/i }).focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Full scorecard' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await page.keyboard.press('e');
  const engine = page.getByRole('dialog', { name: 'Engine Room' });
  await expect(engine).toBeVisible();
  await expect(engine.getByText('DB Transaction Time')).toBeVisible();
  await expect(engine.getByText('Emission → Receipt')).toBeVisible();
  await expect(engine.getByText('Fan-Out Spread')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(engine).toBeHidden();
});

test('fan submits prediction and sees outcome after over settlement', async ({ page, request, isMobile }) => {
  const token = await adminToken(request);
  const email = `e2e-fan-${Date.now()}@test.local`;

  await page.goto('/');
  // Sign up via API and seed token so UI flow starts signed in
  const signup = await request.post(`${API_BASE}/api/auth/signup`, {
    data: { name: 'E2E Fan', email, password: 'TestPassword123' },
  });
  expect(signup.status()).toBe(201);
  const { token: fanToken } = (await signup.json()) as { token: string };
  await page.evaluate((t) => localStorage.setItem('krikbuzz_pulse_token', t), fanToken);
  await page.reload();

  if (isMobile) {
    await page.getByRole('button', { name: /Predict/i }).last().click();
  } else {
    await page.getByRole('button', { name: /^Predict$/i }).click();
  }

  // Ensure a predictable over exists
  const snap = ((await (await request.get(`${API_BASE}/api/matches/demo`)).json()) as {
    match: { status: string; currentInnings: number; nextPredictableOver: number | null; startedOver: number };
  }).match;
  if (snap.nextPredictableOver === null) {
    await request.post(`${API_BASE}/api/matches/demo/simulate`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { event: 'dot', count: 6 },
    });
    await page.reload();
    if (isMobile) await page.getByRole('button', { name: /Predict/i }).last().click();
  }

  await page.getByRole('button', { name: /0–5/i }).click();
  await expect(page.getByText(/Your pick saved/i).first()).toBeVisible();

  // Finish the current over and the predicted over with dots so it settles with +10 pts
  const afterPick = ((await (await request.get(`${API_BASE}/api/matches/demo`)).json()) as {
    match: { legalBalls: number; currentInnings: number; status: string };
  }).match;
  const toFinish = afterPick.status === 'innings_break' ? 6 : (6 - (afterPick.legalBalls % 6)) + 6;
  for (let remaining = toFinish; remaining > 0; ) {
    const batch = Math.min(6, remaining);
    const simRes = await request.post(`${API_BASE}/api/matches/demo/simulate`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { event: 'dot', count: batch },
    });
    if (simRes.status() === 409) continue;
    expect(simRes.ok()).toBeTruthy();
    remaining -= batch;
  }

  await expect(page.getByText(/\+10 pts|\+3 pts|\+0 pts|Over not played/i).first()).toBeVisible({ timeout: 20_000 });
});
