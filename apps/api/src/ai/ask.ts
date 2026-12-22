import type { AskResponseMeta } from '@krikbuzz/shared';
import { pool } from '../db/pool.js';
import { getLeaderboard, getMatchScoreboard } from '../services/matchService.js';
import { aiTelemetry, generateWithFallback } from './llm.js';
import { verifyDraftAgainstFacts } from './verifier.js';

export type AskIntent =
  | 'top_scorers'
  | 'bowling_figures'
  | 'current_score'
  | 'last_n_balls'
  | 'over_breakdown'
  | 'wickets_summary'
  | 'extras_breakdown'
  | 'prediction_standings'
  | 'out_of_scope';

const OUT_OF_SCOPE_RX =
  /\b(weather|rain|humidity|temperature|forecast|speed gun|km\/?h|kmph|mph|pitch report|umpire|toss|ipl|world cup|2011|2019|2023|2024|career|all-time|history|biography|born|age|wife|salary|net worth|sachin|dhoni|kohli|rohit|who will win|odds|betting|stock|crypto|recipe|joke|capital of)\b/i;

export function classifyIntent(question: string): AskIntent {
  const q = question.toLowerCase();
  if (OUT_OF_SCOPE_RX.test(q)) return 'out_of_scope';
  if (/\b(top scorer|highest scorer|most runs|leading batter|orange cap|who scored most)\b/i.test(q)) return 'top_scorers';
  if (/\b(bowler|bowling|most wickets|leading wicket|economy|figures|purple cap)\b/i.test(q)) return 'bowling_figures';
  if (/\b(last\s*\d+\s*balls|recent balls|previous balls|last few balls)\b/i.test(q)) return 'last_n_balls';
  if (/\b(over\s*\d+|this over|last over|current over|over breakdown)\b/i.test(q)) return 'over_breakdown';
  if (/\b(wicket|out|dismissed|fall of wicket|fow)\b/i.test(q)) return 'wickets_summary';
  if (/\b(extra|wide|no-?ball|noball)\b/i.test(q)) return 'extras_breakdown';
  if (/\b(leaderboard|standing|prediction|top fan|who is winning.*board)\b/i.test(q)) return 'prediction_standings';
  if (/\b(score|summary|status|run rate|rrr|crr|target|needed|situation|match)\b/i.test(q)) return 'current_score';
  return 'out_of_scope';
}

export async function answerAskTheMatch(
  matchId: string,
  question: string
): Promise<{ answer: string; meta: AskResponseMeta }> {
  const intent = classifyIntent(question);

  // Step 2: Hard refusal for out-of-scope questions (never extrapolate!)
  if (intent === 'out_of_scope') {
    return {
      answer:
        "I can only answer questions backed by this match's stored PostgreSQL data (top scorers, bowling figures, score, overs, wickets, extras, last balls, and prediction leaderboard).",
      meta: {
        intent: 'out_of_scope',
        seqRange: [],
        verified: true,
        factsUsed: {},
        source: 'refusal',
      },
    };
  }

  const mRes = await pool.query<{ current_cycle: number; overs_limit: number; last_seq: number }>(
    'SELECT current_cycle, overs_limit, last_seq FROM matches WHERE id = $1',
    [matchId]
  );
  if (mRes.rowCount === 0) {
    throw Object.assign(new Error('Match not found.'), { statusCode: 404 });
  }
  const { current_cycle: cycle, overs_limit: oversLimit } = mRes.rows[0];

  // Step 3: Deterministic PostgreSQL SQL aggregation tools (LLM NEVER counts raw balls!)
  let factsUsed: Record<string, unknown> = {};
  let templateAnswer = '';
  let seqRange: [number, number] | [] = [];
  let extraAllowedNumbers: number[] = [];

  if (intent === 'top_scorers') {
    const q = await pool.query<{
      striker: string;
      runs: string;
      balls: string;
      fours: string;
      sixes: string;
      min_seq: number;
      max_seq: number;
    }>(
      `SELECT striker,
              SUM(runs_off_bat)::text AS runs,
              COUNT(*) FILTER (WHERE extra_type IS DISTINCT FROM 'wide')::text AS balls,
              COUNT(*) FILTER (WHERE runs_off_bat = 4)::text AS fours,
              COUNT(*) FILTER (WHERE runs_off_bat = 6)::text AS sixes,
              MIN(seq) AS min_seq,
              MAX(seq) AS max_seq
       FROM balls
       WHERE match_id = $1 AND cycle = $2
       GROUP BY striker
       ORDER BY SUM(runs_off_bat) DESC, COUNT(*) ASC
       LIMIT 3`,
      [matchId, cycle]
    );
    const top = q.rows.map((r) => ({
      name: r.striker,
      runs: Number(r.runs),
      balls: Number(r.balls),
      fours: Number(r.fours),
      sixes: Number(r.sixes),
    }));
    factsUsed = { topScorers: top };
    if (top.length > 0) {
      seqRange = [Math.min(...q.rows.map((r) => r.min_seq)), Math.max(...q.rows.map((r) => r.max_seq))];
      templateAnswer = `${top[0].name} leads scoring with ${top[0].runs} runs off ${top[0].balls} balls (${top[0].fours} fours, ${top[0].sixes} sixes).`;
      if (top[1]) templateAnswer += ` Next: ${top[1].name} (${top[1].runs} off ${top[1].balls}).`;
    } else {
      templateAnswer = 'No deliveries recorded yet in this cycle.';
    }
  } else if (intent === 'bowling_figures') {
    const q = await pool.query<{
      bowler: string;
      wickets: string;
      runs: string;
      legal_balls: string;
      min_seq: number;
      max_seq: number;
    }>(
      `SELECT bowler,
              COUNT(*) FILTER (WHERE is_wicket AND wicket_type IS DISTINCT FROM 'run_out')::text AS wickets,
              SUM(total_runs)::text AS runs,
              COUNT(*) FILTER (WHERE is_legal)::text AS legal_balls,
              MIN(seq) AS min_seq,
              MAX(seq) AS max_seq
       FROM balls
       WHERE match_id = $1 AND cycle = $2
       GROUP BY bowler
       ORDER BY COUNT(*) FILTER (WHERE is_wicket AND wicket_type IS DISTINCT FROM 'run_out') DESC, SUM(total_runs) ASC
       LIMIT 3`,
      [matchId, cycle]
    );
    const bowlers = q.rows.map((r) => {
      const lb = Number(r.legal_balls);
      const runs = Number(r.runs);
      return {
        name: r.bowler,
        wickets: Number(r.wickets),
        runs,
        overs: `${Math.floor(lb / 6)}.${lb % 6}`,
        economy: lb > 0 ? Number(((runs * 6) / lb).toFixed(2)) : 0,
      };
    });
    factsUsed = { bowlers };
    if (bowlers.length > 0) {
      seqRange = [Math.min(...q.rows.map((r) => r.min_seq)), Math.max(...q.rows.map((r) => r.max_seq))];
      const b = bowlers[0];
      templateAnswer = `${b.name} leads the bowling with ${b.wickets} wicket${b.wickets === 1 ? '' : 's'} for ${b.runs} runs in ${b.overs} overs (Econ ${b.economy}).`;
    } else {
      templateAnswer = 'No balls have been bowled yet in this cycle.';
    }
  } else if (intent === 'last_n_balls') {
    const nMatch = question.match(/\b(\d+)\b/);
    const n = Math.min(12, Math.max(1, nMatch ? Number.parseInt(nMatch[1], 10) : 6));
    const q = await pool.query<{ seq: number; label: string; total_runs: number; bowler: string; striker: string }>(
      'SELECT seq, label, total_runs, bowler, striker FROM balls WHERE match_id = $1 AND cycle = $2 ORDER BY seq DESC LIMIT $3',
      [matchId, cycle, n]
    );
    const rows = q.rows.reverse();
    const total = rows.reduce((s, r) => s + r.total_runs, 0);
    factsUsed = { count: rows.length, totalRuns: total, labels: rows.map((r) => r.label) };
    extraAllowedNumbers = [rows.length, total];
    if (rows.length > 0) {
      seqRange = [rows[0].seq, rows[rows.length - 1].seq];
      templateAnswer = `Last ${rows.length} balls (#${rows[0].seq}–#${rows[rows.length - 1].seq}): ${rows.map((r) => r.label).join(' · ')} (${total} runs total).`;
    } else {
      templateAnswer = 'No deliveries recorded yet.';
    }
  } else if (intent === 'over_breakdown') {
    const ovMatch = question.match(/over\s*(\d+)/i);
    const reqOver = ovMatch ? Number.parseInt(ovMatch[1], 10) : undefined;
    if (reqOver && reqOver > oversLimit) {
      return {
        answer: `Over ${reqOver} exceeds this match's ${oversLimit}-over limit.`,
        meta: { intent: 'out_of_scope', seqRange: [], verified: true, factsUsed: {}, source: 'refusal' },
      };
    }
    const q = await pool.query<{ over_num: number; runs: string; wickets: string; min_seq: number; max_seq: number }>(
      reqOver
        ? `SELECT over_num, SUM(total_runs)::text AS runs, COUNT(*) FILTER (WHERE is_wicket)::text AS wickets, MIN(seq) AS min_seq, MAX(seq) AS max_seq
           FROM balls WHERE match_id = $1 AND cycle = $2 AND over_num = $3 GROUP BY over_num ORDER BY MAX(innings) DESC LIMIT 1`
        : `SELECT over_num, SUM(total_runs)::text AS runs, COUNT(*) FILTER (WHERE is_wicket)::text AS wickets, MIN(seq) AS min_seq, MAX(seq) AS max_seq
           FROM balls WHERE match_id = $1 AND cycle = $2 GROUP BY innings, over_num ORDER BY innings DESC, over_num DESC LIMIT 1`,
      reqOver ? [matchId, cycle, reqOver] : [matchId, cycle]
    );
    if (q.rowCount === 0) {
      templateAnswer = reqOver ? `Over ${reqOver} has not been bowled yet.` : 'No overs bowled yet.';
      factsUsed = { available: false };
    } else {
      const r = q.rows[0];
      factsUsed = { over: r.over_num, runs: Number(r.runs), wickets: Number(r.wickets) };
      seqRange = [r.min_seq, r.max_seq];
      templateAnswer = `Over ${r.over_num} produced ${r.runs} runs and ${r.wickets} wicket${Number(r.wickets) === 1 ? '' : 's'}.`;
    }
  } else if (intent === 'wickets_summary') {
    const q = await pool.query<{ seq: number; dismissed_player: string; bowler: string; wicket_type: string }>(
      'SELECT seq, dismissed_player, bowler, wicket_type FROM balls WHERE match_id = $1 AND cycle = $2 AND is_wicket = TRUE ORDER BY seq ASC',
      [matchId, cycle]
    );
    factsUsed = { totalWickets: q.rows.length, wickets: q.rows.slice(-5) };
    if (q.rows.length === 0) {
      templateAnswer = 'No wickets have fallen yet in this cycle.';
    } else {
      seqRange = [q.rows[0].seq, q.rows[q.rows.length - 1].seq];
      const last = q.rows[q.rows.length - 1];
      templateAnswer = `${q.rows.length} wicket${q.rows.length === 1 ? '' : 's'} fallen. Latest: ${last.dismissed_player} (${last.wicket_type}) off ${last.bowler}.`;
    }
  } else if (intent === 'extras_breakdown') {
    const q = await pool.query<{ wides: string; noballs: string; total_extras: string }>(
      `SELECT COUNT(*) FILTER (WHERE extra_type = 'wide')::text AS wides,
              COUNT(*) FILTER (WHERE extra_type = 'noball')::text AS noballs,
              COALESCE(SUM(extras), 0)::text AS total_extras
       FROM balls WHERE match_id = $1 AND cycle = $2`,
      [matchId, cycle]
    );
    const r = q.rows[0];
    factsUsed = { wides: Number(r.wides), noballs: Number(r.noballs), totalExtras: Number(r.total_extras) };
    templateAnswer = `Total extras: ${r.total_extras} (${r.wides} wides, ${r.noballs} no-balls).`;
  } else if (intent === 'prediction_standings') {
    const lb = await getLeaderboard(matchId);
    factsUsed = { leaderboard: lb.slice(0, 3) };
    templateAnswer =
      lb.length > 0
        ? `${lb[0].name} leads the prediction leaderboard with ${lb[0].points} points (${lb[0].exactHits} exact, ${lb[0].adjacentHits} adjacent).`
        : 'No predictions have been scored yet.';
  } else {
    const sb = await getMatchScoreboard(matchId);
    if (!sb) throw Object.assign(new Error('Match not found.'), { statusCode: 404 });
    factsUsed = {
      battingTeam: sb.battingTeam,
      runs: sb.runs,
      wickets: sb.wickets,
      overs: sb.overs,
      runRate: sb.runRate,
      target: sb.target,
      runsNeeded: sb.runsNeeded,
      ballsRemaining: sb.ballsRemaining,
      requiredRunRate: sb.requiredRunRate,
    };
    seqRange = sb.lastSeq > 0 ? [sb.lastSeq, sb.lastSeq] : [];
    const chase = sb.target !== null ? ` Target ${sb.target}, need ${sb.runsNeeded} off ${sb.ballsRemaining} balls (RRR ${sb.requiredRunRate ?? 0}).` : '';
    templateAnswer = `${sb.battingTeam} are ${sb.runs}/${sb.wickets} in ${sb.overs} overs (RR ${sb.runRate}).${chase}`;
  }

  // Step 4: Low-temp phrasing via Gemini / Groq fallback
  const llmRes = await generateWithFallback({
    system:
      'Rewrite the verified SQL facts JSON into 1 crisp factual sentence. Use ONLY numbers and player names present in the JSON. NEVER calculate, invent, or add outside facts.',
    prompt: `Question: ${question}\nFacts JSON: ${JSON.stringify(factsUsed)}`,
    temperature: 0.0,
    maxTokens: 90,
    timeoutMs: 2500,
  });

  if (llmRes) {
    // Step 5: Post-LLM Number + Proper-Name Verification Gate!
    const audit = verifyDraftAgainstFacts(llmRes.text, factsUsed, extraAllowedNumbers);
    if (audit.ok) {
      return {
        answer: llmRes.text.replace(/\s+/g, ' ').trim(),
        meta: {
          intent,
          seqRange,
          verified: true,
          factsUsed,
          source: 'sql+llm',
        },
      };
    }
    aiTelemetry.verificationRejects += 1;
    return {
      answer: templateAnswer,
      meta: {
        intent,
        seqRange,
        verified: true,
        factsUsed,
        source: 'sql-template',
        rejectedDraft: true,
      },
    };
  }

  return {
    answer: templateAnswer,
    meta: {
      intent,
      seqRange,
      verified: true,
      factsUsed,
      source: 'sql-template',
    },
  };
}
