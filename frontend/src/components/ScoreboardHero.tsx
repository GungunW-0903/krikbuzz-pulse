import { motion } from 'framer-motion';
import { Stadium } from './Stadium';
import { Flame, MapPin, Radio, ShieldAlert, Zap } from 'lucide-react';
import type { BallEvent, MatchScoreboard } from '../types';

interface ScoreboardHeroProps {
  scoreboard: MatchScoreboard;
  lastBall: BallEvent | null;
  flashEvent: { id: number; kind: 'four' | 'six' | 'wicket'; label: string; sub: string } | null;
  isAdmin: boolean;
  simBusy: boolean;
  onSimulate: (event?: string) => void;
  onJumpToSeq: (seq: number) => void;
}

function pillColor(label: string): string {
  if (label === 'W') return 'bg-red-500 text-white';
  if (label === '6') return 'bg-amber-400 text-slate-950';
  if (label === '4') return 'bg-emerald-400 text-slate-950';
  if (label.startsWith('WD') || label.startsWith('NB')) return 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/35';
  if (label === '0') return 'bg-white/[0.06] text-slate-400';
  return 'bg-white/[0.12] text-white';
}

export function ScoreboardHero({
  scoreboard,
  flashEvent,
  isAdmin,
  simBusy,
  onSimulate,
  onJumpToSeq,
}: ScoreboardHeroProps) {
  const isTeamABatting = scoreboard.battingTeam === scoreboard.teamA;
  const probA = Math.round(scoreboard.winProbTeamA);
  const probB = 100 - probA;

  return (
    <section
      data-highlight={flashEvent?.kind}
      className={`scoreboard studio-panel relative overflow-hidden rounded-2xl transition-shadow duration-300 ${
        flashEvent?.kind === 'wicket'
          ? 'ring-2 ring-red-500/60 shadow-[0_0_32px_-8px_rgba(239,68,68,0.55)]'
          : flashEvent?.kind === 'six'
            ? 'ring-2 ring-amber-400/60 shadow-[0_0_32px_-8px_rgba(245,158,11,0.5)]'
            : flashEvent?.kind === 'four'
              ? 'ring-2 ring-emerald-400/60 shadow-[0_0_32px_-8px_rgba(16,185,129,0.5)]'
              : ''
      }`}
      aria-label="Live match scoreboard"
    >
      <Stadium event={flashEvent} />
      <div className="match-info flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span className="match-state inline-flex items-center gap-1.5 font-bold uppercase tracking-wider">
            <Radio className="h-3 w-3 animate-live-dot" />
            {scoreboard.status === 'live'
              ? `INN ${scoreboard.currentInnings} · LIVE`
              : scoreboard.status === 'innings_break'
                ? 'INNINGS BREAK'
                : 'MATCH RESULT'}
          </span>
          <span className="text-slate-600">|</span>
          <span className="font-mono-num text-slate-300">
            {scoreboard.format} · Cycle #{scoreboard.cycle}
          </span>
          <span className="hidden md:inline text-slate-600">|</span>
          <span className="hidden md:inline-flex items-center gap-1 text-slate-400 truncate">
            <MapPin className="h-3 w-3 shrink-0" />
            {scoreboard.venue}
          </span>
        </div>

        {/* Dedicated non-overlapping Event Flash Pill OR Seq Indicator */}
        <div className="event-line flex items-center gap-2">
          {flashEvent && (
            <span
              key={flashEvent.id}
              role="status"
              aria-live="assertive"
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold tracking-wide uppercase animate-flash-badge ${
                flashEvent.kind === 'wicket'
                  ? 'bg-red-500 text-white'
                  : flashEvent.kind === 'six'
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-emerald-400 text-slate-950'
              }`}
            >
              <Zap className="h-3 w-3 fill-current" />
              {flashEvent.label} · {flashEvent.sub}
            </span>
          )}
          <span className="font-mono-num text-slate-400">
            seq <strong className="text-emerald-400">#{scoreboard.lastSeq}</strong>
          </span>
        </div>
      </div>

      <div className="score-body">
        <div className="score">
          <div className="fixture">
            <span className={isTeamABatting ? 'india' : 'australia'} />
            {scoreboard.battingTeam}
            <small>vs</small>
            <span className={isTeamABatting ? 'australia' : 'india'} />
            {scoreboard.bowlingTeam}
          </div>
          <div className="flex items-center gap-4">
            <h1
              className="font-display text-5xl sm:text-6xl font-extrabold leading-none tracking-tight text-white tabular-nums"
              aria-live="polite"
            >
              <motion.span key={scoreboard.runs + '-' + scoreboard.wickets}
                className="inline-block" initial={{ y: 6, opacity: .65 }}
                animate={{ y: 0, opacity: 1 }} transition={{ duration: .24 }}>
                {scoreboard.runs}<span className="slash">/</span>{scoreboard.wickets}
              </motion.span>
            </h1>
            <div className="flex flex-col leading-tight">
              <span className="font-mono-num text-base font-semibold text-emerald-300">
                {scoreboard.oversDisplay}
                <span className="text-slate-500 text-xs"> / {scoreboard.oversLimit}.0 OV</span>
              </span>
              <span className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-2">
                <span>
                  CRR <strong className="font-mono-num text-slate-100">{scoreboard.runRate.toFixed(2)}</strong>
                </span>
                {scoreboard.requiredRunRate !== null && (
                  <>
                    <span className="text-slate-600">·</span>
                    <span>
                      RRR <strong className="font-mono-num text-amber-300">{scoreboard.requiredRunRate.toFixed(2)}</strong>
                    </span>
                  </>
                )}
              </span>
            </div>
          </div>

          <div className="mt-2 text-sm text-slate-200">
            {scoreboard.resultText ? (
              <span className="font-semibold text-amber-300">
                {scoreboard.resultText} — next cycle begins shortly (monotonic seq preserved)
              </span>
            ) : scoreboard.target !== null && scoreboard.runsNeeded !== null ? (
              <>
                Target <strong className="font-mono-num text-white">{scoreboard.target}</strong>
                <span className="mx-1.5 text-slate-600">·</span>
                Need <strong className="font-mono-num text-amber-300">{scoreboard.runsNeeded} runs</strong> from{' '}
                <strong className="font-mono-num text-white">{scoreboard.ballsRemaining} balls</strong>
              </>
            ) : (
              <span>
                {scoreboard.battingTeam} batting first vs {scoreboard.bowlingTeam}
              </span>
            )}
          </div>
        </div>

        <div className="players text-xs">
          <div className="space-y-1.5 min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
              At Crease
            </div>
            {[scoreboard.striker, scoreboard.nonStriker].map((b, i) =>
              b ? (
                <div key={`${b.name}-${i}`} className="flex items-center justify-between gap-2">
                  <span className={`truncate font-medium ${b.onStrike ? 'text-white' : 'text-slate-400'}`}>
                    {b.name}
                    {b.onStrike && <span className="ml-1 text-emerald-400">*</span>}
                  </span>
                  <span className="font-mono-num shrink-0 text-slate-200">
                    <strong>{b.runs}</strong>
                    <span className="text-slate-500 ml-0.5">({b.balls})</span>
                  </span>
                </div>
              ) : (
                <div key={i} className="text-slate-600">—</div>
              )
            )}
          </div>

          <div className="space-y-1.5 min-w-0 border-l border-white/[0.06] pl-4">
            <div className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
              Bowling
            </div>
            {scoreboard.currentBowler ? (
              <>
                <div className="truncate font-medium text-white">
                  {scoreboard.currentBowler.name}
                </div>
                <div className="font-mono-num text-emerald-300">
                  <strong>{scoreboard.currentBowler.wickets}/{scoreboard.currentBowler.runs}</strong>
                  <span className="text-slate-400 ml-1">({scoreboard.currentBowler.oversDisplay})</span>
                </div>
                <div className="text-[10px] text-slate-400">
                  Econ <span className="font-mono-num text-slate-200">{scoreboard.currentBowler.economy.toFixed(1)}</span>
                </div>
              </>
            ) : (
              <div className="text-slate-600">—</div>
            )}
          </div>
        </div>

      </div>
      <div className="score-base">
        <div className="recent min-w-0">
          <div className="flex items-center gap-1.5 overflow-x-auto py-1 px-1 scroll-thin">
            <span className="shrink-0 text-[10px] font-bold uppercase tracking-widest text-slate-500 mr-1.5">
              Recent
            </span>
            {scoreboard.recentLabels.length === 0 ? (
              <span className="text-xs text-slate-500">Waiting for first ball…</span>
            ) : (
              scoreboard.recentLabels.slice(-10).map((lbl, idx, arr) => (
                <span
                  key={scoreboard.lastSeq - arr.length + idx}
                  className={`flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full px-1.5 font-mono-num text-[11px] font-bold ${pillColor(
                    lbl
                  )} ${idx === arr.length - 1 ? 'ring-2 ring-white/40 animate-pop-in' : ''}`}
                >
                  {lbl}
                </span>
              ))
            )}
          </div>

          {scoreboard.turningPoint && (
            <button
              type="button"
              onClick={() => onJumpToSeq(scoreboard.turningPoint!.seq)}
              className="turn flex items-center justify-between gap-2 rounded-lg bg-amber-500/[0.08] px-2.5 py-1.5 text-left text-[11px] transition hover:bg-amber-500/[0.15]"
              title="Jump to turning-point ball in feed"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <Flame className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span className="truncate text-slate-200">
                  <strong className="text-amber-300 font-semibold">Ov {scoreboard.turningPoint.oversDisplay}</strong>
                  {' · '}
                  {scoreboard.turningPoint.headline}
                </span>
              </div>
              <span className="shrink-0 font-mono-num font-bold text-amber-300">
                {scoreboard.turningPoint.deltaWinProb > 0 ? '+' : ''}
                {scoreboard.turningPoint.deltaWinProb}%
              </span>
            </button>
          )}
        </div>
        <div className="probability">
          <span className="caption">Win probability</span>
          <div className="flex flex-1 items-center gap-3 text-xs font-semibold">
          <span className="shrink-0 text-blue-300 font-mono-num">
            {scoreboard.teamAShort} <strong>{probA}%</strong>
          </span>
          <div className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.07]">
            <div
              className="h-full bg-gradient-to-r from-blue-600 to-sky-400 transition-all duration-500 ease-out"
              style={{ width: `${probA}%` }}
            />
            <div
              className="h-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-all duration-500 ease-out"
              style={{ width: `${probB}%` }}
            />
          </div>
          <span className="shrink-0 text-amber-300 font-mono-num">
            <strong>{probB}%</strong> {scoreboard.teamBShort}
          </span>
        </div>
      </div>

      </div>

      {/* Admin-Only Live Match Director Strip */}
      {isAdmin && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] bg-amber-500/[0.04] px-4 py-2">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-300 mr-1">
            <ShieldAlert className="h-3.5 w-3.5" />
            Director Trigger:
          </span>
          {['0', '1', '4', '6', 'W', 'wide', 'noball'].map((ev) => (
            <button
              key={ev}
              type="button"
              disabled={simBusy}
              onClick={() => onSimulate(ev === '0' ? 'dot' : ev)}
              className={`rounded-md px-2.5 py-1 font-mono-num text-[11px] font-bold uppercase transition disabled:opacity-50 ${
                ev === 'W'
                  ? 'bg-red-500/20 text-red-200 hover:bg-red-500/35'
                  : ev === '6'
                    ? 'bg-amber-500/20 text-amber-200 hover:bg-amber-500/35'
                    : ev === '4'
                      ? 'bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/35'
                      : 'bg-white/[0.07] text-slate-200 hover:bg-white/[0.15]'
              }`}
            >
              {ev === 'wide' ? 'WD' : ev === 'noball' ? 'NB' : ev}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
