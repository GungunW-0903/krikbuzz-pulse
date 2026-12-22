import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { verifyDraftAgainstFacts } from '../dist/ai/verifier.js';

describe('Post-LLM Number & Proper-Name Verification Gate (M6b)', () => {
  const facts = {
    topScorers: [
      { name: 'Aarav Kulkarni', runs: 42, balls: 19, fours: 5, sixes: 2 },
      { name: 'Devansh Nair', runs: 18, balls: 11, fours: 2, sixes: 0 },
    ],
  };

  it('passes when every number and player name exists in verified facts JSON', () => {
    const res = verifyDraftAgainstFacts(
      'Aarav Kulkarni leads with 42 runs off 19 balls, ahead of Devansh Nair on 18.',
      facts
    );
    assert.equal(res.ok, true);
  });

  it('rejects fabricated numbers not present in SQL facts', () => {
    const res = verifyDraftAgainstFacts(
      'Aarav Kulkarni leads with 67 runs off 19 balls.',
      facts
    );
    assert.equal(res.ok, false);
    assert.deepEqual(res.missingNumbers, [67]);
  });

  it('rejects hallucinated player names not present in SQL facts', () => {
    const res = verifyDraftAgainstFacts(
      'Virat Kohli leads with 42 runs off 19 balls.',
      facts
    );
    assert.equal(res.ok, false);
    assert.ok(res.unknownNames.includes('Virat') || res.unknownNames.includes('Kohli'));
  });
});
