import type { BallEvent } from '../types';

export type VoiceLang = 'off' | 'en' | 'hi';

const STORAGE_KEY = 'krikbuzz_voice_lang';

// Keep strong references so Chromium does not GC utterances mid-speech.
let activeUtterance: SpeechSynthesisUtterance | null = null;
let askAudioOwner: symbol | null = null;
let speakTimer: ReturnType<typeof setTimeout> | null = null;
let watchdogTimer: ReturnType<typeof setTimeout> | null = null;
// Prevent the next over's first delivery from cutting off an active end-of-over recap.
let protectedUntil = 0;
let cachedVoices: SpeechSynthesisVoice[] = [];
let voicesListenerBound = false;
// Cloud ("Online") voices can silently stall on Edge/Chrome; remember any that fail.
const failedVoices = new Set<string>();

export function loadVoiceLang(): VoiceLang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === 'en' || saved === 'hi' ? saved : 'off';
  } catch {
    return 'off';
  }
}

export function saveVoiceLang(lang: VoiceLang): void {
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // ignore storage errors
  }
}

function lastName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return parts[parts.length - 1] ?? fullName;
}

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

function refreshVoices(): SpeechSynthesisVoice[] {
  if (!isSpeechSupported()) return [];
  const list = window.speechSynthesis.getVoices();
  if (list.length > 0) cachedVoices = list;
  if (!voicesListenerBound) {
    voicesListenerBound = true;
    try {
      window.speechSynthesis.addEventListener('voiceschanged', () => {
        const next = window.speechSynthesis.getVoices();
        if (next.length > 0) cachedVoices = next;
      });
    } catch {
      // ignore older browsers
    }
  }
  return cachedVoices.length > 0 ? cachedVoices : list;
}

export function preloadVoices(): void {
  refreshVoices();
}

function isLocalVoice(v: SpeechSynthesisVoice): boolean {
  // Edge's "Online (Natural)" voices occasionally report localService=true even though they hit Azure.
  return v.localService && !/\bonline\b/i.test(v.name);
}

function isHindiVoice(v: SpeechSynthesisVoice): boolean {
  return v.lang.toLowerCase().startsWith('hi') || v.name.toLowerCase().includes('hindi');
}

export function hasNativeHindiVoice(): boolean {
  if (!isSpeechSupported()) return false;
  const voices = refreshVoices().filter((v) => !failedVoices.has(v.name));
  return voices.some((v) => isHindiVoice(v) && isLocalVoice(v)) || voices.some(isHindiVoice);
}

export function hasVoiceForLang(lang: 'en' | 'hi'): boolean {
  if (!isSpeechSupported()) return false;
  const voices = refreshVoices();
  if (voices.length === 0) return true;
  if (lang === 'hi') return hasNativeHindiVoice();
  return voices.some((v) => v.lang.toLowerCase().startsWith('en'));
}

const FEMALE_VOICE_HINTS =
  /\b(zira|samantha|victoria|karen|moira|tessa|veena|lekha|heera|kalpana|swara|neerja|aditi|raveena|aria|jenny|sonia|libby|hazel|susan|female|woman)\b/i;

function isFemaleVoice(v: SpeechSynthesisVoice): boolean {
  return FEMALE_VOICE_HINTS.test(v.name);
}

function pickFromPool(pool: SpeechSynthesisVoice[], preferredLangs: string[]): SpeechSynthesisVoice | null {
  const femalePool = pool.filter(isFemaleVoice);
  const searchOrder = femalePool.length > 0 ? [femalePool, pool] : [pool];
  for (const list of searchOrder) {
    for (const code of preferredLangs) {
      const exact = list.find((v) => v.lang.toLowerCase() === code);
      if (exact) return exact;
    }
    for (const code of preferredLangs) {
      const prefix = code.split('-')[0];
      const match = list.find((v) => v.lang.toLowerCase().startsWith(prefix));
      if (match) return match;
    }
  }
  return femalePool[0] ?? null;
}

function pickVoice(lang: 'en' | 'hi'): { voice: SpeechSynthesisVoice | null; isNativeHindi: boolean } {
  const all = refreshVoices().filter((v) => !failedVoices.has(v.name));
  const pool = all.length > 0 ? all : refreshVoices();
  if (pool.length === 0) return { voice: null, isNativeHindi: false };

  const localPool = pool.filter(isLocalVoice);
  const enOrder = ['en-in', 'en-gb', 'en-au', 'en-us'];

  if (lang === 'hi') {
    const localHi = localPool.find(isHindiVoice);
    if (localHi) return { voice: localHi, isNativeHindi: true };
    const localEn = pickFromPool(localPool, enOrder) ?? localPool[0];
    // Prefer an instant local voice with Romanized Hinglish over a flaky Online voice.
    if (localEn) return { voice: localEn, isNativeHindi: false };
    const cloudHi = pool.find(isHindiVoice);
    if (cloudHi) return { voice: cloudHi, isNativeHindi: true };
    return { voice: pickFromPool(pool, enOrder) ?? pool[0] ?? null, isNativeHindi: false };
  }

  // English: check ALL local OS voices BEFORE ever falling back to a cloud/Online voice.
  const localEn = pickFromPool(localPool, enOrder) ?? localPool[0];
  if (localEn) return { voice: localEn, isNativeHindi: false };
  return { voice: pickFromPool(pool, enOrder) ?? pool[0] ?? null, isNativeHindi: false };
}

export function getSelectedVoiceLabel(lang: 'en' | 'hi'): string {
  const { voice } = pickVoice(lang);
  return voice ? `${voice.name} (${voice.lang})` : 'browser default (loading voices)';
}

/**
 * Grounded single-delivery voice commentary in English and Hindi.
 * Strictly uses ONLY recorded ball fields (no invented "free hit",
 * "direct hit", "down leg side", or shot-zone phrases).
 */
export function buildBallSpeechText(
  ball: Pick<
    BallEvent,
    | 'striker'
    | 'bowler'
    | 'runsOffBat'
    | 'extras'
    | 'extraType'
    | 'totalRuns'
    | 'isWicket'
    | 'wicketKind'
    | 'dismissed'
    | 'isSix'
    | 'isBoundary'
  >,
  lang: 'en' | 'hi',
  romanizedHindi = false
): string {
  const sLast = lastName(ball.striker);
  const bLast = lastName(ball.bowler);

  // Keep callouts concise so every sentence finishes cleanly before the next 3s delivery.
  if (lang === 'hi' && romanizedHindi) {
    if (ball.isWicket) {
      const outName = lastName(ball.dismissed ?? ball.striker);
      if (ball.wicketKind === 'bowled') return `Out! ${outName} bowled!`;
      if (ball.wicketKind === 'lbw') return `Out! ${outName} L B W!`;
      if (ball.wicketKind === 'run out') return `Out! ${outName} run out!`;
      return `Out! ${outName}, ${bLast}!`;
    }
    if (ball.extraType === 'wide') return 'Wide ball.';
    if (ball.extraType === 'noball') {
      return ball.runsOffBat > 0 ? `No ball, ${ball.runsOffBat} run.` : 'No ball.';
    }
    if (ball.isSix) return `Sixer! ${sLast}!`;
    if (ball.isBoundary) return `Choka! ${sLast}!`;
    if (ball.runsOffBat === 0) return 'Koi run nahi.';
    if (ball.runsOffBat === 1) return 'Ek run.';
    if (ball.runsOffBat === 2) return 'Do run.';
    if (ball.runsOffBat === 3) return 'Teen run.';
    return `${ball.runsOffBat} run.`;
  }

  if (lang === 'hi') {
    if (ball.isWicket) {
      const outName = lastName(ball.dismissed ?? ball.striker);
      if (ball.wicketKind === 'bowled') return `आउट! ${outName} बोल्ड!`;
      if (ball.wicketKind === 'lbw') return `आउट! ${outName} एलबीडब्ल्यू!`;
      if (ball.wicketKind === 'run out') return `आउट! ${outName} रन आउट!`;
      return `आउट! ${outName}, ${bLast}!`;
    }
    if (ball.extraType === 'wide') return 'वाइड बॉल।';
    if (ball.extraType === 'noball') {
      return ball.runsOffBat > 0 ? `नो बॉल, ${ball.runsOffBat} रन।` : 'नो बॉल।';
    }
    if (ball.isSix) return `छक्का! ${sLast}!`;
    if (ball.isBoundary) return `चौका! ${sLast}!`;
    if (ball.runsOffBat === 0) return 'कोई रन नहीं।';
    if (ball.runsOffBat === 1) return 'एक रन।';
    if (ball.runsOffBat === 2) return 'दो रन।';
    if (ball.runsOffBat === 3) return 'तीन रन।';
    return `${ball.runsOffBat} रन।`;
  }

  // English
  if (ball.isWicket) {
    const outName = lastName(ball.dismissed ?? ball.striker);
    if (ball.wicketKind === 'bowled') return `Out! ${outName} bowled!`;
    if (ball.wicketKind === 'lbw') return `Out! ${outName} L B W!`;
    if (ball.wicketKind === 'run out') return `Out! ${outName} run out!`;
    return `Out! ${outName}, ${ball.wicketKind ?? 'out'}!`;
  }
  if (ball.extraType === 'wide') return 'Wide ball.';
  if (ball.extraType === 'noball') {
    return ball.runsOffBat > 0 ? `No ball, ${ball.runsOffBat}!` : 'No ball.';
  }
  if (ball.isSix) return `Six! ${sLast}!`;
  if (ball.isBoundary) return `Four! ${sLast}!`;
  if (ball.runsOffBat === 0) return 'No run.';
  if (ball.runsOffBat === 1) return 'One run.';
  if (ball.runsOffBat === 2) return 'Two runs.';
  if (ball.runsOffBat === 3) return 'Three runs.';
  return `${ball.runsOffBat} runs.`;
}

export interface OverSummarySpeechInput {
  over: number;
  overRuns: number;
  overWickets: number;
  battingTeam: string;
  inningsRuns: number;
  inningsWickets: number;
  batters: Array<{ name: string; runs: number; balls: number }>;
  bowler: { name: string; wickets: number; runs: number } | null;
}

/**
 * Grounded end-of-over spoken recap (score, current batters, and bowler who finished the over).
 */
export function buildOverSummarySpeechText(
  summary: OverSummarySpeechInput,
  lang: 'en' | 'hi',
  romanizedHindi = false
): string {
  const { over, inningsRuns, inningsWickets, batters, bowler } = summary;
  // Use commas instead of many hard periods so Windows TTS reads the recap in one smooth breath.
  const battersPart = batters.length > 0 ? batters.map((b) => `${lastName(b.name)} ${b.runs}`).join(' and ') : '';
  const bowlerEn = bowler ? `bowler ${lastName(bowler.name)} ${bowler.wickets} for ${bowler.runs}` : '';

  if (lang === 'hi' && romanizedHindi) {
    const bowlerHi = bowler ? `bowler ${lastName(bowler.name)} ${bowler.wickets} wicket ${bowler.runs} run` : '';
    return [`Over ${over} complete`, `score ${inningsRuns} par ${inningsWickets}`, battersPart, bowlerHi]
      .filter(Boolean)
      .join(', ') + '.';
  }

  if (lang === 'hi') {
    const battersHi = batters.length > 0 ? batters.map((b) => `${lastName(b.name)} ${b.runs}`).join(' और ') : '';
    const bowlerHi = bowler ? `गेंदबाज़ ${lastName(bowler.name)} ${bowler.wickets} विकेट ${bowler.runs} रन` : '';
    return [`ओवर ${over} समाप्त`, `स्कोर ${inningsRuns} पर ${inningsWickets}`, battersHi, bowlerHi]
      .filter(Boolean)
      .join(', ') + '।';
  }

  return [`Over ${over} complete`, `score ${inningsRuns} for ${inningsWickets}`, battersPart, bowlerEn]
    .filter(Boolean)
    .join(', ') + '.';
}

export function getVoiceProsody(
  ball: Pick<BallEvent, 'isWicket' | 'isSix' | 'isBoundary' | 'runsOffBat'>
): { rate: number; pitch: number } {
  if (ball.isWicket) return { rate: 0.90, pitch: 1.06 };
  if (ball.isSix) return { rate: 0.93, pitch: 1.08 };
  if (ball.isBoundary) return { rate: 0.92, pitch: 1.05 };
  if (ball.runsOffBat === 0) return { rate: 0.88, pitch: 0.96 };
  return { rate: 0.90, pitch: 1.0 };
}

function clearTimers(): void {
  if (speakTimer !== null) {
    clearTimeout(speakTimer);
    speakTimer = null;
  }
  if (watchdogTimer !== null) {
    clearTimeout(watchdogTimer);
    watchdogTimer = null;
  }
}

export function stopSpeech(): void {
  if (askAudioOwner) return;
  clearTimers();
  protectedUntil = 0;
  activeUtterance = null;
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore browser speech errors
  }
}

// The microphone and the analyst share the device with the live broadcast.
export function reserveAskAudio(): () => void {
  stopSpeech();
  const owner = Symbol();
  askAudioOwner = owner;
  return () => {
    if (askAudioOwner === owner) askAudioOwner = null;
  };
}

export function englishAnswerVoice(): SpeechSynthesisVoice | null {
  const english = refreshVoices().filter(voice => voice.lang.toLowerCase().startsWith('en') && !failedVoices.has(voice.name));
  const order = ['en-in', 'en-gb', 'en-us'];
  return pickFromPool(english.filter(isLocalVoice), order) ?? pickFromPool(english, order);
}

export function shouldUseRomanizedHindi(): boolean {
  return !pickVoice('hi').isNativeHindi;
}

export function speakCommentary(
  text: string,
  lang: 'en' | 'hi',
  opts?: {
    rate?: number;
    pitch?: number;
    immediate?: boolean;
    protectMs?: number;
    fallbackText?: string;
    onError?: (reason: string) => void;
    attempt?: number;
  }
): boolean {
  if (askAudioOwner) return true;
  if (!isSpeechSupported() || !text.trim()) return false;
  try {
    const synth = window.speechSynthesis;
    // Skip ordinary ball callouts while an end-of-over recap is actively finishing.
    if (!opts?.immediate && !opts?.protectMs && Date.now() < protectedUntil && synth.speaking) {
      return true;
    }
    clearTimers();
    const attempt = opts?.attempt ?? 0;

    const retryWithFallback = (badVoiceName?: string) => {
      if (badVoiceName) failedVoices.add(badVoiceName);
      if (attempt >= 1) return;
      synth.cancel();
      speakTimer = setTimeout(() => {
        speakTimer = null;
        speakCommentary(opts?.fallbackText ?? text, lang, { ...opts, attempt: attempt + 1, immediate: true });
      }, 60);
    };

    const runSpeak = () => {
      try {
        if (synth.paused) synth.resume();
        const utter = new SpeechSynthesisUtterance(text);
        const { voice } = pickVoice(lang);
        if (voice) {
          utter.voice = voice;
          utter.lang = voice.lang;
        } else if (lang === 'en') {
          utter.lang = 'en-US';
        }
        utter.volume = 1;
        utter.rate = opts?.rate ?? 0.90;
        utter.pitch = opts?.pitch ?? 1.0;

        let started = false;
        utter.onstart = () => {
          if (activeUtterance !== utter) return;
          started = true;
          if (watchdogTimer !== null) {
            clearTimeout(watchdogTimer);
            watchdogTimer = null;
          }
          console.info('[voice] started:', voice?.name ?? utter.lang, '|', text);
        };
        utter.onend = () => {
          if (activeUtterance !== utter) return;
          if (watchdogTimer !== null) {
            clearTimeout(watchdogTimer);
            watchdogTimer = null;
          }
          if (activeUtterance === utter) {
            activeUtterance = null;
            protectedUntil = 0;
          }
        };
        utter.onerror = (ev) => {
          if (activeUtterance !== utter) return;
          if (watchdogTimer !== null) {
            clearTimeout(watchdogTimer);
            watchdogTimer = null;
          }
          if (activeUtterance === utter) {
            activeUtterance = null;
            protectedUntil = 0;
          }
          if (ev.error !== 'canceled' && ev.error !== 'interrupted') {
            console.warn('[voice] speech error:', ev.error, '| voice:', voice?.name ?? utter.lang);
            if (voice && !isLocalVoice(voice) && attempt === 0) {
              retryWithFallback(voice.name);
              return;
            }
            opts?.onError?.(ev.error);
          }
        };

        if (opts?.protectMs) {
          protectedUntil = Date.now() + opts.protectMs;
        }
        activeUtterance = utter;
        synth.speak(utter);

        // If a cloud/Online voice silently hangs without firing onstart within 1.2s, switch to a local voice.
        if (voice && !isLocalVoice(voice)) {
          watchdogTimer = setTimeout(() => {
            watchdogTimer = null;
            if (!started) {
              console.warn('[voice] online voice stalled; switching to local voice:', voice.name);
              retryWithFallback(voice.name);
            }
          }, 1200);
        }
      } catch (err) {
        console.warn('[voice] speak failed:', err);
        opts?.onError?.('synthesis-failed');
      }
    };

    // Do not chop off a sentence that is actively speaking — let short callouts finish naturally!
    if (opts?.immediate) {
      if (synth.speaking || synth.pending) {
        synth.cancel();
        speakTimer = setTimeout(() => {
          speakTimer = null;
          runSpeak();
        }, 60);
      } else {
        runSpeak();
      }
    } else if (synth.pending) {
      // Queue already has a waiting line — drop the stale queued one to stay close to live.
      synth.cancel();
      speakTimer = setTimeout(() => {
        speakTimer = null;
        runSpeak();
      }, 60);
    } else if (synth.speaking) {
      runSpeak();
    } else {
      speakTimer = setTimeout(() => {
        speakTimer = null;
        runSpeak();
      }, 20);
    }
    return true;
  } catch {
    return false;
  }
}
