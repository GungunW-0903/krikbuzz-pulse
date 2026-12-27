import { isBowlerWicket } from '../domain/cricket.js';
import type { BallEvent, MatchScoreboard } from '../domain/types.js';
import type { EntityFact } from './numericVerifier.js';

export interface AskToolResult {
  toolName: string;
  data: Record<string, unknown>;
  entityFacts: EntityFact[];
  globalAllowedNumbers: number[];
  citations: number[]; // Ball seq numbers backing this answer
  fallbackAnswer: string;
}

function lastBallSeqs(balls: BallEvent[], limit = 4): number[] {
  return balls.slice(-limit).map((b) => b.seq);
}

export function toolTopScorers(scoreboard: MatchScoreboard, balls: BallEvent[]): AskToolResult {
  const allBatters = scoreboard.inningsCards.flatMap((c) =>
    c.batters.map((b) => ({ ...b, innings: c.innings, team: c.battingTeam }))
  );
  const sorted = [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls);
  const top = sorted.slice(0, 3);

  if (top.length === 0 || top[0].runs === 0) {
    return {
      toolName: 'get_top_scorers',
      data: { topScorers: [], totalBalls: balls.length },
      entityFacts: [],
      globalAllowedNumbers: [0, 1, 2, 3],
      citations: lastBallSeqs(balls, 2),
      fallbackAnswer: 'No batter has scored a run yet in this cycle.',
    };
  }

  const leader = top[0];
  const leaderSeqs = balls
    .filter((b) => b.striker === leader.name && b.runsOffBat > 0)
    .slice(-4)
    .map((b) => b.seq);

  const entityFacts: EntityFact[] = top.map((b) => ({
    name: b.name,
    allowedNumbers: [b.runs, b.balls, b.fours, b.sixes, b.strikeRate, b.innings],
  }));

  const runnerUpText = top[1]
    ? ` Next is ${top[1].name} with ${top[1].runs} runs (${top[1].balls} balls).`
    : '';

  return {
    toolName: 'get_top_scorers',
    data: {
      topScorers: top.map((b) => ({
        name: b.name,
        team: b.team,
        innings: b.innings,
        runs: b.runs,
        balls: b.balls,
        fours: b.fours,
        sixes: b.sixes,
        strikeRate: b.strikeRate,
      })),
    },
    entityFacts,
    globalAllowedNumbers: [1, 2, 3, scoreboard.currentInnings],
    citations: leaderSeqs.length > 0 ? leaderSeqs : lastBallSeqs(balls, 3),
    fallbackAnswer: `${leader.name} (${leader.team}) is the top scorer with ${leader.runs} runs off ${leader.balls} balls (SR ${leader.strikeRate}, ${leader.fours} fours, ${leader.sixes} sixes).${runnerUpText}`,
  };
}

export function toolTopBowlers(scoreboard: MatchScoreboard, balls: BallEvent[]): AskToolResult {
  // Only rank bowlers who have actually delivered a ball — a newly listed 0-ball
  // bowler starts at economy 0.0 and would otherwise beat the actual bowler!
  const allBowlers = scoreboard.inningsCards.flatMap((c) =>
    c.bowlers
      .filter((bw) => bw.legalBalls > 0 || bw.runs > 0)
      .map((bw) => ({ ...bw, innings: c.innings, team: c.bowlingTeam }))
  );
  const sorted = [...allBowlers].sort(
    (a, b) =>
      b.wickets - a.wickets ||
      (b.legalBalls > 0 ? 1 : 0) - (a.legalBalls > 0 ? 1 : 0) ||
      a.economy - b.economy ||
      b.legalBalls - a.legalBalls ||
      a.runs - b.runs
  );
  const top = sorted.slice(0, 3);

  if (top.length === 0) {
    return {
      toolName: 'get_top_bowlers',
      data: { topBowlers: [] },
      entityFacts: [],
      globalAllowedNumbers: [0],
      citations: [],
      fallbackAnswer: 'No deliveries have been bowled yet in this match cycle.',
    };
  }

  const leader = top[0];
  const wicketSeqs = balls
    .filter((b) => b.innings === leader.innings && b.bowler === leader.name && isBowlerWicket(b))
    .slice(-4)
    .map((b) => b.seq);

  const entityFacts: EntityFact[] = top.map((bw) => ({
    name: bw.name,
    allowedNumbers: [bw.wickets, bw.runs, Number(bw.oversDisplay), bw.economy, bw.dots, bw.innings],
  }));

  return {
    toolName: 'get_top_bowlers',
    data: {
      topBowlers: top.map((bw) => ({
        name: bw.name,
        team: bw.team,
        wickets: bw.wickets,
        runs: bw.runs,
        overs: bw.oversDisplay,
        economy: bw.economy,
        dots: bw.dots,
      })),
    },
    entityFacts,
    globalAllowedNumbers: [1, 2, 3],
    citations: wicketSeqs,
    fallbackAnswer: `${leader.name} (${leader.team}) leads the bowling with ${leader.wickets} wicket${leader.wickets === 1 ? '' : 's'} for ${leader.runs} runs in ${leader.oversDisplay} overs (Econ ${leader.economy}).`,
  };
}

export function toolWickets(scoreboard: MatchScoreboard, balls: BallEvent[]): AskToolResult {
  const wicketBalls = balls.filter((b) => b.isWicket);
  if (wicketBalls.length === 0) {
    return {
      toolName: 'get_wickets',
      data: { totalWickets: 0, wickets: [] },
      entityFacts: [],
      globalAllowedNumbers: [0],
      citations: lastBallSeqs(balls, 2),
      fallbackAnswer: 'Zero wickets have fallen so far in this match cycle.',
    };
  }

  const recent = wicketBalls.slice(-5).map((b) => ({
    seq: b.seq,
    innings: b.innings,
    overs: b.oversDisplay,
    batter: b.dismissed ?? b.striker,
    bowler: b.bowler,
    kind: b.wicketKind ?? 'out',
    score: `${b.inningsRuns}/${b.inningsWickets}`,
  }));

  const last = recent[recent.length - 1];
  const dismissal = last.kind === 'run out' ? `${last.batter} was run out` : `${last.batter} (${last.kind}) dismissed by ${last.bowler}`;
  return {
    toolName: 'get_wickets',
    data: {
      totalWickets: wicketBalls.length,
      wickets: recent,
    },
    entityFacts: recent.map((w) => ({
      name: w.batter,
      allowedNumbers: [w.innings, Number(w.overs), w.seq],
    })),
    globalAllowedNumbers: [wicketBalls.length, 1, 2, scoreboard.currentInnings],
    citations: wicketBalls.slice(-5).map((b) => b.seq),
    fallbackAnswer: `${wicketBalls.length} wicket${wicketBalls.length === 1 ? '' : 's'} fallen so far. Latest: ${dismissal} at ${last.overs} overs (score ${last.score}).`,
  };
}

export function toolOverBreakdown(
  scoreboard: MatchScoreboard,
  balls: BallEvent[],
  requestedOver?: number | 'previous'
): AskToolResult {
  const currentCard = scoreboard.inningsCards.find((c) => c.innings === scoreboard.currentInnings);
  const overs = currentCard?.overs ?? [];

  if (overs.length === 0) {
    return {
      toolName: 'get_over_breakdown',
      data: { found: false, overs: [] },
      entityFacts: [],
      globalAllowedNumbers: [0],
      citations: [],
      fallbackAnswer: 'No overs have started yet in this innings.',
    };
  }

  const latest = overs[overs.length - 1];
  let overNumber = typeof requestedOver === 'number' ? requestedOver : latest.over;
  if (requestedOver === 'previous' && scoreboard.status === 'live' && !latest.complete) {
    overNumber -= 1;
  }
  const targetOver = overs.find((over) => over.over === overNumber);
  if (!targetOver) {
    return {
      toolName: 'get_over_breakdown',
      data: { found: false, requestedOver, availableOvers: overs.map((o) => o.over) },
      entityFacts: [],
      globalAllowedNumbers: [scoreboard.currentInnings],
      citations: [],
      fallbackAnswer: requestedOver === 'previous'
        ? 'No over has finished yet in this innings.'
        : `Over ${requestedOver} has not been bowled yet in innings ${scoreboard.currentInnings}.`,
    };
  }

  const overSeqs = balls
    .filter((b) => b.innings === targetOver.innings && b.over === targetOver.over)
    .map((b) => b.seq);

  return {
    toolName: 'get_over_breakdown',
    data: {
      innings: targetOver.innings,
      over: targetOver.over,
      runs: targetOver.runs,
      wickets: targetOver.wickets,
      legalBalls: targetOver.legalBalls,
      bucket: targetOver.bucket,
      complete: targetOver.complete,
    },
    entityFacts: [],
    globalAllowedNumbers: [targetOver.innings, targetOver.over, targetOver.runs, targetOver.wickets, targetOver.legalBalls],
    citations: overSeqs,
    fallbackAnswer: `In innings ${targetOver.innings}, over ${targetOver.over} produced ${targetOver.runs} run${targetOver.runs === 1 ? '' : 's'} and ${targetOver.wickets} wicket${targetOver.wickets === 1 ? '' : 's'} (${targetOver.legalBalls} legal ball${targetOver.legalBalls === 1 ? '' : 's'}, bucket ${targetOver.bucket}).`,
  };
}

export function toolPlayerStats(
  scoreboard: MatchScoreboard,
  balls: BallEvent[],
  playerName: string
): AskToolResult {
  const lower = playerName.toLowerCase();
  const batter = scoreboard.inningsCards
    .flatMap((c) => c.batters)
    .find((b) => b.name.toLowerCase().includes(lower));
  const bowler = scoreboard.inningsCards
    .flatMap((c) => c.bowlers)
    .find((bw) => bw.name.toLowerCase().includes(lower));

  if (!batter && !bowler) {
    return {
      toolName: 'get_player_stats',
      data: { player: playerName, found: false },
      entityFacts: [],
      globalAllowedNumbers: [],
      citations: lastBallSeqs(balls, 2),
      fallbackAnswer: `I don't have any recorded deliveries yet for ${playerName} in this match cycle.`,
    };
  }

  const targetName = batter?.name ?? bowler!.name;
  const relSeqs = balls
    .filter((b) => b.striker === targetName || b.bowler === targetName || b.dismissed === targetName)
    .slice(-4)
    .map((b) => b.seq);

  const parts: string[] = [];
  const nums: number[] = [];
  if (batter) {
    parts.push(
      `Batting: ${batter.runs} runs off ${batter.balls} balls (${batter.fours} fours, ${batter.sixes} sixes, SR ${batter.strikeRate})`
    );
    nums.push(batter.runs, batter.balls, batter.fours, batter.sixes, batter.strikeRate);
  }
  if (bowler) {
    parts.push(
      `Bowling: ${bowler.wickets} wickets for ${bowler.runs} runs in ${bowler.oversDisplay} overs (Econ ${bowler.economy}, ${bowler.dots} dots)`
    );
    nums.push(bowler.wickets, bowler.runs, Number(bowler.oversDisplay), bowler.economy, bowler.dots);
  }

  return {
    toolName: 'get_player_stats',
    data: {
      player: targetName,
      batting: batter ?? null,
      bowling: bowler ?? null,
    },
    entityFacts: [{ name: targetName, allowedNumbers: nums }],
    globalAllowedNumbers: [],
    citations: relSeqs,
    fallbackAnswer: `${targetName} — ${parts.join('. ')}.`,
  };
}

export function toolPartnerships(scoreboard: MatchScoreboard, balls: BallEvent[]): AskToolResult {
  const card =
    scoreboard.inningsCards.find((c) => c.innings === scoreboard.currentInnings) ?? scoreboard.inningsCards[0];
  const cp = card?.currentPartnership ?? { runs: 0, balls: 0, batters: [] };

  return {
    toolName: 'get_partnerships',
    data: {
      innings: card?.innings ?? scoreboard.currentInnings,
      runs: cp.runs,
      balls: cp.balls,
      batters: cp.batters,
    },
    entityFacts: [],
    globalAllowedNumbers: [cp.runs, cp.balls, scoreboard.currentInnings],
    citations: lastBallSeqs(balls, 4),
    fallbackAnswer: `The current partnership (${cp.batters.join(' & ') || 'unassigned'}) has added ${cp.runs} runs in ${cp.balls} legal balls.`,
  };
}

export function toolTurningPoint(scoreboard: MatchScoreboard, _balls: BallEvent[]): AskToolResult {
  const tp = scoreboard.turningPoint;
  if (!tp) {
    return {
      toolName: 'get_turning_point',
      data: { found: false },
      entityFacts: [],
      globalAllowedNumbers: [],
      citations: [],
      fallbackAnswer: 'No turning point has been recorded yet — ask again after a wicket or boundary swings momentum.',
    };
  }

  const sign = tp.deltaWinProb > 0 ? '+' : '';
  const teamNote = scoreboard.teamA ? ` for ${scoreboard.teamA}` : '';
  return {
    toolName: 'get_turning_point',
    data: {
      seq: tp.seq,
      innings: tp.innings,
      overs: tp.oversDisplay,
      label: tp.label,
      deltaWinProb: tp.deltaWinProb,
      teamA: scoreboard.teamA ?? null,
      headline: tp.headline,
    },
    entityFacts: [],
    globalAllowedNumbers: [
      tp.seq,
      tp.innings,
      Number(tp.oversDisplay),
      tp.deltaWinProb,
      Math.abs(tp.deltaWinProb),
    ],
    citations: [tp.seq],
    fallbackAnswer: `Turning point: ${tp.headline} at ${tp.oversDisplay} ov in innings ${tp.innings} (Δ Win Prob ${sign}${tp.deltaWinProb}%${teamNote}, delivery #${tp.seq}).`,
  };
}

export function toolCurrentCrease(scoreboard: MatchScoreboard, balls: BallEvent[]): AskToolResult {
  const striker = scoreboard.striker;
  const nonStriker = scoreboard.nonStriker;
  const bowler = scoreboard.currentBowler;

  if (!striker && !nonStriker && !bowler) {
    return {
      toolName: 'get_current_crease',
      data: { found: false },
      entityFacts: [],
      globalAllowedNumbers: [],
      citations: [],
      fallbackAnswer: 'No players are currently at the crease in this match state.',
    };
  }

  const parts: string[] = [];
  const entityFacts: EntityFact[] = [];
  if (striker) {
    parts.push(`${striker.name} (${striker.runs} off ${striker.balls}) is on strike`);
    entityFacts.push({ name: striker.name, allowedNumbers: [striker.runs, striker.balls] });
  }
  if (nonStriker) {
    parts.push(`${nonStriker.name} (${nonStriker.runs} off ${nonStriker.balls}) is at the non-striker's end`);
    entityFacts.push({ name: nonStriker.name, allowedNumbers: [nonStriker.runs, nonStriker.balls] });
  }
  if (bowler) {
    parts.push(`${bowler.name} is bowling (${bowler.wickets}/${bowler.runs} in ${bowler.oversDisplay} ov)`);
    entityFacts.push({ name: bowler.name, allowedNumbers: [bowler.wickets, bowler.runs, Number(bowler.oversDisplay)] });
  }

  return {
    toolName: 'get_current_crease',
    data: {
      striker: striker ? { name: striker.name, runs: striker.runs, balls: striker.balls } : null,
      nonStriker: nonStriker ? { name: nonStriker.name, runs: nonStriker.runs, balls: nonStriker.balls } : null,
      bowler: bowler ? { name: bowler.name, wickets: bowler.wickets, runs: bowler.runs, overs: bowler.oversDisplay } : null,
    },
    entityFacts,
    globalAllowedNumbers: [scoreboard.currentInnings],
    citations: lastBallSeqs(balls, 2),
    fallbackAnswer: `${parts.join('. ')}.`,
  };
}

export function toolBoundariesAndExtras(scoreboard: MatchScoreboard, balls: BallEvent[]): AskToolResult {
  const card =
    scoreboard.inningsCards.find((c) => c.innings === scoreboard.currentInnings) ?? scoreboard.inningsCards[0];
  const fours = card?.fours ?? 0;
  const sixes = card?.sixes ?? 0;
  const extras = card?.extras ?? 0;
  const totalBoundaries = fours + sixes;
  const matchFours = scoreboard.inningsCards.reduce((sum, c) => sum + c.fours, 0);
  const matchSixes = scoreboard.inningsCards.reduce((sum, c) => sum + c.sixes, 0);
  const matchExtras = scoreboard.inningsCards.reduce((sum, c) => sum + c.extras, 0);
  const boundarySeqs = balls
    .filter((b) => b.innings === (card?.innings ?? scoreboard.currentInnings) && (b.isBoundary || b.isSix))
    .slice(-4)
    .map((b) => b.seq);

  const multiNote =
    scoreboard.inningsCards.length > 1
      ? ` Match totals: ${matchFours} fours, ${matchSixes} sixes, and ${matchExtras} extras.`
      : '';

  return {
    toolName: 'get_boundaries_and_extras',
    data: {
      innings: card?.innings ?? scoreboard.currentInnings,
      fours,
      sixes,
      totalBoundaries,
      extras,
      matchFours,
      matchSixes,
      matchExtras,
    },
    entityFacts: [],
    globalAllowedNumbers: [
      scoreboard.currentInnings,
      fours,
      sixes,
      totalBoundaries,
      extras,
      matchFours,
      matchSixes,
      matchExtras,
    ],
    citations: boundarySeqs.length > 0 ? boundarySeqs : lastBallSeqs(balls, 2),
    fallbackAnswer: `In innings ${card?.innings ?? scoreboard.currentInnings}, ${card?.battingTeam ?? scoreboard.battingTeam} have hit ${fours} four${fours === 1 ? '' : 's'} and ${sixes} six${sixes === 1 ? '' : 'es'} (${totalBoundaries} boundaries) with ${extras} extra${extras === 1 ? '' : 's'}.${multiNote}`,
  };
}

export function toolMatchSummary(scoreboard: MatchScoreboard, balls: BallEvent[]): AskToolResult {
  const chasePart =
    scoreboard.status === 'innings_break' ? ` ${scoreboard.bowlingTeam} need ${scoreboard.target} to win.` :
    scoreboard.status === 'completed' ? ` ${scoreboard.resultText}.` :
    scoreboard.target !== null && scoreboard.runsNeeded !== null
      ? ` Target is ${scoreboard.target}; ${scoreboard.runsNeeded} needed from ${scoreboard.ballsRemaining} balls (RRR ${scoreboard.requiredRunRate ?? 0}).`
      : '';
  const tpPart = scoreboard.turningPoint
    ? ` Turning point: ${scoreboard.turningPoint.headline} (Δ Win Prob ${scoreboard.turningPoint.deltaWinProb > 0 ? '+' : ''}${scoreboard.turningPoint.deltaWinProb}%).`
    : '';
  const recentSeqs = lastBallSeqs(balls, 4);
  const citations = scoreboard.turningPoint
    ? Array.from(new Set([scoreboard.turningPoint.seq, ...recentSeqs]))
    : recentSeqs;

  return {
    toolName: 'get_match_summary',
    data: {
      battingTeam: scoreboard.battingTeam,
      bowlingTeam: scoreboard.bowlingTeam,
      innings: scoreboard.currentInnings,
      runs: scoreboard.runs,
      wickets: scoreboard.wickets,
      overs: scoreboard.oversDisplay,
      runRate: scoreboard.runRate,
      target: scoreboard.target,
      runsNeeded: scoreboard.runsNeeded,
      ballsRemaining: scoreboard.ballsRemaining,
      requiredRunRate: scoreboard.requiredRunRate,
      winProbTeamA: scoreboard.winProbTeamA,
      turningPointDelta: scoreboard.turningPoint?.deltaWinProb ?? null,
    },
    entityFacts: [],
    globalAllowedNumbers: [
      scoreboard.currentInnings,
      scoreboard.runs,
      scoreboard.wickets,
      Number(scoreboard.oversDisplay),
      scoreboard.runRate,
      ...(scoreboard.target !== null ? [scoreboard.target] : []),
      ...(scoreboard.runsNeeded !== null ? [scoreboard.runsNeeded] : []),
      scoreboard.ballsRemaining,
      ...(scoreboard.requiredRunRate !== null ? [scoreboard.requiredRunRate] : []),
      scoreboard.winProbTeamA,
      ...(scoreboard.turningPoint ? [Math.abs(scoreboard.turningPoint.deltaWinProb)] : []),
    ],
    citations,
    fallbackAnswer: `${scoreboard.battingTeam} are ${scoreboard.runs}/${scoreboard.wickets} in ${scoreboard.oversDisplay} overs (RR ${scoreboard.runRate}).${chasePart}${tpPart}`,
  };
}
