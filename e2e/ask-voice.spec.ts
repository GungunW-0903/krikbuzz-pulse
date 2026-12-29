import { expect, test, type Page } from '@playwright/test';

// Drive the same callbacks as the browser without recording the test machine's microphone.
async function installSpeechDevice(page: Page) {
  await page.addInitScript(() => {
    class Recognition {
      onend: (() => void) | null = null;
      onresult: ((event: unknown) => void) | null = null;
      onerror: ((event: { error: string }) => void) | null = null;
      start() {
        microphone = this;
        starts++;
      }
      abort() { microphone = null; }
      stop() { this.onend?.(); }
    }
    let starts = 0;
    let microphone: Recognition | null = null;
    let utterance: SpeechSynthesisUtterance | null = null;
    const spoken: string[] = [];
    const synth = {
      getVoices: () => [],
      addEventListener() {},
      get speaking() { return Boolean(utterance); },
      cancel() { utterance = null; },
      speak(next: SpeechSynthesisUtterance) {
        utterance = next;
        spoken.push(next.text);
        next.dispatchEvent(new Event('start'));
      },
    };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synth });
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: Recognition });
    Object.assign(window, { voiceDevice: {
      result(parts: string[], final: boolean) {
        microphone?.onresult?.({ results: parts.map(transcript => Object.assign([{ transcript }], { isFinal: final })) });
      },
      error(code: string) { microphone?.onerror?.({ error: code }); },
      endInput() { microphone?.onend?.(); },
      endChunk() {
        const completed = utterance;
        utterance = null;
        completed?.dispatchEvent(new Event('end'));
      },
      state() { return { starts, listening: Boolean(microphone), reading: utterance?.text, spoken }; },
    } });
  });
}

declare global {
  interface Window {
    voiceDevice: {
      result(parts: string[], final: boolean): void;
      error(code: string): void;
      endInput(): void;
      endChunk(): void;
      state(): { starts: number; listening: boolean; reading?: string; spoken: string[] };
    }
  }
}

test('recovers an early mic end, sends a complete question once, and supports a second question', async ({ page }) => {
  await installSpeechDevice(page);
  const questions: string[] = [];
  page.on('request', req => {
    if (req.url().endsWith('/ask') && req.method() === 'POST') questions.push(req.postDataJSON().question);
  });
  await page.goto('/#/ask');
  const mic = page.getByRole('button', { name: 'Voice Ask the Match' });
  await mic.click();
  await page.evaluate(() => window.voiceDevice.endInput());
  await expect.poll(() => page.evaluate(() => window.voiceDevice.state().starts)).toBe(2);
  await page.evaluate(() => window.voiceDevice.result(['Who is'], false));
  await expect(page.getByLabel('Ask a match question')).toHaveValue('Who is');
  await page.evaluate(() => window.voiceDevice.result(['Who is', 'the top scorer?'], true));
  await expect(page.getByText('Q: Who is the top scorer?')).toBeVisible();
  await mic.click();
  await page.evaluate(() => window.voiceDevice.result(['Who is the best bowler?'], true));
  await page.getByRole('button', { name: 'Finish voice question' }).click();
  await expect(page.getByText('Q: Who is the best bowler?')).toBeVisible();
  expect(questions).toEqual(['Who is the top scorer?', 'Who is the best bowler?']);
});

test('preserves partial dictation, explains mic errors and releases the mic on navigation', async ({ page }) => {
  await installSpeechDevice(page);
  await page.goto('/#/ask');
  const mic = page.getByRole('button', { name: 'Voice Ask the Match' });
  await mic.click();
  await page.evaluate(() => {
    window.voiceDevice.result(['Who is'], false);
    window.voiceDevice.error('network');
  });
  await expect(page.getByText(/recognition service could not connect/)).toBeVisible();
  await expect(page.getByLabel('Ask a match question')).toHaveValue('Who is');
  await mic.click();
  await page.evaluate(() => window.voiceDevice.error('not-allowed'));
  await expect(page.getByText(/Allow microphone access/)).toBeVisible();
  await mic.click();
  await expect.poll(() => page.evaluate(() => window.voiceDevice.state().listening)).toBe(true);
  await page.getByRole('link', { name: 'Fan chat', exact: true }).click();
  await expect(page).toHaveURL(/#\/chat$/);
  await expect.poll(() => page.evaluate(() => window.voiceDevice.state().listening)).toBe(false);
});

test('finishes a multi-part spoken answer during live play, then supports stop and replay', async ({ page, request }) => {
  await installSpeechDevice(page);
  await page.addInitScript(() => { localStorage.setItem('krikbuzz_voice_lang', 'en'); });
  const sentences = ['The first over is complete.', 'Open the cited delivery to inspect the score.'];
  await page.route('**/api/matches/demo/ask', route => route.fulfill({ json: {
    answer: sentences.join(' '), grounded: true, refused: false, verifierPassed: true, citations: [], toolsUsed: [],
  } }));
  await page.goto('/#/ask');
  await expect(page.getByText('LIVE', { exact: true })).toBeVisible();
  const automatic = page.getByRole('button', { name: 'Toggle spoken replies' });
  await automatic.click();
  await page.getByRole('button', { name: 'Who is the top scorer?' }).click();
  await expect(page.getByRole('button', { name: 'Stop reading' })).toBeVisible();

  const base = process.env.E2E_API_URL ?? 'http://127.0.0.1:4000';
  const auth = await request.post(base + '/api/auth/login', { data: {
    email: process.env.ADMIN_EMAIL ?? 'admin@krikbuzz.live',
    password: process.env.ADMIN_PASSWORD ?? 'Admin@Krikbuzz2026!',
  } });
  expect(auth.ok()).toBeTruthy();
  const headers = { Authorization: 'Bearer ' + (await auth.json()).token };
  const simulate = () => request.post(base + '/api/matches/demo/simulate', { headers, data: { event: '4', count: 3 } });
  expect((await simulate()).ok()).toBeTruthy();
  expect(await page.evaluate(() => window.voiceDevice.state().reading)).toBe(sentences[0]);
  await page.evaluate(() => window.voiceDevice.endChunk());
  expect(await page.evaluate(() => window.voiceDevice.state().reading)).toBe(sentences[1]);
  await page.evaluate(() => window.voiceDevice.endChunk());
  expect((await simulate()).ok()).toBeTruthy();
  await expect.poll(() => page.evaluate(() => window.voiceDevice.state().spoken.length)).toBeGreaterThan(2);
  await page.getByRole('button', { name: 'Read aloud' }).click();
  await page.getByRole('button', { name: 'Stop reading' }).click();
  expect(await page.evaluate(() => window.voiceDevice.state().reading)).toBeUndefined();
  await page.reload();
  await expect(automatic).toHaveAttribute('aria-pressed', 'true');
});
