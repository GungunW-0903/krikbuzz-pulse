import type { BallEvent } from '../types';

export type VoiceLang = 'off' | 'en' | 'hi';

const STORAGE_KEY = 'krikbuzz_voice_lang';

// Keep strong references so Chromium does not GC utterances mid-speech.
let activeUtterance: SpeechSynthesisUtterance | null = null;
let askAudioOwner: symbol | null = null;
let speakTimer: ReturnType<typeof setTimeout> | null = null;
let watchdogTimer: ReturnType<typeof setTimeout> | null = null;
let stuckTimer: ReturnType<typeof setTimeout> | null = null;
let cachedVoices: SpeechSynthesisVoice[] = [];
let voicesListenerBound = false;
// Cloud ("Online") voices can silently stall on Edge/Chrome; remember any that fail.
const failedVoices = new Set<string>();

interface QueuedSpeech {
  text: string;
  lang: 'en' | 'hi';
  opts?: SpeakOptions;
}

interface SpeakOptions {
  rate?: number;
  pitch?: number;
  immediate?: boolean;
  protectMs?: number;
  fallbackText?: string;
  onError?: (reason: string) => void;
  attempt?: number;
}

// Keep at most 1 pending delivery so audio never lags multiple balls behind the visible scoreboard.
const MAX_SPEECH_QUEUE = 1;
const speechQueue: QueuedSpeech[] = [];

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

/**
 * Ultra-concise live end-of-over line combining the 6th ball outcome with the exact
 * over-end total so speech finishes inside the 2.5s delivery window before the next over starts.
 */
export function buildLiveOverEndSpeechText(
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
  summary: Pick<OverSummarySpeechInput, 'over' | 'inningsRuns' | 'inningsWickets'>,
  lang: 'en' | 'hi',
  romanizedHindi = false
): string {
  const ballLine = buildBallSpeechText(ball, lang, romanizedHindi);
  const { over, inningsRuns, inningsWickets } = summary;
  if (lang === 'hi' && romanizedHindi) {
    return `${ballLine} Over ${over} khatam, ${inningsRuns} par ${inningsWickets}.`;
  }
  if (lang === 'hi') {
    return `${ballLine} ओवर ${over} समाप्त, ${inningsRuns} पर ${inningsWickets}।`;
  }
  return `${ballLine} Over ${over} done, ${inningsRuns} for ${inningsWickets}.`;
}

/**
 * Grounded innings-break announcement stating the finished score, which team
 * bats next, which team bowls next, and the target for the chase.
 */
export function buildInningsBreakSpeechText(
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
    | 'battingTeam'
    | 'bowlingTeam'
    | 'inningsRuns'
    | 'inningsWickets'
  >,
  target: number | null,
  lang: 'en' | 'hi',
  romanizedHindi = false
): string {
  const finishedTeam = ball.battingTeam;
  const nextBattingTeam = ball.bowlingTeam;
  const score = { runs: ball.inningsRuns, wickets: ball.inningsWickets };

  // Start directly with "Innings break" as one smooth comma-separated sentence so
  // Windows/Chrome TTS speaks it reliably without mid-string drops.
  if (lang === 'hi' && romanizedHindi) {
    const targetPart = target !== null ? `, target ${target}` : '';
    return `Innings break, ${finishedTeam} ${score.runs} par ${score.wickets}, ${nextBattingTeam} batting karegi, ${finishedTeam} bowling${targetPart}.`;
  }
  if (lang === 'hi') {
    const targetPart = target !== null ? `, टारगेट ${target}` : '';
    return `इनिंग्स ब्रेक, ${finishedTeam} ${score.runs} पर ${score.wickets}, ${nextBattingTeam} बैटिंग करेगी, ${finishedTeam} बॉलिंग${targetPart}।`;
  }
  const targetPart = target !== null ? `, target ${target}` : '';
  return `Innings break, ${finishedTeam} ${score.runs} for ${score.wickets}, ${nextBattingTeam} batting next, ${finishedTeam} bowling${targetPart}.`;
}

export function getVoiceProsody(
  ball: Pick<BallEvent, 'isWicket' | 'isSix' | 'isBoundary' | 'runsOffBat'>
): { rate: number; pitch: number } {
  if (ball.isWicket) return { rate: 1.05, pitch: 1.06 };
  if (ball.isSix) return { rate: 1.08, pitch: 1.08 };
  if (ball.isBoundary) return { rate: 1.06, pitch: 1.05 };
  if (ball.runsOffBat === 0) return { rate: 1.04, pitch: 0.96 };
  return { rate: 1.06, pitch: 1.0 };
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
  if (stuckTimer !== null) {
    clearTimeout(stuckTimer);
    stuckTimer = null;
  }
}

export function stopSpeech(): void {
  if (askAudioOwner) return;
  clearTimers();
  speechQueue.length = 0;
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

function drainSpeechQueue(): void {
  if (askAudioOwner || activeUtterance || !isSpeechSupported()) return;
  const next = speechQueue.shift();
  if (!next) return;
  playUtterance(next.text, next.lang, next.opts);
}

function playUtterance(text: string, lang: 'en' | 'hi', opts?: SpeakOptions): void {
  if (askAudioOwner || !isSpeechSupported()) return;
  const synth = window.speechSynthesis;
  const attempt = opts?.attempt ?? 0;

  const finishAndAdvance = (utter: SpeechSynthesisUtterance) => {
    if (activeUtterance !== utter) return;
    if (watchdogTimer !== null) {
      clearTimeout(watchdogTimer);
      watchdogTimer = null;
    }
    if (stuckTimer !== null) {
      clearTimeout(stuckTimer);
      stuckTimer = null;
    }
    activeUtterance = null;
    if (speechQueue.length > 0) {
      speakTimer = setTimeout(() => {
        speakTimer = null;
        drainSpeechQueue();
      }, 30);
    }
  };

  const retryWithFallback = (badVoiceName?: string) => {
    if (badVoiceName) failedVoices.add(badVoiceName);
    if (attempt >= 1) {
      drainSpeechQueue();
      return;
    }
    synth.cancel();
    activeUtterance = null;
    speakTimer = setTimeout(() => {
      speakTimer = null;
      playUtterance(opts?.fallbackText ?? text, lang, { ...opts, attempt: attempt + 1 });
    }, 60);
  };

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
    // Gently accelerate when lines are queued behind an over recap so audio catches right back up to live.
    const baseRate = opts?.rate ?? 1.06;
    const catchUpBoost = speechQueue.length > 0 ? Math.min(0.22, speechQueue.length * 0.08) : 0;
    utter.volume = 1;
    utter.rate = Math.min(1.30, baseRate + catchUpBoost);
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
    utter.onend = () => finishAndAdvance(utter);
    utter.onerror = (ev) => {
      if (activeUtterance !== utter) return;
      const shouldRetry =
        ev.error !== 'canceled' &&
        ev.error !== 'interrupted' &&
        voice &&
        !isLocalVoice(voice) &&
        attempt === 0;
      if (shouldRetry) {
        console.warn('[voice] speech error:', ev.error, '| voice:', voice?.name ?? utter.lang);
        retryWithFallback(voice.name);
        return;
      }
      if (ev.error !== 'canceled' && ev.error !== 'interrupted') {
        console.warn('[voice] speech error:', ev.error, '| voice:', voice?.name ?? utter.lang);
        opts?.onError?.(ev.error);
      }
      finishAndAdvance(utter);
    };

    activeUtterance = utter;
    synth.speak(utter);

    // Safety timer in case a browser TTS engine drops `onend`, preventing the queue from stalling.
    stuckTimer = setTimeout(() => {
      stuckTimer = null;
      if (activeUtterance === utter) {
        try {
          synth.cancel();
        } catch {
          // ignore
        }
        finishAndAdvance(utter);
      }
    }, text.length > 60 ? 14000 : 9000);

    // If a cloud/Online voice silently hangs without firing onstart within 1.2s, switch to a local voice.
    if (voice && !isLocalVoice(voice)) {
      watchdogTimer = setTimeout(() => {
        watchdogTimer = null;
        if (!started && activeUtterance === utter) {
          console.warn('[voice] online voice stalled; switching to local voice:', voice.name);
          retryWithFallback(voice.name);
        }
      }, 1200);
    }
  } catch (err) {
    console.warn('[voice] speak failed:', err);
    activeUtterance = null;
    opts?.onError?.('synthesis-failed');
    drainSpeechQueue();
  }
}

export function speakCommentary(
  text: string,
  lang: 'en' | 'hi',
  opts?: SpeakOptions
): boolean {
  if (askAudioOwner) return true;
  if (!isSpeechSupported() || !text.trim()) return false;
  try {
    const synth = window.speechSynthesis;

    // Immediate calls (e.g. toggling EN/HI) interrupt current audio and clear stale queued lines.
    if (opts?.immediate) {
      clearTimers();
      speechQueue.length = 0;
      activeUtterance = null;
      if (synth.speaking || synth.pending) {
        synth.cancel();
        // Give Windows/Chrome SAPI enough time to finish cancelling so the next utterance isn't silently dropped.
        speakTimer = setTimeout(() => {
          speakTimer = null;
          playUtterance(text, lang, opts);
        }, 140);
      } else {
        playUtterance(text, lang, opts);
      }
      return true;
    }

    // Queue normal ball callouts and end-of-over recaps in strict FIFO order so no ball is skipped.
    speechQueue.push({ text, lang, opts });
    while (speechQueue.length > MAX_SPEECH_QUEUE) {
      speechQueue.shift();
    }

    if (!activeUtterance && !synth.speaking && !synth.pending && speakTimer === null) {
      speakTimer = setTimeout(() => {
        speakTimer = null;
        drainSpeechQueue();
      }, 20);
    }
    return true;
  } catch {
    return false;
  }
}
