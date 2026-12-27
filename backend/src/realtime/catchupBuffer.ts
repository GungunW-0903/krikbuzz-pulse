import type { ServerWsMessage } from '../domain/types.js';

type SendFn = (serialized: string) => void;

export interface StagedEvent {
  seq: number | null;
  msg: ServerWsMessage;
  serialized: string;
}

/**
 * Two-Phase Catch-Up Buffer (M3 signature invariant):
 *
 * Prevents the classic reconnect race condition where querying DB first and
 * subscribing second permanently drops balls committed mid-query (or sends
 * duplicates).
 *
 * Lifecycle:
 *   1. Instantiate in `catching_up` mode and attach to live room BEFORE querying DB.
 *   2. Any live event arriving during DB read is staged in `staging[]`.
 *   3. Call `replayFromDb(dbBalls)` -> sends missed balls strictly in order, tracks `highestSentSeq`.
 *   4. Call `flushToLive()` -> sorts `staging[]`, drops ball seq <= highestSentSeq (dedup!),
 *      emits remaining frames in order, then flips to `live` mode.
 */
export class CatchUpBuffer {
  private mode: 'catching_up' | 'live' = 'catching_up';
  private highestSentSeq: number;
  private staging: StagedEvent[] = [];
  private replayedCount = 0;

  constructor(
    public readonly sinceSeq: number,
    private readonly send: SendFn
  ) {
    this.highestSentSeq = Math.max(0, sinceSeq);
  }

  get isLive(): boolean {
    return this.mode === 'live';
  }

  get lastSeq(): number {
    return this.highestSentSeq;
  }

  get totalReplayed(): number {
    return this.replayedCount;
  }

  /**
   * Advances the catch-up cursor when older completed-cycle rows have been pruned
   * by rolling retention, keeping subsequent replay frames strictly contiguous.
   */
  skipPrunedRange(oldestRetainedSeq: number): boolean {
    if (this.mode !== 'catching_up') return false;
    const target = oldestRetainedSeq - 1;
    if (target <= this.highestSentSeq) return false;
    this.highestSentSeq = target;
    return true;
  }

  /**
   * Receives a live broadcast frame from Redis / Hub.
   * Staged while DB catch-up runs; sent directly with dedup once live.
   */
  onLiveEvent(msg: ServerWsMessage, preSerialized?: string): void {
    const serialized = preSerialized ?? JSON.stringify(msg);
    const seq = msg.type === 'ball' ? msg.seq : null;

    if (this.mode === 'catching_up') {
      this.staging.push({ seq, msg, serialized });
      return;
    }

    if (seq !== null) {
      if (seq <= this.highestSentSeq) return; // dedup guard
      this.highestSentSeq = seq;
    }
    this.send(serialized);
  }

  /**
   * Phase 1: Emits historical balls fetched from Postgres (`seq > sinceSeq`).
   */
  replayFromDb(balls: Array<Extract<ServerWsMessage, { type: 'ball' }>>): number {
    const sorted = [...balls].sort((a, b) => a.seq - b.seq);
    let sent = 0;
    for (const ballFrame of sorted) {
      if (ballFrame.seq <= this.highestSentSeq) continue;
      this.highestSentSeq = ballFrame.seq;
      const frame: ServerWsMessage = { ...ballFrame, replayed: true };
      this.send(JSON.stringify(frame));
      sent += 1;
    }
    this.replayedCount += sent;
    return sent;
  }

  /**
   * Phase 2: Drains events staged during DB read, deduplicating any ball
   * already emitted in Phase 1, then atomically transitions to `live`.
   */
  flushToLive(): number {
    const ballEvents = this.staging
      .filter((e): e is StagedEvent & { seq: number } => e.seq !== null)
      .sort((a, b) => a.seq - b.seq);

    const resetEvents = this.staging
      .filter((e): e is StagedEvent & { msg: Extract<ServerWsMessage, { type: 'match_reset' }> } => e.msg.type === 'match_reset')
      .sort((a, b) => a.msg.seq - b.msg.seq);

    const otherEvents = this.staging.filter((e) => e.seq === null && e.msg.type !== 'match_reset');

    // Interleave match_reset frames before the first ball of the new cycle (ball.seq > reset.seq)
    // and drop resets already superseded by balls replayed from Postgres.
    let resetIdx = 0;
    let drainedBalls = 0;
    for (const ev of ballEvents) {
      while (resetIdx < resetEvents.length && resetEvents[resetIdx].msg.seq < ev.seq) {
        const resetEv = resetEvents[resetIdx];
        if (resetEv.msg.seq >= this.highestSentSeq) {
          this.send(resetEv.serialized);
        }
        resetIdx += 1;
      }
      if (ev.seq <= this.highestSentSeq) continue; // exact overlap dedup!
      this.highestSentSeq = ev.seq;
      this.send(ev.serialized);
      drainedBalls += 1;
    }

    while (resetIdx < resetEvents.length) {
      const resetEv = resetEvents[resetIdx];
      if (resetEv.msg.seq >= this.highestSentSeq) {
        this.send(resetEv.serialized);
      }
      resetIdx += 1;
    }

    for (const ev of otherEvents) {
      this.send(ev.serialized);
    }

    this.staging = [];
    this.mode = 'live';
    return drainedBalls;
  }
}
