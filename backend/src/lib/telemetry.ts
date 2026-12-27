function percentile(samples: number[], p: number): number {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(1));
}

class RingMetric {
  private values: number[] = [];
  constructor(private readonly maxSamples = 200) {}

  record(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) return;
    this.values.push(ms);
    if (this.values.length > this.maxSamples) {
      this.values.shift();
    }
  }

  snapshot() {
    return {
      count: this.values.length,
      p50: percentile(this.values, 50),
      p95: percentile(this.values, 95),
      last: this.values.length > 0 ? Number(this.values[this.values.length - 1].toFixed(1)) : 0,
    };
  }
}

export const telemetry = {
  startedAt: new Date().toISOString(),
  commitLatency: new RingMetric(200),
  fanoutLatency: new RingMetric(200),
  catchupLatency: new RingMetric(100),
  ballsPublished: 0,
  replaysServed: 0,
  totalReplayedBalls: 0,
  activeWsClients: 0,
  ai: {
    commentaryGemini: 0,
    commentaryFallback: 0,
    moderationBlocks: 0,
    askGrounded: 0,
    askRefused: 0,
    askVerifierCatches: 0,
    entitySwapCatches: 0,
    circuitState: 'closed' as 'closed' | 'open',
    circuitOpens: 0,
    lastError: null as string | null,
  },
  snapshot(extra?: {
    instanceId: string;
    environment?: string;
    redisMode: 'redis' | 'memory';
    matchId: string;
    lastSeq: number;
    pendingOutbox?: number;
  }) {
    return {
      startedAt: this.startedAt,
      uptimeSec: Math.floor(process.uptime()),
      ballsPublished: this.ballsPublished,
      replaysServed: this.replaysServed,
      totalReplayedBalls: this.totalReplayedBalls,
      activeWsClients: this.activeWsClients,
      commitMs: this.commitLatency.snapshot(),
      fanoutMs: this.fanoutLatency.snapshot(),
      catchupMs: this.catchupLatency.snapshot(),
      ai: { ...this.ai },
      ...(extra ?? {}),
    };
  },
};
