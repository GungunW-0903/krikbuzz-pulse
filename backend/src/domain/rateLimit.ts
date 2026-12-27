export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
  count: number;
}

/**
 * Pure sliding-window rate limiter (default: 5 messages per 10 seconds).
 * Used as a fallback when Redis is absent and directly unit-tested to prove
 * no fixed-window burst bypass at window boundaries.
 */
export class SlidingWindowLimiter {
  private readonly buckets = new Map<string, number[]>();

  constructor(
    private readonly maxEvents = 5,
    private readonly windowMs = 10_000
  ) {}

  check(key: string, nowMs = Date.now()): RateLimitResult {
    // Lazily evict expired keys so long-running processes never accumulate stale IPs.
    if (this.buckets.size > 500) {
      this.prune(nowMs);
    }
    const cutoff = nowMs - this.windowMs;
    const history = (this.buckets.get(key) ?? []).filter((ts) => ts > cutoff);

    if (history.length >= this.maxEvents) {
      const oldest = history[0];
      const retryAfterMs = Math.max(1, oldest + this.windowMs - nowMs);
      this.buckets.set(key, history);
      return {
        allowed: false,
        remaining: 0,
        retryAfterMs,
        count: history.length,
      };
    }

    history.push(nowMs);
    this.buckets.set(key, history);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxEvents - history.length),
      retryAfterMs: 0,
      count: history.length,
    };
  }

  prune(nowMs = Date.now()): void {
    const cutoff = nowMs - this.windowMs;
    for (const [key, timestamps] of this.buckets.entries()) {
      const active = timestamps.filter((ts) => ts > cutoff);
      if (active.length === 0) this.buckets.delete(key);
      else this.buckets.set(key, active);
    }
  }
}
