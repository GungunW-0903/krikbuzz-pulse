import { motion } from 'framer-motion';
import { CheckCircle2, Clock, Lock, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api';
import type { LeaderboardEntry, MatchScoreboard, PredictionBucket, PredictionDTO, PublicUser } from '../types';

interface PredictionsPanelProps {
  scoreboard: MatchScoreboard;
  user: PublicUser | null;
  myPredictions: PredictionDTO[];
  leaderboard: LeaderboardEntry[];
  onPredicted: (pred: PredictionDTO) => void;
  onRequireAuth: () => void;
}

const BUCKETS: Array<{ value: PredictionBucket; label: string; hint: string; ring: string }> = [
  { value: '0-5', label: '0–5', hint: 'Tight / wkt', ring: 'hover:bg-sky-500/15 border-sky-400/25' },
  { value: '6-10', label: '6–10', hint: 'Steady', ring: 'hover:bg-emerald-500/15 border-emerald-400/25' },
  { value: '11+', label: '11+', hint: 'Big over', ring: 'hover:bg-amber-500/15 border-amber-400/25' },
];

export function PredictionsPanel({
  scoreboard,
  user,
  myPredictions,
  leaderboard,
  onPredicted,
  onRequireAuth,
}: PredictionsPanelProps) {
  const [tab, setTab] = useState<'predict' | 'board'>('predict');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const targetInnings =
    scoreboard.status === 'innings_break' && scoreboard.currentInnings === 1 ? 2 : scoreboard.currentInnings;
  const targetOver = scoreboard.nextPredictableOver;
  const remaining = Math.max(0, scoreboard.startedOver * 6 - scoreboard.legalBalls);
  const existingForTarget =
    targetOver !== null
      ? myPredictions.find((p) => p.innings === targetInnings && p.over === targetOver)
      : undefined;

  useEffect(() => {
    setFeedback(null);
  }, [scoreboard.cycle, targetInnings, targetOver]);

  async function handleSubmit(bucket: PredictionBucket) {
    setFeedback(null);
    if (!user) {
      onRequireAuth();
      return;
    }
    if (targetOver === null) {
      setFeedback({ kind: 'err', text: 'All overs in this innings are locked.' });
      return;
    }
    setBusy(true);
    try {
      const res = await api.submitPrediction(scoreboard.id, targetInnings, targetOver, bucket);
      onPredicted(res.prediction);
      setFeedback({ kind: 'ok', text: `Your pick saved: ${bucket} · Inn ${targetInnings} Ov ${targetOver}` });
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof ApiError ? err.message : 'Could not submit.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="picks studio-panel rounded-2xl overflow-hidden shrink-0">
      {/* Segmented Header */}
      <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-2">
        <div className="flex rounded-lg bg-slate-950/60 p-0.5 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => setTab('predict')}
            className={`rounded-md px-2.5 py-1 transition ${
              tab === 'predict' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            My pick
          </button>
          <button
            type="button"
            onClick={() => setTab('board')}
            className={`rounded-md px-2.5 py-1 flex items-center gap-1 transition ${
              tab === 'board' ? 'bg-amber-400 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Trophy className="h-3 w-3" />
            Leaderboard
            {leaderboard.length > 0 && (
              <span className="font-mono-num text-[9px] opacity-80">({leaderboard.length})</span>
            )}
          </button>
        </div>

        {targetOver !== null ? (
          <span className="inline-flex items-center gap-1 font-mono-num text-[10.5px] font-bold text-emerald-300">
            <Clock className="h-3 w-3" />
            I{targetInnings} · Ov {targetOver}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 font-mono-num text-[10.5px] text-slate-500">
            <Lock className="h-3 w-3" />
            Locked
          </span>
        )}
      </div>

      <motion.div key={tab} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} className="p-3.5">
        {tab === 'predict' ? (
          <div className="space-y-2.5">
            <p className="text-[11px] text-slate-400">
              Next over runs · <strong className="text-emerald-300">10 pts</strong> exact ·{' '}
              <strong className="text-amber-300">3 pts</strong> adjacent
            </p>

            {targetOver !== null && !existingForTarget && (
              <div className="pick-window">
                <div aria-hidden="true">{Array.from({length: 6}, (_, i) =>
                  <i key={i} className={i < remaining ? 'open-ball' : ''} />)}</div>
                <strong>{remaining ? `${remaining} legal ball${remaining === 1 ? '' : 's'} left to pick` : 'Locks on next delivery'}</strong>
              </div>
            )}
            {existingForTarget ? (
              <div className="flex items-center justify-between rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3 py-2.5 text-xs">
                <span className="flex items-center gap-1.5 text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  Your pick saved (I{targetInnings}·O{targetOver})
                </span>
                <span className="font-mono-num font-extrabold text-white">{existingForTarget.bucket}</span>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {BUCKETS.map((b) => (
                  <motion.button whileHover={{ y: -3 }} whileTap={{ scale: .95 }}
                    key={b.value}
                    type="button"
                    disabled={busy || targetOver === null}
                    onClick={() => void handleSubmit(b.value)}
                    className={`rounded-xl border bg-white/[0.025] py-2.5 px-2 text-center transition disabled:opacity-45 ${b.ring}`}
                  >
                    <div className="font-display text-xl font-extrabold text-white leading-none">{b.label}</div>
                    <div className="text-[10px] text-slate-400 mt-1">{b.hint}</div>
                  </motion.button>
                ))}
              </div>
            )}

            {feedback && (
              <div
                className={`rounded-lg px-2.5 py-1.5 text-[11px] ${
                  feedback.kind === 'ok'
                    ? 'bg-emerald-500/15 text-emerald-200'
                    : 'bg-red-500/15 text-red-200'
                }`}
              >
                {feedback.text}
              </div>
            )}

            {myPredictions.length > 0 && (
              <div className="border-t border-white/[0.06] pt-2 space-y-1 max-h-[112px] overflow-y-auto scroll-thin">
                {myPredictions.slice(0, 6).map((p) => (
                  <div key={p.id} className="space-y-0.5 text-[11px] font-mono-num">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">
                        I{p.innings}·O{p.over} → <strong className="text-white">{p.bucket}</strong>
                      </span>
                      {p.status === 'voided' ? (
                        <span className="text-amber-300 font-semibold">Over not played</span>
                      ) : (
                        <span
                          className={
                            p.points === 10
                              ? 'text-emerald-400 font-bold'
                              : p.points === 3
                                ? 'text-amber-300 font-bold'
                                : p.points === 0
                                  ? 'text-slate-500'
                                  : 'text-sky-300'
                          }
                        >
                          {p.points !== null ? `+${p.points} pts` : 'pending'}
                        </span>
                      )}
                    </div>
                    {p.status === 'voided' && (
                      <div className="text-[10px] font-sans text-slate-400">
                        {p.outcomeNote ?? 'Over not played — no effect on ranking.'}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-1 max-h-[168px] overflow-y-auto scroll-thin">
            {leaderboard.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                No predictions settled yet this cycle.
              </p>
            ) : (
              leaderboard.slice(0, 10).map((entry) => (
                <div
                  key={entry.userId}
                  className="flex items-center justify-between py-1.5 border-b border-white/[0.05] last:border-b-0 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono-num text-[10px] font-bold ${
                        entry.rank === 1
                          ? 'bg-amber-400 text-slate-950'
                          : entry.rank === 2
                            ? 'bg-slate-300 text-slate-950'
                            : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      {entry.rank}
                    </span>
                    <span className="truncate font-medium text-white">{entry.name}</span>
                  </div>
                  <span className="font-mono-num font-bold text-emerald-300">{entry.points} pts</span>
                </div>
              ))
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
}
