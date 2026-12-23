import { Award, ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import { useState } from 'react';
import type { InningsSummaryDTO } from '../types';

export function InningsSummaryBanner({ summaries }: { summaries: InningsSummaryDTO[] }) {
  const [expanded, setExpanded] = useState(false);
  if (summaries.length === 0) return null;
  const latest = summaries[summaries.length - 1];

  return (
    <section
      className="studio-panel rounded-xl overflow-hidden animate-pop-in"
      aria-label="AI Innings Summary"
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-4 py-2 text-left text-xs transition hover:bg-white/[0.02]"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Award className="h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span className="font-display text-sm font-bold uppercase tracking-wider text-white shrink-0">
            Inn {latest.innings} Recap
          </span>
          <span className="text-slate-600">·</span>
          <span className="truncate font-medium text-emerald-300">{latest.headline}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-purple-500/15 px-2 py-0.5 font-mono-num text-[10px] font-semibold uppercase text-purple-200">
            <Sparkles className="h-2.5 w-2.5" />
            3 Highlights
          </span>
          {expanded ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </div>
      </button>

      {expanded && (
        <ul className="grid gap-2 sm:grid-cols-3 border-t border-white/[0.06] bg-slate-950/35 px-4 py-3 text-xs text-slate-200">
          {latest.highlights.slice(0, 3).map((h, i) => (
            <li key={i} className="leading-snug flex gap-2">
              <span className="font-mono-num text-[10px] font-bold text-amber-400 shrink-0 mt-0.5">
                0{i + 1}
              </span>
              <span>{h}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
