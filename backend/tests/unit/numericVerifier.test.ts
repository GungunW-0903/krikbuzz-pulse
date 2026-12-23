import { describe, expect, it } from 'vitest';
import { verifyNumericCitations } from '../../src/ai/numericVerifier.js';

describe('Entity-Bound Numeric Citation Verifier v2 (M6b)', () => {
  const toolData = {
    topScorers: [
      { name: 'Virat Kohli', runs: 42, balls: 18, strikeRate: 233.3, fours: 5, sixes: 2 },
      { name: 'Rohit Sharma', runs: 12, balls: 9, strikeRate: 133.3, fours: 1, sixes: 1 },
    ],
  };

  const entityFacts = [
    { name: 'Virat Kohli', allowedNumbers: [42, 18, 233.3, 5, 2] },
    { name: 'Rohit Sharma', allowedNumbers: [12, 9, 133.3, 1] },
  ];

  it('passes when all numbers exist and match their bound player', () => {
    const res = verifyNumericCitations({
      draft: 'Virat Kohli leads with 42 runs off 18 balls, while Rohit Sharma scored 12 runs from 9 balls.',
      toolData,
      entityFacts,
      globalAllowedNumbers: [1, 2],
    });
    expect(res.ok).toBe(true);
  });

  it('rejects fabricated / invented numbers', () => {
    const res = verifyNumericCitations({
      draft: 'Virat Kohli leads with 67 runs off 18 balls.',
      toolData,
      entityFacts,
    });
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('invented_number');
    expect(res.unverifiedNumbers).toContain(67);
  });

  it('catches swapped numbers across two real players (v2 entity binding!)', () => {
    const res = verifyNumericCitations({
      draft: 'Virat Kohli scored 12 runs while Rohit Sharma scored 42 runs.',
      toolData,
      entityFacts,
      globalAllowedNumbers: [1, 2],
    });
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('entity_swap');
    expect(res.swappedClaims.length).toBeGreaterThanOrEqual(1);
  });
});
