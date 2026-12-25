import type { LeaderboardEntry, MatchStatus, PredictionBucket } from './types.js';

export const PREDICTION_BUCKETS: PredictionBucket[] = ['0-5', '6-10', '11+'];

const BUCKET_INDEX: Record<PredictionBucket, number> = {
  '0-5': 0,
  '6-10': 1,
  '11+': 2,
};

export function bucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

/**
 * Exact rubric scoring rule (M4):
 * - Exact bucket match: 10 points
 * - Adjacent bucket match: 3 points
 * - Otherwise: 0 points
 */
export function scorePrediction(predicted: PredictionBucket, actualRuns: number): number {
  const actualBucket = bucketForRuns(actualRuns);
  const diff = Math.abs(BUCKET_INDEX[predicted] - BUCKET_INDEX[actualBucket]);
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

export function isValidPredictionBucket(value: string): value is PredictionBucket {
  return value === '0-5' || value === '6-10' || value === '11+';
}

export function isOverLocked(params: {
  innings: number;
  over: number;
  currentInnings: number;
  startedOver: number;
  status: MatchStatus;
  oversLimit: number;
}): { locked: boolean; reason?: string } {
  const { innings, over, currentInnings, startedOver, status, oversLimit } = params;

  if (status === 'completed') {
    return { locked: true, reason: 'Match is completed. Wait for the next cycle.' };
  }
  if (over < 1 || over > oversLimit) {
    return { locked: true, reason: `Over must be between 1 and ${oversLimit}.` };
  }
  if (innings < currentInnings) {
    return { locked: true, reason: `Innings ${innings} has already ended.` };
  }
  if (innings === currentInnings && over <= startedOver) {
    return { locked: true, reason: `Over ${over} has already started and is locked.` };
  }
  if (innings === currentInnings && status === 'innings_break') {
    return { locked: true, reason: 'Innings break — predict for innings 2.' };
  }
  return { locked: false };
}

export function getNextPredictableOver(
  currentInnings: number,
  startedOver: number,
  oversLimit: number,
  status: MatchStatus
): number | null {
  if (status === 'completed') return null;
  if (status === 'innings_break') return currentInnings === 1 ? 1 : null;
  const candidate = startedOver + 1;
  return candidate <= oversLimit ? candidate : null;
}

export interface PredictionLeaderboardRow {
  userId: string;
  name: string;
  points: number | null;
  status?: 'pending' | 'settled' | 'voided' | string;
}

export function rankLeaderboard(rows: PredictionLeaderboardRow[]): LeaderboardEntry[] {
  const byUser = new Map<
    string,
    { userId: string; name: string; points: number; exactHits: number; adjacentHits: number; settledCount: number; pendingCount: number }
  >();

  for (const r of rows) {
    if (r.status === 'voided') continue;
    let agg = byUser.get(r.userId);
    if (!agg) {
      agg = { userId: r.userId, name: r.name, points: 0, exactHits: 0, adjacentHits: 0, settledCount: 0, pendingCount: 0 };
      byUser.set(r.userId, agg);
    }
    if (r.points === null) {
      agg.pendingCount += 1;
    } else {
      agg.points += r.points;
      agg.settledCount += 1;
      if (r.points === 10) agg.exactHits += 1;
      else if (r.points === 3) agg.adjacentHits += 1;
    }
  }

  return Array.from(byUser.values())
    .sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.exactHits !== a.exactHits) return b.exactHits - a.exactHits;
      if (b.adjacentHits !== a.adjacentHits) return b.adjacentHits - a.adjacentHits;
      return a.name.localeCompare(b.name);
    })
    .map((entry, idx) => ({
      rank: idx + 1,
      ...entry,
    }));
}

export interface SettleableBallLike {
  cycle: number;
  innings: number;
  over: number;
  totalRuns: number;
  isLegal: boolean;
}

export interface UnsettledPredictionKey {
  cycle: number;
  innings: number;
  over: number;
}

export interface SettleableOver {
  cycle: number;
  innings: number;
  over: number;
  actualRuns: number;
}

/**
 * Finds every (cycle, innings, over) with pending predictions whose over is
 * already finished — either 6+ legal balls bowled, a later over/innings/cycle
 * has begun, or the match is in innings_break/completed for that innings.
 */
export function findSettleableOvers(params: {
  currentCycle: number;
  currentInnings: number;
  status: MatchStatus;
  balls: SettleableBallLike[];
  unsettled: UnsettledPredictionKey[];
}): SettleableOver[] {
  const { currentCycle, currentInnings, status, balls, unsettled } = params;

  const overStats = new Map<string, { runs: number; legalBalls: number }>();
  const maxOverByCycleInnings = new Map<string, number>();
  const maxInningsByCycle = new Map<number, number>();

  for (const b of balls) {
    const key = `${b.cycle}:${b.innings}:${b.over}`;
    const agg = overStats.get(key) ?? { runs: 0, legalBalls: 0 };
    agg.runs += b.totalRuns;
    if (b.isLegal) agg.legalBalls += 1;
    overStats.set(key, agg);

    const ciKey = `${b.cycle}:${b.innings}`;
    maxOverByCycleInnings.set(ciKey, Math.max(maxOverByCycleInnings.get(ciKey) ?? 0, b.over));
    maxInningsByCycle.set(b.cycle, Math.max(maxInningsByCycle.get(b.cycle) ?? 0, b.innings));
  }

  const seen = new Set<string>();
  const results: SettleableOver[] = [];

  for (const p of unsettled) {
    const key = `${p.cycle}:${p.innings}:${p.over}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const stats = overStats.get(key);
    if (!stats) continue;

    const maxOverInInnings = maxOverByCycleInnings.get(`${p.cycle}:${p.innings}`) ?? 0;
    const maxInningsInCycle = maxInningsByCycle.get(p.cycle) ?? 0;

    const finishedSixBalls = stats.legalBalls >= 6;
    const supersededByLaterPlay =
      p.cycle < currentCycle ||
      maxInningsInCycle > p.innings ||
      maxOverInInnings > p.over;
    const inningsEndedInCurrentCycle =
      p.cycle === currentCycle &&
      ((status === 'innings_break' && p.innings === 1) ||
        (status === 'completed' && p.innings <= currentInnings));

    if (finishedSixBalls || supersededByLaterPlay || inningsEndedInCurrentCycle) {
      results.push({
        cycle: p.cycle,
        innings: p.innings,
        over: p.over,
        actualRuns: stats.runs,
      });
    }
  }

  return results;
}

export interface UnplayedOver {
  cycle: number;
  innings: number;
  over: number;
  reason: string;
}

/**
 * Finds pending predictions for future overs that never received a single
 * delivery because the innings or match cycle ended early.
 */
export function findUnplayedOvers(params: {
  currentCycle: number;
  currentInnings: number;
  status: MatchStatus;
  balls: SettleableBallLike[];
  unsettled: UnsettledPredictionKey[];
}): UnplayedOver[] {
  const { currentCycle, currentInnings, status, balls, unsettled } = params;

  const playedKeys = new Set<string>();
  const maxOverByCycleInnings = new Map<string, number>();
  const maxInningsByCycle = new Map<number, number>();

  for (const b of balls) {
    playedKeys.add(`${b.cycle}:${b.innings}:${b.over}`);
    const ciKey = `${b.cycle}:${b.innings}`;
    maxOverByCycleInnings.set(ciKey, Math.max(maxOverByCycleInnings.get(ciKey) ?? 0, b.over));
    maxInningsByCycle.set(b.cycle, Math.max(maxInningsByCycle.get(b.cycle) ?? 0, b.innings));
  }

  const seen = new Set<string>();
  const results: UnplayedOver[] = [];

  for (const p of unsettled) {
    const key = `${p.cycle}:${p.innings}:${p.over}`;
    if (seen.has(key) || playedKeys.has(key)) continue;
    seen.add(key);

    const maxInningsInCycle = maxInningsByCycle.get(p.cycle) ?? 0;
    const endedByNewCycle = p.cycle < currentCycle;
    const endedByNewInnings = maxInningsInCycle > p.innings;
    const endedInCurrentCycle =
      p.cycle === currentCycle &&
      ((status === 'innings_break' && p.innings === 1) ||
        (status === 'completed' && p.innings <= currentInnings));

    if (endedByNewCycle || endedByNewInnings || endedInCurrentCycle) {
      const lastOver = maxOverByCycleInnings.get(`${p.cycle}:${p.innings}`);
      const reason = lastOver
        ? `Over not played — innings ended in over ${lastOver}.`
        : 'Over not played — innings ended before this over began.';
      results.push({ cycle: p.cycle, innings: p.innings, over: p.over, reason });
    }
  }

  return results;
}
