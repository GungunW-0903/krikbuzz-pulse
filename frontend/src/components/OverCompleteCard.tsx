import { AnimatePresence, motion } from 'framer-motion';
import { Award, X } from 'lucide-react';
import type { BatterStat, BowlerStat } from '../types';

export interface OverCompleteSummary {
  id: string;
  over: number;
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  overRuns: number;
  overWickets: number;
  labels: string[];
  inningsRuns: number;
  inningsWickets: number;
  oversDisplay: string;
  oversLimit: number;
  batters: BatterStat[];
  bowler: BowlerStat | null;
}

function chipStyle(label: string): string {
  if (label === 'W') return 'bg-red-500 text-white';
  if (label === '6') return 'bg-amber-400 text-slate-950';
  if (label === '4') return 'bg-emerald-400 text-slate-950';
  if (label.startsWith('WD') || label.startsWith('NB')) return 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/35';
  if (label === '0') return 'bg-white/10 text-slate-300';
  return 'bg-white/15 text-white';
}

export function OverCompleteCard({
  summary,
  onDismiss,
}: {
  summary: OverCompleteSummary | null;
  onDismiss: () => void;
}) {
  return (
    <AnimatePresence>
      {summary && (
        <motion.section
          key={summary.id}
          role="status"
          aria-live="polite"
          aria-label={`Over ${summary.over} complete summary`}
          initial={{ opacity: 0, y: -10, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.98 }}
          transition={{ duration: 0.25 }}
          className="studio-panel relative overflow-hidden rounded-2xl border border-emerald-400/40 bg-gradient-to-r from-[#0e1e1b]/95 via-[#0f1722]/95 to-[#1b1a10]/95 px-4 py-3 shadow-lg"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/20 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                  <Award className="h-3 w-3" />
                  Over {summary.over} complete
                </span>
                <span className="font-mono-num text-xs font-bold text-white">
                  {summary.overRuns} run{summary.overRuns === 1 ? '' : 's'} · {summary.overWickets} wkt{summary.overWickets === 1 ? '' : 's'}
                </span>
                <span className="text-slate-500">|</span>
                <span className="font-mono-num text-xs font-extrabold text-amber-300">
                  {summary.battingTeam} {summary.inningsRuns}/{summary.inningsWickets} ({summary.oversDisplay}/{summary.oversLimit} ov)
                </span>
              </div>

              {summary.labels.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5" aria-label="Deliveries in completed over">
                  {summary.labels.map((label, idx) => (
                    <span
                      key={`${summary.id}-${idx}`}
                      className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 font-mono-num text-[10px] font-extrabold ${chipStyle(label)}`}
                    >
                      {label}
                    </span>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-200">
                {summary.batters.length > 0 && (
                  <span>
                    <strong className="text-slate-400 uppercase text-[10px] tracking-wide mr-1.5">Batters</strong>
                    {summary.batters.map((b, i) => (
                      <span key={b.name} className="font-mono-num">
                        {i > 0 && ' · '}
                        <span className="font-sans font-semibold text-white">{b.name}</span>{' '}
                        {b.runs}({b.balls}){b.onStrike ? '*' : ''}
                      </span>
                    ))}
                  </span>
                )}
                {summary.bowler && (
                  <span>
                    <strong className="text-slate-400 uppercase text-[10px] tracking-wide mr-1.5">Bowler</strong>
                    <span className="font-semibold text-white">{summary.bowler.name}</span>{' '}
                    <span className="font-mono-num text-emerald-300">
                      {summary.bowler.wickets}/{summary.bowler.runs} ({summary.bowler.oversDisplay} ov)
                    </span>
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss over summary"
              className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white transition"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
