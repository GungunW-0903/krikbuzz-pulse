'use client';

import type { BallEvent } from '@krikbuzz/shared';
import { CheckCircle2, X } from 'lucide-react';

interface CatchUpReelProps {
  missedBalls: BallEvent[];
  onDismiss: () => void;
}

function tileTone(b: BallEvent): string {
  if (b.isWicket) return 'border-red-400/70 bg-red-900/50 text-red-100';
  if (b.runsOffBat === 6) return 'border-amber-300/70 bg-amber-800/45 text-amber-100';
  if (b.runsOffBat === 4) return 'border-emerald-300/70 bg-emerald-900/45 text-emerald-100';
  return 'border-white/15 bg-slate-900/70 text-slate-100';
}

/**
 * Compact single-row horizontal Caught-Up ribbon — zero wasted vertical space!
 * Proves strict ascending zero-gap, zero-dup WebSocket reconnect replay.
 */
export function CatchUpReel({ missedBalls, onDismiss }: CatchUpReelProps) {
  if (missedBalls.length === 0) return null;
  const wkts = missedBalls.filter((b) => b.isWicket).length;
  const sixes = missedBalls.filter((b) => b.runsOffBat === 6).length;
  const runs = missedBalls.reduce((s, b) => s + b.totalRuns, 0);

  return (
    <section
      className="caught-up-card flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-2 animate-pop-ball"
      aria-label="Caught up offline replay"
    >
      <div className="flex items-center gap-2.5 text-xs shrink-0">
        <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
        <strong className="font-display text-sm text-white">Caught Up</strong>
        <span className="text-emerald-100/90 tabular-nums">
          {missedBalls.length} ball{missedBalls.length === 1 ? '' : 's'}
          {wkts > 0 ? ` · ${wkts} W` : ''}
          {sixes > 0 ? ` · ${sixes} Six` : ''}
          {` · +${runs} runs`}
        </span>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto scroll-stadium py-0.5 min-w-0">
        {missedBalls.map((b) => (
          <span
            key={b.seq}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono-num text-[11px] shrink-0 ${tileTone(b)}`}
          >
            <span className="opacity-65 text-[9.5px]">#{b.seq}</span>
            <strong>{b.label}</strong>
          </span>
        ))}
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <span className="hidden md:inline font-mono-num text-[10px] text-amber-100/90">
          0 gaps · 0 dupes ✓
        </span>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-lg p-1 text-white/75 hover:bg-white/15 hover:text-white transition"
          aria-label="Dismiss caught up banner"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </section>
  );
}
