'use client';

import {
  formatBallCommentary,
  type BallEvent,
  type CommentaryTone,
  type ReactionEmoji,
  type ScoreboardSnapshot,
} from '@krikbuzz/shared';
import { ChevronDown, ChevronRight, PlayCircle } from 'lucide-react';
import { useState } from 'react';
import type { InningsSummaryItem } from '@/lib/api';
import { PitchRadar } from './PitchRadar';
import { ScorecardView } from './ScorecardView';

interface BallFeedCardProps {
  scoreboard: ScoreboardSnapshot;
  balls: BallEvent[];
  tone: CommentaryTone;
  onChangeTone: (t: CommentaryTone) => void;
  summaries: InningsSummaryItem[];
  onReact: (emoji: ReactionEmoji) => void;
  floatingReactions: Array<{ id: number; emoji: ReactionEmoji }>;
}

const EMOJIS: ReactionEmoji[] = ['🔥', '🏏', '😱', '👏'];

function orbClass(b: BallEvent): string {
  if (b.isWicket) return 'ball-orb-wicket';
  if (b.runsOffBat === 6) return 'ball-orb-six';
  if (b.runsOffBat === 4) return 'ball-orb-four';
  if (!b.isLegal) return 'ball-orb-extra';
  if (b.totalRuns === 0) return 'ball-orb-dot';
  return 'ball-orb-run';
}

export function BallFeedCard({
  scoreboard,
  balls,
  tone,
  onChangeTone,
  summaries,
  onReact,
  floatingReactions,
}: BallFeedCardProps) {
  const [view, setView] = useState<'feed' | 'scorecard' | 'squads'>('feed');
  const [summaryOpen, setSummaryOpen] = useState(false);
  const ordered = [...balls].reverse().slice(0, 35);
  const latestSummary = summaries.length > 0 ? summaries[summaries.length - 1] : null;

  return (
    <div className="space-y-3">
      <section className="stadium-card rounded-2xl overflow-hidden flex flex-col" aria-label="Match centre feed and scorecard">
        {/* Clean Tabbed Header: Live Feed | Scorecard | Playing XI + TV|Gully Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5 sm:px-5">
          <div className="flex items-center gap-1 rounded-lg bg-slate-950/60 p-0.5 text-xs font-bold">
            {(
              [
                { id: 'feed', label: 'Live Feed' },
                { id: 'scorecard', label: 'Scorecard' },
                { id: 'squads', label: 'Playing XI' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setView(t.id)}
                className={`rounded-md px-3 py-1 transition ${
                  view === t.id
                    ? 'bg-sky-500 text-slate-950 shadow-[0_0_10px_rgba(56,189,248,0.3)]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {/* Compact Crowd Pulse Emoji Buttons */}
            <div className="relative hidden sm:flex items-center gap-1">
              {EMOJIS.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => onReact(e)}
                  className="rounded-full border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-xs hover:scale-110 hover:border-sky-400/50 transition"
                  title="Crowd Pulse reaction"
                  aria-label={`React ${e}`}
                >
                  {e}
                </button>
              ))}
              <div className="pointer-events-none absolute -top-2 right-0 flex gap-1">
                {floatingReactions.map((r) => (
                  <span key={r.id} className="text-base animate-float-up">{r.emoji}</span>
                ))}
              </div>
            </div>

            {view === 'feed' && (
              <div className="inline-flex items-center rounded-full border border-white/15 bg-slate-950/60 p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => onChangeTone('classic')}
                  className={`rounded-full px-2.5 py-0.5 transition ${
                    tone === 'classic' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  TV
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTone('hinglish')}
                  className={`rounded-full px-2.5 py-0.5 transition ${
                    tone === 'hinglish' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Gully
                </button>
              </div>
            )}
          </div>
        </div>

        {/* View Switcher */}
        {view === 'scorecard' || view === 'squads' ? (
          <ScorecardView scoreboard={scoreboard} mode={view} />
        ) : (
          <>
            {/* Live Zero-Video SVG 22-Yard Pitch Radar */}
            <div className="px-4 pt-3 sm:px-5">
              <PitchRadar
                lastBall={balls.length > 0 ? balls[balls.length - 1] : null}
                recentBalls={balls}
              />
            </div>

            {/* Crisp Editorial Delivery Rows with FULL Player Names & Over Summary Strips */}
            {ordered.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                Waiting for live deliveries from the simulator…
              </div>
            ) : (
              <div className="mt-2 divide-y divide-white/[0.08] max-h-[300px] overflow-y-auto scroll-stadium">
                {ordered.map((ball) => {
                  const text =
                    tone === 'hinglish'
                      ? formatBallCommentary(ball, 'hinglish')
                      : ball.commentary ?? formatBallCommentary(ball, 'classic');
                  const ovText = `${Math.floor(Math.max(0, ball.legalBallsAfter - (ball.isLegal ? 1 : 0)) / 6)}.${ball.ballInOver}`;
                  const isSix = ball.runsOffBat === 6;
                  const isFour = ball.runsOffBat === 4;
                  const isWicket = ball.isWicket;
                  const isOverEnd = ball.isLegal && ball.legalBallsAfter % 6 === 0;
                  const ovSummary = isOverEnd
                    ? scoreboard.oversChart.find((o) => o.innings === ball.innings && o.overNum === ball.overNum)
                    : undefined;

                  return (
                    <div key={`${ball.matchId}-${ball.seq}`}>
                      {isOverEnd && ovSummary && (
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-sky-500/12 border-b border-sky-400/25 px-4 py-1.5 sm:px-5 font-mono-num text-[11px] text-sky-200">
                          <strong className="uppercase tracking-wider">End of Over {ball.overNum}</strong>
                          <span className="tabular-nums">
                            <strong className="text-white">{ovSummary.runs} runs</strong>
                            {ovSummary.wickets > 0 ? ` · ${ovSummary.wickets} wkt${ovSummary.wickets > 1 ? 's' : ''}` : ''}
                            {` · [${ovSummary.labels.join(' ')}]`}
                          </span>
                        </div>
                      )}

                      <article
                        className={`flex items-center gap-3 px-4 py-3 sm:px-5 text-sm transition animate-pop-ball ${
                          isSix
                            ? 'bg-gradient-to-r from-amber-500/22 via-amber-500/10 to-transparent border-l-2 border-l-amber-400'
                            : isWicket
                              ? 'bg-gradient-to-r from-red-500/18 via-red-500/6 to-transparent border-l-2 border-l-red-400'
                              : isFour
                                ? 'bg-gradient-to-r from-emerald-500/14 via-emerald-500/4 to-transparent border-l-2 border-l-emerald-400'
                                : ''
                        }`}
                      >
                        <span className="shrink-0 w-10 rounded bg-white/[0.06] py-0.5 text-center font-mono-num text-[11px] font-medium text-slate-300 tabular-nums">
                          {ovText}
                        </span>

                        <span
                          className={`flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full px-1.5 font-mono-num text-xs font-extrabold ${orbClass(
                            ball
                          )}`}
                        >
                          {ball.label}
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                            <span className="truncate font-semibold text-slate-200">
                              {ball.bowler} <span className="font-normal text-slate-500">to</span> {ball.striker}
                            </span>
                            <span className="font-mono-num shrink-0">#{ball.seq}</span>
                          </div>
                          <p className="text-[12.5px] leading-snug text-slate-100/95 mt-0.5">{text}</p>
                        </div>
                      </article>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </section>

      {/* Bottom Sleek Gold-Accented Innings Summary Bar */}
      {latestSummary && (
        <div className="stadium-card rounded-xl border-amber-400/25 overflow-hidden">
          <button
            type="button"
            onClick={() => setSummaryOpen((v) => !v)}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-white/[0.03]"
          >
            <span className="font-display text-sm font-bold text-slate-100 truncate">
              Innings {latestSummary.innings} Summary ·{' '}
              <span className="text-amber-300">3 AI Highlights</span>
            </span>
            <span className="inline-flex items-center gap-1.5 shrink-0 text-amber-300">
              <PlayCircle className="h-4 w-4" />
              {summaryOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </span>
          </button>

          {summaryOpen && (
            <ul className="grid gap-2 sm:grid-cols-3 border-t border-white/10 bg-slate-950/40 px-4 py-3 text-xs text-slate-200">
              {latestSummary.highlights.slice(0, 3).map((h, i) => (
                <li key={i} className="rounded-lg border border-white/10 bg-white/[0.03] p-2.5 leading-snug">
                  <strong className="font-mono-num text-amber-300 mr-1">0{i + 1}</strong>
                  {h}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
