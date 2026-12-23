export interface EntityFact {
  name: string;
  /** Last name / short alias allowed for matching inside clauses (e.g. "Kohli") */
  aliases?: string[];
  allowedNumbers: number[];
}

export interface NumericVerificationResult {
  ok: boolean;
  reason?: 'invented_number' | 'entity_swap';
  extractedNumbers: number[];
  unverifiedNumbers: number[];
  swappedClaims: Array<{ entity: string; number: number; allowedForEntity: number[] }>;
}

/**
 * Recursively collects every finite numeric value from an authoritative tool payload.
 */
export function collectAllowedNumbers(value: unknown, out = new Set<number>()): Set<number> {
  if (typeof value === 'number' && Number.isFinite(value)) {
    out.add(normalizeNumber(value));
    // Also permit rounded integer representation for decimals like SR 150.0 or 12.0
    if (Number.isInteger(value)) out.add(value);
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectAllowedNumbers(item, out);
    return out;
  }
  if (value && typeof value === 'object') {
    for (const val of Object.values(value as Record<string, unknown>)) {
      collectAllowedNumbers(val, out);
    }
  }
  return out;
}

function normalizeNumber(n: number): number {
  return Number(n.toFixed(2));
}

/**
 * Extracts standalone numeric tokens from prose (ignores things like "T20" format tag? No — keep strict!
 * Only strips explicit ordinals like "1st"/"2nd" innings if needed; callers include innings 1/2 in tool data).
 */
export function extractNumbers(text: string): number[] {
  const matches = text.match(/\b\d+(?:\.\d+)?\b/g);
  if (!matches) return [];
  return matches.map((m) => normalizeNumber(Number(m))).filter((n) => Number.isFinite(n));
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildEntityMatchers(fact: EntityFact): RegExp[] {
  const parts = fact.name.trim().split(/\s+/);
  const lastName = parts.length > 1 ? parts[parts.length - 1] : '';
  const candidates = [fact.name, ...(fact.aliases ?? []), ...(lastName.length >= 4 ? [lastName] : [])];
  return Array.from(new Set(candidates.map((c) => c.trim()).filter(Boolean))).map(
    (token) => new RegExp(`\\b${escapeRegExp(token)}\\b`, 'i')
  );
}

/**
 * Entity-Bound Numeric Citation Verifier v2:
 *
 * Layer A (Existence check):
 *   Every number in the LLM draft MUST exist in the authoritative tool output numbers.
 *   Catches fabricated / hallucinated stats (e.g. "78 runs" when nobody scored 78).
 *
 * Layer B (Entity-binding check — v2!):
 *   Splits draft into clauses on sentence/conjunction boundaries (`.`, `;`, `and`, `while`, `followed by`, `,`).
 *   If a clause references EXACTLY ONE known player entity and contains numbers,
 *   every number in that clause MUST appear in THAT player's `allowedNumbers` (or global
 *   structural numbers like over/innings markers passed via `globalAllowedNumbers`).
 *   Catches swapped stats (e.g. "Kohli scored 12 and Rohit scored 42" when Kohli=42, Rohit=12!).
 */
export function verifyNumericCitations(params: {
  draft: string;
  toolData: unknown;
  entityFacts?: EntityFact[];
  globalAllowedNumbers?: number[];
}): NumericVerificationResult {
  const { draft, toolData, entityFacts = [], globalAllowedNumbers = [] } = params;

  const allowedSet = collectAllowedNumbers(toolData);
  for (const g of globalAllowedNumbers) {
    allowedSet.add(normalizeNumber(g));
  }

  const extractedNumbers = extractNumbers(draft);
  const unverifiedNumbers: number[] = [];

  for (const num of extractedNumbers) {
    const intMatch = Math.abs(num - Math.round(num)) < 1e-6 && allowedSet.has(Math.round(num));
    if (!allowedSet.has(num) && !intMatch) {
      unverifiedNumbers.push(num);
    }
  }

  if (unverifiedNumbers.length > 0) {
    return {
      ok: false,
      reason: 'invented_number',
      extractedNumbers,
      unverifiedNumbers,
      swappedClaims: [],
    };
  }

  // Layer B: Entity-binding check across clauses
  const globalSet = new Set(globalAllowedNumbers.map(normalizeNumber));
  const compiled = entityFacts.map((fact) => ({
    fact,
    regexes: buildEntityMatchers(fact),
    allowed: new Set(fact.allowedNumbers.map(normalizeNumber)),
  }));

  const clauses = draft
    .split(/(?:\.\s+|;\s*|\bwhile\b|\band\b|\bfollowed by\b|,\s*(?=[A-Z]))/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const swappedClaims: NumericVerificationResult['swappedClaims'] = [];

  for (const clause of clauses) {
    const clauseNums = extractNumbers(clause);
    if (clauseNums.length === 0) continue;

    const matchedEntities = compiled.filter((c) => c.regexes.some((rx) => rx.test(clause)));
    if (matchedEntities.length !== 1) continue; // Only assert binding when clause unambiguously targets 1 player

    const target = matchedEntities[0];
    for (const num of clauseNums) {
      if (globalSet.has(num)) continue;
      const matchesEntity =
        target.allowed.has(num) ||
        (Math.abs(num - Math.round(num)) < 1e-6 && target.allowed.has(Math.round(num)));
      if (!matchesEntity) {
        // Check if this number actually belongs to a DIFFERENT entity (true swap signal)
        const belongsToOther = compiled.some(
          (other) => other.fact.name !== target.fact.name && other.allowed.has(num)
        );
        if (belongsToOther) {
          swappedClaims.push({
            entity: target.fact.name,
            number: num,
            allowedForEntity: target.fact.allowedNumbers,
          });
        }
      }
    }
  }

  if (swappedClaims.length > 0) {
    return {
      ok: false,
      reason: 'entity_swap',
      extractedNumbers,
      unverifiedNumbers: [],
      swappedClaims,
    };
  }

  return {
    ok: true,
    extractedNumbers,
    unverifiedNumbers: [],
    swappedClaims: [],
  };
}
