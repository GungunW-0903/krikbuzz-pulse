import { env } from '../config/env.js';
import { DEMO_MATCH_ID } from '../domain/teams.js';
import { prisma } from '../lib/prisma.js';
import { logWarn } from '../lib/logger.js';
import { hasActiveClusterWsClients } from '../lib/redis.js';
import { telemetry } from '../lib/telemetry.js';
import { pruneOldBalls } from '../services/matchService.js';
import { broadcastMatchEvent } from '../realtime/wsHub.js';
import { isSimulatorActive } from '../simulator/matchSimulator.js';
import type { BallEvent } from '../domain/types.js';
import { callGemini } from './gemini.js';

/**
 * Deterministic one-line fallback using ONLY this single delivery's facts.
 * Guarantees M6a never fails and never hallucinates match history.
 */
export function buildFallbackCommentary(ball: Pick<
  BallEvent,
  'striker' | 'bowler' | 'runsOffBat' | 'extras' | 'extraType' | 'totalRuns' | 'isWicket' | 'wicketKind' | 'dismissed' | 'isSix' | 'isBoundary' | 'oversDisplay'
>): string {
  const sLast = ball.striker.split(' ').slice(-1)[0];
  const bLast = ball.bowler.split(' ').slice(-1)[0];

  // Strictly report only fields recorded by the simulator — never invent fielding
  // method ("direct hit"), shot zone ("gap"/"deep"), or ball line ("down leg").
  if (ball.isWicket) {
    const outName = (ball.dismissed ?? ball.striker).split(' ').slice(-1)[0];
    if (ball.wicketKind === 'bowled') return `OUT! ${outName} is bowled by ${bLast} at ${ball.oversDisplay}.`;
    if (ball.wicketKind === 'lbw') return `OUT! ${outName} is lbw off ${bLast} at ${ball.oversDisplay}.`;
    if (ball.wicketKind === 'run out') return `OUT! ${outName} is run out off ${bLast}'s delivery at ${ball.oversDisplay}.`;
    return `OUT! ${outName} is ${ball.wicketKind ?? 'dismissed'} off ${bLast} at ${ball.oversDisplay}.`;
  }
  if (ball.extraType === 'wide') {
    return `Wide called off ${bLast} (+${ball.totalRuns} extra${ball.totalRuns === 1 ? '' : 's'}) at ${ball.oversDisplay}.`;
  }
  if (ball.extraType === 'noball') {
    return ball.runsOffBat > 0
      ? `No-ball by ${bLast}: ${sLast} scores ${ball.runsOffBat} (+${ball.extras} extra${ball.extras === 1 ? '' : 's'}, ${ball.totalRuns} total).`
      : `No-ball by ${bLast} (+${ball.totalRuns} extra${ball.totalRuns === 1 ? '' : 's'}) at ${ball.oversDisplay}.`;
  }
  if (ball.isSix) return `SIX! ${sLast} scores 6 off ${bLast} at ${ball.oversDisplay}.`;
  if (ball.isBoundary) return `FOUR! ${sLast} scores 4 off ${bLast} at ${ball.oversDisplay}.`;
  if (ball.runsOffBat === 0) return `Dot ball: ${bLast} to ${sLast} at ${ball.oversDisplay}.`;
  return `${sLast} scores ${ball.runsOffBat} run${ball.runsOffBat === 1 ? '' : 's'} off ${bLast} at ${ball.oversDisplay}.`;
}

let workerTimer: NodeJS.Timeout | null = null;
let workerRunning = false;
let outboxDirty = true; // Drains any pending jobs left over from before restart, then idles.
let nextCleanupAt = 0;

async function pruneCompletedJobs() {
  const oneDayAgo = new Date(Date.now() - 86400000);
  const expired = await prisma.commentaryJob.findMany({
    where: { status: { in: ['done', 'fallback'] }, updatedAt: { lt: oneDayAgo } },
    select: { id: true }, take: 500,
  });
  if (expired.length) await prisma.commentaryJob.deleteMany({
    where: { id: { in: expired.map(job => job.id) }, status: { in: ['done', 'fallback'] } },
  });
  // Also reclaim abandoned scripted-chase rooms so they don't eat free-tier DB storage.
  await prisma.match.deleteMany({
    where: { id: { startsWith: 'chase-' }, createdAt: { lt: oneDayAgo } },
  });
  // Only the simulator leader prunes rolling demo balls so sibling nodes don't race.
  if (env.ENABLE_SIMULATOR) {
    await pruneOldBalls(DEMO_MATCH_ID, env.BALL_RETENTION_MAX);
  }
}

async function generateBallCommentary(ball: {
  matchId: string;
  seq: number;
  innings: number;
  oversDisplay: string;
  striker: string;
  bowler: string;
  runsOffBat: number;
  extras: number;
  extraType: string | null;
  totalRuns: number;
  isWicket: boolean;
  wicketKind: string | null;
  dismissed: string | null;
  label: string;
}): Promise<{ text: string; source: 'gemini' | 'fallback' }> {
  const factPayload = {
    striker: ball.striker,
    bowler: ball.bowler,
    overs: ball.oversDisplay,
    runsOffBat: ball.runsOffBat,
    extras: ball.extras,
    extraType: ball.extraType,
    totalRuns: ball.totalRuns,
    isWicket: ball.isWicket,
    wicketKind: ball.wicketKind,
    dismissed: ball.dismissed,
    label: ball.label,
  };

  // Free-tier quota shield: only call Gemini when at least one fan/judge is actively connected
  // on this node OR on a sibling instance via Redis presence (G1).
  const hasViewers = telemetry.activeWsClients > 0 || (await hasActiveClusterWsClients());
  const draft =
    hasViewers
      ? await callGemini({
          systemInstruction:
            'You are an electric T20 cricket commentator. Write EXACTLY ONE punchy sentence (max 16 words) describing ONLY the ball data JSON provided. Do NOT mention match totals, past overs, career stats, stadium weather, or any number not present in the JSON.',
          prompt: `Ball fact JSON: ${JSON.stringify(factPayload)}`,
          temperature: 0.4,
          maxOutputTokens: 45,
        })
      : null;

  if (draft) {
    const clean = draft.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim();
    const numbers = clean.match(/\d+(?:\.\d+)?/g) ?? [];
    const allowed = [ball.runsOffBat, ball.extras, ball.totalRuns, ball.oversDisplay].map(String);
    const contradictsOutcome =
      (!ball.isWicket && /\b(out|wicket|dismissed|lbw|caught)\b/i.test(clean)) ||
      (ball.runsOffBat !== 6 && /\b(six|maximum)\b/i.test(clean)) ||
      (ball.runsOffBat !== 4 && /\b(four|boundary)\b/i.test(clean));
    if (!contradictsOutcome && numbers.every(n => allowed.includes(n)) &&
        clean.length >= 10 && clean.length <= 160 && clean.split(/\s+/).length <= 16) {
      telemetry.ai.commentaryGemini += 1;
      return { text: clean, source: 'gemini' };
    }
  }

  telemetry.ai.commentaryFallback += 1;
  return {
    text: buildFallbackCommentary({
      striker: ball.striker,
      bowler: ball.bowler,
      runsOffBat: ball.runsOffBat,
      extras: ball.extras,
      extraType: ball.extraType as BallEvent['extraType'],
      totalRuns: ball.totalRuns,
      isWicket: ball.isWicket,
      wicketKind: ball.wicketKind as BallEvent['wicketKind'],
      dismissed: ball.dismissed,
      isSix: ball.runsOffBat === 6,
      isBoundary: ball.runsOffBat === 4,
      oversDisplay: ball.oversDisplay,
    }),
    source: 'fallback',
  };
}

/**
 * Drains durable `CommentaryJob` outbox rows created atomically inside
 * the ball-insert transaction. Survives crashes & never blocks the live feed!
 */
export async function processCommentaryOutboxBatch(limit = 5): Promise<number> {
  if (workerRunning) return 0;
  workerRunning = true;

  try {
    const jobs = await prisma.commentaryJob.findMany({
      where: {
        OR: [
          { status: 'pending', nextRunAt: { lte: new Date() } },
          { status: 'processing', updatedAt: { lt: new Date(Date.now() - 60_000) } },
        ],
      },
      orderBy: { createdAt: 'asc' },
      take: limit,
    });

    if (jobs.length === 0) {
      outboxDirty = false;
      return 0;
    }

    let processed = 0;
    for (const job of jobs) {
      // Optimistically claim job so multi-instance workers never double-generate
      const claimed = await prisma.commentaryJob.updateMany({
        where: { id: job.id, status: job.status, updatedAt: job.updatedAt },
        data: { status: 'processing', attempts: { increment: 1 } },
      });
      if (claimed.count === 0) continue;

      try {
        const ball = await prisma.ball.findUnique({
          where: { matchId_seq: { matchId: job.matchId, seq: job.seq } },
        });
        if (!ball) {
          await prisma.commentaryJob.update({
            where: { id: job.id },
            data: { status: 'done', lastError: 'ball_missing' },
          });
          continue;
        }

        const { text, source } = await generateBallCommentary(ball);

        await prisma.$transaction([
          prisma.ball.update({
            where: { id: ball.id },
            data: { commentary: text, commentarySrc: source },
          }),
          prisma.commentaryJob.update({
            where: { id: job.id },
            data: { status: source === 'gemini' ? 'done' : 'fallback', lastError: null },
          }),
        ]);

        await broadcastMatchEvent(job.matchId, {
          type: 'commentary',
          seq: job.seq,
          commentary: text,
          source,
        });
        processed += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const attempts = job.attempts + 1;
        await prisma.commentaryJob.update({
          where: { id: job.id },
          data: {
            status: 'pending',
            lastError: msg.slice(0, 200),
            nextRunAt: new Date(Date.now() + 2000 * Math.min(30, attempts)),
          },
        });
        logWarn('commentary-outbox', 'Job processing failed', { jobId: job.id, msg });
      }
    }

    return processed;
  } finally {
    workerRunning = false;
  }
}

function runBatch(limit: number): void {
  void processCommentaryOutboxBatch(limit).catch(error => {
    logWarn('commentary-outbox', 'Worker will retry', { error: String(error) });
  });
}

export function startCommentaryWorker(intervalMs = 600): void {
  if (workerTimer) return;
  workerTimer = setInterval(() => {
    const active = outboxDirty || isSimulatorActive();
    // Skip DB polling completely when idle so free-tier Postgres can auto-suspend at 0 CU.
    if (!active) return;
    if (Date.now() >= nextCleanupAt) {
      nextCleanupAt = Date.now() + 30 * 60_000;
      void pruneCompletedJobs().catch(error => logWarn('commentary-outbox', 'Cleanup will retry', { error: String(error) }));
    }
    runBatch(5);
  }, intervalMs);
  workerTimer.unref?.();
}

export function stopCommentaryWorker(): void {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
}

export function nudgeCommentaryWorker(): void {
  outboxDirty = true;
  setImmediate(() => {
    runBatch(3);
  });
}
