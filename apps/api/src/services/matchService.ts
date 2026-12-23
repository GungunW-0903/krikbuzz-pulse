import crypto from 'node:crypto';
import type pg from 'pg';
import {
  applyBallToState,
  bucketForRuns,
  createDemoMatchMeta,
  createInitialMatchState,
  generateNextDelivery,
  replayBalls,
  scorePrediction,
  toScoreboardSnapshot,
  type BallEvent,
  type DeliveryOverride,
  type LeaderboardEntry,
  type MatchMeta,
  type MatchState,
  type PredictionBucket,
  type ScoreboardSnapshot,
} from '@krikbuzz/shared';
import { env } from '../config/env.js';
import { pool, withTransaction } from '../db/pool.js';
import { broadcastEvent } from '../realtime/wsHub.js';
import { enqueueBallCommentary } from '../ai/commentary.js';
import { generateAndSaveInningsSummary } from '../ai/inningsSummary.js';
import { sendWicketPush } from '../lib/push.js';

interface MatchRow {
  id: string;
  title: string;
  venue: string;
  team_a: string;
  team_a_short: string;
  team_b: string;
  team_b_short: string;
  overs_limit: number;
  current_cycle: number;
  last_seq: number;
  status: 'live' | 'innings_break' | 'completed';
}

interface BallRow {
  match_id: string;
  seq: number;
  cycle: number;
  innings: 1 | 2;
  over_num: number;
  ball_in_over: number;
  legal_balls_after: number;
  batting_team: string;
  bowling_team: string;
  striker: string;
  non_striker: string;
  bowler: string;
  runs_off_bat: number;
  extras: number;
  extra_type: 'wide' | 'noball' | null;
  total_runs: number;
  is_legal: boolean;
  is_wicket: boolean;
  wicket_type: 'bowled' | 'caught' | 'lbw' | 'run_out' | 'stumped' | null;
  dismissed_player: string | null;
  is_free_hit: boolean;
  label: string;
  commentary: string | null;
  commentary_source: 'llm' | 'fallback' | 'cache' | 'pending';
  created_at: Date;
}

function rowToBall(r: BallRow): BallEvent {
  return {
    matchId: r.match_id,
    seq: r.seq,
    cycle: r.cycle,
    innings: r.innings,
    overNum: r.over_num,
    ballInOver: r.ball_in_over,
    legalBallsAfter: r.legal_balls_after,
    battingTeam: r.batting_team,
    bowlingTeam: r.bowling_team,
    striker: r.striker,
    nonStriker: r.non_striker,
    bowler: r.bowler,
    runsOffBat: r.runs_off_bat,
    extras: r.extras,
    extraType: r.extra_type,
    totalRuns: r.total_runs,
    isLegal: r.is_legal,
    isWicket: r.is_wicket,
    wicketType: r.wicket_type,
    dismissedPlayer: r.dismissed_player,
    isFreeHit: r.is_free_hit,
    label: r.label,
    commentary: r.commentary,
    commentarySource: r.commentary_source,
    createdAt: r.created_at.toISOString(),
  };
}

function buildMetaFromRow(row: MatchRow): MatchMeta {
  const base = createDemoMatchMeta(row.overs_limit);
  return {
    ...base,
    id: row.id,
    title: row.title,
    venue: row.venue,
    oversLimit: row.overs_limit,
  };
}

async function loadMatchState(matchId: string, client?: pg.PoolClient): Promise<{
  row: MatchRow;
  state: MatchState;
  cycleBalls: BallEvent[];
} | null> {
  const q = client ?? pool;
  const mRes = await q.query<MatchRow>('SELECT * FROM matches WHERE id = $1', [matchId]);
  if (mRes.rowCount === 0) return null;
  const row = mRes.rows[0];
  const meta = buildMetaFromRow(row);

  const bRes = await q.query<BallRow>(
    'SELECT * FROM balls WHERE match_id = $1 AND cycle = $2 ORDER BY seq ASC',
    [matchId, row.current_cycle]
  );
  const cycleBalls = bRes.rows.map(rowToBall);
  const state = cycleBalls.length > 0
    ? { ...replayBalls(meta, cycleBalls, row.current_cycle), lastSeq: row.last_seq, status: row.status }
    : createInitialMatchState(meta, row.current_cycle, row.last_seq);

  return { row, state, cycleBalls };
}

export async function getMatchLastSeq(matchId: string): Promise<number> {
  const res = await pool.query<{ last_seq: number }>('SELECT last_seq FROM matches WHERE id = $1', [matchId]);
  return res.rows[0]?.last_seq ?? 0;
}

export async function getBallsSince(matchId: string, sinceSeq: number, limit = 2500): Promise<BallEvent[]> {
  const res = await pool.query<BallRow>(
    'SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC LIMIT $3',
    [matchId, Math.max(0, sinceSeq), limit]
  );
  return res.rows.map(rowToBall);
}

export async function listMatchesWithScoreboards(): Promise<ScoreboardSnapshot[]> {
  const res = await pool.query<{ id: string }>('SELECT id FROM matches ORDER BY created_at ASC');
  const list: ScoreboardSnapshot[] = [];
  for (const r of res.rows) {
    const sb = await getMatchScoreboard(r.id);
    if (sb) list.push(sb);
  }
  return list;
}

export async function getMatchScoreboard(matchId: string): Promise<ScoreboardSnapshot | null> {
  const loaded = await loadMatchState(matchId);
  if (!loaded) return null;
  return toScoreboardSnapshot(loaded.state);
}

export async function getMatchCurrentStartedOver(matchId: string): Promise<{
  innings: 1 | 2;
  startedOver: number;
  status: MatchState['status'];
  oversLimit: number;
  cycle: number;
} | null> {
  const loaded = await loadMatchState(matchId);
  if (!loaded) return null;
  const innOvers = loaded.state.overs.filter((o) => o.innings === loaded.state.innings);
  const startedOver = innOvers.length === 0 ? 0 : Math.max(...innOvers.map((o) => o.overNum));
  return {
    innings: loaded.state.innings,
    startedOver,
    status: loaded.state.status,
    oversLimit: loaded.state.meta.oversLimit,
    cycle: loaded.state.cycle,
  };
}

export async function getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
  const res = await pool.query<{
    user_id: string;
    name: string;
    points: string;
    exact_hits: string;
    adjacent_hits: string;
    settled_count: string;
  }>(
    `SELECT
       p.user_id,
       u.name,
       COALESCE(SUM(p.points), 0)::text AS points,
       COUNT(*) FILTER (WHERE p.points = 10)::text AS exact_hits,
       COUNT(*) FILTER (WHERE p.points = 3)::text AS adjacent_hits,
       COUNT(*) FILTER (WHERE p.settled_at IS NOT NULL)::text AS settled_count
     FROM predictions p
     JOIN users u ON u.id = p.user_id
     WHERE p.match_id = $1
     GROUP BY p.user_id, u.name
     ORDER BY COALESCE(SUM(p.points), 0) DESC, COUNT(*) FILTER (WHERE p.points = 10) DESC, u.name ASC`,
    [matchId]
  );

  return res.rows.map((r, idx) => {
    const settled = Number(r.settled_count);
    const exact = Number(r.exact_hits);
    const adjacent = Number(r.adjacent_hits);
    const accuracyPct = settled > 0 ? Number((((exact + adjacent) / settled) * 100).toFixed(1)) : 0;
    return {
      rank: idx + 1,
      userId: r.user_id,
      name: r.name,
      points: Number(r.points),
      exactHits: exact,
      adjacentHits: adjacent,
      settledCount: settled,
      accuracyPct,
    };
  });
}

/**
 * Atomic delivery step:
 *   1. Locks `matches` row (`FOR UPDATE`) so concurrent `/simulate` + simulator never collide on `seq`.
 *   2. Advances match state using pure shared reducer `@krikbuzz/shared`.
 *   3. Inserts ball with monotonic `seq` + updates `matches.last_seq`.
 *   4. If the 6th legal ball finishes an over, settles pending `predictions` INSIDE THE SAME TRANSACTION!
 *   5. Prunes cycles older than `RETENTION_CYCLES` to stay <500MB on free-tier Postgres.
 *   6. Broadcasts pre-serialized `type: "ball"` frame immediately (<50ms, never awaits LLM!).
 */
export async function recordNextDelivery(
  matchId: string,
  override?: DeliveryOverride
): Promise<{
  ball: BallEvent | null;
  scoreboard: ScoreboardSnapshot;
  action: 'ball' | 'cycle_reset';
}> {
  const hasOverride =
    override &&
    (override.runs !== undefined ||
      override.isWicket !== undefined ||
      override.extraType !== undefined ||
      override.wicketType !== undefined);

  const txResult = await withTransaction(async (client) => {
    const lockRes = await client.query<MatchRow>(
      'SELECT * FROM matches WHERE id = $1 FOR UPDATE',
      [matchId]
    );
    if (lockRes.rowCount === 0) {
      throw Object.assign(new Error(`Match '${matchId}' not found.`), { statusCode: 404 });
    }
    const row = lockRes.rows[0];
    const loaded = await loadMatchState(matchId, client);
    let state = loaded!.state;
    let cycle = row.current_cycle;

    // Loop completed match cleanly into a new cycle — NEVER reset `last_seq`!
    if (state.status === 'completed' && !hasOverride) {
      cycle += 1;
      await client.query(
        `UPDATE matches SET current_cycle = $2, status = 'live', updated_at = NOW() WHERE id = $1`,
        [matchId, cycle]
      );
      // Clear previous cycle predictions so `UNIQUE(user_id, match_id, innings, over_num)` stays exact for Cycle N+1
      await client.query('DELETE FROM predictions WHERE match_id = $1 AND cycle < $2', [matchId, cycle]);
      // Rolling retention keeps free-tier Postgres compact without affecting active replay
      await client.query('DELETE FROM balls WHERE match_id = $1 AND cycle <= $2', [
        matchId,
        cycle - env.RETENTION_CYCLES,
      ]);

      const freshState = createInitialMatchState(buildMetaFromRow(row), cycle, row.last_seq);
      return {
        action: 'cycle_reset' as const,
        ball: null,
        scoreboard: toScoreboardSnapshot(freshState),
        settledOver: null,
        previousResultText: state.resultText,
      };
    }

    // If admin sends deterministic override on completed match, roll cycle forward automatically
    if (state.status === 'completed') {
      cycle += 1;
      await client.query('DELETE FROM predictions WHERE match_id = $1 AND cycle < $2', [matchId, cycle]);
      state = createInitialMatchState(buildMetaFromRow(row), cycle, row.last_seq);
    }

    // Flip innings 1 -> 2 when starting after innings break
    if (state.status === 'innings_break') {
      const dummyInningsFlip = state;
      const bat2 = dummyInningsFlip.meta.teamB;
      const bowl2 = dummyInningsFlip.meta.teamA;
      state = {
        ...state,
        status: 'live',
        innings: 2,
        battingTeam: bat2.name,
        bowlingTeam: bowl2.name,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        freeHitNext: false,
        striker: bat2.batters[0],
        nonStriker: bat2.batters[1],
        bowler: bowl2.bowlers[0],
        nextBatterIdx: 2,
        seenBatters: [bat2.batters[0], bat2.batters[1]],
        recentLabels: [],
        recentLegalRuns: [],
        extrasTotal: 0,
        foursTotal: 0,
        sixesTotal: 0,
      };
    }

    const spec = generateNextDelivery(state, override);
    const nextSeq = row.last_seq + 1;
    const overNum = Math.floor(state.legalBalls / 6) + 1;
    const legalBallsAfter = state.legalBalls + (spec.isLegal ? 1 : 0);
    const ballInOver = spec.isLegal ? ((legalBallsAfter - 1) % 6) + 1 : state.legalBalls % 6;

    const ball: BallEvent = {
      matchId,
      seq: nextSeq,
      cycle,
      innings: state.innings,
      overNum,
      ballInOver,
      legalBallsAfter,
      battingTeam: state.battingTeam,
      bowlingTeam: state.bowlingTeam,
      striker: state.striker,
      nonStriker: state.nonStriker,
      bowler: state.bowler,
      runsOffBat: spec.runsOffBat,
      extras: spec.extras,
      extraType: spec.extraType,
      totalRuns: spec.totalRuns,
      isLegal: spec.isLegal,
      isWicket: spec.isWicket,
      wicketType: spec.wicketType,
      dismissedPlayer: spec.dismissedPlayer,
      isFreeHit: state.freeHitNext,
      label: spec.label,
      commentary: null,
      commentarySource: 'pending',
      createdAt: new Date().toISOString(),
    };

    const nextState = applyBallToState(state, ball);
    const id = `ball_${crypto.randomUUID().slice(0, 14)}`;

    await client.query(
      `INSERT INTO balls (
         id, match_id, seq, cycle, innings, over_num, ball_in_over, legal_balls_after,
         batting_team, bowling_team, striker, non_striker, bowler,
         runs_off_bat, extras, extra_type, total_runs, is_legal, is_wicket,
         wicket_type, dismissed_player, is_free_hit, label, commentary, commentary_source
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,NULL,'pending'
       )`,
      [
        id,
        ball.matchId,
        ball.seq,
        ball.cycle,
        ball.innings,
        ball.overNum,
        ball.ballInOver,
        ball.legalBallsAfter,
        ball.battingTeam,
        ball.bowlingTeam,
        ball.striker,
        ball.nonStriker,
        ball.bowler,
        ball.runsOffBat,
        ball.extras,
        ball.extraType,
        ball.totalRuns,
        ball.isLegal,
        ball.isWicket,
        ball.wicketType,
        ball.dismissedPlayer,
        ball.isFreeHit,
        ball.label,
      ]
    );

    await client.query(
      `UPDATE matches SET last_seq = $2, current_cycle = $3, status = $4, updated_at = NOW() WHERE id = $1`,
      [matchId, nextSeq, cycle, nextState.status]
    );

    // Atomic over-end prediction settlement INSIDE THE SAME TRANSACTION!
    let settledOver: { innings: 1 | 2; overNum: number; actualRuns: number; bucket: PredictionBucket } | null = null;
    if (ball.isLegal && legalBallsAfter % 6 === 0) {
      const ovSummary = nextState.overs.find((o) => o.innings === ball.innings && o.overNum === ball.overNum);
      const actualRuns = ovSummary?.runs ?? ball.totalRuns;
      const pending = await client.query<{ id: string; bucket: PredictionBucket }>(
        `SELECT id, bucket FROM predictions
         WHERE match_id = $1 AND cycle = $2 AND innings = $3 AND over_num = $4 AND settled_at IS NULL`,
        [matchId, cycle, ball.innings, ball.overNum]
      );
      for (const p of pending.rows) {
        const pts = scorePrediction(p.bucket, actualRuns);
        await client.query(
          `UPDATE predictions SET actual_runs = $2, points = $3, settled_at = NOW() WHERE id = $1`,
          [p.id, actualRuns, pts]
        );
      }
      if (pending.rowCount && pending.rowCount > 0) {
        settledOver = {
          innings: ball.innings,
          overNum: ball.overNum,
          actualRuns,
          bucket: bucketForRuns(actualRuns),
        };
      }
    }

    return {
      action: 'ball' as const,
      ball,
      scoreboard: toScoreboardSnapshot(nextState),
      settledOver,
      previousResultText: null,
    };
  });

  if (txResult.action === 'cycle_reset') {
    await broadcastEvent(matchId, {
      type: 'cycle_reset',
      cycle: txResult.scoreboard.currentCycle,
      lastSeq: txResult.scoreboard.lastSeq,
      resultText: txResult.previousResultText,
    });
    return { action: 'cycle_reset', ball: null, scoreboard: txResult.scoreboard };
  }

  const ball = txResult.ball!;

  // 1. Broadcast raw `type: "ball"` frame IMMEDIATELY (<50ms — NEVER waits for LLM!)
  await broadcastEvent(matchId, {
    type: 'ball',
    seq: ball.seq,
    ball,
    scoreboard: txResult.scoreboard,
  });

  // 2. If over predictions settled atomically, push live leaderboard update
  if (txResult.settledOver) {
    const leaderboard = await getLeaderboard(matchId);
    await broadcastEvent(matchId, {
      type: 'leaderboard_update',
      matchId,
      leaderboard,
      settledOver: txResult.settledOver,
    });
  }

  // 3. Non-blocking async AI commentary queue + Quota Shield (M6a)
  enqueueBallCommentary(matchId, ball, Boolean(hasOverride));

  // 4. Async Web Push wicket alert (Bonus 2 — never blocks WS fan-out!)
  if (ball.isWicket) {
    void sendWicketPush({
      matchId,
      title: `WICKET! ${ball.battingTeam} ${txResult.scoreboard.runs}/${txResult.scoreboard.wickets}`,
      body: `${ball.dismissedPlayer ?? ball.striker} (${ball.wicketType ?? 'out'}) off ${ball.bowler} · ${txResult.scoreboard.overs} ov`,
      url: '/',
    }).catch(() => {});
  }

  // 5. Auto-generate G2 3-highlight AI innings summary when innings 1 or 2 finishes
  const finalSb = txResult.scoreboard;
  if (finalSb.status === 'innings_break') {
    void generateAndSaveInningsSummary(matchId, ball.cycle, 1, finalSb).catch(() => {});
  } else if (finalSb.status === 'completed') {
    void generateAndSaveInningsSummary(matchId, ball.cycle, 2, finalSb).catch(() => {});
  }

  return { action: 'ball', ball, scoreboard: txResult.scoreboard };
}
