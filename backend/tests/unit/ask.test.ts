import { beforeEach, describe, expect, it, vi } from 'vitest';
import { answerMatchQuestion } from '../../src/ai/ask.js';
import { callGemini } from '../../src/ai/gemini.js';
import type { BallEvent, MatchScoreboard } from '../../src/domain/types.js';

vi.mock('../../src/ai/gemini.js', () => ({ callGemini: vi.fn() }));

const balls = [{ seq: 8, striker: 'Rohit Sharma', runsOffBat: 4 }] as BallEvent[];
const board = {
  startedOver: 2, currentInnings: 1, oversLimit: 5,
  inningsCards: [{ innings: 1, battingTeam: 'India', bowlers: [], batters: [
    { name: 'Rohit Sharma', runs: 12, balls: 6, fours: 3, sixes: 0, strikeRate: 200 },
  ] }],
} as MatchScoreboard;

describe('Grounded answers', () => {
  beforeEach(() => { vi.resetAllMocks(); });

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
  });
});

