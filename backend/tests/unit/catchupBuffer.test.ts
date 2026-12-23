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
});
