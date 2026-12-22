import { DEMO_MATCH_ID } from '@krikbuzz/shared';
import { env } from '../config/env.js';
import { recordNextDelivery } from '../services/matchService.js';

let timer: NodeJS.Timeout | null = null;
let inFlight = false;
let pauseTicks = 0;

/**
 * Always-live `demo` simulator driving >= 1 ball every 3 seconds (default 2.5s),
 * looping forever across cycles while `seq` remains strictly monotonic.
 */
export function startDemoSimulator(): void {
  if (!env.ENABLE_SIMULATOR) {
    console.log('[simulator] ENABLE_SIMULATOR=false — running as follower replica.');
    return;
  }
  if (timer) return;

  console.log(`[simulator] Starting demo loop every ${env.SIMULATOR_INTERVAL_MS}ms (id="${DEMO_MATCH_ID}")`);
  timer = setInterval(async () => {
    if (inFlight) return;
    if (pauseTicks > 0) {
      pauseTicks -= 1;
      return;
    }
    inFlight = true;
    try {
      const res = await recordNextDelivery(DEMO_MATCH_ID);
      if (res.scoreboard.status === 'innings_break') {
        pauseTicks = 3; // ~9s breather to read/hear G2 3-highlight innings summary
      } else if (res.scoreboard.status === 'completed') {
        pauseTicks = 4; // ~12s result display before next cycle starts (monotonic seq preserved!)
      } else if (res.ball && res.ball.isLegal && res.ball.legalBallsAfter % 6 === 0) {
        pauseTicks = 1; // Calm ~3s end-of-over breather so viewers can read/hear over run summary
      }
    } catch (err) {
      console.warn('[simulator] tick failed:', (err as Error).message);
    } finally {
      inFlight = false;
    }
  }, env.SIMULATOR_INTERVAL_MS);
  timer.unref?.();
}

export function stopDemoSimulator(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
