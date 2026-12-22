'use client';

import type { PredictionBucket, ScoreboardSnapshot } from '@krikbuzz/shared';
import { CheckCircle2, Gauge, Lock } from 'lucide-react';
import { useState } from 'react';
import { api, ApiError } from '@/lib/api';

interface ManhattanCardProps {
  scoreboard: ScoreboardSnapshot;
  isAuthed: boolean;
  myPredictions: Array<{ id: string; innings: number; over: number; bucket: PredictionBucket; actual_runs: number | null; points: number | null }>;
  onPredicted: () => void;
  onRequireAuth: () => void;
}

const BUCKETS: Array<{ value: PredictionBucket; title: string; hint: string }> = [
  { value: '0-5', title: '0–5', hint: 'Tight / Wkt' },
  { value: '6-10', title: '6–10', hint: 'Par over' },
  { value: '11+', title: '11+', hint: 'Big over' },
];

export function ManhattanCard({
  scoreboard,
  isAuthed,
  myPredictions,
  onPredicted,
  onRequireAuth,
}: ManhattanCardProps) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const overs = scoreboard.oversChart;
  const maxRuns = Math.max(12, ...overs.map((o) => o.runs));
  const startedOver = overs.length === 0 ? 0 : Math.max(...overs.map((o) => o.overNum));
  const nextOver =
    scoreboard.status === 'completed'
      ? null
      : startedOver + 1 <= scoreboard.oversLimit
        ? startedOver + 1
        : null;
  const existing = nextOver
    ? myPredictions.find((p) => p.innings === scoreboard.innings && p.over === nextOver)
    : undefined;

  async function pick(bucket: PredictionBucket) {
    setMsg(null);
    if (!isAuthed) { onRequireAuth(); return; }
    if (!nextOver) { setMsg({ ok: false, text: 'No open over remaining.' }); return; }
    setBusy(true);
    try {
      await api.submitPrediction(scoreboard.id, scoreboard.innings, nextOver, bucket);
      setMsg({ ok: true, text: `Locked "${bucket}" for Inn ${scoreboard.innings}, Over ${nextOver}.` });
      onPredicted();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : 'Failed to lock prediction.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="editorial-card rounded-xl p-4 space-y-4">
      {/* Compact SVG Manhattan Chart */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[#18221E]">
            Manhattan — Runs Per Over
          </h2>
          <span className="font-mono-num text-[10.5px] text-[#5C6661]">
            Inn {scoreboard.innings} · {scoreboard.battingTeam}
          </span>
        </div>

        <div className="flex items-end gap-1.5 h-[96px] border-b border-[#E3DDD2] pb-1 overflow-x-auto">
          {overs.length === 0 ? (
            <div className="w-full text-center text-xs text-[#5C6661] pb-6">
              Waiting for first over data…
            </div>
          ) : (
            overs.slice(-12).map((o) => {
              const pct = Math.max(14, Math.round((o.runs / maxRuns) * 100));
              const fill =
                o.bucket === '11+' ? '#D97706' : o.bucket === '6-10' ? '#15803D' : '#0B3D2E';
              return (
                <div key={`${o.innings}-${o.overNum}`} className="flex flex-col items-center justify-end flex-1 min-w-[26px] h-full gap-1">
                  <span className="font-mono-num text-[10px] font-bold text-[#18221E] tabular-nums">
                    {o.runs}
                  </span>
                  <div className="relative w-full max-w-[30px] flex-1 flex items-end">
                    <div
                      className="w-full rounded-t transition-all duration-300"
                      style={{ height: `${pct}%`, backgroundColor: fill, opacity: o.complete ? 1 : 0.65 }}
                    />
                    {o.wickets > 0 && (
                      <span className="absolute -top-2 left-1/2 -translate-x-1/2 flex gap-0.5">
                        {Array.from({ length: Math.min(2, o.wickets) }).map((_, i) => (
                          <span key={i} className="h-2 w-2 rounded-full bg-[#C81E1E] ring-1 ring-white" />
                        ))}
                      </span>
                    )}
                  </div>
                  <span className="font-mono-num text-[9.5px] text-[#5C6661]">{o.overNum}</span>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Deterministic Pressure Gauge (NO fake win prob!) */}
      <div className="flex items-center gap-2 rounded-lg bg-[#F7F5F0] border border-[#E3DDD2] px-3 py-2 text-xs text-[#18221E]">
        <Gauge className="h-4 w-4 shrink-0 text-[#0B3D2E]" />
        <span className="font-semibold text-[#0B3D2E]">Pressure:</span>
        <span className="truncate text-[#5C6661] font-medium">{scoreboard.pressureLabel}</span>
      </div>

      {/* Over Runs Predictor */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-display font-bold uppercase tracking-wider text-[#18221E]">
            Predict Next Over
          </span>
          {nextOver ? (
            <span className="font-mono-num font-bold text-[#15803D]">
              Inn {scoreboard.innings} · Over {nextOver}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[#5C6661] font-mono-num text-[11px]">
              <Lock className="h-3 w-3" /> Closed
            </span>
          )}
        </div>

        {existing ? (
          <div className="flex items-center justify-between rounded-lg bg-[#15803D]/10 border border-[#15803D]/25 px-3 py-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#0B3D2E]">
              <CheckCircle2 className="h-4 w-4 text-[#15803D]" />
              Locked for Over {nextOver}
            </span>
            <strong className="font-mono-num text-[#0B3D2E]">{existing.bucket} runs</strong>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {BUCKETS.map((b) => (
              <button
                key={b.value}
                type="button"
                disabled={busy || !nextOver}
                onClick={() => void pick(b.value)}
                className="rounded-lg border border-[#E3DDD2] bg-[#F7F5F0] py-2 text-center transition hover:border-[#0B3D2E] hover:bg-[#0B3D2E] hover:text-white disabled:opacity-45 group"
              >
                <div className="font-display text-lg font-bold tabular-nums leading-none">{b.title}</div>
                <div className="text-[10px] text-[#5C6661] group-hover:text-white/80 mt-0.5">{b.hint}</div>
              </button>
            ))}
          </div>
        )}
        <p className="text-[10.5px] text-[#5C6661]">
          Scoring: <strong className="text-[#18221E]">10 pts</strong> exact · <strong className="text-[#18221E]">3 pts</strong> adjacent (`6-10` touches both) · DB unique lock prevents duplicates.
        </p>

        {msg && (
          <div
            className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
              msg.ok ? 'bg-[#15803D]/10 text-[#15803D]' : 'bg-[#C81E1E]/10 text-[#C81E1E]'
            }`}
          >
            {msg.text}
          </div>
        )}
      </div>
    </div>
  );
}
