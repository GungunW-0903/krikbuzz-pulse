export interface VerificationAudit {
  ok: boolean;
  missingNumbers: number[];
  unknownNames: string[];
}

const COMMON_CAPITALIZED_WORDS = new Set([
  'The', 'This', 'That', 'There', 'These', 'Those', 'In', 'On', 'At', 'By', 'For', 'From', 'With',
  'And', 'Or', 'But', 'After', 'Before', 'During', 'Over', 'Overs', 'Innings', 'Run', 'Runs',
  'Ball', 'Balls', 'Wicket', 'Wickets', 'Six', 'Sixes', 'Four', 'Fours', 'Dot', 'Dots', 'Wide',
  'Wides', 'No', 'Extra', 'Extras', 'Total', 'Target', 'Score', 'Rate', 'Economy', 'Strike',
  'Current', 'Last', 'Top', 'Best', 'Leading', 'First', 'Second', 'Match', 'Final', 'Live',
  'Mumbai', 'Mavericks', 'Bengaluru', 'Blazers', 'No-ball', 'Free', 'Hit', 'Leaderboard',
  'Points', 'Exact', 'Adjacent', 'Accuracy', 'Zero', 'None', 'Currently', 'Right', 'Here',
  'Bowled', 'Caught', 'Stumped', 'Out', 'Not', 'So', 'Far', 'Next', 'Leads', 'Leading',
  'Mumbai Mavericks', 'Bengaluru Blazers', 'Marine Drive Oval',
]);

function collectNumbers(val: unknown, set = new Set<number>()): Set<number> {
  if (typeof val === 'number' && Number.isFinite(val)) {
    set.add(Number(val.toFixed(2)));
    if (Number.isInteger(val)) set.add(val);
    return set;
  }
  if (typeof val === 'string') {
    const nums = val.match(/\b\d+(?:\.\d+)?\b/g);
    if (nums) for (const n of nums) set.add(Number(Number(n).toFixed(2)));
    return set;
  }
  if (Array.isArray(val)) {
    for (const item of val) collectNumbers(item, set);
    return set;
  }
  if (val && typeof val === 'object') {
    for (const v of Object.values(val as Record<string, unknown>)) collectNumbers(v, set);
  }
  return set;
}

function collectAllowedNames(val: unknown, set = new Set<string>()): Set<string> {
  if (typeof val === 'string') {
    for (const tok of val.split(/[^A-Za-z]+/)) {
      if (tok.length >= 2) set.add(tok.toLowerCase());
    }
    return set;
  }
  if (Array.isArray(val)) {
    for (const item of val) collectAllowedNames(item, set);
    return set;
  }
  if (val && typeof val === 'object') {
    for (const v of Object.values(val as Record<string, unknown>)) collectAllowedNames(v, set);
  }
  return set;
}

/**
 * Post-LLM Verification Gate (M6b):
 * Regex-extracts EVERY number and EVERY capitalized proper name from the LLM draft.
 * If ANY number is missing from verified SQL facts OR an unknown proper name appears,
 * the draft is discarded and a deterministic SQL-template answer is returned instead.
 */
export function verifyDraftAgainstFacts(
  draft: string,
  factsUsed: Record<string, unknown>,
  extraAllowedNumbers: number[] = []
): VerificationAudit {
  const allowedNums = collectNumbers(factsUsed);
  for (const n of extraAllowedNumbers) allowedNums.add(Number(n.toFixed(2)));

  const numTokens = draft.match(/\b\d+(?:\.\d+)?\b/g) ?? [];
  const missingNumbers: number[] = [];
  for (const tok of numTokens) {
    const parsed = Number(Number(tok).toFixed(2));
    const intOk = Math.abs(parsed - Math.round(parsed)) < 1e-6 && allowedNums.has(Math.round(parsed));
    if (!allowedNums.has(parsed) && !intOk) {
      missingNumbers.push(parsed);
    }
  }

  const allowedNames = collectAllowedNames(factsUsed);
  const unknownNames: string[] = [];
  // Detect capitalized proper-name words inside sentences (skipping standard cricket terms)
  const capWords = draft.match(/\b[A-Z][a-z]{2,}\b/g) ?? [];
  for (const word of capWords) {
    if (COMMON_CAPITALIZED_WORDS.has(word)) continue;
    if (!allowedNames.has(word.toLowerCase())) {
      unknownNames.push(word);
    }
  }

  return {
    ok: missingNumbers.length === 0 && unknownNames.length === 0,
    missingNumbers: Array.from(new Set(missingNumbers)),
    unknownNames: Array.from(new Set(unknownNames)),
  };
}
