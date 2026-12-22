import crypto from 'node:crypto';
import type { ScoreboardSnapshot } from '@krikbuzz/shared';
import { pool } from '../db/pool.js';
import { broadcastEvent } from '../realtime/wsHub.js';
import { generateWithFallback } from './llm.js';
import { verifyDraftAgainstFacts } from './verifier.js';

/**
 * G2: Auto-generates an async grounded Innings Summary with EXACTLY 3 highlights
 * whenever Innings 1 or 2 concludes, persisted in `innings_summaries` & pushed over WS.
 */
export async function generateAndSaveInningsSummary(
  matchId: string,
  cycle: number,
  innings: 1 | 2,
  sb: ScoreboardSnapshot
): Promise<void> {
  const existing = await pool.query(
    'SELECT 1 FROM innings_summaries WHERE match_id = $1 AND cycle = $2 AND innings = $3',
    [matchId, cycle, innings]
  );
  if (existing.rowCount && existing.rowCount > 0) return;

  const topBat = [...sb.batters].sort((a, b) => b.runs - a.runs)[0];
  const topBowl = [...sb.bowlers].sort((a, b) => b.wickets - a.wickets || a.economy - b.economy)[0];
  const bestOver = [...sb.oversChart].sort((a, b) => b.runs - a.runs)[0];

  const headline = `${sb.battingTeam} finished ${sb.runs}/${sb.wickets} (${sb.overs} ov, RR ${sb.runRate})`;
  const fallbackHighlights = [
    topBat
      ? `${topBat.name} top-scored with ${topBat.runs} runs off ${topBat.balls} balls (SR ${topBat.strikeRate}).`
      : `${sb.battingTeam} posted ${sb.runs}/${sb.wickets}.`,
    topBowl
      ? `${topBowl.name} led with ${topBowl.wickets} wicket${topBowl.wickets === 1 ? '' : 's'} for ${topBowl.runs} runs (Econ ${topBowl.economy}).`
      : `${sb.bowlingTeam} kept scoring tight across ${sb.overs} overs.`,
    bestOver
      ? `Biggest over: Over ${bestOver.overNum} yielded ${bestOver.runs} runs (${bestOver.wickets} wicket${bestOver.wickets === 1 ? '' : 's'}).`
      : `Innings spanned ${sb.legalBalls} legal deliveries.`,
  ];

  const facts = { headline, runs: sb.runs, wickets: sb.wickets, overs: sb.overs, topBat, topBowl, bestOver };
  let highlights = fallbackHighlights;
  let source: 'llm' | 'fallback' = 'fallback';

  const llm = await generateWithFallback({
    system:
      'Summarize the innings using ONLY numbers and names in the JSON. Return strictly JSON: {"highlights": [string, string, string]} with EXACTLY 3 concise highlights.',
    prompt: JSON.stringify(facts),
    temperature: 0.1,
    maxTokens: 160,
    timeoutMs: 2500,
    jsonMode: true,
  });

  if (llm) {
    try {
      const parsed = JSON.parse(llm.text) as { highlights?: unknown };
      if (
        Array.isArray(parsed.highlights) &&
        parsed.highlights.length === 3 &&
        parsed.highlights.every((h) => typeof h === 'string' && h.trim().length > 5)
      ) {
        const audit = verifyDraftAgainstFacts((parsed.highlights as string[]).join(' '), facts);
        if (audit.ok) {
          highlights = (parsed.highlights as string[]).map((h) => h.trim());
          source = 'llm';
        }
      }
    } catch {
      // fall back cleanly
    }
  }

  await pool.query(
    `INSERT INTO innings_summaries (id, match_id, cycle, innings, headline, highlights, source)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
     ON CONFLICT (match_id, cycle, innings) DO NOTHING`,
    [`sum_${crypto.randomUUID().slice(0, 12)}`, matchId, cycle, innings, headline, JSON.stringify(highlights), source]
  );

  await broadcastEvent(matchId, {
    type: 'innings_summary',
    innings,
    cycle,
    headline,
    highlights,
    source,
  });
}
