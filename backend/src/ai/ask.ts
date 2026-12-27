import { telemetry } from '../lib/telemetry.js';
import type { BallEvent, MatchScoreboard } from '../domain/types.js';
import { TEAM_AUSTRALIA, TEAM_INDIA } from '../domain/teams.js';
import { callGemini } from './gemini.js';
import { verifyNumericCitations } from './numericVerifier.js';
import {
  toolBoundariesAndExtras,
  toolCurrentCrease,
  toolMatchSummary,
  toolOverBreakdown,
  toolPartnerships,
  toolPlayerStats,
  toolTopBowlers,
  toolTopScorers,
  toolTurningPoint,
  toolWickets,
  type AskToolResult,
} from './askTools.js';

export interface AskMatchResponse {
  answer: string;
  grounded: boolean;
  refused: boolean;
  toolsUsed: string[];
  citations: number[];
  verifierPassed: boolean;
  verifierReason?: string;
}

const OUT_OF_SCOPE_PATTERNS: Array<{ rx: RegExp; reason: string }> = [
  { rx: /\b(weather|rain|humidity|temperature|wind|forecast|cloudy|sunny)\b/i, reason: 'weather conditions' },
  { rx: /\b(speed gun|km\/?h|kmph|mph|how fast|bowling speed|pace in km|ball speed)\b/i, reason: 'bowling speed-gun telemetry' },
  { rx: /\b(pitch report|dew factor|soil|grass|crack)\b/i, reason: 'pitch conditions' },
  { rx: /\b(umpire|referee|tv umpire|third umpire|commentator name|crowd attendance|ticket)\b/i, reason: 'off-field broadcast metadata' },
  { rx: /\b(ipl|world cup|2011|2019|2023|2024|career|all-time|odi record|test match|history|sachin|dhoni|dravid|ponting|rank|icc)\b/i, reason: 'historical or external cricket stats' },
  { rx: /\b(who will win|predict the winner|betting|odds|stock|crypto|recipe|poem|joke|president|capital of)\b/i, reason: 'predictions or unrelated topics' },
  { rx: /\b(age|birthday|born|height|weight|salary|net worth|wife|family|centuries|batting average|nationality|jersey number|ranking|injury|distance|speed)\b/i, reason: 'player biography or unavailable measurements' },
  { rx: /\b(toss|won the toss|coin flip)\b/i, reason: 'toss details' },
];

const ALL_PLAYER_NAMES = Array.from(
  new Set([
    ...TEAM_INDIA.batters,
    ...TEAM_INDIA.bowlers,
    ...TEAM_AUSTRALIA.batters,
    ...TEAM_AUSTRALIA.bowlers,
  ])
);

function findMentionedPlayer(question: string): string | null {
  const q = question.toLowerCase();
  for (const fullName of ALL_PLAYER_NAMES) {
    if (q.includes(fullName.toLowerCase())) return fullName;
    const parts = fullName.toLowerCase().split(' ');
    const last = parts[parts.length - 1];
    if (last.length >= 4 && new RegExp(`\\b${last}\\b`, 'i').test(question)) {
      return fullName;
    }
  }
  return null;
}

/**
 * 4-Layer Anti-Hallucination Pipeline for "Ask the Match" (M6b):
 *   1. Deterministic Out-of-Scope Refusal Guard (weather, speed gun, historical trivia, unbowled overs)
 *   2. Deterministic SQL/Prisma-derived Aggregation Tools (LLM never does arithmetic!)
 *   3. Low-temp Gemini phrasing ONLY (temperature: 0.1)
 *   4. Post-generation Entity-Bound Numeric Citation Verifier v2 (catches invented AND swapped numbers!)
 */
export async function answerMatchQuestion(
  question: string,
  scoreboard: MatchScoreboard,
  cycleBalls: BallEvent[]
): Promise<AskMatchResponse> {
  const trimmed = question.trim();

  // Layer 1: Out-of-scope refusal guard
  for (const rule of OUT_OF_SCOPE_PATTERNS) {
    if (rule.rx.test(trimmed)) {
      telemetry.ai.askRefused += 1;
      return {
        answer: `I can't answer questions about ${rule.reason} — I only have verified ball-by-ball data stored for this live match.`,
        grounded: false,
        refused: true,
        toolsUsed: [],
        citations: [],
        verifierPassed: true,
      };
    }
  }

  // Check if user asks about a future / unbowled over explicitly (e.g. "over 18" in a 5-over match)
  const overMatch = trimmed.match(/\bover\s*(\d+)\b/i);
  const requestedOver = overMatch ? Number.parseInt(overMatch[1], 10) : undefined;
  if (requestedOver !== undefined && (requestedOver < 1 || requestedOver > scoreboard.startedOver)) {
    telemetry.ai.askRefused += 1;
    return {
      answer: 'I only have data for overs already bowled in this innings.',
      grounded: false,
      refused: true,
      toolsUsed: [],
      citations: [],
      verifierPassed: true,
    };
  }

  if (cycleBalls.length === 0) {
    telemetry.ai.askRefused += 1;
    return {
      answer: 'No deliveries have been bowled yet in this match cycle — ask again once the first ball is recorded.',
      grounded: false,
      refused: true,
      toolsUsed: [],
      citations: [],
      verifierPassed: true,
    };
  }

  // Layer 2: Deterministic Tool Selection & Execution
  const qLower = trimmed.toLowerCase();
  let toolResult: AskToolResult;

  const mentionedPlayer = findMentionedPlayer(trimmed);
  if (requestedOver !== undefined) {
    toolResult = toolOverBreakdown(scoreboard, cycleBalls, requestedOver);
  } else if (mentionedPlayer && !/\b(top scorer|highest scorer|most runs|leading scorer|best bowler|most wickets|leading wicket)\b/i.test(qLower)) {
    toolResult = toolPlayerStats(scoreboard, cycleBalls, mentionedPlayer);
  } else if (/\b(who is batting|currently batting|on strike|at the crease|who is bowling|current bowler|current batter|who'?s batting|who'?s bowling)\b/i.test(qLower)) {
    toolResult = toolCurrentCrease(scoreboard, cycleBalls);
  } else if (/\b(fours?|sixes|boundaries|boundary|extras?|how many 4s|how many 6s)\b/i.test(qLower)) {
    toolResult = toolBoundariesAndExtras(scoreboard, cycleBalls);
  } else if (/\b(top scorers?|highest scorers?|most runs|leading scorers?|orange cap|who is leading.*bat|batting leader)\b/i.test(qLower)) {
    toolResult = toolTopScorers(scoreboard, cycleBalls);
  } else if (/\b(best bowlers?|top bowlers?|most wickets|leading wicket[- ]?takers?|purple cap|bowling leader|who took the most)\b/i.test(qLower)) {
    toolResult = toolTopBowlers(scoreboard, cycleBalls);
  } else if (/\b(wickets?|out|dismissed|dismissals?|fall of wickets?|who got out|fow)\b/i.test(qLower)) {
    toolResult = toolWickets(scoreboard, cycleBalls);
  } else if (/\b(last over|this over|current over|over breakdown|previous over)\b/i.test(qLower)) {
    const previous = /\b(last|previous) over\b/i.test(qLower);
    toolResult = toolOverBreakdown(scoreboard, cycleBalls, previous ? 'previous' : undefined);
  } else if (/\b(partnerships?|stand)\b/i.test(qLower)) {
    toolResult = toolPartnerships(scoreboard, cycleBalls);
  } else if (/\b(turning point|what changed|changed the match|changed the game|shifted|momentum|biggest swing|game changer|key moment|decisive moment|crucial ball)\b/i.test(qLower)) {
    toolResult = toolTurningPoint(scoreboard, cycleBalls);
  } else if (/\b(score|summary|status|who is winning|target|required|run rate|rrr|crr|update|situation)\b/i.test(qLower)) {
    toolResult = toolMatchSummary(scoreboard, cycleBalls);
  } else {
    // Unknown / unrelated question: refuse honestly rather than guessing!
    telemetry.ai.askRefused += 1;
    return {
      answer:
        "I don't have stored match data to answer that reliably. Try asking about the top scorer, top bowler, wickets, current score, partnership, turning point, or a specific over/player.",
      grounded: false,
      refused: true,
      toolsUsed: [],
      citations: [],
      verifierPassed: true,
    };
  }

  if (toolResult.data.found === false) {
    telemetry.ai.askRefused += 1;
    return { answer: toolResult.fallbackAnswer, refused: true, grounded: false,
      toolsUsed: [toolResult.toolName], citations: [], verifierPassed: true };
  }

  // Only complete, server-rendered facts can be selected. Even a syntactically
  // valid number can be assigned to the wrong metric in free-form prose.
  const facts = toolResult.fallbackAnswer.split(/(?<=\.)\s+/);
  // Layer 3: Let Gemini select a concise or detailed answer.
  const draft = await callGemini({
    systemInstruction:
      'Answer the question by copying the first verified sentence exactly. Include subsequent sentences verbatim only when relevant. No additional words or formatting.',
    prompt: `Question: ${trimmed}\nVerified Tool (${toolResult.toolName}) JSON:\n${JSON.stringify(facts)}`,
    temperature: 0.1,
    maxOutputTokens: 110,
  });

  if (draft) {
    const cleanDraft = draft.replace(/\s+/g, ' ').trim();
    // Layer 4: Post-Generation Entity-Bound Numeric Citation Verifier v2
    const check = verifyNumericCitations({
      draft: cleanDraft,
      toolData: toolResult.data,
      entityFacts: toolResult.entityFacts,
      globalAllowedNumbers: toolResult.globalAllowedNumbers,
    });

    const isExact = facts.some((_, i) => facts.slice(0, i + 1).join(' ') === cleanDraft);
    if (check.ok && isExact && (toolResult.toolName !== 'get_match_summary' || cleanDraft === toolResult.fallbackAnswer)) {
      telemetry.ai.askGrounded += 1;
      return {
        answer: cleanDraft,
        grounded: true,
        refused: false,
        toolsUsed: [toolResult.toolName],
        citations: toolResult.citations,
        verifierPassed: true,
      };
    }

    // Verifier caught an invented OR swapped number! Discard draft & fall back to exact DB template.
    telemetry.ai.askVerifierCatches += 1;
    if (check.reason === 'entity_swap') {
      telemetry.ai.entitySwapCatches += 1;
    }
    telemetry.ai.askGrounded += 1;
    return {
      answer: toolResult.fallbackAnswer,
      grounded: true,
      refused: false,
      toolsUsed: [toolResult.toolName],
      citations: toolResult.citations,
      verifierPassed: false,
      verifierReason: check.reason ?? 'unverified_phrase',
    };
  }

  // Gemini unavailable / circuit open -> exact verified DB answer
  telemetry.ai.askGrounded += 1;
  return {
    answer: toolResult.fallbackAnswer,
    grounded: true,
    refused: false,
    toolsUsed: [toolResult.toolName],
    citations: toolResult.citations,
    verifierPassed: true,
  };
}
