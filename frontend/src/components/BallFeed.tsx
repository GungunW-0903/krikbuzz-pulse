import { motion } from 'framer-motion';
import { MatchIcon } from './MatchIcon';
import { Sparkles } from 'lucide-react';
import type { BallEvent } from '../types';

interface BallFeedProps {
  balls: BallEvent[];
  highlightedSeq: number | null;
}

function badgeClass(ball: BallEvent): string {
  if (ball.isWicket) return 'bg-red-500 text-white';
  if (ball.isSix) return 'bg-amber-400 text-slate-950';
  if (ball.isBoundary) return 'bg-emerald-400 text-slate-950';
  if (!ball.isLegal) return 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/35';
  if (ball.totalRuns === 0) return 'bg-white/[0.07] text-slate-300';
  return 'bg-white/[0.14] text-white';
}

export function BallFeed({ balls, highlightedSeq }: BallFeedProps) {
  const ordered = [...balls].reverse();

  return (
    <div className="studio-panel flex flex-col rounded-2xl overflow-hidden lg:h-[430px]">
      <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-2.5">
        <h2 className="font-display text-lg font-bold tracking-wide text-white uppercase">
          <MatchIcon name="feed" size={21} /> Ball-by-Ball Commentary
        </h2>
        <span className="font-mono-num text-[11px] text-slate-400">
          {ordered.length} balls
        </span>
      </div>

      {ordered.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-xs text-slate-400">
          <div className="mb-2 h-6 w-6 rounded-full border-2 border-emerald-500/30 border-t-emerald-400 animate-spin" />
          Waiting for live deliveries…
        </div>
      ) : (
        <div className="flex-1 divide-y divide-white/[0.05] overflow-y-auto scroll-thin max-h-[540px] lg:max-h-none">
          {ordered.map((ball) => {
            const isHighlighted = highlightedSeq === ball.seq;
            return (
              <motion.article
                initial={ball === ordered[0] ? { opacity: 0, y: -10 } : false}
                animate={{ opacity: 1, y: 0 }}
                key={`${ball.matchId}-${ball.seq}`}
                id={`ball-seq-${ball.seq}`} tabIndex={-1}
                data-result={ball.isWicket ? 'wicket' : ball.isSix ? 'six' : ball.isBoundary ? 'four' : undefined}
                className={`px-4 py-4 transition-colors ${
                  isHighlighted
                    ? 'bg-amber-500/15 ring-1 ring-inset ring-amber-400/60'
                    : ball.isWicket
                      ? 'bg-red-500/[0.05]'
                      : 'hover:bg-white/[0.025]'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="flex flex-col items-center gap-0.5 shrink-0 pt-0.5">
                    <span
                      className={`flex h-9 min-w-9 items-center justify-center rounded-full px-1.5 font-mono-num text-xs font-extrabold ${badgeClass(
                        ball
                      )}`}
                    >
                      {ball.label}
                    </span>
                    <span className="font-mono-num text-[10px] text-slate-500">
                      {ball.oversDisplay}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-100 truncate">
                        {ball.bowler.split(' ').slice(-1)[0]}{' '}
                        <span className="font-normal text-slate-500">to</span>{' '}
                        {ball.striker.split(' ').slice(-1)[0]}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0 font-mono-num text-[10px]">
                        {ball.replayed && (
                          <span className="rounded bg-sky-500/20 px-1 py-0.5 text-[9px] font-bold uppercase text-sky-300">
                            replayed
                          </span>
                        )}
                        <span className="text-slate-500">#{ball.seq}</span>
                        <span className="text-slate-300 font-semibold">
                          {ball.inningsRuns}/{ball.inningsWickets}
                        </span>
                      </div>
                    </div>

                    {ball.commentary ? (
                      <p className="mt-1 flex items-start gap-1.5 text-xs leading-relaxed text-slate-300">
                        <span title={`Source: ${ball.commentarySrc}`}>
                          <Sparkles
                            className={`mt-0.5 h-3 w-3 shrink-0 ${
                              ball.commentarySrc === 'gemini'
                                ? 'text-purple-400'
                                : 'text-emerald-500/70'
                            }`}
                          />
                        </span>
                        <span>{ball.commentary}</span>
                      </p>
                    ) : (
                      <div className="mt-1.5 h-3 w-3/4 rounded shimmer-bar" aria-label="Generating commentary" />
                    )}
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      )}
    </div>
  );
}
