'use client';

import type { BallEvent, ScoreboardSnapshot } from '@krikbuzz/shared';
import { Bell, Code2, Headphones, Radio, RotateCcw, Shield, Users } from 'lucide-react';

interface StadiumHeroProps {
  scoreboard: ScoreboardSnapshot;
  wsState: 'LIVE' | 'REPLAYING' | 'TUNNEL';
  pingMs: number | null;
  tunnelSimulated: boolean;
  onToggleTunnel: () => void;
  radioOn: boolean;
  radioSpeaking: boolean;
  onToggleRadio: () => void;
  onOpenXRay: () => void;
  onAlertsClick: () => void;
  alertsOn?: boolean;
  userLabel: string | null;
  isAdmin: boolean;
  onAuthClick: () => void;
  onLogout: () => void;
  flashBanner: { label: string; kind: 'four' | 'six' | 'wicket' } | null;
  cycleBalls: BallEvent[];
  scrubIndex: number | null;
  onScrub: (idx: number | null) => void;
  onSimulate: (payload: Record<string, unknown>) => void;
}

function shieldInitials(short: string, isTeamA: boolean) {
  return (
    <div
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 font-display text-xs font-extrabold tracking-tight shadow-md ${
        isTeamA
          ? 'border-sky-300/80 bg-gradient-to-br from-sky-600 to-blue-900 text-white'
          : 'border-rose-300/80 bg-gradient-to-br from-red-600 to-rose-950 text-white'
      }`}
    >
      {short}
    </div>
  );
}

function ballOrbClass(lbl: string): string {
  if (lbl === 'W') return 'ball-orb-wicket';
  if (lbl === '6') return 'ball-orb-six';
  if (lbl === '4') return 'ball-orb-four';
  if (lbl.startsWith('WD') || lbl.startsWith('NB')) return 'ball-orb-extra';
  if (lbl === '0') return 'ball-orb-dot';
  return 'ball-orb-run';
}

export function StadiumHero({
  scoreboard,
  wsState,
  pingMs,
  tunnelSimulated,
  onToggleTunnel,
  radioOn,
  radioSpeaking,
  onToggleRadio,
  onOpenXRay,
  onAlertsClick,
  alertsOn,
  userLabel,
  isAdmin,
  onAuthClick,
  onLogout,
  flashBanner,
  cycleBalls,
  scrubIndex,
  onScrub,
  onSimulate,
}: StadiumHeroProps) {
  const isScrubbing = scrubIndex !== null;
  const innBalls = cycleBalls.filter((b) => b.innings === scoreboard.innings);
  const maxIdx = Math.max(0, innBalls.length - 1);
  const activeIdx = isScrubbing ? Math.min(maxIdx, scrubIndex) : maxIdx;
  const progressPct = innBalls.length <= 1 ? 100 : Math.round((activeIdx / maxIdx) * 100);

  // Fill 6 circular slots for "THIS OVER" (extra deliveries expand gracefully)
  const overBalls = scoreboard.thisOverLabels;
  const slotCount = Math.max(6, overBalls.length);

  // Current partnership computed cleanly from active innings balls since last wicket
  let pRuns = 0;
  let pBalls = 0;
  for (let i = innBalls.length - 1; i >= 0; i -= 1) {
    if (innBalls[i].isWicket) break;
    pRuns += innBalls[i].totalRuns;
    if (innBalls[i].isLegal) pBalls += 1;
  }

  const teamABatting = scoreboard.battingTeam === scoreboard.teamA;

  return (
    <div className="space-y-3">
      {/* Slim Top Navigation Bar (Matches Reference Image #1) */}
      <header className="stadium-card flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2 sm:px-5">
        <div className="flex items-center gap-2.5 min-w-0">
          <img src="/icon.svg" alt="" className="h-8 w-8 shrink-0" />
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-display text-lg sm:text-xl font-bold tracking-tight text-white whitespace-nowrap">
              Krikbuzz Live
            </span>
            <span className="rounded-full bg-sky-500/20 border border-sky-400/40 px-2 py-0.5 font-mono-num text-[10px] font-bold uppercase tracking-wider text-sky-300">
              DEMO
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onAlertsClick}
            className={`hidden md:inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              alertsOn
                ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                : 'border-white/15 bg-white/[0.04] text-slate-200 hover:bg-white/10'
            }`}
            title={alertsOn ? 'Wicket Web Push alerts ON' : 'Enable Web Push wicket alerts'}
          >
            <Bell className={`h-3.5 w-3.5 ${alertsOn ? 'text-amber-300' : 'text-slate-300'}`} />
            {alertsOn ? 'Alerts On' : 'Alerts'}
          </button>

          <button
            type="button"
            onClick={onToggleRadio}
            className={`hidden sm:inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              radioOn
                ? 'border-sky-400/60 bg-sky-500/20 text-sky-100'
                : 'border-white/15 bg-white/[0.04] text-slate-200 hover:bg-white/10'
            }`}
            title="Hands-free Stadium Radio audio (queued, clear voice + over summaries)"
          >
            <Headphones className="h-3.5 w-3.5" />
            {radioOn ? 'Radio On' : 'Radio'}
            {radioOn && radioSpeaking && (
              <span className="flex items-end gap-[2px] h-3 ml-0.5" aria-hidden="true">
                <span className="w-[2px] h-1.5 bg-sky-300 animate-pulse" />
                <span className="w-[2px] h-3 bg-sky-300 animate-pulse" />
                <span className="w-[2px] h-2 bg-sky-300 animate-pulse" />
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleTunnel}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              tunnelSimulated
                ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                : 'border-white/15 bg-white/[0.04] text-slate-200 hover:bg-white/10'
            }`}
            title="Simulate losing connection mid-over (zero-gap WS replay proof)"
          >
            <Radio className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{tunnelSimulated ? 'Reconnect' : 'Offline Test'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenXRay}
            className="rounded-lg border border-white/15 bg-white/[0.04] p-1.5 text-slate-200 hover:border-sky-400/50 hover:text-sky-200 transition"
            aria-label="Press Box X-Ray Drawer"
            title="Press Box X-Ray Telemetry (</>)"
          >
            <Code2 className="h-4 w-4" />
          </button>

          {userLabel ? (
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500/20 border border-sky-400/40 px-2.5 py-1.5 text-xs font-semibold text-sky-100 hover:bg-sky-500/30 transition"
              title="Click to sign out"
            >
              {isAdmin && <Shield className="h-3.5 w-3.5 text-amber-300" />}
              <span className="max-w-[80px] truncate">{userLabel}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onAuthClick}
              className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-slate-950 shadow-[0_0_16px_rgba(56,189,248,0.35)] hover:bg-sky-400 transition whitespace-nowrap"
            >
              Sign In
            </button>
          )}
        </div>
      </header>

      {/* Hero Scoreboard Card with Cyan -> Gold Rim Border */}
      <section className="hero-rim rounded-2xl px-4 py-4 sm:px-6 sm:py-5" aria-label="Live match scoreboard">
        <div className="grid gap-4 lg:grid-cols-[1.1fr_1.3fr_0.95fr] lg:items-center">
          {/* Left: Team Shields + Live Status Pill */}
          <div className="space-y-2.5 min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="flex items-center gap-2">
                {shieldInitials(scoreboard.teamAShort, true)}
                <div className="leading-tight font-display text-sm sm:text-base font-bold text-white">
                  <div>{scoreboard.teamA.split(' ')[0]}</div>
                  <div className="flex items-center gap-1">
                    {scoreboard.teamA.split(' ').slice(1).join(' ')}
                    {teamABatting && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" title="Batting now" />}
                  </div>
                </div>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 px-0.5">
                vs
              </span>
              <div className="flex items-center gap-2">
                {shieldInitials(scoreboard.teamBShort, false)}
                <div className="leading-tight font-display text-sm sm:text-base font-bold text-white">
                  <div>{scoreboard.teamB.split(' ')[0]}</div>
                  <div className="flex items-center gap-1">
                    {scoreboard.teamB.split(' ').slice(1).join(' ')}
                    {!teamABatting && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" title="Batting now" />}
                  </div>
                </div>
              </div>
            </div>

            <div className="text-xs text-slate-300/85">
              {scoreboard.oversLimit}-Over Final · Match #{scoreboard.id}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono-num text-[11px] font-semibold border ${
                  wsState === 'LIVE'
                    ? 'border-red-500/50 bg-red-500/18 text-red-200'
                    : wsState === 'REPLAYING'
                      ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                      : 'border-amber-400/60 bg-amber-500/25 text-amber-100'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${wsState === 'LIVE' ? 'bg-red-400 animate-live-red' : 'bg-amber-300'}`} />
                {wsState === 'LIVE' ? 'LIVE' : wsState}
                {pingMs !== null && wsState === 'LIVE' ? ` · ${pingMs}ms` : ''}
                {` · seq #${scoreboard.lastSeq}`}
              </span>

              {flashBanner && (
                <span
                  role="status"
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider animate-pop-ball ${
                    flashBanner.kind === 'wicket'
                      ? 'bg-red-500 text-white'
                      : flashBanner.kind === 'six'
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-emerald-400 text-slate-950'
                  }`}
                >
                  {flashBanner.label}
                </span>
              )}
            </div>
          </div>

          {/* Center: Big Crisp Score + Gradient Situation Strip */}
          <div className="flex flex-col items-start lg:items-center gap-2.5">
            <div className="flex items-baseline gap-3">
              <h1
                key={`${scoreboard.runs}-${scoreboard.wickets}`}
                className="font-display text-5xl sm:text-6xl font-bold leading-none tracking-tight text-white tabular-nums animate-pop-ball"
                aria-live="polite"
              >
                {scoreboard.runs}/{scoreboard.wickets}
              </h1>
              <span className="font-display text-xl sm:text-2xl font-bold text-amber-300 tabular-nums">
                {scoreboard.overs} <span className="text-sm font-semibold tracking-wider">OV</span>
              </span>
            </div>

            <div className="status-gradient-pill inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-full px-3.5 py-1 text-[11px] font-extrabold tracking-wide text-slate-950 uppercase tabular-nums shadow-lg">
              {scoreboard.resultText ? (
                <span>{scoreboard.resultText}</span>
              ) : scoreboard.target !== null && scoreboard.runsNeeded !== null ? (
                <>
                  <span>NEED {scoreboard.runsNeeded} OFF {scoreboard.ballsRemaining}</span>
                  <span className="opacity-50">·</span>
                  <span>CRR {scoreboard.runRate.toFixed(2)}</span>
                  <span className="opacity-50">·</span>
                  <span>RRR {(scoreboard.requiredRunRate ?? 0).toFixed(2)}</span>
                  <span className="opacity-50 hidden sm:inline">·</span>
                  <span className="hidden sm:inline">TARGET {scoreboard.target}</span>
                </>
              ) : (
                <>
                  <span>INN {scoreboard.innings}</span>
                  <span className="opacity-50">·</span>
                  <span>CRR {scoreboard.runRate.toFixed(2)}</span>
                  <span className="opacity-50">·</span>
                  <span>{scoreboard.ballsRemaining} BALLS LEFT</span>
                </>
              )}
            </div>
          </div>

          {/* Right: THIS OVER — 6 Circular Glowing Slots */}
          <div className="flex flex-col lg:items-end gap-2">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-slate-300/80">
              This Over
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {Array.from({ length: slotCount }, (_, i) => {
                const lbl = overBalls[i];
                if (!lbl) {
                  return (
                    <span
                      key={`empty-${i}`}
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-dashed border-slate-500/55 bg-white/[0.02]"
                    />
                  );
                }
                return (
                  <span
                    key={`${scoreboard.lastSeq}-${i}`}
                    className={`flex h-9 min-w-9 items-center justify-center rounded-full px-1.5 font-mono-num text-xs font-extrabold ${ballOrbClass(
                      lbl
                    )} ${i === overBalls.length - 1 ? 'animate-pop-ball' : ''}`}
                  >
                    {lbl}
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        {/* Full-Width Glowing Event-Sourced Time-Travel Scrubber */}
        <div className="mt-4 pt-3 border-t border-white/10">
          <div className="flex items-center gap-3 text-[11px] font-mono-num text-slate-300">
            <span className="shrink-0 text-slate-400">0.1</span>
            <div className="relative flex-1 flex items-center h-6">
              {/* Background Track */}
              <div className="w-full h-[3px] rounded-full bg-slate-600/50 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-400 via-sky-300 to-cyan-200 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              {/* Wicket markers scoped strictly to the CURRENT innings (no fake dots on 63/0!) */}
              {innBalls.map((b, idx) =>
                b.isWicket ? (
                  <span
                    key={b.seq}
                    title={`Wicket at ${Math.floor(b.legalBallsAfter / 6)}.${b.legalBallsAfter % 6} (#${b.seq})`}
                    className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-slate-950"
                    style={{ left: `${innBalls.length <= 1 ? 0 : (idx / (innBalls.length - 1)) * 100}%` }}
                  />
                ) : null
              )}
              <input
                type="range"
                min={0}
                max={maxIdx}
                value={activeIdx}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  onScrub(val >= maxIdx ? null : val);
                }}
                aria-label="Ball-by-ball Time-Travel Scrubber"
                className="absolute inset-0 w-full opacity-0 cursor-pointer"
              />
              {/* Visible Glowing Bead */}
              <span
                className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3.5 w-3.5 rounded-full bg-sky-300 ring-4 ring-sky-400/25 shadow-[0_0_12px_#38bdf8]"
                style={{ left: `${progressPct}%` }}
              />
            </div>
            {isScrubbing ? (
              <button
                type="button"
                onClick={() => onScrub(null)}
                className="shrink-0 inline-flex items-center gap-1 rounded-full bg-red-500 px-2.5 py-0.5 text-[10px] font-bold text-white hover:bg-red-400 transition"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                Jump to LIVE
              </button>
            ) : (
              <span className="shrink-0 text-sky-300 font-semibold hidden sm:inline">
                LIVE · Time-Travel
              </span>
            )}
            <span className="shrink-0 text-slate-300">{scoreboard.overs} OV</span>
          </div>
        </div>

        {/* Admin Referee Controls (Hidden from fans) */}
        {isAdmin && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2.5 text-[10.5px]">
            <span className="font-bold uppercase tracking-wider text-amber-300 mr-1">Referee:</span>
            {[
              { l: '0', p: { runs: 0 } },
              { l: '1', p: { runs: 1 } },
              { l: '4', p: { runs: 4 } },
              { l: '6', p: { runs: 6 } },
              { l: 'W', p: { isWicket: true, wicketType: 'bowled' } },
              { l: 'WD', p: { extraType: 'wide' } },
              { l: 'NB+4', p: { extraType: 'noball', runs: 4 } },
            ].map((b) => (
              <button
                key={b.l}
                type="button"
                onClick={() => onSimulate(b.p)}
                className="rounded-md border border-white/15 bg-white/[0.06] px-2.5 py-0.5 font-mono-num font-bold text-white hover:bg-sky-500/30 transition"
              >
                {b.l}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Single-Row Golden-Rim Batter / Partnership / Bowler Ticker Strip (FULL Player Names!) */}
      <div className="ticker-rim flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-xl px-4 py-2.5 text-xs text-slate-200 tabular-nums">
        <span className="inline-flex items-center gap-1.5">
          <span className="text-amber-300">🏏</span>
          <strong className="text-white">{scoreboard.striker}*</strong>
          <span className="font-mono-num text-white font-semibold">
            {scoreboard.strikerStats ? `${scoreboard.strikerStats.runs} (${scoreboard.strikerStats.balls})` : '0 (0)'}
          </span>
          <span className="text-slate-400 font-mono-num">
            SR {scoreboard.strikerStats ? scoreboard.strikerStats.strikeRate.toFixed(1) : '0.0'}
          </span>
        </span>
        <span className="text-slate-600 hidden sm:inline">·</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="text-slate-100 font-medium">{scoreboard.nonStriker}</span>
          <span className="font-mono-num text-slate-300">
            {scoreboard.nonStrikerStats ? `${scoreboard.nonStrikerStats.runs} (${scoreboard.nonStrikerStats.balls})` : '0 (0)'}
          </span>
          <span className="text-slate-400 font-mono-num hidden md:inline">
            SR {scoreboard.nonStrikerStats ? scoreboard.nonStrikerStats.strikeRate.toFixed(1) : '0.0'}
          </span>
        </span>
        <span className="text-slate-600 hidden sm:inline">·</span>
        <span className="inline-flex items-center gap-1.5 text-slate-300">
          <Users className="h-3.5 w-3.5 text-sky-300" />
          Partnership <strong className="font-mono-num text-white">{pRuns} ({pBalls})</strong>
        </span>
        <span className="text-slate-600 hidden sm:inline">·</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="text-red-400">●</span>
          <strong className="text-white">{scoreboard.bowler}</strong>
          <span className="font-mono-num text-sky-200">
            {scoreboard.bowlerStats
              ? `${scoreboard.bowlerStats.wickets}/${scoreboard.bowlerStats.runs} (${scoreboard.bowlerStats.overs})`
              : '0/0 (0.0)'}
          </span>
        </span>
      </div>
    </div>
  );
}
