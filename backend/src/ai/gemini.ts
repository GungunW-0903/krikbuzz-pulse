import { env } from '../config/env.js';
import { logWarn } from '../lib/logger.js';
import { telemetry } from '../lib/telemetry.js';

const CIRCUIT_FAILURE_THRESHOLD = 3;
const CIRCUIT_OPEN_MS = 30_000;
const REQUEST_TIMEOUT_MS = 4500;

let consecutiveFailures = 0;
let circuitOpenUntil = 0;

export function isGeminiConfigured(): boolean {
  return Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim().length > 10);
}

export function isCircuitOpen(): boolean {
  if (Date.now() < circuitOpenUntil) {
    telemetry.ai.circuitState = 'open';
    return true;
  }
  telemetry.ai.circuitState = 'closed';
  return false;
}

function recordFailure(reason: string): void {
  const shortReason = reason.slice(0, 60);
  telemetry.ai.lastError = shortReason;
  // Don't double-count circuitOpens or keep extending cooldown for concurrent in-flight failures.
  if (Date.now() < circuitOpenUntil) {
    telemetry.ai.circuitState = 'open';
    return;
  }
  consecutiveFailures += 1;
  if (consecutiveFailures >= CIRCUIT_FAILURE_THRESHOLD) {
    circuitOpenUntil = Date.now() + CIRCUIT_OPEN_MS;
    telemetry.ai.circuitState = 'open';
    telemetry.ai.circuitOpens += 1;
    logWarn('gemini', `Circuit breaker OPEN for ${CIRCUIT_OPEN_MS / 1000}s`, {
      reason: shortReason,
      consecutiveFailures,
    });
  }
}

function recordSuccess(): void {
  consecutiveFailures = 0;
  circuitOpenUntil = 0;
  telemetry.ai.circuitState = 'closed';
  telemetry.ai.lastError = null;
}

export interface GeminiOptions {
  systemInstruction?: string;
  prompt: string;
  temperature?: number;
  maxOutputTokens?: number;
  jsonMode?: boolean;
}

/**
 * Lightweight, timeout-bounded Gemini REST caller with a 30s circuit breaker.
 * Always returns `null` on disabled key, open circuit, timeout, or HTTP error
 * so callers seamlessly drop to deterministic verified fallbacks.
 */
export async function callGemini(opts: GeminiOptions): Promise<string | null> {
  if (!isGeminiConfigured() || isCircuitOpen()) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      env.GEMINI_MODEL
    )}:generateContent`;

    const body: Record<string, unknown> = {
      contents: [{ role: 'user', parts: [{ text: opts.prompt }] }],
      generationConfig: {
        temperature: opts.temperature ?? 0.2,
        maxOutputTokens: opts.maxOutputTokens ?? 180,
        ...(opts.jsonMode ? { responseMimeType: 'application/json' } : {}),
      },
    };

    if (opts.systemInstruction) {
      body.systemInstruction = {
        parts: [{ text: opts.systemInstruction }],
      };
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      recordFailure(`HTTP ${res.status}`);
      return null;
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) {
      recordFailure('empty_response');
      return null;
    }

    recordSuccess();
    return text;
  } catch (err) {
    recordFailure(err instanceof Error ? err.message : 'fetch_error');
    return null;
  } finally {
    clearTimeout(timer);
  }
}
