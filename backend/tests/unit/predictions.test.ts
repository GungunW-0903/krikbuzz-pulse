import { describe, expect, it } from 'vitest';
import {
  bucketForRuns,
  findSettleableOvers,
  isOverLocked,
  rankLeaderboard,
  scorePrediction,
} from '../../src/domain/predictions.js';

describe('predictions domain rules (M4)', () => {
  it('maps runs to exact buckets', () => {
    expect(bucketForRuns(0)).toBe('0-5');
    expect(bucketForRuns(5)).toBe('0-5');
    expect(bucketForRuns(6)).toBe('6-10');
    expect(bucketForRuns(10)).toBe('6-10');
    expect(bucketForRuns(11)).toBe('11+');
    expect(bucketForRuns(24)).toBe('11+');
  });

  it('scores 10 exact, 3 adjacent, 0 far', () => {
    expect(scorePrediction('0-5', 4)).toBe(10);
    expect(scorePrediction('0-5', 7)).toBe(3);
    expect(scorePrediction('0-5', 14)).toBe(0);

    expect(scorePrediction('6-10', 8)).toBe(10);
    expect(scorePrediction('6-10', 3)).toBe(3);
    expect(scorePrediction('6-10', 16)).toBe(3);

    expect(scorePrediction('11+', 15)).toBe(10);
    expect(scorePrediction('11+', 6)).toBe(3);
    expect(scorePrediction('11+', 2)).toBe(0);
  });

  it('locks overs accurately once started or completed', () => {
    expect(
      isOverLocked({ innings: 1, over: 1, currentInnings: 1, startedOver: 1, status: 'live', oversLimit: 5 }).locked
    ).toBe(true);
    expect(
      isOverLocked({ innings: 1, over: 2, currentInnings: 1, startedOver: 1, status: 'live', oversLimit: 5 }).locked
    ).toBe(false);
    expect(
      isOverLocked({ innings: 1, over: 4, currentInnings: 2, startedOver: 1, status: 'live', oversLimit: 5 }).locked
    ).toBe(true);
    expect(
      isOverLocked({ innings: 2, over: 1, currentInnings: 1, startedOver: 5, status: 'innings_break', oversLimit: 5 }).locked
    ).toBe(false);
    expect(
      isOverLocked({ innings: 2, over: 3, currentInnings: 2, startedOver: 1, status: 'completed', oversLimit: 5 }).locked
    ).toBe(true);
  });

  it('ranks leaderboard deterministically by points then exactHits', () => {
    const ranked = rankLeaderboard([
      { userId: 'u1', name: 'Asha', points: 10 },
      { userId: 'u1', name: 'Asha', points: 3 },
      { userId: 'u2', name: 'Vikram', points: 10 },
      { userId: 'u2', name: 'Vikram', points: 3 },
      { userId: 'u3', name: 'Riya', points: 3 },
      { userId: 'u3', name: 'Riya', points: 10 },
      { userId: 'u4', name: 'Kabir', points: 10 },
      { userId: 'u4', name: 'Kabir', points: 10 },
    ]);
    expect(ranked[0].name).toBe('Kabir');
    expect(ranked[0].rank).toBe(1);
    expect(ranked[0].points).toBe(20);
    expect(ranked[1].points).toBe(13);
  });

  it('identifies settleable completed overs and excludes in-progress overs on recovery', () => {
    const balls = [
      // Cycle 2, Inn 1, Over 1: 6 legal balls + 1 wide = 10 total runs (complete!)
      { cycle: 2, innings: 1, over: 1, totalRuns: 1, isLegal: true },
      { cycle: 2, innings: 1, over: 1, totalRuns: 1, isLegal: false },
      { cycle: 2, innings: 1, over: 1, totalRuns: 4, isLegal: true },
      { cycle: 2, innings: 1, over: 1, totalRuns: 0, isLegal: true },
      { cycle: 2, innings: 1, over: 1, totalRuns: 2, isLegal: true },
      { cycle: 2, innings: 1, over: 1, totalRuns: 1, isLegal: true },
      { cycle: 2, innings: 1, over: 1, totalRuns: 1, isLegal: true },
      // Cycle 2, Inn 1, Over 2: only 5 legal balls (in progress!)
      { cycle: 2, innings: 1, over: 2, totalRuns: 2, isLegal: true },
      { cycle: 2, innings: 1, over: 2, totalRuns: 0, isLegal: true },
      { cycle: 2, innings: 1, over: 2, totalRuns: 1, isLegal: true },
      { cycle: 2, innings: 1, over: 2, totalRuns: 4, isLegal: true },
      { cycle: 2, innings: 1, over: 2, totalRuns: 0, isLegal: true },
      // Cycle 1, Inn 2, Over 4: shortened past cycle (superseded -> settleable!)
      { cycle: 1, innings: 2, over: 4, totalRuns: 6, isLegal: true },
      { cycle: 1, innings: 2, over: 4, totalRuns: 1, isLegal: true },
    ];

    const result = findSettleableOvers({
      currentCycle: 2,
      currentInnings: 1,
      status: 'live',
      balls,
      unsettled: [
        { cycle: 2, innings: 1, over: 1 },
        { cycle: 2, innings: 1, over: 2 },
        { cycle: 1, innings: 2, over: 4 },
      ],
    });

    expect(result).toEqual([
      { cycle: 2, innings: 1, over: 1, actualRuns: 10 },
      { cycle: 1, innings: 2, over: 4, actualRuns: 7 },
    ]);

    // When match ends early via innings_break, the 5-ball over becomes settleable
    const earlyEnd = findSettleableOvers({
      currentCycle: 2,
      currentInnings: 1,
      status: 'innings_break',
      balls,
      unsettled: [{ cycle: 2, innings: 1, over: 2 }],
    });
    expect(earlyEnd).toEqual([{ cycle: 2, innings: 1, over: 2, actualRuns: 7 }]);
  });
});
