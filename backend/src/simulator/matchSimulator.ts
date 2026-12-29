import { env } from '../config/env.js';
import { DEMO_MATCH_ID } from '../domain/teams.js';
import { logInfo, logWarn } from '../lib/logger.js';
import { subscribeMatchChannel } from '../lib/redis.js';
import { telemetry } from '../lib/telemetry.js';
import { advanceMatchOneStep } from '../services/matchService.js';

let timer: NodeJS.Timeout | null = null;
let wakeUnsub: (() => void) | null = null;
let tickInFlight = false;
let pauseUntil = 0;

// Keep the simulator warm for 60s after the last viewer disconnects or API hit, then
// pause DB/Redis/Gemini work so free-tier Postgres scales to zero when nobody is watching.
const IDLE_GRACE_MS = 60_000;
let activeUntil = Date.now() + IDLE_GRACE_MS;
let wasIdle = false;

// Extra pauses so over-end recaps (~5s gap) and innings breaks (~7.5s gap) finish cleanly
// in voice before the next delivery is thrown.
const OVER_BREAK_EXTRA_MS = 3500;
const INNINGS_BREAK_EXTRA_MS = 6000;

export function wakeSimulator(reason = 'activity'): void {
  const idleNow = telemetry.activeWsClients === 0 && Date.now() >= activeUntil;
  activeUntil = Date.now() + IDLE_GRACE_MS;
  if (idleNow || wasIdle) {
    wasIdle = false;
    if (env.ENABLE_SIMULATOR) {
      logInfo('simulator', `Resuming demo simulator (${reason})`);
    }
  }
}

export function isSimulatorActive(): boolean {
  if (telemetry.activeWsClients > 0) {
    activeUntil = Date.now() + IDLE_GRACE_MS;
    return true;
  }
  return Date.now() < activeUntil;
}

/**
 * Always-live match simulator driving match id `"demo"` at the configured interval (2.5s by default).
 * Automatically idles when zero viewers are connected (after a 60s grace window) and resumes
 * immediately on any WebSocket connection (including across Redis sibling nodes) or match API call.
 * Only ONE backend instance should run this (`ENABLE_SIMULATOR=true`).
 */
export function startDemoSimulator(): void {
  if (!env.ENABLE_SIMULATOR) {
    logInfo('simulator', 'ENABLE_SIMULATOR=false — running as follower node (G1 Redis pub/sub receiver).');
    return;
  }
  if (timer) return;

  activeUntil = Date.now() + IDLE_GRACE_MS;
  wasIdle = false;
  wakeUnsub = subscribeMatchChannel('__wake__', () => wakeSimulator('redis_wake'));

  const intervalMs = env.SIMULATOR_INTERVAL_MS;
  logInfo('simulator', `Starting smart-idle demo simulator (${intervalMs}ms cadence, id="${DEMO_MATCH_ID}", grace=${IDLE_GRACE_MS}ms)`);

  timer = setInterval(async () => {
    if (!isSimulatorActive()) {
      if (!wasIdle) {
        wasIdle = true;
        logInfo('simulator', 'No active viewers — idling simulator so DB can scale to zero.');
      }
      return;
    }
    if (tickInFlight || Date.now() < pauseUntil) return;
    tickInFlight = true;
    try {
      const result = await advanceMatchOneStep(DEMO_MATCH_ID);
      if (result.scoreboard?.status === 'innings_break') {
        pauseUntil = Date.now() + INNINGS_BREAK_EXTRA_MS;
      } else if (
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
  if (wakeUnsub) {
    wakeUnsub();
    wakeUnsub = null;
  }
  pauseUntil = 0;
  wasIdle = false;
}
