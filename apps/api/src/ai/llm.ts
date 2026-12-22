import { env } from '../config/env.js';

export type LlmProvider = 'gemini' | 'groq' | 'none';

export interface LlmResult {
  text: string;
  provider: Exclude<LlmProvider, 'none'>;
}

export const aiTelemetry = {
  geminiCalls: 0,
  groqCalls: 0,
  quotaShieldHits: 0,
  fallbackCalls: 0,
  verificationRejects: 0,
  moderationBlocks: 0,
};

// Simple sliding-window token bucket for the background demo Quota Shield
const backgroundCallTimestamps: number[] = [];

export function canCallBackgroundLlm(activeWsClients: number): boolean {
  if (activeWsClients <= 0 || env.LLM_MAX_RPM_BACKGROUND <= 0) {
    aiTelemetry.quotaShieldHits += 1;
    return false;
  }
  const cutoff = Date.now() - 60_000;
  while (backgroundCallTimestamps.length > 0 && backgroundCallTimestamps[0] <= cutoff) {
    backgroundCallTimestamps.shift();
  }
  if (backgroundCallTimestamps.length >= env.LLM_MAX_RPM_BACKGROUND) {
    aiTelemetry.quotaShieldHits += 1;
    return false;
  }
  backgroundCallTimestamps.push(Date.now());
  return true;
}

export function hasAnyLlmKey(): boolean {
  return Boolean(
    (env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim().length > 8) ||
    (env.GROQ_API_KEY && env.GROQ_API_KEY.trim().length > 8)
  );
}

interface GenerateOpts {
  system: string;
  prompt: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  jsonMode?: boolean;
}

async function callGemini(opts: GenerateOpts): Promise<string | null> {
  if (!env.GEMINI_API_KEY || env.GEMINI_API_KEY.trim().length <= 8) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 2500);
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      env.GEMINI_MODEL
    )}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: opts.system }] },
        contents: [{ role: 'user', parts: [{ text: opts.prompt }] }],
        generationConfig: {
          temperature: opts.temperature ?? 0.0,
          maxOutputTokens: opts.maxTokens ?? 140,
          ...(opts.jsonMode ? { responseMimeType: 'application/json' } : {}),
        },
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (text) {
      aiTelemetry.geminiCalls += 1;
      return text;
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function callGroq(opts: GenerateOpts): Promise<string | null> {
  if (!env.GROQ_API_KEY || env.GROQ_API_KEY.trim().length <= 8) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 2500);
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.GROQ_API_KEY}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: env.GROQ_MODEL,
        temperature: opts.temperature ?? 0.0,
        max_tokens: opts.maxTokens ?? 140,
        ...(opts.jsonMode ? { response_format: { type: 'json_object' } } : {}),
        messages: [
          { role: 'system', content: opts.system },
          { role: 'user', content: opts.prompt },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (text) {
      aiTelemetry.groqCalls += 1;
      return text;
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Primary Gemini API with automatic Groq (OpenAI-compatible) fallback.
 * Never throws; returns `null` when both providers are unconfigured or time out.
 */
export async function generateWithFallback(opts: GenerateOpts): Promise<LlmResult | null> {
  const g = await callGemini(opts);
  if (g) return { text: g, provider: 'gemini' };
  const q = await callGroq(opts);
  if (q) return { text: q, provider: 'groq' };
  return null;
}
