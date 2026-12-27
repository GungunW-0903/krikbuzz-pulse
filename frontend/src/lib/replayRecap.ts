import type { BallEvent } from '../types';

export interface ReplayRecap {
  firstRetainedSeq?: number;
  count: number;
  inningsCount: number;
  legalBalls: number;
  runs: number;
  wickets: number;
  last: BallEvent;
  highlight: BallEvent;
  newCycle: boolean;
  newInnings: boolean;
}

function priority(ball: BallEvent) {
  if (ball.isWicket) return 3;
  if (ball.isSix) return 2;
  if (ball.isBoundary) return 1;
  return 0;
}

// Only the latest innings contributes to its team's figures. Memory stays constant
// even when the server replays an overnight disconnect across several match cycles.
export function addRecoveredBall(prior: ReplayRecap | null, ball: BallEvent, before: { cycle: number; innings: number } | null): ReplayRecap {
  const sameInnings = prior?.last.cycle === ball.cycle && prior.last.innings === ball.innings;
  const segment = sameInnings ? prior : null;
  return {
    count: (prior?.count ?? 0) + 1,
    inningsCount: (segment?.inningsCount ?? 0) + 1,
    legalBalls: (segment?.legalBalls ?? 0) + Number(ball.isLegal),
    runs: (segment?.runs ?? 0) + ball.totalRuns,
    wickets: (segment?.wickets ?? 0) + Number(ball.isWicket),
    last: ball,
    highlight: segment && priority(segment.highlight) > priority(ball) ? segment.highlight : ball,
    newCycle: Boolean(prior?.newCycle || (before && before.cycle !== ball.cycle)),
    newInnings: Boolean(prior?.newInnings || (before && before.innings !== ball.innings)),
  };
}
