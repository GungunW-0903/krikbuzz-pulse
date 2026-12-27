import { describe, expect, it } from 'vitest';
import { moderateChatMessage } from '../../src/ai/moderation.js';

describe('Hybrid chat moderation fast-filter (M5)', () => {
  it('blocks abusive profanity and spam scams with allowed=false', async () => {
    expect((await moderateChatMessage('you are a fucking idiot')).allowed).toBe(false);
    expect((await moderateChatMessage('join my telegram group for free crypto')).allowed).toBe(false);
    expect((await moderateChatMessage('aaaaaaaaaaaaaaaaaaa')).allowed).toBe(false);
  });

  it('allows normal cricket banter', async () => {
    expect((await moderateChatMessage('What a yorker by Bumrah!!')).allowed).toBe(true);
    expect((await moderateChatMessage('Kohli six!')).allowed).toBe(true);
    expect((await moderateChatMessage('Bumrah is fire bc he bowls yorkers')).allowed).toBe(true);
  });
});
