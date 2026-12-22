import { aiTelemetry, generateWithFallback } from './llm.js';

const MAX_MESSAGES = 5;
const WINDOW_MS = 10_000;
const userBuckets = new Map<string, number[]>();

export interface RateLimitCheck {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

/**
 * True sliding-window rate limiter: max 5 messages per 10 seconds per user.
 * Defeats fixed-window edge bursts (e.g., 5 msgs at 9.9s + 5 msgs at 10.1s).
 */
export function checkChatRateLimit(userId: string, now = Date.now()): RateLimitCheck {
  const cutoff = now - WINDOW_MS;
  const active = (userBuckets.get(userId) ?? []).filter((ts) => ts > cutoff);

  if (active.length >= MAX_MESSAGES) {
    const retryAfterSec = Math.max(1, Math.ceil((active[0] + WINDOW_MS - now) / 1000));
    userBuckets.set(userId, active);
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  active.push(now);
  userBuckets.set(userId, active);
  return {
    allowed: true,
    remaining: Math.max(0, MAX_MESSAGES - active.length),
    retryAfterSec: 0,
  };
}

const FAST_ABUSE_PATTERNS: Array<{ rx: RegExp; reason: string }> = [
  {
    rx: /\b(fuck|fucking|motherfucker|mf|shit|bitch|bastard|asshole|dick|cock|cunt|slut|whore|idiot|moron|retard|stfu|kys|kill yourself)\b/i,
    reason: 'Profanity or personal insult detected by Third Umpire filter.',
  },
  {
    rx: /\b(chutiya|madarchod|behenchod|bhosdike|bkl|harami|kamina|gandu|randi|lodu|lauda)\b/i,
    reason: 'Abusive slang detected by Third Umpire filter.',
  },
  {
    rx: /\b(nigger|faggot|go die|hang yourself|i will kill you|bomb threat)\b/i,
    reason: 'Hate speech or violent threat detected.',
  },
  {
    rx: /\b(free crypto|telegram group|whatsapp me|guaranteed profit|match fixing tip|bit\.ly\/)\b/i,
    reason: 'Spam or scam link blocked.',
  },
  {
    rx: /(.)\1{9,}/,
    reason: 'Repetitive spam characters blocked.',
  },
];

export interface ModerationDecision {
  allowed: boolean;
  reason?: string;
}

/**
 * 2-Layer "Third Umpire" Moderation Gate (M5):
 *   1. Local regex gate (<10ms, zero quota)
 *   2. LLM nuance moderation when configured
 * Abusive messages return HTTP 422 { error, code: "MODERATION_BLOCKED", reason }.
 */
export async function moderateMessage(text: string): Promise<ModerationDecision> {
  const clean = text.trim();
  for (const rule of FAST_ABUSE_PATTERNS) {
    if (rule.rx.test(clean)) {
      aiTelemetry.moderationBlocks += 1;
      return { allowed: false, reason: rule.reason };
    }
  }

  if (clean.length >= 12) {
    const res = await generateWithFallback({
      system:
        'You are a strict live cricket fan-chat moderator ("Third Umpire"). Reply ONLY JSON: {"allow": true} or {"allow": false, "reason": "brief reason"}. Block abuse, insults, threats, hate speech, harassment, explicit text, or scams. Allow normal cricket banter like "bumrah is fire", "bad over", "what a shot!".',
      prompt: JSON.stringify(clean),
      temperature: 0,
      maxTokens: 50,
      timeoutMs: 2000,
      jsonMode: true,
    });
    if (res) {
      try {
        const parsed = JSON.parse(res.text) as { allow?: boolean; reason?: string };
        if (parsed.allow === false) {
          aiTelemetry.moderationBlocks += 1;
          return { allowed: false, reason: parsed.reason || 'Blocked by AI moderation.' };
        }
      } catch {
        // ignore unparseable classifier response; local regex already passed
      }
    }
  }

  return { allowed: true };
}
