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
  await page.getByRole('link', { name: 'Scripted chase', exact: true }).click();
  await page.getByRole('button', { name: /Open scripted chase/i }).click();
  await expect(page).toHaveURL(/\?chase=chase-/);
  await expect(page.getByText('CONNECTED', { exact: false })).toBeVisible();
  await expect(page.getByText('23', { exact: true }).first()).toBeVisible();
  const phone = page.getByRole('button', { name: 'Watch on my phone' });
  await phone.click();
  await expect(page.locator('#observer-qr svg')).toBeVisible();
  const observerUrl = new URL(page.url());
  observerUrl.searchParams.set('watch', '1');
  await expect(page.getByRole('link', { name: /Open live observer/ })).toHaveAttribute('href', observerUrl.href);
  await phone.click();

  await page.getByRole('button', { name: /^Miss an over$/i }).click();
  const recap = page.locator('#replay-recap');
  await expect(recap).toBeVisible({ timeout: 25_000 });
  await expect(recap).toContainText('23 off 12');
  await expect(recap).toContainText('15 off 6');
  await expect(recap).toContainText('8/1');

  await page.getByRole('button', { name: /View wicket #7/i }).click();
  await expect(page.locator('#ball-seq-7')).toBeFocused();
});

test('renders the score while the leaderboard is still loading', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/matches/demo/leaderboard', async route => {
    await gate;
    await route.fulfill({ json: { leaderboard: [] } });
  });
  try {
    await page.goto('/#/scoreboard');
    await expect(page.getByLabel('Live match scoreboard')).toBeVisible();
  } finally {
    release();
  }
});

test('keeps match controls inside a narrow phone viewport', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Phone layout check');
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/#/scoreboard');
    await expect(page.getByLabel('Live match scoreboard')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const join = await page.getByRole('button', { name: 'Join match' }).boundingBox();
    expect(join).not.toBeNull();
    expect(join!.x + join!.width).toBeLessThanOrEqual(width);
  }
});

test('Ask citation works across tabs and handles match-cycle reset gracefully', async ({ page, request, isMobile }) => {
  const token = await adminToken(request);
  await ensureDemoBall(request, token, 2);

  await page.goto('/#/scoreboard');
  await expect(page.getByText(/LIVE/i).first()).toBeVisible();

  await page.getByRole('link', { name: 'Ask AI', exact: true }).click();

  await page.getByRole('button', { name: 'Who is the top scorer?' }).click();
  const citeBtn = page.getByRole('button', { name: /Jump to delivery \d+/i }).first();
  await expect(citeBtn).toBeVisible();
  const ariaLabel = (await citeBtn.getAttribute('aria-label')) ?? '';
  const citedSeq = Number(ariaLabel.match(/\d+/)?.[0]);
  expect(citedSeq).toBeGreaterThan(0);

  await page.getByRole('link', { name: 'Fan chat', exact: true }).click();
  await page.getByRole('link', { name: 'Ask AI', exact: true }).click();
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

    await page.getByRole('link', { name: 'Ask AI', exact: true }).click();
    await expect(page.getByText('Previous cycle')).toBeVisible({ timeout: 15_000 });
    const oldCite = page.getByRole('button', { name: new RegExp(`Delivery ${citedSeq} from an earlier match cycle`) }).first();
    await expect(oldCite).toBeVisible();
    await oldCite.click();
    await expect(page.getByText(new RegExp(`Delivery #${citedSeq} is from an earlier match cycle`))).toBeVisible();
  }
});

test('keyboard navigation opens full scorecard and Engine Room cleanly', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Keyboard shortcuts target desktop view');
  await page.goto('/#/scoreboard');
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
  await expect(engine.getByText('Server Send Loop', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(engine).toBeHidden();
});

test('fan submits prediction and sees outcome after over settlement', async ({ page, request }) => {
  const token = await adminToken(request);
  const email = `e2e-fan-${Date.now()}@test.local`;

  await page.goto('/#/scoreboard');
  await page.getByRole('button', { name: 'Join match' }).click();
  const dialog = page.getByRole('dialog', { name: 'Join the match.' });
  await dialog.getByLabel('Display Name').fill('E2E Fan');
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByLabel('Password', { exact: true }).fill('TestPassword123');
  await dialog.getByRole('button', { name: 'Create fan account' }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole('link', { name: 'Predictions', exact: true }).click();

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

test('offline reload restores the scorecard and reconnects', async ({ page, context }) => {
  await page.goto('/#/scoreboard');
  const board = page.getByLabel('Live match scoreboard');
  await expect(board).toBeVisible();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  // Wait for the application's IndexedDB transaction to commit.
  await expect.poll(() => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('krikbuzz_pulse_offline_v1');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    try {
      if (!db.objectStoreNames.contains('snapshots')) return false;
      return await new Promise<boolean>(resolve => {
        const req = db.transaction('snapshots').objectStore('snapshots').get('demo');
        req.onsuccess = () => resolve(Boolean(req.result?.scoreboard));
      });
    } finally { db.close(); }
  })).toBe(true);
  await context.setOffline(true);
  await page.reload();
  const banner = page.getByText(/Offline mode.*saved scorecard/);
  await expect(banner).toBeVisible();
  await expect(board).toBeVisible();
  await context.setOffline(false);
  await expect(banner).toBeHidden();
});

test('fan signs in and sees accepted and moderated chat feedback', async ({ page, request }) => {
  const email = `chat-${Date.now()}@test.local`;
  expect((await request.post(`${API_BASE}/api/auth/signup`, { data: {
    name: 'Chat Fan', email, password: 'TestPassword123',
  } })).status()).toBe(201);
  await page.goto('/#/scoreboard');
  await page.getByRole('button', { name: 'Join match' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Sign in', exact: true }).click();
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByLabel('Password', { exact: true }).fill('TestPassword123');
  await dialog.locator('form').getByRole('button', { name: 'Sign in' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('link', { name: 'Fan chat', exact: true }).click();
  const input = page.getByLabel('Fan chat message');
  const message = `Well played ${Date.now()}`;
  await input.fill(message);
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByRole('log')).toContainText(message);
  await input.fill('click here to win');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByRole('alert')).toContainText('422');
});

test('restores the alert bell from a browser subscription on reload', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(PushManager.prototype, 'getSubscription', {
      value: async () => ({ endpoint: 'https://example.invalid/test-subscription' }),
    });
  });
  await page.goto('/#/scoreboard');
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await page.reload();
  await expect(page.getByRole('button', { name: 'Disable wicket push alerts' })).toBeVisible();
});

test('feature cards open individual pages and support browser history', async ({ page }) => {
  await page.goto('/');
  const grid = page.locator('.feature-grid');
  await page.getByRole('button', { name: 'Explore features' }).click();
  await expect(page.getByRole('heading', { name: 'Match centre.' })).toBeFocused();
  await page.getByRole('button', { name: 'Fan zone' }).click();
  await expect(grid.getByRole('link')).toHaveCount(3);
  await page.getByRole('button', { name: 'All features' }).click();
  const links = await grid.getByRole('link').evaluateAll(items =>
    items.map(item => ({ title: item.getAttribute('aria-label')!, href: item.getAttribute('href')! })));
  expect(links).toHaveLength(8);
  for (const { title, href } of links) {
    await grid.getByRole('link', { name: title, exact: true }).click();
    await expect(page).toHaveURL(url => url.hash === href);
    await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
    if (href !== '#/scoreboard') await expect(page.getByLabel('Live match scoreboard')).toHaveCount(0);
    if (href === '#/charts') {
      await expect(page.getByLabel('Win probability by delivery')).toBeVisible();
      await page.getByRole('button', { name: 'Overs', exact: true }).click();
      await expect(page.getByText(/Runs per over/)).toBeVisible();
      await page.getByRole('button', { name: 'Scorecard', exact: true }).click();
      await expect(page.getByRole('columnheader', { name: 'Batter' }).first()).toBeVisible();
    }
    await expect(grid).toHaveCount(0);
    await page.goBack();
    await expect(grid).toBeVisible();
  }
  await page.goForward();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Refresh telemetry' })).toBeVisible();
});
