import type { InningsCard, InningsSummaryDTO } from '../domain/types.js';
import { callGemini } from './gemini.js';
import { verifyNumericCitations } from './numericVerifier.js';

/**
 * Generates an AI innings summary with a punchy headline and EXACTLY 3 grounded highlights (G2).
 * Post-verified against the innings card JSON so zero numbers can be fabricated.
 */
export async function generateInningsSummary(card: InningsCard): Promise<InningsSummaryDTO> {
  const topBatter = [...card.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const topBowler = [...card.bowlers].sort((a, b) => b.wickets - a.wickets || a.economy - b.economy)[0];
  const bestOver = [...card.overs].sort((a, b) => b.runs - a.runs)[0];

  const fallbackHighlights: string[] = [
    topBatter
      ? `${topBatter.name} anchored the innings with ${topBatter.runs} runs off ${topBatter.balls} balls (SR ${topBatter.strikeRate}).`
      : `${card.battingTeam} posted ${card.runs}/${card.wickets} across ${card.oversDisplay} overs.`,
    topBowler
      ? `${topBowler.name} led the attack with ${topBowler.wickets} wicket${topBowler.wickets === 1 ? '' : 's'} for ${topBowler.runs} runs (Econ ${topBowler.economy}).`
      : `${card.bowlingTeam} conceded ${card.extras} extras in the innings.`,
    bestOver
      ? `Highest-scoring over was Over ${bestOver.over} (${bestOver.runs} runs, ${bestOver.wickets} wicket${bestOver.wickets === 1 ? '' : 's'}).`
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

  const raw = await callGemini({
    systemInstruction:
      'Summarize the completed cricket innings using ONLY numbers in the JSON. Return strictly JSON: {"headline": string, "highlights": [string, string, string]} with EXACTLY 3 concise highlights.',
    prompt: `Innings data JSON: ${JSON.stringify(factData)}`,
    temperature: 0.2,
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
        const combined = `${parsed.headline} ${(parsed.highlights as string[]).join(' ')}`;
        const check = verifyNumericCitations({
          draft: combined,
          toolData: factData,
          globalAllowedNumbers: [card.innings],
        });
        if (check.ok) {
          return {
            innings: card.innings,
            battingTeam: card.battingTeam,
            score: `${card.runs}/${card.wickets}`,
            overs: card.oversDisplay,
            headline: parsed.headline.trim(),
            highlights: (parsed.highlights as string[]).map((h) => h.trim()),
            source: 'gemini',
            createdAt: new Date().toISOString(),
          };
        }
      }
    } catch {
      // Fall back to deterministic verified summary below
    }
  }

  return {
    innings: card.innings,
    battingTeam: card.battingTeam,
    score: `${card.runs}/${card.wickets}`,
    overs: card.oversDisplay,
    headline: fallbackHeadline,
    highlights: fallbackHighlights,
    source: 'fallback',
    createdAt: new Date().toISOString(),
  };
}
