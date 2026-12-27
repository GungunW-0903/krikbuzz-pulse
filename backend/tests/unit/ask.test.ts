import { beforeEach, describe, expect, it, vi } from 'vitest';
import { answerMatchQuestion } from '../../src/ai/ask.js';
import { callGemini } from '../../src/ai/gemini.js';
import type { BallEvent, MatchScoreboard } from '../../src/domain/types.js';

vi.mock('../../src/ai/gemini.js', () => ({ callGemini: vi.fn() }));

const balls = [{ seq: 8, striker: 'Rohit Sharma', runsOffBat: 4 }] as BallEvent[];
const board = {
  status: 'live', startedOver: 2, currentInnings: 1, oversLimit: 5,
  inningsCards: [{ innings: 1, battingTeam: 'India', bowlers: [], batters: [
    { name: 'Rohit Sharma', runs: 12, balls: 6, fours: 3, sixes: 0, strikeRate: 200 },
  ] }],
} as MatchScoreboard;

describe('Grounded answers', () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it('only cites wickets credited to the leading bowler, including when all dismissals are run-outs', async () => {
    const bowler = { name: 'Pat Cummins', runs: 0, wickets: 1, legalBalls: 2, oversDisplay: '0.2', economy: 0, dots: 0, isCurrent: true };
    const card = { ...board.inningsCards[0], bowlingTeam: 'Australia', bowlers: [bowler] };
    const deliveries = [
      { seq: 5, innings: 1, bowler: bowler.name, isWicket: true, wicketKind: 'bowled' },
      { seq: 6, innings: 1, bowler: bowler.name, isWicket: true, wicketKind: 'run out' },
    ] as BallEvent[];
    const ask = (cardWickets: number, events: BallEvent[]) => answerMatchQuestion('Who took the most wickets?', {
      ...board, inningsCards: [{ ...card, bowlers: [{ ...bowler, wickets: cardWickets }] }],
    }, events);

    const result = await ask(1, deliveries);
    expect(result.answer).toContain('1 wicket');
    expect(result.citations).toEqual([5]);
    expect((await ask(0, deliveries.slice(1))).citations).toEqual([]);
  });

  it('distinguishes the previous completed over from the current over', async () => {
    const first = { innings: 1, over: 1, runs: 6, wickets: 0, legalBalls: 6, bucket: '6-10' as const, complete: true, labels: Array(6).fill('1') };
    const second = { ...first, over: 2, runs: 0, legalBalls: 1, bucket: '0-5' as const, complete: false, labels: ['0'] };
    const deliveries = Array.from({ length: 7 }, (_, i) => ({ seq: i + 1, innings: 1, over: i < 6 ? 1 : 2 })) as BallEvent[];
    const ask = (question: string, overs = [first, second], events = deliveries) => answerMatchQuestion(question, {
      ...board, startedOver: overs.length, inningsCards: [{ ...board.inningsCards[0], overs }],
    }, events);

    const previous = await ask('What happened in the previous over?');
    expect(previous.answer).toContain('over 1 produced 6 runs');
    expect(previous.citations).toEqual([1, 2, 3, 4, 5, 6]);
    expect((await ask('What happened this over?')).citations).toEqual([7]);
    expect((await ask('What happened last over?', [first], deliveries.slice(0, 6))).citations).toEqual(previous.citations);
    expect((await ask('What happened last over?', [{ ...second, over: 1 }], deliveries.slice(0, 1))).refused).toBe(true);
  });

  it.each(['Weather in Mumbai?', 'What happened in over 4?', 'How many runs did Kohli score?'])(
    'refuses unsupported data without contacting the model: %s', async question => {
      expect((await answerMatchQuestion(question, board, balls)).refused).toBe(true);
      expect(callGemini).not.toHaveBeenCalled();
    }
  );

  it.each(['Rohit Sharma hit 500 runs.', 'Rohit Sharma scored 6 runs from 12 balls.', 'Rohit Sharma hit ninety runs.'])(
    'rejects a fabricated or misbound answer: %s', async draft => {
      vi.mocked(callGemini).mockResolvedValue(draft);
      const result = await answerMatchQuestion('Who is the top scorer?', board, balls);
      expect(result.verifierPassed).toBe(false);
      expect(result.answer).toContain('12 runs off 6 balls');
      expect(result.citations).toEqual([8]);
    }
  );

  it('cites the exact turning-point delivery when asked what changed the match', async () => {
    vi.mocked(callGemini).mockResolvedValue(null);
    const withTurningPoint = {
      ...board,
      turningPoint: {
        seq: 8,
        innings: 1,
        oversDisplay: '1.2',
        label: '4',
        deltaWinProb: 9,
        headline: 'FOUR by Rohit Sharma off Mitchell Starc',
      },
    } as MatchScoreboard;

    const result = await answerMatchQuestion('What changed the match?', withTurningPoint, balls);
    expect(result.grounded).toBe(true);
    expect(result.refused).toBe(false);
    expect(result.toolsUsed).toEqual(['get_turning_point']);
    expect(result.citations).toEqual([8]);
    expect(result.answer).toContain('#8');

    const withTeam = await answerMatchQuestion('What changed the match?', { ...withTurningPoint, teamA: 'India' } as MatchScoreboard, balls);
    expect(withTeam.answer).toContain('for India');
  });

  it('prioritizes over-scoped queries and supports crease, boundary, and extras intents', async () => {
    vi.mocked(callGemini).mockResolvedValue(null);
    const over1 = { innings: 1, over: 1, runs: 8, wickets: 1, legalBalls: 6, bucket: '6-10' as const, complete: true, labels: ['4', '0', '1', 'W', '2', '1'] };
    const deliveries = Array.from({ length: 6 }, (_, i) => ({ seq: i + 1, innings: 1, over: 1, isBoundary: i === 0, isSix: false })) as BallEvent[];
    const richBoard = {
      ...board,
      teamA: 'India',
      battingTeam: 'India',
      startedOver: 1,
      striker: { name: 'Rohit Sharma', runs: 12, balls: 6, fours: 3, sixes: 0, strikeRate: 200, out: false, dismissal: null, onStrike: true },
      nonStriker: { name: 'Yashasvi Jaiswal', runs: 4, balls: 2, fours: 1, sixes: 0, strikeRate: 200, out: false, dismissal: null, onStrike: false },
      currentBowler: { name: 'Pat Cummins', legalBalls: 6, oversDisplay: '1.0', runs: 8, wickets: 1, economy: 8, dots: 1, isCurrent: true },
      inningsCards: [{ ...board.inningsCards[0], fours: 3, sixes: 1, extras: 2, overs: [over1] }],
    } as MatchScoreboard;

    const overRes = await answerMatchQuestion('Who scored the most runs in over 1?', richBoard, deliveries);
    expect(overRes.toolsUsed).toEqual(['get_over_breakdown']);
    expect(overRes.answer).toContain('over 1 produced 8 runs');

    const creaseRes = await answerMatchQuestion('Who is batting right now?', richBoard, deliveries);
    expect(creaseRes.toolsUsed).toEqual(['get_current_crease']);
    expect(creaseRes.answer).toContain('Rohit Sharma');
    expect(creaseRes.answer).toContain('Pat Cummins');

    const boundaryRes = await answerMatchQuestion('How many fours and sixes?', richBoard, deliveries);
    expect(boundaryRes.toolsUsed).toEqual(['get_boundaries_and_extras']);
    expect(boundaryRes.answer).toContain('3 fours and 1 six');
    expect(boundaryRes.answer).toContain('2 extras');

    const wicketsRes = await answerMatchQuestion('Summary of wickets fallen', richBoard, [
      { seq: 4, innings: 1, over: 1, oversDisplay: '0.4', striker: 'Rohit Sharma', bowler: 'Pat Cummins', isWicket: true, wicketKind: 'bowled', dismissed: 'Rohit Sharma', inningsRuns: 5, inningsWickets: 1 } as BallEvent,
    ]);
    expect(wicketsRes.toolsUsed).toEqual(['get_wickets']);
    expect(wicketsRes.answer).toContain('1 wicket fallen');
  });
});

