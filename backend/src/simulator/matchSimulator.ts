import { env } from '../config/env.js';
import { DEMO_MATCH_ID } from '../domain/teams.js';
import { logInfo, logWarn } from '../lib/logger.js';
import { advanceMatchOneStep } from '../services/matchService.js';

let timer: NodeJS.Timeout | null = null;
let tickInFlight = false;


/**
 * Always-live match simulator driving match id `"demo"` at <= 2.5s cadence
 * (strictly faster than the required 1 ball every 3 seconds).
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
    if (tickInFlight) return;
    tickInFlight = true;
    try {
      await advanceMatchOneStep(DEMO_MATCH_ID);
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
}
