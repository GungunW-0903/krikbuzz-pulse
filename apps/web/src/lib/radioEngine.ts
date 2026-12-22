'use client';

import type { BallEvent, CommentaryTone, ScoreboardSnapshot } from '@krikbuzz/shared';

interface QueuedUtterance {
  text: string;
  priority: 'high' | 'normal';
}

/**
 * Broadcast-grade Web Speech API Radio Queue:
 * - Never calls `cancel()` mid-sentence on normal updates (fixes choppy cut-off speech!).
 * - Picks the clearest available en-IN / en-GB / en-US voice automatically.
 * - Drops only stale routine lines if queue backs up (>2), ALWAYS preserving wickets,
 *   boundaries, Ask replies, and End-of-Over run summaries!
 */
class StadiumRadioEngine {
  private queue: QueuedUtterance[] = [];
  private speaking = false;
  private enabled = false;
  private onSpeakingChange: ((active: boolean) => void) | null = null;
  private cachedVoice: SpeechSynthesisVoice | null = null;

  setListener(cb: (active: boolean) => void): void {
    this.onSpeakingChange = cb;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) {
      this.queue = [];
      this.speaking = false;
      this.onSpeakingChange?.(false);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
      }
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      // Warm up voices list on user gesture so autoplay works reliably
      this.pickBestVoice();
      this.enqueue('Stadium Radio is now live.', 'high');
    }
  }

  private pickBestVoice(): SpeechSynthesisVoice | null {
    if (this.cachedVoice) return this.cachedVoice;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return null;

    // Prefer crisp natural Indian/British/US English voices (avoid robotic defaults)
    const ranked =
      voices.find((v) => /en[-_]IN/i.test(v.lang) && /natural|google|heera|ravi|prabhat/i.test(v.name)) ??
      voices.find((v) => /en[-_]IN/i.test(v.lang)) ??
      voices.find((v) => /en[-_]GB/i.test(v.lang) && /natural|google/i.test(v.name)) ??
      voices.find((v) => /en[-_]US/i.test(v.lang) && /natural|google|samantha|aria/i.test(v.name)) ??
      voices.find((v) => /^en/i.test(v.lang)) ??
      voices[0];

    this.cachedVoice = ranked ?? null;
    return this.cachedVoice;
  }

  enqueue(text: string, priority: 'high' | 'normal' = 'normal'): void {
    if (!this.enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const clean = text.trim();
    if (!clean) return;

    // Keep radio live — drop oldest routine line if lagging behind fast 2.5s simulator ticks
    if (priority === 'normal' && this.queue.length >= 2) {
      const idx = this.queue.findIndex((item) => item.priority === 'normal');
      if (idx !== -1) this.queue.splice(idx, 1);
      else return;
    }

    if (priority === 'high' && this.queue.length >= 4) {
      this.queue = this.queue.filter((i) => i.priority === 'high').slice(-2);
    }

    this.queue.push({ text: clean, priority });
    this.drain();
  }

  private drain(): void {
    if (this.speaking || this.queue.length === 0 || !this.enabled) return;
    const next = this.queue.shift()!;
    this.speaking = true;
    this.onSpeakingChange?.(true);

    try {
      const utter = new SpeechSynthesisUtterance(next.text);
      const voice = this.pickBestVoice();
      if (voice) {
        utter.voice = voice;
        utter.lang = voice.lang;
      } else {
        utter.lang = 'en-IN';
      }
      utter.rate = 0.96; // Clear, measured broadcast cadence
      utter.pitch = 1.0;
      utter.volume = 1.0;

      const finish = () => {
        this.speaking = false;
        this.onSpeakingChange?.(this.queue.length > 0);
        // Tiny natural breath pause between commentary lines
        window.setTimeout(() => this.drain(), 220);
      };

      utter.onend = finish;
      utter.onerror = finish;
      window.speechSynthesis.speak(utter);
    } catch {
      this.speaking = false;
      this.onSpeakingChange?.(false);
    }
  }

  announceOverEnd(ball: BallEvent, sb: ScoreboardSnapshot, tone: CommentaryTone): void {
    const overSummary = sb.oversChart.find((o) => o.innings === ball.innings && o.overNum === ball.overNum);
    const overRuns = overSummary?.runs ?? ball.totalRuns;
    const overWkts = overSummary?.wickets ?? (ball.isWicket ? 1 : 0);

    if (tone === 'hinglish') {
      this.enqueue(
        `Over ${ball.overNum} khatam! Is over mein ${overRuns} run bane` +
          (overWkts > 0 ? ` aur ${overWkts} wicket gira.` : `.`) +
          ` ${sb.battingTeam} ka total score ${sb.runs} par ${sb.wickets}.`,
        'high'
      );
      return;
    }

    this.enqueue(
      `End of over ${ball.overNum}. ${overRuns} run${overRuns === 1 ? '' : 's'} from the over` +
        (overWkts > 0 ? ` and ${overWkts} wicket${overWkts === 1 ? '' : 's'}.` : `.`) +
        ` ${sb.battingTeam} are now ${sb.runs} for ${sb.wickets} after ${sb.overs} overs. Run rate ${sb.runRate.toFixed(2)}.`,
      'high'
    );
  }
}

export const radioEngine = new StadiumRadioEngine();
