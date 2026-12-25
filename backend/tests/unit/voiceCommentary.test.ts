import { describe, expect, it } from 'vitest';
import {
  buildBallSpeechText,
  buildOverSummarySpeechText,
} from '../../../frontend/src/lib/voiceCommentary.js';

const FORBIDDEN = /(free hit|direct hit|leg side|off side|into the gap|deep square|over the ropes|dot ball)/i;

const baseBall = {
  striker: 'Travis Head',
  bowler: 'Jasprit Bumrah',
  runsOffBat: 0,
  extras: 0,
  extraType: null as 'wide' | 'noball' | null,
  totalRuns: 0,
  isWicket: false,
  wicketKind: null as string | null,
  dismissed: null as string | null,
  isSix: false,
  isBoundary: false,
};

describe('voice commentary grounding (EN, HI, Hinglish)', () => {
  const outcomes = [
    { name: 'dot', ball: { ...baseBall } },
    { name: 'single', ball: { ...baseBall, runsOffBat: 1, totalRuns: 1 } },
    { name: 'two', ball: { ...baseBall, runsOffBat: 2, totalRuns: 2 } },
    { name: 'three', ball: { ...baseBall, runsOffBat: 3, totalRuns: 3 } },
    { name: 'four', ball: { ...baseBall, runsOffBat: 4, totalRuns: 4, isBoundary: true } },
    { name: 'six', ball: { ...baseBall, runsOffBat: 6, totalRuns: 6, isSix: true } },
    { name: 'wide', ball: { ...baseBall, extras: 1, extraType: 'wide' as const, totalRuns: 1 } },
    { name: 'noball', ball: { ...baseBall, extras: 1, extraType: 'noball' as const, totalRuns: 1 } },
    { name: 'noball+4', ball: { ...baseBall, runsOffBat: 4, extras: 1, extraType: 'noball' as const, totalRuns: 5, isBoundary: true } },
    { name: 'bowled', ball: { ...baseBall, isWicket: true, wicketKind: 'bowled', dismissed: 'Mitchell Marsh' } },
    { name: 'lbw', ball: { ...baseBall, isWicket: true, wicketKind: 'lbw', dismissed: 'Mitchell Marsh' } },
    { name: 'run out', ball: { ...baseBall, isWicket: true, wicketKind: 'run out', dismissed: 'Mitchell Marsh' } },
    { name: 'caught', ball: { ...baseBall, isWicket: true, wicketKind: 'caught', dismissed: 'Mitchell Marsh' } },
  ];

  it.each(outcomes)('produces grounded concise lines for $name in EN, HI, and Hinglish', ({ ball }) => {
    const en = buildBallSpeechText(ball, 'en', false);
    const hi = buildBallSpeechText(ball, 'hi', false);
    const hinglish = buildBallSpeechText(ball, 'hi', true);

    for (const line of [en, hi, hinglish]) {
      expect(line.length).toBeGreaterThan(2);
      expect(line).not.toMatch(FORBIDDEN);
    }
  });

  it('uses "No run." and "Koi run nahi." instead of "Dot ball."', () => {
    expect(buildBallSpeechText(baseBall, 'en', false)).toBe('No run.');
    expect(buildBallSpeechText(baseBall, 'hi', true)).toBe('Koi run nahi.');
    expect(buildBallSpeechText(baseBall, 'hi', false)).toBe('कोई रन नहीं।');
  });

  it('builds smooth single-sentence end-of-over recaps with score, batters, and bowler', () => {
    const input = {
      over: 1,
      overRuns: 8,
      overWickets: 1,
      battingTeam: 'Australia',
      inningsRuns: 8,
      inningsWickets: 1,
      batters: [
        { name: 'Travis Head', runs: 5, balls: 3 },
        { name: 'Steve Smith', runs: 0, balls: 0 },
      ],
      bowler: { name: 'Jasprit Bumrah', wickets: 1, runs: 8 },
    };

    const en = buildOverSummarySpeechText(input, 'en', false);
    expect(en).toBe('Over 1 complete, score 8 for 1, Head 5 and Smith 0, bowler Bumrah 1 for 8.');
    expect(en.match(/\./g)).toHaveLength(1);

    const hinglish = buildOverSummarySpeechText(input, 'hi', true);
    expect(hinglish).toBe('Over 1 complete, score 8 par 1, Head 5 and Smith 0, bowler Bumrah 1 wicket 8 run.');
    expect(hinglish.match(/\./g)).toHaveLength(1);

    const hi = buildOverSummarySpeechText(input, 'hi', false);
    expect(hi).toContain('ओवर 1 समाप्त');
    expect(hi).toContain('8 पर 1');
    expect(hi).toContain('Bumrah');
  });
});
