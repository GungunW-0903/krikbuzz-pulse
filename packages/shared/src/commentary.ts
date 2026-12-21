import type { BallEvent, CommentaryTone } from './types.js';

function lastName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return parts[parts.length - 1] || fullName;
}

/**
 * Deterministic Classic TV commentary using ONLY verified fields from this ball.
 * Serves as zero-quota Shield & LLM failure fallback (M6a).
 */
export function formatClassicCommentary(ball: BallEvent): string {
  const s = lastName(ball.striker);
  const b = lastName(ball.bowler);

  if (ball.isWicket) {
    const out = lastName(ball.dismissedPlayer ?? ball.striker);
    if (ball.wicketType === 'bowled') return `Clean bowled! ${b} shatters the stumps to remove ${out}.`;
    if (ball.wicketType === 'lbw') return `LBW! ${b} traps ${out} right in front of middle.`;
    if (ball.wicketType === 'stumped') return `Stumped! ${out} beaten by ${b} outside the crease.`;
    if (ball.wicketType === 'run_out') return `Run out! Mix-up costs ${out} their wicket off ${b}'s ball.`;
    return `Caught! ${out} holes out off ${b} for a key breakthrough.`;
  }
  if (ball.extraType === 'wide') return `Wide ball from ${b}, extra run conceded (+${ball.totalRuns}).`;
  if (ball.extraType === 'noball') {
    return ball.runsOffBat >= 4
      ? `No-ball punished! ${s} hits ${b} for ${ball.runsOffBat} (+${ball.extras} extra, free hit next).`
      : `Overstep by ${b}! No-ball for ${ball.totalRuns} total, free hit coming up.`;
  }
  if (ball.runsOffBat === 6) return `SIX! ${s} launches ${b} high into the stands.`;
  if (ball.runsOffBat === 4) return `FOUR! Crisp timing from ${s} off ${b} through the gap.`;
  if (ball.runsOffBat === 0) return `Dot ball. Tight line from ${b}, ${s} respects it.`;
  if (ball.runsOffBat === 1) return `${s} works ${b} into space for a single.`;
  return `${s} pushes ${b} into the outfield for ${ball.runsOffBat} runs.`;
}

/**
 * Deterministic Gully Hinglish radio-box commentary — ZERO LLM quota cost!
 * Filled strictly from verified ball fields so it can never hallucinate a stat.
 */
export function formatHinglishCommentary(ball: BallEvent): string {
  const s = lastName(ball.striker);
  const b = lastName(ball.bowler);

  if (ball.isWicket) {
    const out = lastName(ball.dismissedPlayer ?? ball.striker);
    if (ball.wicketType === 'bowled') return `DANDA UDAA DIYA! ${b} ne ${out} ko clean bowled kar diya!`;
    if (ball.wicketType === 'run_out') return `Are yaar! Galatfaimi aur ${out} run out — ${b} ki ball pe bada jhatka!`;
    return `GAYA BHAI! ${b} ko mili badi wicket, ${out} wapas pavilion!`;
  }
  if (ball.extraType === 'wide') return `Arre wide! ${b} line se bhatke, muft ka ${ball.totalRuns} run!`;
  if (ball.extraType === 'noball') {
    return ball.runsOffBat >= 4
      ? `NO-BALL pe dhamaka! ${s} ne ${ball.runsOffBat} maar diye — upar se Free Hit!`
      : `Pair line ke bahar! ${b} ki no-ball (+${ball.totalRuns}), ab Free Hit aa rahi hai!`;
  }
  if (ball.runsOffBat === 6) return `MAAR DIYA CHHAKKA! ${s} ne ${b} ko seedha stadium ke bahar bheja!`;
  if (ball.runsOffBat === 4) return `Kya shot hai! ${s} ka kadak chauka ${b} ke khilaaf!`;
  if (ball.runsOffBat === 0) return `Zabardast dot ball! ${b} ne ${s} ko baandh ke rakha.`;
  if (ball.runsOffBat === 1) return `Aaram se single liya ${s} ne ${b} ki ball pe, strike rotate!`;
  return `Badhiya running! ${s} ne ${b} ke over mein ${ball.runsOffBat} run bator liye.`;
}

export function formatBallCommentary(ball: BallEvent, tone: CommentaryTone): string {
  return tone === 'hinglish' ? formatHinglishCommentary(ball) : formatClassicCommentary(ball);
}
