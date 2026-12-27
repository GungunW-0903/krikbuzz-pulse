import { describe, expect, it } from 'vitest';
import {
  buildInningsCard,
  buildMatchScoreboard,
  calcRequiredRunRate,
  calcRunRate,
  deriveLiveStateForNextBall,
  formatOvers,
  generateDelivery,
} from '../../src/domain/cricket.js';
import type { BallEvent } from '../../src/domain/types.js';

function makeBall(overrides: Partial<BallEvent>): BallEvent {
  return {
    matchId: 'demo',
    seq: 1,
    cycle: 1,
    innings: 1,
    over: 1,
    ballInOver: 1,
    legalBalls: 1,
    battingTeam: 'India',
    bowlingTeam: 'Australia',
    striker: 'Rohit Sharma',
    nonStriker: 'Yashasvi Jaiswal',
    bowler: 'Pat Cummins',
    runsOffBat: 0,
    extras: 0,
    extraType: null,
    totalRuns: 0,
    isLegal: true,
    isBoundary: false,
    isSix: false,
    isWicket: false,
    wicketKind: null,
    dismissed: null,
    inningsRuns: 0,
    inningsWickets: 0,
    oversDisplay: '0.1',
    runRate: 0,
    label: '0',
    commentary: null,
    commentarySrc: 'pending',
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('cricket domain rules (M2)', () => {
  it('carries a free hit through illegal deliveries and clears it after one legal ball', () => {
    const noBall = makeBall({ isLegal: false, extraType: 'noball' });
    const wide = makeBall({ isLegal: false, extraType: 'wide' });
    const history = [noBall, wide, noBall, wide];
    const state = deriveLiveStateForNextBall(history, 'India', 'Australia', 1);
    expect(state.freeHitNext).toBe(true);
    expect(generateDelivery(state, 5, undefined, () => 0.1).isWicket).toBe(false);
    expect(generateDelivery(state, 5, 'W', () => 0.5).wicketKind).toBe('run out');
    const next = deriveLiveStateForNextBall([...history, makeBall({})], 'India', 'Australia', 1);
    expect(next.freeHitNext).toBe(false);
    expect(generateDelivery(next, 5, undefined, () => 0.1).wicketKind).toBe('caught');
    expect(deriveLiveStateForNextBall([], 'Australia', 'India', 2).freeHitNext).toBe(false);
  });
  it('keeps the final scoreboard and momentum chart neutral on a completed tie', () => {
    const balls = Array.from({ length: 6 }, (_, i) => makeBall({
      seq: i + 1, innings: 2, battingTeam: 'Australia', bowlingTeam: 'India',
      striker: 'Travis Head', nonStriker: 'Mitchell Marsh', bowler: 'Jasprit Bumrah',
      legalBalls: i + 1, ballInOver: i + 1, oversDisplay: formatOvers(i + 1),
      runsOffBat: 1, totalRuns: 1, inningsRuns: i + 1, label: '1',
    }));
    const board = buildMatchScoreboard({
      id: 'demo', title: 'India vs Australia', shortTitle: 'IND v AUS', venue: 'Mumbai',
      format: 'T1', oversLimit: 1, teamA: 'India', teamAShort: 'IND',
      teamB: 'Australia', teamBShort: 'AUS', battingTeam: 'Australia', bowlingTeam: 'India',
      currentInnings: 2, target: 7, status: 'completed', resultText: 'Match tied!',
      lastSeq: 6, cycle: 1, cycleStartSeq: 0,
    }, balls, []);
    expect(board.winProbTeamA).toBe(50);
    expect(board.momentum.at(-1)?.winProbTeamA).toBe(50);
  });

  it('shows the named openers and bowler before the first delivery', () => {
    const state = deriveLiveStateForNextBall([], 'India', 'Australia', 1);
    const card = buildInningsCard(1, 'India', 'Australia', [], state.striker, state.nonStriker, state.bowler);
    expect(card.batters).toMatchObject([
      { name: state.striker, runs: 0, balls: 0, onStrike: true },
      { name: state.nonStriker, runs: 0, balls: 0, onStrike: false },
    ]);
    expect(card.bowlers).toMatchObject([{ name: state.bowler, oversDisplay: '0.0', isCurrent: true }]);
  });
  it('formats legal balls accurately into cricket overs', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(15)).toBe('2.3');
    expect(formatOvers(30)).toBe('5.0');
  });

  it('computes current and required run rates accurately', () => {
    expect(calcRunRate(0, 0)).toBe(0);
    expect(calcRunRate(12, 6)).toBe(12);
    expect(calcRunRate(25, 15)).toBe(10);
    expect(calcRequiredRunRate(50, 20, 12, 5)).toBe(10);
    expect(calcRequiredRunRate(50, 50, 20, 5)).toBe(0);
    expect(calcRequiredRunRate(null, 20, 12, 5)).toBeNull();
  });

  it('excludes wides and noballs from legal ball count while adding runs', () => {
    const balls: BallEvent[] = [
      makeBall({ seq: 1, isLegal: false, extraType: 'wide', extras: 1, totalRuns: 1, legalBalls: 0, ballInOver: 0, inningsRuns: 1, label: 'WD' }),
      makeBall({ seq: 2, isLegal: false, extraType: 'noball', extras: 1, runsOffBat: 4, totalRuns: 5, legalBalls: 0, ballInOver: 0, inningsRuns: 6, label: 'NB+4' }),
      makeBall({ seq: 3, isLegal: true, runsOffBat: 1, totalRuns: 1, legalBalls: 1, ballInOver: 1, inningsRuns: 7, label: '1' }),
    ];
    const state = deriveLiveStateForNextBall(balls, 'India', 'Australia', 1);
    expect(state.runs).toBe(7);
    expect(state.legalBalls).toBe(1);
    expect(formatOvers(state.legalBalls)).toBe('0.1');
    // Odd run off bat rotates strike
    expect(state.striker).toBe('Yashasvi Jaiswal');
    expect(state.nonStriker).toBe('Rohit Sharma');
  });

  it('swaps strike and changes bowler at end of over', () => {
    const balls: BallEvent[] = Array.from({ length: 6 }, (_, i) =>
      makeBall({
        seq: i + 1,
        legalBalls: i + 1,
        ballInOver: i + 1,
        inningsRuns: 0,
        oversDisplay: formatOvers(i + 1),
      })
    );
    const state = deriveLiveStateForNextBall(balls, 'India', 'Australia', 1);
    expect(state.legalBalls).toBe(6);
    expect(state.striker).toBe('Yashasvi Jaiswal');
    expect(state.bowler).not.toBe('Pat Cummins');
  });

  it('computes turning point with largest win-probability swing', () => {
    const balls: BallEvent[] = [
      makeBall({ seq: 1, legalBalls: 1, runsOffBat: 1, totalRuns: 1, inningsRuns: 1, oversDisplay: '0.1', label: '1' }),
      makeBall({ seq: 2, legalBalls: 2, runsOffBat: 6, totalRuns: 6, inningsRuns: 7, isSix: true, oversDisplay: '0.2', label: '6' }),
      makeBall({ seq: 3, legalBalls: 3, isWicket: true, wicketKind: 'bowled', dismissed: 'Rohit Sharma', inningsRuns: 7, inningsWickets: 1, oversDisplay: '0.3', label: 'W' }),
    ];
    const sb = buildMatchScoreboard(
      {
        id: 'demo',
        title: 'IND vs AUS',
        shortTitle: 'IND vs AUS',
        venue: 'Wankhede',
        format: 'T5 Demo',
        teamA: 'India',
        teamAShort: 'IND',
        teamB: 'Australia',
        teamBShort: 'AUS',
        oversLimit: 5,
        status: 'live',
        cycle: 1,
        cycleStartSeq: 0,
        currentInnings: 1,
        battingTeam: 'India',
        bowlingTeam: 'Australia',
        target: null,
        resultText: null,
        lastSeq: 3,
      },
      balls,
      []
    );
    expect(sb.turningPoint).not.toBeNull();
    expect(sb.startedOver).toBe(1);
    expect(sb.nextPredictableOver).toBe(2);
    expect(sb.striker).toMatchObject({ onStrike: true, runs: 0, balls: 0 });
  });
});
