import { env } from '../config/env.js';
import { DEMO_MATCH_ID } from '../domain/teams.js';
import { logInfo, logWarn } from '../lib/logger.js';
import { advanceMatchOneStep } from '../services/matchService.js';

let timer: NodeJS.Timeout | null = null;
let tickInFlight = false;
let pauseUntil = 0;

// Extra pause after the 6th legal ball so the end-of-over card and spoken score recap
// finish completely BEFORE the next over's first delivery is thrown (~5s total gap).
const OVER_BREAK_EXTRA_MS = 3500;

/**
 * Always-live match simulator driving match id `"demo"` at the configured interval (2.5s by default).
 * Only ONE backend instance should run this (`ENABLE_SIMULATOR=true`).
 */
export function startDemoSimulator(): void {
  if (!env.ENABLE_SIMULATOR) {
    logInfo('simulator', 'ENABLE_SIMULATOR=false — running as follower node (G1 Redis pub/sub receiver).');
    return;
  }
  if (timer) return;

  const intervalMs = env.SIMULATOR_INTERVAL_MS;
  logInfo('simulator', `Starting always-live demo simulator (${intervalMs}ms cadence, id="${DEMO_MATCH_ID}")`);

  timer = setInterval(async () => {
    if (tickInFlight || Date.now() < pauseUntil) return;
    tickInFlight = true;
    try {
      const result = await advanceMatchOneStep(DEMO_MATCH_ID);
      if (
        result.ball?.isLegal &&
        result.ball.legalBalls > 0 &&
        result.ball.legalBalls % 6 === 0 &&
        result.scoreboard?.status === 'live'
      ) {
        pauseUntil = Date.now() + OVER_BREAK_EXTRA_MS;
      }
    } catch (err) {
      logWarn('simulator', 'Tick failed (will retry on next interval)', {
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      tickInFlight = false;
    }
  }, intervalMs);

  timer.unref?.();
}

export function stopDemoSimulator(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  pauseUntil = 0;
}
