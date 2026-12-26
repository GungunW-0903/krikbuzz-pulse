import type { InningsCard, InningsSummaryDTO } from '../domain/types.js';
import { telemetry } from '../lib/telemetry.js';
import { callGemini } from './gemini.js';
import { verifyNumericCitations, type EntityFact } from './numericVerifier.js';

/**
 * Generates an AI innings summary with a punchy headline and EXACTLY 3 grounded highlights (G2).
 * Enforces the same strict entity-bound numeric check and exact-fact guard as Ask so Gemini
 * can never invent stats OR assign a real number to the wrong player.
 */
export function prepareInningsSummary(card: InningsCard) {
  const activeBatters = card.batters.filter((b) => b.balls > 0 || b.runs > 0);
  const activeBowlers = card.bowlers.filter((bw) => bw.legalBalls > 0 || bw.runs > 0);
  const topBatter = [...activeBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const topBowler = [...activeBowlers].sort(
    (a, b) =>
      b.wickets - a.wickets ||
      (b.legalBalls > 0 ? 1 : 0) - (a.legalBalls > 0 ? 1 : 0) ||
      a.economy - b.economy ||
      b.legalBalls - a.legalBalls ||
      a.runs - b.runs
  )[0];
  const bestOver = [...card.overs].sort((a, b) => b.runs - a.runs)[0];

  const fallbackHighlights: string[] = [
    topBatter
      ? `${topBatter.name} anchored the innings with ${topBatter.runs} run${topBatter.runs === 1 ? '' : 's'} off ${topBatter.balls} ball${topBatter.balls === 1 ? '' : 's'} (SR ${topBatter.strikeRate}).`
      : `${card.battingTeam} posted ${card.runs}/${card.wickets} across ${card.oversDisplay} overs.`,
    topBowler
      ? `${topBowler.name} led the attack with ${topBowler.wickets} wicket${topBowler.wickets === 1 ? '' : 's'} for ${topBowler.runs} run${topBowler.runs === 1 ? '' : 's'} (Econ ${topBowler.economy}).`
      : `${card.bowlingTeam} conceded ${card.extras} extras in the innings.`,
    bestOver
      ? `Highest-scoring over was Over ${bestOver.over} (${bestOver.runs} run${bestOver.runs === 1 ? '' : 's'}, ${bestOver.wickets} wicket${bestOver.wickets === 1 ? '' : 's'}).`
      : `Boundary tally: ${card.fours} fours and ${card.sixes} sixes.`,
  ];

  const fallbackHeadline = `${card.battingTeam} finish on ${card.runs}/${card.wickets} (${card.oversDisplay} ov, RR ${card.runRate})`;

  const factData = {
    battingTeam: card.battingTeam,
    bowlingTeam: card.bowlingTeam,
    runs: card.runs,
    wickets: card.wickets,
    overs: card.oversDisplay,
    runRate: card.runRate,
    extras: card.extras,
    fours: card.fours,
    sixes: card.sixes,
    topBatter: topBatter
      ? { name: topBatter.name, runs: topBatter.runs, balls: topBatter.balls, sr: topBatter.strikeRate }
      : null,
    topBowler: topBowler
      ? { name: topBowler.name, wickets: topBowler.wickets, runs: topBowler.runs, economy: topBowler.economy }
      : null,
    bestOver: bestOver ? { over: bestOver.over, runs: bestOver.runs, wickets: bestOver.wickets } : null,
  };

  const entityFacts: EntityFact[] = [
    ...activeBatters.map((b) => ({
      name: b.name,
      allowedNumbers: [b.runs, b.balls, b.fours, b.sixes, b.strikeRate],
    })),
    ...activeBowlers.map((bw) => ({
      name: bw.name,
      allowedNumbers: [bw.wickets, bw.runs, Number(bw.oversDisplay), bw.economy, bw.dots],
    })),
  ];

  const fallback: InningsSummaryDTO = {
    innings: card.innings, battingTeam: card.battingTeam,
    score: `${card.runs}/${card.wickets}`, overs: card.oversDisplay,
    headline: fallbackHeadline, highlights: fallbackHighlights,
    source: 'fallback', createdAt: new Date().toISOString(),
  };
  return { fallback, factData, entityFacts };
}

export async function generateInningsSummary(card: InningsCard): Promise<InningsSummaryDTO> {
  return enrichInningsSummary(prepareInningsSummary(card));
}

export async function enrichInningsSummary({ fallback, factData, entityFacts }: ReturnType<typeof prepareInningsSummary>): Promise<InningsSummaryDTO> {
  const { headline: fallbackHeadline, highlights: fallbackHighlights } = fallback;
  const raw = await callGemini({
    systemInstruction:
      'Return strictly JSON: {"headline": string, "highlights": [string, string, string]}. Copy the provided verified headline and all 3 verified highlights verbatim without adding, editing, or swapping any number or player.',
    prompt: JSON.stringify({ headline: fallbackHeadline, highlights: fallbackHighlights, data: factData }),
    temperature: 0.1,
    maxOutputTokens: 220,
    jsonMode: true,
  });

  if (raw) {
    try {
      const parsed = JSON.parse(raw) as { headline?: string; highlights?: unknown };
      if (
        typeof parsed.headline === 'string' &&
        parsed.headline.trim().length > 5 &&
        Array.isArray(parsed.highlights) &&
        parsed.highlights.length === 3 &&
        parsed.highlights.every((h) => typeof h === 'string' && h.trim().length > 5)
      ) {
        const headline = parsed.headline.trim();
        const highlights = (parsed.highlights as string[]).map((h) => h.trim());
        const segments = [headline, ...highlights];
        const checks = segments.map((draft) =>
          verifyNumericCitations({
            draft,
            toolData: factData,
            entityFacts,
            globalAllowedNumbers: [fallback.innings],
          })
        );
        const failed = checks.find((c) => !c.ok);
        const exactHighlights = highlights.every((h) => fallbackHighlights.includes(h)) && new Set(highlights).size === 3;
        const exactHeadline = headline === fallbackHeadline;

        if (!failed && exactHeadline && exactHighlights) {
          return {
            ...fallback,
            headline,
            highlights,
            source: 'gemini',
            createdAt: new Date().toISOString(),
          };
        }

        telemetry.ai.askVerifierCatches += 1;
        if (failed?.reason === 'entity_swap') {
          telemetry.ai.entitySwapCatches += 1;
        }
      }
    } catch {
      // Fall back to deterministic verified summary below
    }
  }

  return fallback;
}
