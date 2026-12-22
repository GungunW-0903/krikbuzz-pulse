import { formatClassicCommentary, type BallEvent } from '@krikbuzz/shared';
import { pool } from '../db/pool.js';
import { broadcastEvent, getActiveWsClientCount } from '../realtime/wsHub.js';
import { aiTelemetry, canCallBackgroundLlm, generateWithFallback } from './llm.js';

const MAX_CONCURRENCY = 2;
let activeJobs = 0;
const queue: Array<{ matchId: string; ball: BallEvent; isAdminTriggered: boolean }> = [];
const lineCache = new Map<string, string>();

function cacheKey(ball: BallEvent): string {
  return `${ball.label}:${ball.striker}:${ball.bowler}:${ball.wicketType ?? ''}:${ball.extraType ?? ''}`;
}

/**
 * Enqueues non-blocking async 1-line English commentary generation (M6a).
 * Critical broadcast path NEVER waits for this queue!
 *
 * Quota Shield:
 *  - Admin `/simulate` calls -> ALWAYS invoke live LLM (if configured).
 *  - Background looping `demo` -> invoke live LLM ONLY when >= 1 WS client is connected
 *    AND within the 6 RPM token bucket; otherwise serve crisp deterministic template/cache!
 */
export function enqueueBallCommentary(
  matchId: string,
  ball: BallEvent,
  isAdminTriggered: boolean
): void {
  if (queue.length > 40) queue.shift();
  queue.push({ matchId, ball, isAdminTriggered });
  drainQueue();
}

function drainQueue(): void {
  while (activeJobs < MAX_CONCURRENCY && queue.length > 0) {
    const job = queue.shift()!;
    activeJobs += 1;
    void runJob(job).finally(() => {
      activeJobs -= 1;
      drainQueue();
    });
  }
}

async function runJob(job: { matchId: string; ball: BallEvent; isAdminTriggered: boolean }): Promise<void> {
  const { matchId, ball, isAdminTriggered } = job;
  const key = cacheKey(ball);
  let text: string;
  let source: 'llm' | 'fallback' | 'cache' = 'fallback';

  const shouldTryLlm = isAdminTriggered || canCallBackgroundLlm(getActiveWsClientCount(matchId));

  if (shouldTryLlm) {
    const facts = {
      striker: ball.striker,
      bowler: ball.bowler,
      label: ball.label,
      runsOffBat: ball.runsOffBat,
      extras: ball.extras,
      extraType: ball.extraType,
      isWicket: ball.isWicket,
      wicketType: ball.wicketType,
      dismissedPlayer: ball.dismissedPlayer,
      isFreeHit: ball.isFreeHit,
    };
    const res = await generateWithFallback({
      system:
        'Write EXACTLY ONE energetic cricket radio commentary line (max 16 words) using ONLY the delivery JSON provided. Do NOT mention match totals, past overs, career stats, weather, or any number not in the JSON.',
      prompt: JSON.stringify(facts),
      temperature: 0.3,
      maxTokens: 45,
      timeoutMs: 2500,
    });
    if (res && res.text.length >= 8 && res.text.length <= 160) {
      text = res.text.replace(/^["']|["']$/g, '').replace(/\s+/g, ' ').trim();
      source = 'llm';
      lineCache.set(key, text);
      if (lineCache.size > 150) {
        const first = lineCache.keys().next().value;
        if (first) lineCache.delete(first);
      }
    } else {
      aiTelemetry.fallbackCalls += 1;
      text = formatClassicCommentary(ball);
      source = 'fallback';
    }
  } else if (lineCache.has(key)) {
    text = lineCache.get(key)!;
    source = 'cache';
  } else {
    aiTelemetry.fallbackCalls += 1;
    text = formatClassicCommentary(ball);
    source = 'fallback';
  }

  await pool
    .query(
      'UPDATE balls SET commentary = $3, commentary_source = $4 WHERE match_id = $1 AND seq = $2',
      [matchId, ball.seq, text, source]
    )
    .catch(() => {});

  await broadcastEvent(matchId, {
    type: 'commentary',
    seq: ball.seq,
    text,
    source,
  });
}
