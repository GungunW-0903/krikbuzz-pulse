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
}

export function rankLeaderboard(rows: PredictionLeaderboardRow[]): LeaderboardEntry[] {
  const byUser = new Map<
    string,
    { userId: string; name: string; points: number; exactHits: number; adjacentHits: number; settledCount: number; pendingCount: number }
  >();

  for (const r of rows) {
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
