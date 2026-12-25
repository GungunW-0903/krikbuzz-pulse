import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toolOverBreakdown, toolTopBowlers } from '../../src/ai/askTools.js';
import { buildFallbackCommentary } from '../../src/ai/commentary.js';
import { callGemini } from '../../src/ai/gemini.js';
import { generateInningsSummary } from '../../src/ai/inningsSummary.js';
import { telemetry } from '../../src/lib/telemetry.js';
import type { BallEvent, InningsCard, MatchScoreboard } from '../../src/domain/types.js';

vi.mock('../../src/ai/gemini.js', () => ({ callGemini: vi.fn() }));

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
    striker: 'Virat Kohli',
    nonStriker: 'Rohit Sharma',
    bowler: 'Pat Cummins',
    runsOffBat: 1,
    extras: 0,
    extraType: null,
    totalRuns: 1,
    isLegal: true,
    isBoundary: false,
    isSix: false,
    isWicket: false,
    wicketKind: null,
    dismissed: null,
    inningsRuns: 1,
    inningsWickets: 0,
    oversDisplay: '0.1',
    runRate: 6,
    label: '1',
    commentary: null,
    commentarySrc: 'pending',
    createdAt: '2026-12-25T00:00:00.000Z',
    ...overrides,
  };
}

describe('cricket and AI edge cases', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    telemetry.ai.askVerifierCatches = 0;
    telemetry.ai.entitySwapCatches = 0;
  });

  it('ignores 0-ball bowlers with 0.0 economy when picking top bowler in a wicketless first over', () => {
    const card: InningsCard = {
      innings: 1,
      battingTeam: 'India',
      bowlingTeam: 'Australia',
      runs: 8,
      wickets: 0,
      legalBalls: 6,
      oversDisplay: '1.0',
      runRate: 8,
      extras: 0,
      fours: 1,
      sixes: 0,
      batters: [
        { name: 'Virat Kohli', runs: 8, balls: 6, fours: 1, sixes: 0, strikeRate: 133.3, out: false, dismissal: null, onStrike: true },
      ],
      bowlers: [
        { name: 'Pat Cummins', legalBalls: 6, oversDisplay: '1.0', runs: 8, wickets: 0, economy: 8, dots: 2, isCurrent: false },
        { name: 'Mitchell Starc', legalBalls: 0, oversDisplay: '0.0', runs: 0, wickets: 0, economy: 0, dots: 0, isCurrent: true },
      ],
      overs: [
        { innings: 1, over: 1, runs: 8, wickets: 0, legalBalls: 6, bucket: '6-10', complete: true, labels: ['1', '0', '4', '0', '1', '2'] },
      ],
      currentPartnership: { runs: 8, balls: 6, batters: ['Virat Kohli', 'Rohit Sharma'] },
      fallOfWickets: [],
    };
    const board = {
      currentInnings: 1,
      status: 'live',
      inningsCards: [card],
    } as MatchScoreboard;

    const top = toolTopBowlers(board, [makeBall({ seq: 1, bowler: 'Pat Cummins' })]);
    expect(top.fallbackAnswer).toContain('Pat Cummins');
    expect(top.fallbackAnswer).not.toContain('Mitchell Starc');
  });

  it('ranks a bowler with legal deliveries ahead of a wide-only bowler whose economy is 0', () => {
    const card: InningsCard = {
      innings: 1,
      battingTeam: 'India',
      bowlingTeam: 'Australia',
      runs: 7,
      wickets: 0,
      legalBalls: 6,
      oversDisplay: '1.0',
      runRate: 7,
      extras: 1,
      fours: 1,
      sixes: 0,
      batters: [
        { name: 'Virat Kohli', runs: 6, balls: 6, fours: 1, sixes: 0, strikeRate: 100, out: false, dismissal: null, onStrike: true },
      ],
      bowlers: [
        { name: 'Mitchell Starc', legalBalls: 0, oversDisplay: '0.0', runs: 1, wickets: 0, economy: 0, dots: 0, isCurrent: true },
        { name: 'Pat Cummins', legalBalls: 6, oversDisplay: '1.0', runs: 6, wickets: 0, economy: 6, dots: 3, isCurrent: false },
      ],
      overs: [
        { innings: 1, over: 1, runs: 7, wickets: 0, legalBalls: 6, bucket: '6-10', complete: true, labels: ['WD', '1', '0', '4', '0', '1', '0'] },
      ],
      currentPartnership: { runs: 7, balls: 6, batters: ['Virat Kohli', 'Rohit Sharma'] },
      fallOfWickets: [],
    };
    const board = {
      currentInnings: 1,
      status: 'live',
      inningsCards: [card],
    } as MatchScoreboard;

    const top = toolTopBowlers(board, [makeBall({ seq: 1, bowler: 'Pat Cummins' })]);
    expect(top.fallbackAnswer).toContain('Pat Cummins');
    expect(top.fallbackAnswer).not.toContain('Mitchell Starc');
  });

  it('cites all 7 deliveries of an over containing a wide', () => {
    const balls = [
      makeBall({ seq: 11, over: 1, ballInOver: 1, legalBalls: 1, label: '1', totalRuns: 1 }),
      makeBall({ seq: 12, over: 1, ballInOver: 1, legalBalls: 1, isLegal: false, extraType: 'wide', runsOffBat: 0, extras: 1, totalRuns: 1, label: 'WD' }),
      makeBall({ seq: 13, over: 1, ballInOver: 2, legalBalls: 2, label: '0', runsOffBat: 0, totalRuns: 0 }),
      makeBall({ seq: 14, over: 1, ballInOver: 3, legalBalls: 3, label: '2', runsOffBat: 2, totalRuns: 2 }),
      makeBall({ seq: 15, over: 1, ballInOver: 4, legalBalls: 4, label: '4', runsOffBat: 4, totalRuns: 4, isBoundary: true }),
      makeBall({ seq: 16, over: 1, ballInOver: 5, legalBalls: 5, label: '1', runsOffBat: 1, totalRuns: 1 }),
      makeBall({ seq: 17, over: 1, ballInOver: 6, legalBalls: 6, label: '0', runsOffBat: 0, totalRuns: 0 }),
    ];
    const board = {
      currentInnings: 1,
      status: 'live',
      inningsCards: [{
        innings: 1,
        overs: [{ innings: 1, over: 1, runs: 9, wickets: 0, legalBalls: 6, bucket: '6-10', complete: true, labels: ['1', 'WD', '0', '2', '4', '1', '0'] }],
      }],
    } as MatchScoreboard;

    const result = toolOverBreakdown(board, balls, 1);
    expect(result.citations).toEqual([11, 12, 13, 14, 15, 16, 17]);
    expect(result.fallbackAnswer).toContain('9 runs');
  });

  it('never invents unrecorded fielding or line details in fallback commentary', () => {
    const runOut = buildFallbackCommentary({
      striker: 'Virat Kohli', bowler: 'Mitchell Starc', runsOffBat: 0, extras: 0, extraType: null,
      totalRuns: 0, isWicket: true, wicketKind: 'run out', dismissed: 'Virat Kohli',
      isSix: false, isBoundary: false, oversDisplay: '1.2',
    });
    expect(runOut.toLowerCase()).not.toContain('direct hit');
    expect(runOut).toContain('run out');

    const wide = buildFallbackCommentary({
      striker: 'Virat Kohli', bowler: 'Mitchell Starc', runsOffBat: 0, extras: 1, extraType: 'wide',
      totalRuns: 1, isWicket: false, wicketKind: null, dismissed: null,
      isSix: false, isBoundary: false, oversDisplay: '1.2',
    });
    expect(wide.toLowerCase()).not.toContain('leg side');
    expect(wide.toLowerCase()).toContain('wide');
  });

  it('rejects an innings summary that assigns a real number to the wrong player', async () => {
    const card: InningsCard = {
      innings: 1,
      battingTeam: 'India',
      bowlingTeam: 'Australia',
      runs: 24,
      wickets: 1,
      legalBalls: 12,
      oversDisplay: '2.0',
      runRate: 12,
      extras: 0,
      fours: 2,
      sixes: 1,
      batters: [
        { name: 'Virat Kohli', runs: 18, balls: 8, fours: 2, sixes: 1, strikeRate: 225, out: false, dismissal: null, onStrike: true },
        { name: 'Rohit Sharma', runs: 6, balls: 4, fours: 0, sixes: 0, strikeRate: 150, out: true, dismissal: 'caught', onStrike: false },
      ],
      bowlers: [
        { name: 'Adam Zampa', legalBalls: 12, oversDisplay: '2.0', runs: 24, wickets: 1, economy: 12, dots: 3, isCurrent: false },
        { name: 'Mitchell Starc', legalBalls: 0, oversDisplay: '0.0', runs: 0, wickets: 0, economy: 0, dots: 0, isCurrent: true },
      ],
      overs: [
        { innings: 1, over: 1, runs: 10, wickets: 1, legalBalls: 6, bucket: '6-10', complete: true, labels: ['1', 'W', '4', '0', '1', '4'] },
        { innings: 1, over: 2, runs: 14, wickets: 0, legalBalls: 6, bucket: '11+', complete: true, labels: ['6', '1', '1', '2', '2', '2'] },
      ],
      currentPartnership: { runs: 18, balls: 8, batters: ['Virat Kohli'] },
      fallOfWickets: [{ wicket: 1, score: '6/1', overs: '0.2', batter: 'Rohit Sharma', seq: 2 }],
    };

    // Swaps Adam Zampa's 24 runs onto Virat Kohli!
    vi.mocked(callGemini).mockResolvedValue(JSON.stringify({
      headline: 'India finish on 24/1 (2.0 ov, RR 12)',
      highlights: [
        'Virat Kohli anchored the innings with 24 runs off 8 balls (SR 225).',
        'Adam Zampa led the attack with 1 wicket for 18 runs (Econ 12).',
        'Highest-scoring over was Over 2 (14 runs, 0 wickets).',
      ],
    }));

    const summary = await generateInningsSummary(card);
    expect(summary.source).toBe('fallback');
    expect(summary.highlights[0]).toContain('Virat Kohli anchored the innings with 18 runs off 8 balls');
    expect(summary.highlights[1]).toContain('Adam Zampa led the attack with 1 wicket for 24 runs');
    expect(telemetry.ai.askVerifierCatches).toBe(1);
    expect(telemetry.ai.entitySwapCatches).toBe(1);
  });
});
