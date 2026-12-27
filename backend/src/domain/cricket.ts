import type {
  BallEvent,
  BatterStat,
  BowlerStat,
  ExtraType,
  InningsCard,
  InningsSummaryDTO,
  MatchScoreboard,
  MatchStatus,
  MomentumPoint,
  OverManhattan,
  TurningPoint,
  WicketKind,
} from './types.js';
import { bucketForRuns, getNextPredictableOver } from './predictions.js';
import { getRosterForTeam } from './teams.js';

export function formatOvers(legalBalls: number): string {
  const safe = Math.max(0, Math.floor(legalBalls));
  return `${Math.floor(safe / 6)}.${safe % 6}`;
}

export function calcRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function calcRequiredRunRate(
  target: number | null,
  runs: number,
  legalBalls: number,
  oversLimit: number
): number | null {
  if (target === null) return null;
  const needed = target - runs;
  const remaining = Math.max(0, oversLimit * 6 - legalBalls);
  if (needed <= 0) return 0;
  if (remaining <= 0) return null;
  return Number(((needed * 6) / remaining).toFixed(2));
}

/**
 * Smooth logistic win-probability model for Team A (bounded [4, 96] while live).
 * Uses a sigmoid so charts glide realistically like broadcast WinViz instead of
 * pinning flat at 97%.
 */
function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

export function computeWinProbabilityTeamA(params: {
  teamA: string;
  battingTeam: string;
  innings: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  oversLimit: number;
  target: number | null;
  status: MatchStatus;
}): number {
  const { teamA, battingTeam, innings, runs, wickets, legalBalls, oversLimit, target, status } = params;
  const totalBalls = oversLimit * 6;
  const battingIsTeamA = battingTeam === teamA;
  const wktsInHand = Math.max(0, 10 - wickets);

  let battingWinProb = 50;

  if (innings === 1) {
    const parRate = 10.5;
    const expectedRuns = (legalBalls / 6) * parRate;
    const paceDelta = runs - expectedRuns;
    const wicketFactor = (wktsInHand - 8) * 0.14;
    battingWinProb = 100 * sigmoid(paceDelta * 0.048 + wicketFactor);
  } else {
    const tgt = target ?? 1;
    const needed = tgt - runs;
    const remaining = Math.max(0, totalBalls - legalBalls);

    if (needed <= 0) {
      battingWinProb = 99;
    } else if (remaining === 0 || wickets >= 10) {
      battingWinProb = 1;
    } else {
      const rrr = (needed * 6) / remaining;
      const parChaseRrr = (tgt * 6) / Math.max(1, totalBalls);
      const pressure = rrr - parChaseRrr;
      const wicketBoost = (wktsInHand - 6) * 0.16;
      const lateUrgency = remaining <= 6 && needed > 14 ? -0.9 : 0;
      battingWinProb = 100 * sigmoid(-pressure * 0.14 + wicketBoost + lateUrgency);
    }
  }

  if (status === 'completed' && innings === 2 && target !== null) {
    // The two-team momentum scale uses its midpoint for a tied result.
    if (runs === target - 1) return 50;
    battingWinProb = runs >= target ? 99 : 1;
  }

  const clampedBatting =
    status === 'completed'
      ? Math.max(1, Math.min(99, battingWinProb))
      : Math.max(4, Math.min(96, battingWinProb));
  const rawTeamA = battingIsTeamA ? clampedBatting : 100 - clampedBatting;
  return Number(rawTeamA.toFixed(1));
}

export interface LiveBattingState {
  freeHitNext: boolean;
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  striker: string;
  nonStriker: string;
  bowler: string;
  nextBatterIndex: number;
  lastOverBowler: string | null;
}

export function deriveLiveStateForNextBall(
  inningsBalls: BallEvent[],
  battingTeam: string,
  bowlingTeam: string,
  innings: number
): LiveBattingState {
  const batRoster = getRosterForTeam(battingTeam).batters;
  const bowlRoster = getRosterForTeam(bowlingTeam).bowlers;

  if (inningsBalls.length === 0) {
    return {
      freeHitNext: false,
      innings,
      battingTeam,
      bowlingTeam,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      striker: batRoster[0],
      nonStriker: batRoster[1],
      bowler: bowlRoster[0],
      nextBatterIndex: 2,
      lastOverBowler: null,
    };
  }

  let striker = inningsBalls[0].striker;
  let nonStriker = inningsBalls[0].nonStriker;
  const seenBatters = new Set<string>([striker, nonStriker]);
  let nextBatterIndex = 2;
  let lastOverBowler: string | null = null;
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let currentBowler = inningsBalls[0].bowler;
  let freeHitNext = false;

  for (const ball of inningsBalls) {
    if (ball.extraType === 'noball') freeHitNext = true;
    else if (ball.isLegal) freeHitNext = false;
    runs += ball.totalRuns;
    if (ball.isWicket) wickets += 1;
    if (ball.isLegal) legalBalls += 1;

    striker = ball.striker;
    nonStriker = ball.nonStriker;
    seenBatters.add(striker);
    seenBatters.add(nonStriker);
    currentBowler = ball.bowler;

    // Rotate strike on odd runs off bat (or total runs for wide/noball? off-bat governs rotation)
    const rotationRuns = ball.extraType === 'wide' ? Math.max(0, ball.extras - 1) : ball.runsOffBat;
    if (rotationRuns % 2 === 1) {
      [striker, nonStriker] = [nonStriker, striker];
    }

    if (ball.isWicket && ball.dismissed) {
      while (nextBatterIndex < batRoster.length && seenBatters.has(batRoster[nextBatterIndex])) {
        nextBatterIndex += 1;
      }
      const incoming = batRoster[nextBatterIndex] ?? `Batter ${nextBatterIndex + 1}`;
      nextBatterIndex += 1;
      seenBatters.add(incoming);

      if (ball.dismissed === nonStriker) {
        nonStriker = incoming;
      } else {
        striker = incoming;
      }
    }

    // End of over: swap strike and pick a different bowler for the upcoming over
    if (ball.isLegal && legalBalls % 6 === 0) {
      [striker, nonStriker] = [nonStriker, striker];
      lastOverBowler = currentBowler;
      const overCompleted = Math.floor(legalBalls / 6);
      const nextIdx = overCompleted % bowlRoster.length;
      const candidate = bowlRoster[nextIdx];
      currentBowler = candidate === lastOverBowler ? bowlRoster[(nextIdx + 1) % bowlRoster.length] : candidate;
    }
  }

  return {
    freeHitNext,
    innings,
    battingTeam,
    bowlingTeam,
    runs,
    wickets,
    legalBalls,
    striker,
    nonStriker,
    bowler: currentBowler,
    nextBatterIndex,
    lastOverBowler,
  };
}

export type ForcedDeliveryEvent = 'dot' | '1' | '2' | '4' | '6' | 'W' | 'wide' | 'noball';

export interface GeneratedDelivery {
  runsOffBat: number;
  extras: number;
  extraType: ExtraType;
  totalRuns: number;
  isLegal: boolean;
  isBoundary: boolean;
  isSix: boolean;
  isWicket: boolean;
  wicketKind: WicketKind;
  dismissed: string | null;
  label: string;
}

const WICKET_KINDS: Exclude<WicketKind, null>[] = ['caught', 'bowled', 'lbw', 'caught', 'run out'];

export function generateDelivery(
  state: LiveBattingState,
  oversLimit: number,
  forcedEvent?: ForcedDeliveryEvent,
  rng: () => number = Math.random
): GeneratedDelivery {
  const make = (
    runsOffBat: number,
    extras: number,
    extraType: ExtraType,
    isWicket: boolean,
    wicketKind: WicketKind,
    label: string
  ): GeneratedDelivery => {
    const isLegal = extraType === null;
    const totalRuns = runsOffBat + extras;
    const dismissed = isWicket ? (wicketKind === 'run out' && rng() < 0.25 ? state.nonStriker : state.striker) : null;
    return {
      runsOffBat,
      extras,
      extraType,
      totalRuns,
      isLegal,
      isBoundary: runsOffBat === 4,
      isSix: runsOffBat === 6,
      isWicket,
      wicketKind,
      dismissed,
      label,
    };
  };

  if (forcedEvent) {
    switch (forcedEvent) {
      case 'dot':
        return make(0, 0, null, false, null, '0');
      case '1':
        return make(1, 0, null, false, null, '1');
      case '2':
        return make(2, 0, null, false, null, '2');
      case '4':
        return make(4, 0, null, false, null, '4');
      case '6':
        return make(6, 0, null, false, null, '6');
      case 'W': {
        const kind = state.freeHitNext ? 'run out' : WICKET_KINDS[Math.floor(rng() * WICKET_KINDS.length)];
        return make(0, 0, null, true, kind, 'W');
      }
      case 'wide':
        return make(0, 1, 'wide', false, null, 'WD');
      case 'noball':
        return make(1, 1, 'noball', false, null, 'NB+1');
    }
  }

  // Dynamic death-over aggression for exciting 5-over demo matches
  const overProgress = state.legalBalls / Math.max(1, oversLimit * 6);
  const roll = rng();

  if (roll < 0.055) return make(0, 1, 'wide', false, null, 'WD');
  if (roll < 0.085) {
    const bonusFour = rng() < 0.35;
    return bonusFour
      ? make(4, 1, 'noball', false, null, 'NB+4')
      : make(1, 1, 'noball', false, null, 'NB+1');
  }
  const wicketThreshold = overProgress > 0.7 ? 0.165 : 0.14;
  if (roll < wicketThreshold) {
    const kind = WICKET_KINDS[Math.floor(rng() * WICKET_KINDS.length)];
    if (state.freeHitNext && kind !== 'run out') return make(0, 0, null, false, null, '0');
    return make(0, 0, null, true, kind, 'W');
  }
  if (roll < 0.32) return make(0, 0, null, false, null, '0');
  if (roll < 0.58) return make(1, 0, null, false, null, '1');
  if (roll < 0.71) return make(2, 0, null, false, null, '2');
  if (roll < 0.73) return make(3, 0, null, false, null, '3');
  if (roll < (overProgress > 0.65 ? 0.89 : 0.91)) return make(4, 0, null, false, null, '4');
  return make(6, 0, null, false, null, '6');
}

export function isBowlerWicket(ball: Pick<BallEvent, 'isWicket' | 'wicketKind'>): boolean {
  return ball.isWicket && ball.wicketKind !== 'run out';
}

export function buildInningsCard(
  innings: number,
  battingTeam: string,
  bowlingTeam: string,
  balls: BallEvent[],
  currentStriker: string | null,
  currentNonStriker: string | null,
  currentBowler: string | null
): InningsCard {
  const battersMap = new Map<string, BatterStat>();
  const bowlersMap = new Map<string, BowlerStat>();
  const oversMap = new Map<number, OverManhattan>();
  const fallOfWickets: InningsCard['fallOfWickets'] = [];

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let extras = 0;
  let fours = 0;
  let sixes = 0;

  let partnershipRuns = 0;
  let partnershipBalls = 0;

  const ensureBatter = (name: string): BatterStat => {
    let b = battersMap.get(name);
    if (!b) {
      b = { name, runs: 0, balls: 0, fours: 0, sixes: 0, strikeRate: 0, out: false, dismissal: null, onStrike: false };
      battersMap.set(name, b);
    }
    return b;
  };

  const ensureBowler = (name: string): BowlerStat => {
    let b = bowlersMap.get(name);
    if (!b) {
      b = { name, legalBalls: 0, oversDisplay: '0.0', runs: 0, wickets: 0, economy: 0, dots: 0, isCurrent: false };
      bowlersMap.set(name, b);
    }
    return b;
  };

  for (const ball of balls) {
    runs += ball.totalRuns;
    extras += ball.extras;
    if (ball.isBoundary) fours += 1;
    if (ball.isSix) sixes += 1;
    if (ball.isLegal) legalBalls += 1;

    const striker = ensureBatter(ball.striker);
    ensureBatter(ball.nonStriker);
    striker.runs += ball.runsOffBat;
    if (ball.extraType !== 'wide') striker.balls += 1;
    if (ball.isBoundary) striker.fours += 1;
    if (ball.isSix) striker.sixes += 1;
    striker.strikeRate = striker.balls > 0 ? Number(((striker.runs * 100) / striker.balls).toFixed(1)) : 0;

    const bowler = ensureBowler(ball.bowler);
    bowler.runs += ball.totalRuns;
    if (ball.isLegal) bowler.legalBalls += 1;
    if (ball.isLegal && ball.totalRuns === 0 && !ball.isWicket) bowler.dots += 1;
    if (isBowlerWicket(ball)) bowler.wickets += 1;
    bowler.oversDisplay = formatOvers(bowler.legalBalls);
    bowler.economy = bowler.legalBalls > 0 ? Number(((bowler.runs * 6) / bowler.legalBalls).toFixed(2)) : 0;

    partnershipRuns += ball.totalRuns;
    if (ball.isLegal) partnershipBalls += 1;

    if (ball.isWicket) {
      wickets += 1;
      const outName = ball.dismissed ?? ball.striker;
      const outBatter = ensureBatter(outName);
      outBatter.out = true;
      outBatter.dismissal =
        ball.wicketKind === 'bowled'
          ? `b ${ball.bowler}`
          : ball.wicketKind === 'lbw'
            ? `lbw b ${ball.bowler}`
            : ball.wicketKind === 'run out'
              ? 'run out'
              : `c fielder b ${ball.bowler}`;
      fallOfWickets.push({
        wicket: wickets,
        score: `${ball.inningsRuns}/${ball.inningsWickets}`,
        overs: ball.oversDisplay,
        batter: outName,
        seq: ball.seq,
      });
      partnershipRuns = 0;
      partnershipBalls = 0;
    }

    let overRow = oversMap.get(ball.over);
    if (!overRow) {
      overRow = { innings, over: ball.over, runs: 0, wickets: 0, legalBalls: 0, bucket: '0-5', complete: false, labels: [] };
      oversMap.set(ball.over, overRow);
    }
    overRow.runs += ball.totalRuns;
    if (ball.isWicket) overRow.wickets += 1;
    if (ball.isLegal) overRow.legalBalls += 1;
    overRow.complete = overRow.legalBalls >= 6;
    overRow.bucket = bucketForRuns(overRow.runs);
    overRow.labels.push(ball.label);
  }

  // Opening and incoming players can be at the crease before facing a delivery.
  if (currentStriker) ensureBatter(currentStriker);
  if (currentNonStriker) ensureBatter(currentNonStriker);
  if (currentBowler) ensureBowler(currentBowler);
  for (const b of battersMap.values()) {
    b.onStrike = b.name === currentStriker && !b.out;
  }
  for (const bw of bowlersMap.values()) {
    bw.isCurrent = bw.name === currentBowler;
  }

  const activeBatters = [currentStriker, currentNonStriker].filter((n): n is string => Boolean(n));

  return {
    innings,
    battingTeam,
    bowlingTeam,
    runs,
    wickets,
    legalBalls,
    oversDisplay: formatOvers(legalBalls),
    runRate: calcRunRate(runs, legalBalls),
    extras,
    fours,
    sixes,
    batters: Array.from(battersMap.values()),
    bowlers: Array.from(bowlersMap.values()),
    overs: Array.from(oversMap.values()).sort((a, b) => a.over - b.over),
    currentPartnership: {
      runs: partnershipRuns,
      balls: partnershipBalls,
      batters: activeBatters,
    },
    fallOfWickets,
  };
}

export interface MatchRowLike {
  id: string;
  title: string;
  shortTitle: string;
  venue: string;
  format: string;
  teamA: string;
  teamAShort: string;
  teamB: string;
  teamBShort: string;
  oversLimit: number;
  status: MatchStatus;
  cycle: number;
  cycleStartSeq: number;
  currentInnings: number;
  battingTeam: string;
  bowlingTeam: string;
  target: number | null;
  resultText: string | null;
  lastSeq: number;
}

export function buildMatchScoreboard(
  match: MatchRowLike,
  cycleBalls: BallEvent[],
  summaries: InningsSummaryDTO[]
): MatchScoreboard {
  const inn1Balls = cycleBalls.filter((b) => b.innings === 1);
  const inn2Balls = cycleBalls.filter((b) => b.innings === 2);
  const currentBalls = match.currentInnings === 1 ? inn1Balls : inn2Balls;

  const liveState = deriveLiveStateForNextBall(
    currentBalls,
    match.battingTeam,
    match.bowlingTeam,
    match.currentInnings
  );

  const inningsCards: InningsCard[] = [];
  if (inn1Balls.length > 0 || match.currentInnings === 1) {
    const isCurrent = match.currentInnings === 1 && match.status === 'live';
    inningsCards.push(
      buildInningsCard(
        1,
        match.teamA,
        match.teamB,
        inn1Balls,
        isCurrent ? liveState.striker : null,
        isCurrent ? liveState.nonStriker : null,
        isCurrent ? liveState.bowler : null
      )
    );
  }
  if (inn2Balls.length > 0 || match.currentInnings === 2) {
    const isCurrent = match.currentInnings === 2 && match.status === 'live';
    inningsCards.push(
      buildInningsCard(
        2,
        match.teamB,
        match.teamA,
        inn2Balls,
        isCurrent ? liveState.striker : null,
        isCurrent ? liveState.nonStriker : null,
        isCurrent ? liveState.bowler : null
      )
    );
  }

  const currentCard = inningsCards.find((c) => c.innings === match.currentInnings) ?? inningsCards[0];
  const runs = currentCard?.runs ?? 0;
  const wickets = currentCard?.wickets ?? 0;
  const legalBalls = currentCard?.legalBalls ?? 0;
  const oversDisplay = formatOvers(legalBalls);
  const runRate = calcRunRate(runs, legalBalls);

  // Over that has ALREADY started (for prediction locking):
  // If 0 balls bowled in innings -> startedOver = 0 (over 1 is open).
  // As soon as ANY delivery (even a wide/noball) is bowled in over K -> startedOver = K (over K locked!).
  const startedOver = currentBalls.length === 0 ? 0 : Math.max(...currentBalls.map((b) => b.over));
  const nextPredictableOver = getNextPredictableOver(
    match.currentInnings,
    startedOver,
    match.oversLimit,
    match.status
  );

  // Build momentum worm & compute deterministic Turning Point (largest |Δ Win Prob| WITHIN same innings!)
  const momentum: MomentumPoint[] = [];
  let prevWinProb: number | null = null;
  let prevInnings: number | null = null;
  let turningPoint: TurningPoint | null = null;

  for (const b of cycleBalls) {
    const wp = computeWinProbabilityTeamA({
      teamA: match.teamA,
      battingTeam: b.battingTeam,
      innings: b.innings,
      runs: b.inningsRuns,
      wickets: b.inningsWickets,
      legalBalls: b.legalBalls,
      oversLimit: match.oversLimit,
      target: b.innings === 2 ? match.target : null,
      status: b.seq === match.lastSeq ? match.status : 'live',
    });

    // Only measure swing against the previous ball in the SAME innings (avoids fake innings-break jump!)
    if (prevWinProb !== null && prevInnings === b.innings) {
      const delta = Number((wp - prevWinProb).toFixed(1));
      if (
        (b.isWicket || b.isBoundary || b.isSix || Math.abs(delta) >= 5) &&
        (!turningPoint || Math.abs(delta) > Math.abs(turningPoint.deltaWinProb))
      ) {
        const eventDesc = b.isWicket
          ? `Wicket! ${b.dismissed ?? b.striker} departs (${b.bowler})`
          : b.isSix
            ? `SIX by ${b.striker} off ${b.bowler}`
            : b.isBoundary
              ? `FOUR by ${b.striker} off ${b.bowler}`
              : `${b.totalRuns} run${b.totalRuns === 1 ? '' : 's'} off ${b.bowler}`;
        turningPoint = {
          seq: b.seq,
          innings: b.innings,
          oversDisplay: b.oversDisplay,
          label: b.label,
          deltaWinProb: delta,
          headline: eventDesc,
        };
      }
    }

    prevWinProb = wp;
    prevInnings = b.innings;
    momentum.push({
      seq: b.seq,
      innings: b.innings,
      oversDisplay: b.oversDisplay,
      runs: b.inningsRuns,
      wickets: b.inningsWickets,
      winProbTeamA: wp,
      isWicket: b.isWicket,
      isBoundary: b.isBoundary || b.isSix,
    });
  }

  const winProbTeamA =
    cycleBalls.length === 0
      ? 50
      : computeWinProbabilityTeamA({
          teamA: match.teamA,
          battingTeam: match.battingTeam,
          innings: match.currentInnings,
          runs,
          wickets,
          legalBalls,
          oversLimit: match.oversLimit,
          target: match.target,
          status: match.status,
        });

  const ballsRemaining = Math.max(0, match.oversLimit * 6 - legalBalls);
  const runsNeeded = match.currentInnings === 2 && match.target !== null ? Math.max(0, match.target - runs) : null;
  const requiredRunRate = match.currentInnings === 2
    ? calcRequiredRunRate(match.target, runs, legalBalls, match.oversLimit) : null;

  const recentLabels = currentBalls.slice(-12).map((b) => b.label);
  const striker = currentCard?.batters.find((b) => b.name === liveState.striker && !b.out) ?? null;
  const nonStriker = currentCard?.batters.find((b) => b.name === liveState.nonStriker && !b.out) ?? null;
  // A new bowler may be due to bowl the upcoming over with no recorded figures yet.
  const currentBowler = currentCard?.bowlers.find(b => b.name === liveState.bowler) ??
    (match.status === 'live' ? {
      name: liveState.bowler, legalBalls: 0, oversDisplay: '0.0', runs: 0,
      wickets: 0, economy: 0, dots: 0, isCurrent: true,
    } : null);

  return {
    id: match.id,
    title: match.title,
    shortTitle: match.shortTitle,
    venue: match.venue,
    format: match.format,
    teamA: match.teamA,
    teamAShort: match.teamAShort,
    teamB: match.teamB,
    teamBShort: match.teamBShort,
    oversLimit: match.oversLimit,
    status: match.status,
    cycle: match.cycle,
    cycleStartSeq: match.cycleStartSeq,
    freeHitNext: match.status === 'live' && liveState.freeHitNext,
    currentInnings: match.currentInnings,
    battingTeam: match.battingTeam,
    bowlingTeam: match.bowlingTeam,
    runs,
    wickets,
    legalBalls,
    oversDisplay,
    runRate,
    target: match.target,
    runsNeeded,
    ballsRemaining,
    requiredRunRate,
    resultText: match.resultText,
    lastSeq: match.lastSeq,
    startedOver,
    nextPredictableOver,
    recentLabels,
    striker,
    nonStriker,
    currentBowler,
    inningsCards,
    momentum,
    summaries,
    winProbTeamA,
    turningPoint: cycleBalls.length >= 2 ? turningPoint : null,
  };
}
