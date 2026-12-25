import { telemetry } from '../lib/telemetry.js';
import { logWarn } from '../lib/logger.js';
import { callGemini } from './gemini.js';

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
  source: 'fast-filter' | 'gemini' | 'fast-filter-only';
}

const ABUSIVE_PATTERNS: RegExp[] = [
  /\b(fuck|fucking|motherfucker|mf|shit|bitch|bastard|asshole|dick|cock|cunt|slut|whore|idiot|moron|retard|stfu|kys|kill yourself|die)\b/i,
  /\b(chutiya|madarchod|behenchod|bhosdike|bkl|mc|bc|harami|kamina|gandu|randi|lodu|lauda)\b/i,
  /\b(nigger|faggot|terrorist scum|go die|hang yourself|i will kill)\b/i,
  /\b(free crypto|whatsapp me|telegram group|bit\.ly\/|click here to win|guaranteed profit|match fixing tip)\b/i,
];

const SPAM_REPETITION = /(.)\1{9,}/;

/**
 * Hybrid Moderation Engine (M5):
 * 1. Instant deterministic fast-filter catches obvious profanity, slurs, Hindi/English abuse, threats, & scam spam.
 * 2. Gemini safety check catches subtle harassment / coded abuse when configured.
 * Abusive messages are rejected with HTTP 422 before hitting Postgres or WebSocket broadcast.
 */
export async function moderateChatMessage(text: string): Promise<ModerationResult> {
  const trimmed = text.trim();

  // Layer 1: Deterministic fast-filter (zero latency, works offline/no key)
  for (const pattern of ABUSIVE_PATTERNS) {
    if (pattern.test(trimmed)) {
      telemetry.ai.moderationBlocks += 1;
      return {
        allowed: false,
        reason: 'Message violates community guidelines (abusive or spam content detected).',
        source: 'fast-filter',
      };
    }
  }

  if (SPAM_REPETITION.test(trimmed)) {
    telemetry.ai.moderationBlocks += 1;
    return {
      allowed: false,
      reason: 'Message flagged as repetitive spam.',
      source: 'fast-filter',
    };
  }

  // Layer 2: Gemini nuance classifier (including short messages when configured)
  if (trimmed.length > 0) {
    const raw = await callGemini({
      systemInstruction:
        'You are a strict live cricket fan-chat moderator. Respond ONLY with JSON: {"allow": true} or {"allow": false, "reason": "short reason"}. Block profanity, hate speech, personal insults, threats, harassment, sexually explicit remarks, scams, or doxxing. Allow normal cricket banter like "bumrah is fire", "what a shot!", "india will lose this over", "terrible bowling".',
      prompt: `Moderate this fan chat message: ${JSON.stringify(trimmed)}`,
      temperature: 0,
      maxOutputTokens: 60,
      jsonMode: true,
    });

    if (raw) {
      try {
        const parsed = JSON.parse(raw) as { allow?: boolean; reason?: string };
        if (parsed.allow === false) {
          telemetry.ai.moderationBlocks += 1;
          return {
            allowed: false,
            reason: parsed.reason || 'Message flagged by AI moderation.',
            source: 'gemini',
          };
        }
        return { allowed: true, source: 'gemini' };
      } catch {
        logWarn('moderation', 'Gemini returned unparseable moderation response; relying on fast-filter only');
      }
    }
  }

  return { allowed: true, source: 'fast-filter-only' };
}
