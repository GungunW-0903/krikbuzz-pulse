import { describe, expect, it } from 'vitest';
import { SlidingWindowLimiter } from '../../src/domain/rateLimit.js';

describe('SlidingWindowLimiter (M5)', () => {
  it('allows 5 messages within 10s and rejects the 6th', () => {
    const limiter = new SlidingWindowLimiter(5, 10_000);
    const t0 = 100_000;
    for (let i = 0; i < 5; i += 1) {
      expect(limiter.check('fan1', t0 + i * 500).allowed).toBe(true);
    }
    const sixth = limiter.check('fan1', t0 + 3000);
    expect(sixth.allowed).toBe(false);
    expect(sixth.retryAfterMs).toBeGreaterThan(0);

    // After oldest expires at t0 + 10_000, exactly 1 slot opens
    expect(limiter.check('fan1', t0 + 10_001).allowed).toBe(true);
    expect(limiter.check('fan1', t0 + 10_100).allowed).toBe(false);
  });

  it('blocks boundary-burst attempts across fixed-window edges', () => {
    const limiter = new SlidingWindowLimiter(5, 10_000);
    // 5 messages at 9.8s..9.99s
    for (let i = 0; i < 5; i += 1) {
      expect(limiter.check('spammer', 9_800 + i * 20).allowed).toBe(true);
    }
    // 0.3s later (10.1s — a new fixed 10s window!) must STILL be blocked
    expect(limiter.check('spammer', 10_100).allowed).toBe(false);
  });

  it('evicts expired keys automatically when growing past threshold', () => {
    const limiter = new SlidingWindowLimiter(5, 10_000);
    for (let i = 0; i < 510; i += 1) {
      limiter.check(`ip-${i}`, 1_000);
    }
    // After window expires, checking a new key prunes stale buckets without affecting fresh check
    const res = limiter.check('ip-fresh', 20_000);
    expect(res.allowed).toBe(true);
    expect(res.count).toBe(1);
    expect(limiter.check('ip-0', 20_001).count).toBe(1);
  });
});
