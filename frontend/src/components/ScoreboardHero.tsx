import { LivePlayerCard } from './LivePlayerCard';
import { motion } from 'framer-motion';
import { Stadium, type BallFlashEvent } from './Stadium';
import { Flame, MapPin, Radio, ShieldAlert, Zap } from 'lucide-react';
import type { BallEvent, MatchScoreboard } from '../types';

interface ScoreboardHeroProps {
  scoreboard: MatchScoreboard;
  balls: BallEvent[];
  flashEvent: BallFlashEvent | null;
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
  balls,
  flashEvent,
  isAdmin,
  simBusy,
  onSimulate,
  onJumpToSeq,
}: ScoreboardHeroProps) {
  const isTeamABatting = scoreboard.battingTeam === scoreboard.teamA;
  const isLive = scoreboard.status === 'live';
  const isBreak = scoreboard.status === 'innings_break';
  const battingRole = isLive ? 'Batting' : isBreak ? '1st inn done' : null;
  const bowlingRole = isLive
    ? (scoreboard.currentInnings === 1 ? 'Yet to bat' : 'Bowling')
    : isBreak
      ? 'Up next'
      : null;
  const probA = Math.round(scoreboard.winProbTeamA);
  const probB = 100 - probA;
  const recent = balls.filter(ball => ball.cycle === scoreboard.cycle &&
    ball.innings === scoreboard.currentInnings && ball.seq <= scoreboard.lastSeq).slice(-10);
  const currentOver = scoreboard.inningsCards.find(card => card.innings === scoreboard.currentInnings)
    ?.overs.find(over => over.over === scoreboard.startedOver);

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
              : flashEvent?.kind === 'wide'
                ? 'ring-1 ring-sky-400/50 shadow-[0_0_24px_-10px_rgba(56,189,248,0.45)]'
                : flashEvent?.kind === 'noball'
                  ? 'ring-1 ring-orange-400/60 shadow-[0_0_24px_-10px_rgba(251,146,60,0.45)]'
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
              aria-live="off"
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold tracking-wide uppercase animate-flash-badge ${
                flashEvent.kind === 'wicket'
                  ? 'bg-red-500 text-white'
                  : flashEvent.kind === 'six'
                    ? 'bg-amber-400 text-slate-950'
                    : flashEvent.kind === 'four'
                      ? 'bg-emerald-400 text-slate-950'
                      : flashEvent.kind === 'wide'
                        ? 'bg-sky-400 text-slate-950'
                        : flashEvent.kind === 'noball'
                          ? 'bg-orange-400 text-slate-950'
                          : flashEvent.kind === 'run'
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-600/80 text-slate-100'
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
            <div className={`fixture-team ${isLive ? 'is-batting' : 'is-waiting'}`}>
              <span className={`team-flag ${isTeamABatting ? 'india' : 'australia'}`} aria-hidden="true" />
              <span className="team-name">{scoreboard.battingTeam}</span>
              {battingRole && (
                <span className={`role-badge ${isLive ? 'role-batting' : 'role-waiting'}`}>
                  {battingRole}
                </span>
              )}
            </div>
            <small>vs</small>
            <div className={`fixture-team ${isBreak ? 'is-next' : 'is-waiting'}`}>
              <span className={`team-flag ${isTeamABatting ? 'australia' : 'india'}`} aria-hidden="true" />
              <span className="team-name">{scoreboard.bowlingTeam}</span>
              {bowlingRole && (
                <span className={`role-badge ${isBreak ? 'role-next' : 'role-waiting'}`}>
                  {bowlingRole}
                </span>
              )}
            </div>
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
                {scoreboard.currentInnings === 2 && scoreboard.requiredRunRate !== null && (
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
            {scoreboard.freeHitNext && <strong className="free-hit">Next ball · Free hit</strong>}
            {scoreboard.resultText ? (
              <span className="font-semibold text-amber-300">
                {scoreboard.resultText} · Next match starting soon
              </span>
            ) : scoreboard.status === 'innings_break' ? (
              <strong className="text-amber-300">{scoreboard.bowlingTeam} need {scoreboard.target} to win</strong>
            ) : scoreboard.target !== null && scoreboard.runsNeeded !== null ? (
              <>
                Target <strong className="font-mono-num text-white">{scoreboard.target}</strong>
                <span className="mx-1.5 text-slate-600">·</span>
                Need <strong className="font-mono-num text-amber-300">{scoreboard.runsNeeded} runs</strong> from{' '}
                <strong className="font-mono-num text-white">{scoreboard.ballsRemaining} balls</strong>
              </>
            ) : (
              <span>
                {scoreboard.battingTeam} batting first · <strong>{scoreboard.ballsRemaining}</strong> balls left
              </span>
            )}
          </div>
        </div>

        <LivePlayerCard scoreboard={scoreboard} />
      </div>
      <div className="score-base">
        <div className="recent min-w-0">
          <div className="delivery-strip scroll-thin" role="group" aria-label="Recent deliveries, select a ball for commentary">
            <span className="over-caption">Over {scoreboard.startedOver || 1}
              <strong>{currentOver?.runs ?? 0} {currentOver?.runs === 1 ? 'run' : 'runs'}</strong>
            </span>
            {recent.length === 0 && <span className="text-xs text-slate-400">Waiting for the first ball…</span>}
            {recent.map((ball, i) => {
              const isThisOver = ball.over === scoreboard.startedOver;
              const prevIsOldOver = i > 0 && recent[i - 1].over !== scoreboard.startedOver && isThisOver;
              return (
                <div key={ball.seq} className="delivery-item">
                  {prevIsOldOver && <span className="over-divider" aria-hidden="true" />}
                  <motion.button type="button"
                    aria-label={`Delivery ${ball.seq}, over ${ball.oversDisplay}, ${ball.isWicket ? 'wicket' : ball.label + ' runs'}. Go to commentary`}
                    title={`${ball.oversDisplay} · ${ball.bowler} to ${ball.striker} · ${ball.label}`}
                    onClick={() => onJumpToSeq(ball.seq)}
                    initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} whileHover={{ y: -3 }}
                    className={isThisOver ? 'this-over' : ''}>
                    <i style={{ height: ball.isWicket ? 17 : 3 + Math.min(ball.totalRuns, 7) * 2 }}
                      className={pillColor(ball.label)} />
                    <span className={pillColor(ball.label) + (i === recent.length - 1 ? ' ring-2 ring-white/60' : '')}>
                      {ball.label}
                    </span>
                  </motion.button>
                </div>
              );
            })}
          </div>

          {scoreboard.turningPoint && (() => {
            const tp = scoreboard.turningPoint;
            const shortHeadline = tp.headline.replace(
              /\b([A-Z])[a-z]+\s+([A-Z][a-z]+)\b/g,
              '$2'
            );
            return (
              <button
                type="button"
                onClick={() => onJumpToSeq(tp.seq)}
                className="turn flex items-center justify-between gap-2 rounded-lg bg-amber-500/[0.08] px-2.5 py-1.5 text-left text-[11px] transition hover:bg-amber-500/[0.15]"
                title={`${tp.headline} — jump to turning-point ball in feed`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <Flame className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span className="truncate text-slate-200">
                    <strong className="text-amber-300 font-semibold">Inn {tp.innings} · Ov {tp.oversDisplay}</strong>
                    {' · '}
                    {shortHeadline}
                  </span>
                </div>
                <span className="shrink-0 font-mono-num font-bold text-amber-300">
                  {scoreboard.teamAShort} {tp.deltaWinProb > 0 ? '+' : ''}{tp.deltaWinProb} pp
                </span>
              </button>
            );
          })()}
        </div>
        {scoreboard.status !== 'completed' && (
          <div className="probability">
            <span className="caption" title="Heuristic logistic estimate based on run rate, target, and wickets in hand">
              Win prob. (heuristic)
            </span>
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
        )}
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
