import { describe, expect, it } from 'vitest';
import {
  bucketForRuns,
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
});
