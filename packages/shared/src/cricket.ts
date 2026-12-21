import { getTeamRoster } from './fixtures.js';
import type {
  BallEvent,
  BatterLine,
  BowlerLine,
  ExtraType,
  MatchMeta,
  MatchState,
  OverSummary,
  PredictionBucket,
  ScoreboardSnapshot,
  WicketType,
} from './types.js';

export function formatOvers(legalBalls: number): string {
  const safe = Math.max(0, Math.floor(legalBalls));
  return `${Math.floor(safe / 6)}.${safe % 6}`;
}

/**
 * Guards `legalBalls === 0` so run rate is ALWAYS `0.00` (never NaN or Infinity).
 */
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

export function bucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

const BUCKET_INDEX: Record<PredictionBucket, number> = {
  '0-5': 0,
  '6-10': 1,
  '11+': 2,
};

/**
 * Exact prediction scoring rule (M4):
 * - Exact bucket match: 10 pts
 * - Adjacent bucket match (`6-10` is adjacent to both `0-5` and `11+`): 3 pts
 * - Far (`0-5` vs `11+`): 0 pts
 */
export function scorePrediction(predicted: PredictionBucket, actualRuns: number): number {
  const actualBucket = bucketForRuns(actualRuns);
  const diff = Math.abs(BUCKET_INDEX[predicted] - BUCKET_INDEX[actualBucket]);
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

/**
 * Predictions are allowed ONLY before the target over starts:
 * `currentInnings < innings` OR (`currentInnings === innings` && `currentCompletedOvers < over`).
 * Once even the first ball (legal OR extra) of over K is bowled, over K is locked.
 */
export function isPredictionAllowed(params: {
  innings: number;
  over: number;
  currentInnings: number;
  currentStartedOver: number;
  status: MatchState['status'];
  oversLimit: number;
}): { allowed: boolean; reason?: string } {
  const { innings, over, currentInnings, currentStartedOver, status, oversLimit } = params;
  if (status === 'completed') {
    return { allowed: false, reason: 'Match is completed; wait for next cycle.' };
  }
  if (over < 1 || over > oversLimit) {
    return { allowed: false, reason: `Over must be between 1 and ${oversLimit}.` };
  }
  if (currentInnings < innings) {
    return { allowed: true };
  }
  if (currentInnings === innings && over > currentStartedOver && status === 'live') {
    return { allowed: true };
  }
  return { allowed: false, reason: `Over ${over} of Innings ${innings} has already started or ended.` };
}

export function createInitialMatchState(meta: MatchMeta, cycle = 1, lastSeq = 0): MatchState {
  const batting = meta.teamA;
  const bowling = meta.teamB;
  return {
    meta,
    cycle,
    lastSeq,
    status: 'live',
    innings: 1,
    battingTeam: batting.name,
    bowlingTeam: bowling.name,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    target: null,
    resultText: null,
    freeHitNext: false,
    striker: batting.batters[0],
    nonStriker: batting.batters[1],
    bowler: bowling.bowlers[0],
    nextBatterIdx: 2,
    seenBatters: [batting.batters[0], batting.batters[1]],
    innings1Score: null,
    batters: {},
    bowlers: {},
    overs: [],
    recentLabels: [],
    recentLegalRuns: [],
    extrasTotal: 0,
    foursTotal: 0,
    sixesTotal: 0,
  };
}

function ensureBatter(map: Record<string, BatterLine>, name: string): BatterLine {
  if (!map[name]) {
    map[name] = { name, runs: 0, balls: 0, fours: 0, sixes: 0, strikeRate: 0, isOut: false, dismissal: null };
  }
  return map[name];
}

function ensureBowler(map: Record<string, BowlerLine>, name: string): BowlerLine {
  if (!map[name]) {
    map[name] = { name, legalBalls: 0, overs: '0.0', runs: 0, wickets: 0, dots: 0, economy: 0 };
  }
  return map[name];
}

/**
 * Pure event-sourced cricket reducer shared IDENTICALLY between `apps/api` and
 * `apps/web` Time-Travel Scrub. Given an initial state + ordered BallEvent list,
 * it reconstructs exact score, strike, wickets, overs, and pressure state.
 */
export function applyBallToState(prev: MatchState, ball: BallEvent): MatchState {
  // Handle automatic innings transition if state was parked in `innings_break`
  let base: MatchState = prev;
  if (ball.innings === 2 && prev.innings === 1) {
    const bat2 = getTeamRoster(prev.meta, prev.meta.teamB.name);
    const bowl2 = getTeamRoster(prev.meta, prev.meta.teamA.name);
    base = {
      ...prev,
      status: 'live',
      innings: 2,
      battingTeam: bat2.name,
      bowlingTeam: bowl2.name,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      freeHitNext: false,
      striker: bat2.batters[0],
      nonStriker: bat2.batters[1],
      bowler: bowl2.bowlers[0],
      nextBatterIdx: 2,
      seenBatters: [bat2.batters[0], bat2.batters[1]],
      innings1Score: prev.innings1Score ?? {
        runs: prev.runs,
        wickets: prev.wickets,
        overs: formatOvers(prev.legalBalls),
      },
      recentLabels: [],
      recentLegalRuns: [],
      extrasTotal: 0,
      foursTotal: 0,
      sixesTotal: 0,
    };
  }

  const batters: Record<string, BatterLine> = {};
  for (const [k, v] of Object.entries(base.batters)) batters[k] = { ...v };
  const bowlers: Record<string, BowlerLine> = {};
  for (const [k, v] of Object.entries(base.bowlers)) bowlers[k] = { ...v };

  const overs: OverSummary[] = base.overs.map((o) => ({ ...o, labels: [...o.labels] }));

  // Update batter line (wides do NOT count as a ball faced; no-balls DO count)
  const strikerLine = ensureBatter(batters, ball.striker);
  ensureBatter(batters, ball.nonStriker);
  strikerLine.runs += ball.runsOffBat;
  if (ball.extraType !== 'wide') strikerLine.balls += 1;
  if (ball.runsOffBat === 4) strikerLine.fours += 1;
  if (ball.runsOffBat === 6) strikerLine.sixes += 1;
  strikerLine.strikeRate = strikerLine.balls > 0 ? Number(((strikerLine.runs * 100) / strikerLine.balls).toFixed(1)) : 0;

  // Update bowler line
  const bowlerLine = ensureBowler(bowlers, ball.bowler);
  bowlerLine.runs += ball.totalRuns;
  if (ball.isLegal) bowlerLine.legalBalls += 1;
  if (ball.isLegal && ball.totalRuns === 0 && !ball.isWicket) bowlerLine.dots += 1;
  if (ball.isWicket && ball.wicketType !== 'run_out') bowlerLine.wickets += 1;
  bowlerLine.overs = formatOvers(bowlerLine.legalBalls);
  bowlerLine.economy = calcRunRate(bowlerLine.runs, bowlerLine.legalBalls);

  const runs = base.runs + ball.totalRuns;
  const wickets = base.wickets + (ball.isWicket ? 1 : 0);
  const legalBalls = base.legalBalls + (ball.isLegal ? 1 : 0);
  const extrasTotal = base.extrasTotal + ball.extras;
  const foursTotal = base.foursTotal + (ball.runsOffBat === 4 ? 1 : 0);
  const sixesTotal = base.sixesTotal + (ball.runsOffBat === 6 ? 1 : 0);

  // Over summary tracking
  let ov = overs.find((o) => o.innings === ball.innings && o.overNum === ball.overNum);
  if (!ov) {
    ov = {
      innings: ball.innings,
      overNum: ball.overNum,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      dots: 0,
      complete: false,
      bucket: '0-5',
      labels: [],
    };
    overs.push(ov);
  }
  ov.runs += ball.totalRuns;
  if (ball.isWicket) ov.wickets += 1;
  if (ball.isLegal) ov.legalBalls += 1;
  if (ball.isLegal && ball.totalRuns === 0 && !ball.isWicket) ov.dots += 1;
  ov.complete = ov.legalBalls >= 6;
  ov.bucket = bucketForRuns(ov.runs);
  ov.labels.push(ball.label);

  // Rotation & dismissal handling
  let striker = ball.striker;
  let nonStriker = ball.nonStriker;
  let bowler = ball.bowler;
  const seenBatters = [...new Set([...base.seenBatters, striker, nonStriker])];
  let nextBatterIdx = base.nextBatterIdx;

  // Strike rotates on odd runs off bat (or extra running beyond 1 penalty run on wide)
  const rotationRuns = ball.extraType === 'wide' ? Math.max(0, ball.extras - 1) : ball.runsOffBat;
  if (rotationRuns % 2 === 1) {
    [striker, nonStriker] = [nonStriker, striker];
  }

  if (ball.isWicket) {
    const outName = ball.dismissedPlayer ?? ball.striker;
    const outLine = ensureBatter(batters, outName);
    outLine.isOut = true;
    outLine.dismissal =
      ball.wicketType === 'bowled'
        ? `b ${ball.bowler}`
        : ball.wicketType === 'lbw'
          ? `lbw b ${ball.bowler}`
          : ball.wicketType === 'stumped'
            ? `st wk b ${ball.bowler}`
            : ball.wicketType === 'run_out'
              ? 'run out'
              : `c fielder b ${ball.bowler}`;

    const roster = getTeamRoster(base.meta, base.battingTeam).batters;
    while (nextBatterIdx < roster.length && seenBatters.includes(roster[nextBatterIdx])) {
      nextBatterIdx += 1;
    }
    const incoming = roster[nextBatterIdx] ?? `Batter ${nextBatterIdx + 1}`;
    nextBatterIdx += 1;
    seenBatters.push(incoming);
    if (outName === nonStriker) nonStriker = incoming;
    else striker = incoming;
  }

  // End of over: swap ends & rotate bowler (never repeat same bowler consecutively)
  if (ball.isLegal && legalBalls % 6 === 0) {
    [striker, nonStriker] = [nonStriker, striker];
    const bowlRoster = getTeamRoster(base.meta, base.bowlingTeam).bowlers;
    const nextIdx = Math.floor(legalBalls / 6) % bowlRoster.length;
    const candidate = bowlRoster[nextIdx];
    bowler = candidate === ball.bowler ? bowlRoster[(nextIdx + 1) % bowlRoster.length] : candidate;
  }

  // Free hit metadata: awarded after any no-ball; cleared on the next legal delivery
  const freeHitNext = ball.extraType === 'noball' ? true : ball.isLegal ? false : base.freeHitNext;

  const maxLegalBalls = base.meta.oversLimit * 6;
  const inningsDone = legalBalls >= maxLegalBalls || wickets >= 10;
  const chaseWon = base.innings === 2 && base.target !== null && runs >= base.target;

  let status: MatchState['status'] = base.status;
  let target = base.target;
  let resultText = base.resultText;
  let innings1Score = base.innings1Score;

  if (base.innings === 1 && inningsDone) {
    status = 'innings_break';
    target = runs + 1;
    innings1Score = { runs, wickets, overs: formatOvers(legalBalls) };
  } else if (base.innings === 2 && (chaseWon || inningsDone)) {
    status = 'completed';
    if (chaseWon) {
      const wktsLeft = Math.max(1, 10 - wickets);
      resultText = `${base.meta.teamB.name} won by ${wktsLeft} wicket${wktsLeft === 1 ? '' : 's'}`;
    } else if (base.target !== null && runs === base.target - 1) {
      resultText = 'Match tied!';
    } else {
      const margin = Math.max(1, (base.target ?? runs + 1) - 1 - runs);
      resultText = `${base.meta.teamA.name} won by ${margin} run${margin === 1 ? '' : 's'}`;
    }
  }

  const recentLabels = [...base.recentLabels, ball.label].slice(-12);
  const recentLegalRuns = ball.isLegal
    ? [...base.recentLegalRuns, ball.totalRuns].slice(-6)
    : base.recentLegalRuns;

  return {
    ...base,
    cycle: ball.cycle,
    lastSeq: Math.max(base.lastSeq, ball.seq),
    status,
    runs,
    wickets,
    legalBalls,
    target,
    resultText,
    freeHitNext,
    striker,
    nonStriker,
    bowler,
    nextBatterIdx,
    seenBatters,
    innings1Score,
    batters,
    bowlers,
    overs,
    recentLabels,
    recentLegalRuns,
    extrasTotal,
    foursTotal,
    sixesTotal,
  };
}

export function replayBalls(meta: MatchMeta, balls: BallEvent[], cycle = 1): MatchState {
  let state = createInitialMatchState(meta, cycle, 0);
  for (const ball of balls) {
    state = applyBallToState(state, ball);
  }
  return state;
}

/**
 * Deterministic Pressure Gauge computed strictly from recent legal deliveries —
 * zero fake AI win probabilities!
 */
export function computePressureLabel(state: MatchState): string {
  const recent = state.recentLegalRuns;
  if (recent.length === 0) return 'New innings · Ready for first ball';
  const dots = recent.filter((r) => r === 0).length;
  const recentSum = recent.reduce((a, b) => a + b, 0);
  const lastOver = state.overs.filter((o) => o.innings === state.innings).slice(-1)[0];

  if (lastOver && lastOver.wickets >= 2) return `High drama · ${lastOver.wickets} wickets in Over ${lastOver.overNum}`;
  if (dots >= 4) return `Squeeze on · ${dots} dots in last ${recent.length} balls`;
  if (recentSum >= 14) return `Batter surging · ${recentSum} off last ${recent.length} balls`;
  if (state.freeHitNext) return 'FREE HIT coming up — batter swinging freely';
  return `Balanced duel · ${recentSum} off last ${recent.length} balls (${dots} dots)`;
}

export function toScoreboardSnapshot(state: MatchState): ScoreboardSnapshot {
  const currentOvers = state.overs.filter((o) => o.innings === state.innings);
  const activeOverNum = currentOvers.length === 0 ? 0 : Math.max(...currentOvers.map((o) => o.overNum));
  const currentOver = currentOvers.find((o) => o.overNum === Math.floor(state.legalBalls / 6) + 1);
  const thisOverLabels =
    currentOver && !currentOver.complete
      ? currentOver.labels
      : currentOvers.slice(-1)[0]?.labels ?? [];

  const totalBalls = state.meta.oversLimit * 6;
  const ballsRemaining = Math.max(0, totalBalls - state.legalBalls);
  const runsNeeded = state.target !== null ? Math.max(0, state.target - state.runs) : null;

  const teamARoster = state.meta.teamA.batters;
  const battingRoster = getTeamRoster(state.meta, state.battingTeam).batters;
  const bowlingRoster = getTeamRoster(state.meta, state.bowlingTeam).bowlers;

  return {
    id: state.meta.id,
    title: state.meta.title,
    venue: state.meta.venue,
    teamA: state.meta.teamA.name,
    teamAShort: state.meta.teamA.short,
    teamB: state.meta.teamB.name,
    teamBShort: state.meta.teamB.short,
    oversLimit: state.meta.oversLimit,
    battingTeam: state.battingTeam,
    bowlingTeam: state.bowlingTeam,
    runs: state.runs,
    wickets: state.wickets,
    overs: formatOvers(state.legalBalls),
    legalBalls: state.legalBalls,
    runRate: calcRunRate(state.runs, state.legalBalls),
    target: state.target,
    runsNeeded,
    ballsRemaining,
    requiredRunRate: calcRequiredRunRate(state.target, state.runs, state.legalBalls, state.meta.oversLimit),
    innings: state.innings,
    currentCycle: state.cycle,
    lastSeq: state.lastSeq,
    completedOvers: Math.floor(state.legalBalls / 6),
    striker: state.striker,
    nonStriker: state.nonStriker,
    bowler: state.bowler,
    strikerStats: state.batters[state.striker] ?? null,
    nonStrikerStats: state.batters[state.nonStriker] ?? null,
    bowlerStats: state.bowlers[state.bowler] ?? null,
    freeHitNext: state.freeHitNext,
    status: state.status,
    resultText: state.resultText,
    innings1Score: state.innings1Score,
    thisOverLabels,
    recentLabels: state.recentLabels,
    oversChart: currentOvers,
    pressureLabel: computePressureLabel(state),
    batters: Object.values(state.batters).filter((b) => battingRoster.includes(b.name) || teamARoster.includes(b.name)),
    bowlers: Object.values(state.bowlers).filter((bw) => bowlingRoster.includes(bw.name)),
  };
}

export interface DeliveryOverride {
  runs?: number;
  isWicket?: boolean;
  extraType?: ExtraType;
  wicketType?: WicketType;
}

export interface GeneratedBallSpec {
  runsOffBat: number;
  extras: number;
  extraType: ExtraType;
  totalRuns: number;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: WicketType;
  dismissedPlayer: string | null;
  label: string;
}

const WICKET_TYPES: Exclude<WicketType, null>[] = ['caught', 'bowled', 'lbw', 'run_out', 'stumped'];

export function buildBallLabel(spec: {
  runsOffBat: number;
  extraType: ExtraType;
  isWicket: boolean;
}): string {
  if (spec.extraType === 'wide') {
    return spec.runsOffBat > 0 ? `WD+${spec.runsOffBat}` : 'WD';
  }
  if (spec.extraType === 'noball') {
    return spec.runsOffBat > 0 ? `NB+${spec.runsOffBat}` : 'NB';
  }
  if (spec.isWicket) return 'W';
  return String(spec.runsOffBat);
}

/**
 * Generates next delivery either deterministically (admin `/simulate` payload)
 * or realistically weighted for live T20 match excitement.
 */
export function generateNextDelivery(
  state: MatchState,
  override?: DeliveryOverride,
  rng: () => number = Math.random
): GeneratedBallSpec {
  const hasOverride =
    override &&
    (override.runs !== undefined ||
      override.isWicket !== undefined ||
      override.extraType !== undefined ||
      override.wicketType !== undefined);

  if (hasOverride) {
    const extraType: ExtraType = override.extraType ?? null;
    const isLegal = extraType === null;
    const extras = extraType ? 1 : 0;
    const runsOffBat = extraType === 'wide' ? 0 : Math.max(0, Math.min(6, override.runs ?? 0));
    // Free hit rule: cannot be bowled/caught/lbw/stumped on a free hit (only run out!)
    const allowedWicket = !state.freeHitNext || override.wicketType === 'run_out';
    const isWicket = Boolean(override.isWicket && extraType === null && allowedWicket);
    const wicketType: WicketType = isWicket ? override.wicketType ?? 'caught' : null;
    const dismissedPlayer = isWicket ? state.striker : null;
    return {
      runsOffBat,
      extras,
      extraType,
      totalRuns: runsOffBat + extras,
      isLegal,
      isWicket,
      wicketType,
      dismissedPlayer,
      label: buildBallLabel({ runsOffBat, extraType, isWicket }),
    };
  }

  const r = rng();
  if (r < 0.05) {
    return { runsOffBat: 0, extras: 1, extraType: 'wide', totalRuns: 1, isLegal: false, isWicket: false, wicketType: null, dismissedPlayer: null, label: 'WD' };
  }
  if (r < 0.08) {
    const batRuns = rng() < 0.35 ? 4 : 1;
    return {
      runsOffBat: batRuns,
      extras: 1,
      extraType: 'noball',
      totalRuns: batRuns + 1,
      isLegal: false,
      isWicket: false,
      wicketType: null,
      dismissedPlayer: null,
      label: buildBallLabel({ runsOffBat: batRuns, extraType: 'noball', isWicket: false }),
    };
  }
  if (!state.freeHitNext && r < 0.14) {
    const wt = WICKET_TYPES[Math.floor(rng() * WICKET_TYPES.length)];
    return {
      runsOffBat: 0,
      extras: 0,
      extraType: null,
      totalRuns: 0,
      isLegal: true,
      isWicket: true,
      wicketType: wt,
      dismissedPlayer: wt === 'run_out' && rng() < 0.25 ? state.nonStriker : state.striker,
      label: 'W',
    };
  }
  if (r < 0.38) return { runsOffBat: 0, extras: 0, extraType: null, totalRuns: 0, isLegal: true, isWicket: false, wicketType: null, dismissedPlayer: null, label: '0' };
  if (r < 0.68) return { runsOffBat: 1, extras: 0, extraType: null, totalRuns: 1, isLegal: true, isWicket: false, wicketType: null, dismissedPlayer: null, label: '1' };
  if (r < 0.79) return { runsOffBat: 2, extras: 0, extraType: null, totalRuns: 2, isLegal: true, isWicket: false, wicketType: null, dismissedPlayer: null, label: '2' };
  if (r < 0.92) return { runsOffBat: 4, extras: 0, extraType: null, totalRuns: 4, isLegal: true, isWicket: false, wicketType: null, dismissedPlayer: null, label: '4' };
  return { runsOffBat: 6, extras: 0, extraType: null, totalRuns: 6, isLegal: true, isWicket: false, wicketType: null, dismissedPlayer: null, label: '6' };
}
