import type { Ball, InningsSummary, Match, User } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { env } from '../config/env.js';
import { logInfo, logWarn } from '../lib/logger.js';
import { sendWicketPushAlerts } from '../lib/push.js';
import { telemetry } from '../lib/telemetry.js';
import {
  buildMatchScoreboard,
  buildInningsCard,
  calcRunRate,
  deriveLiveStateForNextBall,
  formatOvers,
  generateDelivery,
  type ForcedDeliveryEvent,
} from '../domain/cricket.js';
import {
  bucketForRuns,
  findSettleableOvers,
  findUnplayedOvers,
  rankLeaderboard,
  scorePrediction,
} from '../domain/predictions.js';
import { DEMO_MATCH_ID, TEAM_AUSTRALIA, TEAM_INDIA } from '../domain/teams.js';
import type {
  BallEvent,
  InningsSummaryDTO,
  LeaderboardEntry,
  MatchScoreboard,
  PredictionBucket,
  PublicUser,
} from '../domain/types.js';
import { hashPassword, verifyPassword } from '../lib/auth.js';
import { nudgeCommentaryWorker } from '../ai/commentary.js';
import { enrichInningsSummary, prepareInningsSummary } from '../ai/inningsSummary.js';
import { broadcastMatchEvent } from '../realtime/wsHub.js';

export function serializeUser(user: User): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    createdAt: user.createdAt.toISOString(),
  };
}

export function serializeBall(row: Ball): BallEvent {
  return {
    id: row.id,
    matchId: row.matchId,
    seq: row.seq,
    cycle: row.cycle,
    innings: row.innings,
    over: row.over,
    ballInOver: row.ballInOver,
    legalBalls: row.legalBalls,
    battingTeam: row.battingTeam,
    bowlingTeam: row.bowlingTeam,
    striker: row.striker,
    nonStriker: row.nonStriker,
    bowler: row.bowler,
    runsOffBat: row.runsOffBat,
    extras: row.extras,
    extraType: (row.extraType as BallEvent['extraType']) ?? null,
    totalRuns: row.totalRuns,
    isLegal: row.isLegal,
    isBoundary: row.isBoundary,
    isSix: row.isSix,
    isWicket: row.isWicket,
    wicketKind: (row.wicketKind as BallEvent['wicketKind']) ?? null,
    dismissed: row.dismissed,
    inningsRuns: row.inningsRuns,
    inningsWickets: row.inningsWickets,
    oversDisplay: row.oversDisplay,
    runRate: row.runRate,
    label: row.label,
    commentary: row.commentary,
    commentarySrc: (row.commentarySrc as BallEvent['commentarySrc']) ?? 'pending',
    commitMs: row.commitMs,
    createdAt: row.createdAt.toISOString(),
  };
}

export function serializeSummary(row: InningsSummary): InningsSummaryDTO {
  const arr = Array.isArray(row.highlights)
    ? row.highlights.filter((item): item is string => typeof item === 'string')
    : [];
  return {
    innings: row.innings,
    battingTeam: row.battingTeam,
    score: row.score,
    overs: row.overs,
    headline: row.headline,
    highlights: arr,
    source: row.source === 'gemini' ? 'gemini' : 'fallback',
    createdAt: row.createdAt.toISOString(),
  };
}

export async function ensureDemoMatchExists(oversLimit = env.MAX_OVERS_PER_INNINGS): Promise<Match> {
  return prisma.match.upsert({
    where: { id: DEMO_MATCH_ID },
    update: {},
    create: {
      id: DEMO_MATCH_ID,
      title: `${TEAM_INDIA.name} vs ${TEAM_AUSTRALIA.name} — Live T${oversLimit} Pulse`,
      shortTitle: `${TEAM_INDIA.short} vs ${TEAM_AUSTRALIA.short}`,
      venue: 'Wankhede Stadium, Mumbai',
      format: `T${oversLimit} Demo`,
      teamA: TEAM_INDIA.name,
      teamAShort: TEAM_INDIA.short,
      teamB: TEAM_AUSTRALIA.name,
      teamBShort: TEAM_AUSTRALIA.short,
      oversLimit,
      status: 'live',
      cycle: 1,
      cycleStartSeq: 0,
      currentInnings: 1,
      battingTeam: TEAM_INDIA.name,
      bowlingTeam: TEAM_AUSTRALIA.name,
      lastSeq: 0,
    },
  });
}

/**
 * Idempotent bootstrap seeding on server startup so fresh DB deploys (Render, Docker api-1)
 * always have the `demo` match and default admin/fan accounts ready immediately.
 */
export async function ensureBootstrapData(): Promise<void> {
  await ensureDemoMatchExists(env.MAX_OVERS_PER_INNINGS);

  const adminExists = await prisma.user.findUnique({ where: { email: env.ADMIN_EMAIL.toLowerCase() } });
  if (adminExists && env.NODE_ENV === 'production') {
    if (adminExists.role !== 'admin') throw new Error('Configured admin email belongs to a fan.');
    if (!await verifyPassword(env.ADMIN_PASSWORD, adminExists.passwordHash)) {
      await prisma.user.update({
        where: { id: adminExists.id },
        data: { passwordHash: await hashPassword(env.ADMIN_PASSWORD) },
      });
    }
  }
  if (!adminExists) {
    await prisma.user.create({
      data: {
        email: env.ADMIN_EMAIL.toLowerCase(),
        name: env.ADMIN_NAME,
        passwordHash: await hashPassword(env.ADMIN_PASSWORD),
        role: 'admin',
      },
    });
  }

  const fanExists = await prisma.user.findUnique({ where: { email: env.DEMO_FAN_EMAIL.toLowerCase() } });
  if (fanExists && env.NODE_ENV === 'production' && fanExists.role === 'fan') {
    if (!await verifyPassword(env.DEMO_FAN_PASSWORD, fanExists.passwordHash)) {
      await prisma.user.update({
        where: { id: fanExists.id },
        data: { passwordHash: await hashPassword(env.DEMO_FAN_PASSWORD) },
      });
    }
  }
  if (!fanExists) {
    await prisma.user.create({
      data: {
        email: env.DEMO_FAN_EMAIL.toLowerCase(),
        name: env.DEMO_FAN_NAME,
        passwordHash: await hashPassword(env.DEMO_FAN_PASSWORD),
        role: 'fan',
      },
    });
  }
}

export async function getMatchLastSeq(matchId: string): Promise<number> {
  const m = await prisma.match.findUnique({ where: { id: matchId }, select: { lastSeq: true } });
  return m?.lastSeq ?? 0;
}

export async function getMatchOldestBall(matchId: string): Promise<{ seq: number; cycle: number } | null> {
  return prisma.ball.findFirst({
    where: { matchId },
    orderBy: { seq: 'asc' },
    select: { seq: true, cycle: true },
  });
}

/**
 * Deletes old completed-cycle deliveries beyond the rolling retention window in
 * small batches so free-tier Postgres stays far below 512 MB indefinitely while
 * preserving monotonic `seq` and contiguous replay for recent reconnects.
 */
export async function pruneOldBalls(matchId: string, maxRetained = env.BALL_RETENTION_MAX): Promise<number> {
  if (maxRetained <= 0) return 0;
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { lastSeq: true, cycle: true },
  });
  if (!match || match.lastSeq <= maxRetained) return 0;

  const cutoffSeq = match.lastSeq - maxRetained;
  const stale = await prisma.ball.findMany({
    where: {
      matchId,
      seq: { lte: cutoffSeq },
      cycle: { lt: match.cycle - 1 },
    },
    orderBy: { seq: 'asc' },
    select: { id: true },
    take: 500,
  });
  if (stale.length === 0) return 0;

  const res = await prisma.ball.deleteMany({
    where: { id: { in: stale.map((r) => r.id) } },
  });

  if (res.count > 0) {
    const oldest = await getMatchOldestBall(matchId);
    if (oldest) {
      await prisma.inningsSummary.deleteMany({
        where: { matchId, cycle: { lt: oldest.cycle } },
      });
    }
  }
  return res.count;
}

export async function getBallsSince(matchId: string, sinceSeq: number, limit?: number, through?: number): Promise<BallEvent[]> {
  const rows = await prisma.ball.findMany({
    where: {
      matchId,
      seq: { gt: Math.max(0, sinceSeq), lte: through },
    },
    orderBy: { seq: 'asc' },
    take: limit,
  });
  return rows.map(serializeBall);
}

export async function getCycleBalls(matchId: string, cycle: number): Promise<BallEvent[]> {
  const rows = await prisma.ball.findMany({
    where: { matchId, cycle },
    orderBy: { seq: 'asc' },
  });
  return rows.map(serializeBall);
}

export async function getMatchScoreboard(matchId: string): Promise<{
  match: Match;
  cycleBalls: BallEvent[];
  scoreboard: MatchScoreboard;
} | null> {
  const match = await prisma.match.findUnique({ where: { id: matchId } });
  if (!match) return null;

  const [ballRows, summaryRows] = await Promise.all([
    prisma.ball.findMany({
      where: { matchId, cycle: match.cycle, seq: { lte: match.lastSeq } },
      orderBy: { seq: 'asc' },
    }),
    prisma.inningsSummary.findMany({
      where: { matchId, cycle: match.cycle },
      orderBy: { innings: 'asc' },
    }),
  ]);

  const cycleBalls = ballRows.map(serializeBall);
  const summaries = summaryRows.map(serializeSummary);
  const scoreboard = buildMatchScoreboard(match, cycleBalls, summaries);
  return { match, cycleBalls, scoreboard };
}

export async function getMatchLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
  const match = await prisma.match.findUnique({ where: { id: matchId }, select: { cycle: true } });
  if (!match) return [];

  const preds = await prisma.prediction.findMany({
    where: { matchId, cycle: match.cycle, status: { not: 'voided' } },
    include: { user: { select: { name: true } } },
  });

  return rankLeaderboard(
    preds.map((p) => ({
      userId: p.userId,
      name: p.user.name,
      points: p.points,
      status: p.status,
    }))
  );
}

async function broadcastSettledLeaderboard(
  matchId: string,
  innings: number,
  over: number,
  actualRuns: number
): Promise<void> {
  const leaderboard = await getMatchLeaderboard(matchId);
  await broadcastMatchEvent(matchId, {
    type: 'leaderboard',
    matchId,
    leaderboard,
    settledOver: {
      innings,
      over,
      actual: actualRuns,
      bucket: bucketForRuns(actualRuns),
    },
  });
}

async function settleOverPredictions(
  matchId: string,
  cycle: number,
  innings: number,
  over: number,
  actualRuns: number
): Promise<number> {
  const pending = await prisma.prediction.findMany({
    where: { matchId, cycle, innings, over, settledAt: null },
  });
  if (pending.length === 0) return 0;

  const now = new Date();
  let settledCount = 0;
  await prisma.$transaction(async (tx) => {
    for (const p of pending) {
      const updated = await tx.prediction.updateMany({
        where: { id: p.id, settledAt: null },
        data: {
          status: 'settled',
          outcomeNote: null,
          actual: actualRuns,
          points: scorePrediction(p.bucket as PredictionBucket, actualRuns),
          settledAt: now,
        },
      });
      settledCount += updated.count;
    }
  });

  if (settledCount > 0) {
    await broadcastSettledLeaderboard(matchId, innings, over, actualRuns);
  }
  return settledCount;
}

/**
 * Startup crash-recovery sweep: settles any pending prediction whose over is
 * already finished (e.g. if a previous process crashed between ball commit and
 * leaderboard broadcast, or before an upgrade introduced transactional settlement).
 */
export async function recoverPendingPredictionSettlements(): Promise<number> {
  const matches = await prisma.match.findMany({
    select: { id: true, cycle: true, currentInnings: true, status: true },
  });

  let totalSettled = 0;
  for (const m of matches) {
    const unsettled = await prisma.prediction.findMany({
      where: { matchId: m.id, settledAt: null },
      select: { cycle: true, innings: true, over: true },
    });
    if (unsettled.length === 0) continue;

    const targetCycles = Array.from(new Set(unsettled.map((p) => p.cycle)));
    const balls = await prisma.ball.findMany({
      where: { matchId: m.id, cycle: { in: targetCycles } },
      select: { cycle: true, innings: true, over: true, totalRuns: true, isLegal: true },
    });

    const settleable = findSettleableOvers({
      currentCycle: m.cycle,
      currentInnings: m.currentInnings,
      status: m.status,
      balls,
      unsettled,
    });

    for (const s of settleable) {
      const count = await settleOverPredictions(m.id, s.cycle, s.innings, s.over, s.actualRuns);
      totalSettled += count;
    }

    const unplayed = findUnplayedOvers({
      currentCycle: m.cycle,
      currentInnings: m.currentInnings,
      status: m.status,
      balls,
      unsettled,
    });

    for (const u of unplayed) {
      const res = await prisma.prediction.updateMany({
        where: { matchId: m.id, cycle: u.cycle, innings: u.innings, over: u.over, settledAt: null },
        data: {
          status: 'voided',
          outcomeNote: u.reason,
          actual: null,
          points: null,
          settledAt: new Date(),
        },
      });
      if (res.count > 0) {
        totalSettled += res.count;
        if (u.cycle === m.cycle) {
          const leaderboard = await getMatchLeaderboard(m.id);
          await broadcastMatchEvent(m.id, { type: 'leaderboard', matchId: m.id, leaderboard });
        }
      }
    }
  }

  if (totalSettled > 0) {
    logInfo('predictions', `Recovered ${totalSettled} unsettled/unplayed prediction(s) on startup`);
  }
  return totalSettled;
}

async function publishInningsSummary(matchId: string, cycle: number, prepared: ReturnType<typeof prepareInningsSummary>) {
  const { fallback } = prepared;
  const summary = await enrichInningsSummary(prepared);
  if (summary.source === 'gemini') {
    await prisma.inningsSummary.update({
      where: { matchId_cycle_innings: { matchId, cycle, innings: fallback.innings } },
      data: { headline: summary.headline, highlights: summary.highlights, source: summary.source },
    });
  }
  await broadcastMatchEvent(matchId, { type: 'innings_summary', cycle, matchId, summary });
}

// The first delivery after a break advances the innings/cycle in the same commit.
export async function advanceMatchOneStep(
  matchId: string,
  forcedEvent?: ForcedDeliveryEvent,
  script?: { expectedSeq: number; rng: () => number }
): Promise<{
  action: 'ball';
  ball: BallEvent;
  scoreboard: MatchScoreboard;
}> {
  const full = await getMatchScoreboard(matchId);
  if (!full) {
    throw Object.assign(new Error(`Match '${matchId}' not found.`), { statusCode: 404 });
  }

  const { match, cycleBalls } = full;
  if (script && match.lastSeq !== script.expectedSeq) {
    throw Object.assign(new Error('Scripted delivery already advanced.'), { statusCode: 409 });
  }

  const reset = match.status === 'completed';
  const activeMatch: Match = reset ? {
    ...match, status: 'live', cycle: match.cycle + 1, cycleStartSeq: match.lastSeq,
    currentInnings: 1, battingTeam: match.teamA, bowlingTeam: match.teamB,
    target: null, resultText: null,
  } : match.status === 'innings_break' ? {
    ...match, status: 'live', currentInnings: 2, battingTeam: match.teamB, bowlingTeam: match.teamA,
  } : match;
  const activeCycleBalls = reset ? [] : cycleBalls;
  const inningsBalls = activeCycleBalls.filter((b) => b.innings === activeMatch.currentInnings);
  const liveState = deriveLiveStateForNextBall(
    inningsBalls,
    activeMatch.battingTeam,
    activeMatch.bowlingTeam,
    activeMatch.currentInnings
  );

  const delivery = generateDelivery(liveState, activeMatch.oversLimit, forcedEvent, script?.rng);

  const newLegalBalls = liveState.legalBalls + (delivery.isLegal ? 1 : 0);
  const newRuns = liveState.runs + delivery.totalRuns;
  const newWickets = liveState.wickets + (delivery.isWicket ? 1 : 0);
  const overNumber = Math.floor(liveState.legalBalls / 6) + 1;
  const ballInOver = delivery.isLegal ? ((newLegalBalls - 1) % 6) + 1 : liveState.legalBalls % 6;
  const oversDisplay = formatOvers(newLegalBalls);
  const runRate = calcRunRate(newRuns, newLegalBalls);

  const maxLegalBalls = activeMatch.oversLimit * 6;
  const inningsOver = newLegalBalls >= maxLegalBalls || newWickets >= 10;
  const chaseWon = activeMatch.currentInnings === 2 && activeMatch.target !== null && newRuns >= activeMatch.target;

  let nextStatus = activeMatch.status;
  let nextTarget = activeMatch.target;
  let resultText = activeMatch.resultText;
  let completedInnings: number | null = null;

  if (activeMatch.currentInnings === 1 && inningsOver) {
    nextStatus = 'innings_break';
    nextTarget = newRuns + 1;
    completedInnings = 1;
  } else if (activeMatch.currentInnings === 2 && (chaseWon || inningsOver)) {
    nextStatus = 'completed';
    completedInnings = 2;
    if (chaseWon) {
      const wktsLeft = Math.max(1, 10 - newWickets);
      resultText = `${activeMatch.teamB} won by ${wktsLeft} wicket${wktsLeft === 1 ? '' : 's'}`;
    } else if (activeMatch.target !== null && newRuns === activeMatch.target - 1) {
      resultText = 'Match tied!';
    } else {
      const margin = Math.max(1, (activeMatch.target ?? newRuns + 1) - 1 - newRuns);
      resultText = `${activeMatch.teamA} won by ${margin} run${margin === 1 ? '' : 's'}`;
    }
  }

  // Atomic Postgres transaction: increment Match.lastSeq + insert Ball + insert CommentaryJob outbox row
  // Measure the FULL transaction duration AFTER commit (match update + ball insert + outbox + settlement + COMMIT).
  const txStart = performance.now();
  const { ballRow, settledCount, voidedCount, overRunsForSettlement, preparedSummary } = await prisma.$transaction(async (tx) => {
    const updatedMatch = await tx.match.update({
      // Reject a stale simulator/admin write instead of scoring the same ball twice.
      where: { id: matchId, lastSeq: match.lastSeq },
      data: {
        cycle: activeMatch.cycle,
        cycleStartSeq: activeMatch.cycleStartSeq,
        currentInnings: activeMatch.currentInnings,
        battingTeam: activeMatch.battingTeam,
        bowlingTeam: activeMatch.bowlingTeam,
        lastSeq: { increment: 1 },
        status: nextStatus,
        target: nextTarget,
        resultText,
      },
      select: { lastSeq: true },
    });

    const seq = updatedMatch.lastSeq;

    const createdBall = await tx.ball.create({
      data: {
        matchId,
        seq,
        cycle: activeMatch.cycle,
        innings: activeMatch.currentInnings,
        over: overNumber,
        ballInOver,
        legalBalls: newLegalBalls,
        battingTeam: activeMatch.battingTeam,
        bowlingTeam: activeMatch.bowlingTeam,
        striker: liveState.striker,
        nonStriker: liveState.nonStriker,
        bowler: liveState.bowler,
        runsOffBat: delivery.runsOffBat,
        extras: delivery.extras,
        extraType: delivery.extraType,
        totalRuns: delivery.totalRuns,
        isLegal: delivery.isLegal,
        isBoundary: delivery.isBoundary,
        isSix: delivery.isSix,
        isWicket: delivery.isWicket,
        wicketKind: delivery.wicketKind,
        dismissed: delivery.dismissed,
        inningsRuns: newRuns,
        inningsWickets: newWickets,
        oversDisplay,
        runRate,
        label: delivery.label,
        commentary: null,
        commentarySrc: 'pending',
        commitMs: null,
      },
    });

    // Durable outbox row committed in the SAME transaction as the ball!
    await tx.commentaryJob.create({
      data: {
        matchId,
        seq,
        status: 'pending',
      },
    });

    // Crash-safe atomic prediction settlement INSIDE the same DB transaction as the
    // final legal ball / innings-ending delivery (so a SIGKILL after commit never loses points!).
    let settledCount = 0;
    let voidedCount = 0;
    let overRunsForSettlement: number | null = null;
    if (completedInnings !== null || (delivery.isLegal && newLegalBalls % 6 === 0)) {
      overRunsForSettlement =
        inningsBalls
          .filter((b) => b.over === overNumber)
          .reduce((sum, b) => sum + b.totalRuns, 0) + delivery.totalRuns;

      const pendingPreds = await tx.prediction.findMany({
        where: {
          matchId,
          cycle: activeMatch.cycle,
          innings: activeMatch.currentInnings,
          over: overNumber,
          settledAt: null,
        },
      });
      const now = new Date();
      for (const p of pendingPreds) {
        const res = await tx.prediction.updateMany({
          where: { id: p.id, settledAt: null },
          data: {
            status: 'settled',
            outcomeNote: null,
            actual: overRunsForSettlement,
            points: scorePrediction(p.bucket as PredictionBucket, overRunsForSettlement),
            settledAt: now,
          },
        });
        settledCount += res.count;
      }

      // If the innings ended early (all out or chase completed), explicitly void any
      // pending picks for future overs that will never receive a delivery.
      if (completedInnings !== null) {
        const voidRes = await tx.prediction.updateMany({
          where: {
            matchId,
            cycle: activeMatch.cycle,
            innings: activeMatch.currentInnings,
            over: { gt: overNumber },
            settledAt: null,
          },
          data: {
            status: 'voided',
            outcomeNote: `Over not played — innings ended in over ${overNumber}.`,
            actual: null,
            points: null,
            settledAt: now,
          },
        });
        voidedCount = voidRes.count;
      }
    }

    let preparedSummary = null;
    if (completedInnings !== null) {
      const card = buildInningsCard(completedInnings, activeMatch.battingTeam, activeMatch.bowlingTeam,
        [...inningsBalls, serializeBall(createdBall)], null, null, null);
      preparedSummary = prepareInningsSummary(card);
      const { fallback } = preparedSummary;
      await tx.inningsSummary.create({ data: {
        matchId, cycle: activeMatch.cycle, innings: completedInnings, battingTeam: fallback.battingTeam,
        score: fallback.score, overs: fallback.overs, headline: fallback.headline,
        highlights: fallback.highlights, source: fallback.source,
      } });
    }
    return { ballRow: createdBall, settledCount, voidedCount, overRunsForSettlement, preparedSummary };
  }).catch(error => {
    if (error.code === 'P2025') {
      throw Object.assign(new Error('Match advanced concurrently. Retry this delivery.'), { statusCode: 409 });
    }
    throw error;
  });

  const commitMs = Math.max(1, Math.round(performance.now() - txStart));
  telemetry.commitLatency.record(commitMs);
  telemetry.ballsPublished += 1;
  // Persist measured commit duration asynchronously so REST/replays match live frames
  // without adding latency to the WebSocket broadcast path.
  void prisma.ball
    .update({ where: { id: ballRow.id }, data: { commitMs } })
    .catch(() => {});

  const ballEvent: BallEvent = {
    ...serializeBall(ballRow),
    commitMs,
    emittedAt: new Date().toISOString(),
  };

  const scoreboard = buildMatchScoreboard(
    { ...activeMatch, status: nextStatus, target: nextTarget, resultText, lastSeq: ballEvent.seq },
    [...activeCycleBalls, ballEvent],
    preparedSummary ? [...full.scoreboard.summaries, preparedSummary.fallback] : reset ? [] : full.scoreboard.summaries
  );
  if (reset) {
    await broadcastMatchEvent(matchId, {
      type: 'match_reset', matchId, seq: match.lastSeq, cycle: activeMatch.cycle, resultText: match.resultText,
    });
  }
  // One snapshot per delivery, shared by every fan. No per-client scoreboard query.
  await broadcastMatchEvent(matchId, { type: 'ball', seq: ballEvent.seq, ball: ballEvent, scoreboard });

  // Trigger non-blocking async workers after ball broadcast
  nudgeCommentaryWorker();

  // Leaderboard broadcast after atomic in-transaction settlement/voiding (non-blocking)
  if ((settledCount > 0 || voidedCount > 0) && overRunsForSettlement !== null) {
    void broadcastSettledLeaderboard(matchId, activeMatch.currentInnings, overNumber, overRunsForSettlement)
      .catch(error => logWarn('predictions', 'Leaderboard broadcast failed', { matchId, overNumber, error: String(error) }));
  }

  // Wicket -> fire Web Push notifications asynchronously (Bonus feature!)
  if (delivery.isWicket) {
    void sendWicketPushAlerts({
      matchId,
      title: `WICKET! ${activeMatch.battingTeam} ${newRuns}/${newWickets}`,
      body: `${delivery.dismissed ?? liveState.striker} out (${delivery.wicketKind}) off ${liveState.bowler} at ${oversDisplay} ov`,
      url: '/',
    });
  }

  // Innings completion -> generate G2 3-highlight summary asynchronously
  if (preparedSummary) {
    void publishInningsSummary(matchId, activeMatch.cycle, preparedSummary)
      .catch(error => logWarn('summary', 'Stored verified summary; enrichment failed', { matchId, error: String(error) }));
  }

  return { action: 'ball', ball: ballEvent, scoreboard };
}
