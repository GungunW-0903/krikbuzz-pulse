import { describe, expect, it } from 'vitest';
import { CatchUpBuffer } from '../../src/realtime/catchupBuffer.js';
import type { BallEvent, ServerWsMessage } from '../../src/domain/types.js';

function ballFrame(seq: number): Extract<ServerWsMessage, { type: 'ball' }> {
  const ball: BallEvent = {
    matchId: 'demo',
    seq,
    cycle: 1,
    innings: 1,
    over: Math.ceil(seq / 6),
    ballInOver: ((seq - 1) % 6) + 1,
    legalBalls: seq,
    battingTeam: 'India',
    bowlingTeam: 'Australia',
    striker: 'Rohit Sharma',
    nonStriker: 'Yashasvi Jaiswal',
    bowler: 'Pat Cummins',
    runsOffBat: 1,
    extras: 0,
    extraType: null,
    totalRuns: 1,
    isLegal: true,
    isBoundary: false,
    isSix: false,
    isWicket: false,
    wicketKind: null,
    dismissed: null,
    inningsRuns: seq,
    inningsWickets: 0,
    oversDisplay: `0.${seq}`,
    runRate: 6,
    label: '1',
    commentary: null,
    commentarySrc: 'pending',
    createdAt: new Date().toISOString(),
  };
  return { type: 'ball', seq, ball };
}

describe('Two-Phase CatchUpBuffer (M3 signature invariant)', () => {
  it('produces zero gaps and zero duplicates when live balls overlap DB replay', () => {
    const received: number[] = [];
    const buf = new CatchUpBuffer(10, (raw) => {
      const msg = JSON.parse(raw) as ServerWsMessage;
      if (msg.type === 'ball') received.push(msg.seq);
    });

    // Live balls 12 and 13 arrive mid-DB-read!
    buf.onLiveEvent(ballFrame(13));
    buf.onLiveEvent(ballFrame(12));
    expect(received).toEqual([]); // Must NOT emit while catching up!

    // DB returns missed balls 11 and 12 (12 overlaps with staging!)
    const replayed = buf.replayFromDb([ballFrame(11), ballFrame(12)]);
    expect(replayed).toBe(2);
    expect(received).toEqual([11, 12]);

    // Flush drains staging: drops duplicate 12, emits 13!
    const drained = buf.flushToLive();
    expect(drained).toBe(1);
    expect(buf.isLive).toBe(true);
    expect(received).toEqual([11, 12, 13]);

    // Live mode deduplicates stale 13 and emits 14 immediately
    buf.onLiveEvent(ballFrame(13));
    buf.onLiveEvent(ballFrame(14));
    expect(received).toEqual([11, 12, 13, 14]);
  });

  it('interleaves match_reset strictly before the first ball of the new cycle', () => {
    const events: string[] = [];
    const buf = new CatchUpBuffer(28, (raw) => {
      const msg = JSON.parse(raw) as ServerWsMessage;
      if (msg.type === 'ball') events.push(`ball:${msg.seq}`);
      if (msg.type === 'match_reset') events.push(`reset:${msg.seq}`);
    });

    buf.onLiveEvent(ballFrame(31));
    buf.onLiveEvent({ type: 'match_reset', matchId: 'demo', seq: 30, cycle: 2, resultText: 'India won' });
    buf.onLiveEvent(ballFrame(30));

    buf.replayFromDb([ballFrame(29)]);
    buf.flushToLive();

    expect(events).toEqual(['ball:29', 'ball:30', 'reset:30', 'ball:31']);
  });

  it('drops stale match_reset when DB replay already delivered a ball from the new cycle', () => {
    const events: string[] = [];
    const buf = new CatchUpBuffer(29, (raw) => {
      const msg = JSON.parse(raw) as ServerWsMessage;
      if (msg.type === 'ball') events.push(`ball:${msg.seq}`);
      if (msg.type === 'match_reset') events.push(`reset:${msg.seq}`);
    });

    buf.onLiveEvent({ type: 'match_reset', matchId: 'demo', seq: 30, cycle: 2, resultText: 'India won' });
    buf.onLiveEvent(ballFrame(31));

    buf.replayFromDb([ballFrame(30), ballFrame(31)]);
    buf.flushToLive();

    expect(events).toEqual(['ball:30', 'ball:31']);
  });

  it('advances cursor cleanly when older completed cycles were pruned', () => {
    const events: number[] = [];
    const buf = new CatchUpBuffer(0, (raw) => {
      const msg = JSON.parse(raw) as ServerWsMessage;
      if (msg.type === 'ball') events.push(msg.seq);
    });

    expect(buf.skipPrunedRange(1)).toBe(false); // unpruned history stays at 0
    expect(buf.skipPrunedRange(501)).toBe(true);
    expect(buf.lastSeq).toBe(500);

    buf.replayFromDb([ballFrame(501), ballFrame(502)]);
    buf.flushToLive();
    expect(events).toEqual([501, 502]);
  });
});
