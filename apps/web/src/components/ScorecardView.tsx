'use client';

import {
  createDemoMatchMeta,
  getInitials,
  type ScoreboardSnapshot,
  type TeamFixture,
} from '@krikbuzz/shared';

interface ScorecardViewProps {
  scoreboard: ScoreboardSnapshot;
  mode: 'scorecard' | 'squads';
}

function roleTag(idx: number, team: TeamFixture, name: string): string {
  if (team.bowlers.includes(name) && idx < 6) return 'ALL';
  if (team.bowlers.includes(name)) return 'BOWL';
  if (idx === 5) return 'WK';
  return 'BAT';
}

export function ScorecardView({ scoreboard, mode }: ScorecardViewProps) {
  const meta = createDemoMatchMeta(scoreboard.oversLimit);
  const battingTeamObj = scoreboard.battingTeam === meta.teamA.name ? meta.teamA : meta.teamB;
  const battedNames = new Set(scoreboard.batters.map((b) => b.name));
  const yetToBat = battingTeamObj.batters.filter((n) => !battedNames.has(n));

  if (mode === 'squads') {
    return (
      <div className="grid gap-4 p-4 sm:grid-cols-2 max-h-[430px] overflow-y-auto scroll-stadium">
        {[
          { team: meta.teamA, accent: 'border-sky-400/50 bg-sky-500/15 text-sky-200', isBatting: scoreboard.battingTeam === meta.teamA.name },
          { team: meta.teamB, accent: 'border-rose-400/50 bg-rose-500/15 text-rose-200', isBatting: scoreboard.battingTeam === meta.teamB.name },
        ].map(({ team, accent, isBatting }) => (
          <div key={team.name} className="space-y-2">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <div className="flex items-center gap-2">
                <span className={`flex h-7 w-7 items-center justify-center rounded-lg border font-display text-xs font-extrabold ${accent}`}>
                  {team.short}
                </span>
                <span className="font-display text-sm font-bold text-white">{team.name}</span>
              </div>
              <span className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold uppercase ${isBatting ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-slate-300'}`}>
                {isBatting ? 'Batting' : 'Bowling'}
              </span>
            </div>

            <div className="space-y-1.5">
              {team.batters.map((playerName, idx) => {
                const isStriker = playerName === scoreboard.striker;
                const isNonStriker = playerName === scoreboard.nonStriker;
                const isBowler = playerName === scoreboard.bowler;
                const batStat = scoreboard.batters.find((b) => b.name === playerName);
                const bowlStat = scoreboard.bowlers.find((b) => b.name === playerName);

                return (
                  <div
                    key={playerName}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                      isStriker || isNonStriker
                        ? 'border-emerald-400/45 bg-emerald-500/10'
                        : isBowler
                          ? 'border-amber-400/45 bg-amber-500/10'
                          : 'border-white/[0.07] bg-white/[0.025]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 font-mono-num text-[9.5px] font-bold text-white">
                        {getInitials(playerName)}
                      </span>
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-100 truncate">
                          {playerName}
                          {isStriker && <span className="ml-1 text-emerald-300">*</span>}
                        </div>
                        <div className="text-[9.5px] text-slate-400 font-mono-num">
                          {roleTag(idx, team, playerName)}
                          {isStriker ? ' · ON STRIKE' : isNonStriker ? ' · BATTING' : isBowler ? ' · BOWLING' : batStat?.isOut ? ' · OUT' : ''}
                        </div>
                      </div>
                    </div>

                    <div className="text-right font-mono-num text-[11px] shrink-0 tabular-nums">
                      {batStat && <span className="text-white font-semibold">{batStat.runs}({batStat.balls})</span>}
                      {bowlStat && !batStat && <span className="text-sky-300 font-semibold">{bowlStat.wickets}/{bowlStat.runs}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="p-4 space-y-4 max-h-[430px] overflow-y-auto scroll-stadium">
      {/* Full Batting Scorecard */}
      <div>
        <div className="flex items-center justify-between border-b border-white/10 pb-2 mb-2">
          <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
            {scoreboard.battingTeam} — Batting (Inn {scoreboard.innings})
          </h3>
          <span className="font-mono-num text-xs font-bold text-amber-300 tabular-nums">
            {scoreboard.runs}/{scoreboard.wickets} ({scoreboard.overs} ov)
          </span>
        </div>

        {scoreboard.batters.length === 0 ? (
          <p className="text-xs text-slate-400 py-3">Waiting for batting figures…</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-[10px] uppercase tracking-wider text-slate-400 border-b border-white/10">
                  <th className="py-1.5 pr-2">Player</th>
                  <th className="py-1.5 px-1.5 text-right">R</th>
                  <th className="py-1.5 px-1.5 text-right">B</th>
                  <th className="py-1.5 px-1.5 text-right">4s</th>
                  <th className="py-1.5 px-1.5 text-right">6s</th>
                  <th className="py-1.5 pl-1.5 text-right">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {scoreboard.batters.map((b) => {
                  const isActive = b.name === scoreboard.striker || b.name === scoreboard.nonStriker;
                  return (
                    <tr key={b.name} className={isActive && !b.isOut ? 'bg-emerald-500/10' : ''}>
                      <td className="py-2 pr-2">
                        <div className="flex items-center gap-2">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 font-mono-num text-[9.5px] font-bold text-slate-200">
                            {getInitials(b.name)}
                          </span>
                          <div>
                            <div className={`font-semibold ${b.isOut ? 'text-slate-300' : 'text-white'}`}>
                              {b.name}
                              {b.name === scoreboard.striker && !b.isOut && <span className="ml-1 text-emerald-400">*</span>}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {b.isOut ? b.dismissal : isActive ? 'batting now' : 'not out'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2 px-1.5 text-right font-mono-num font-bold text-white tabular-nums">{b.runs}</td>
                      <td className="py-2 px-1.5 text-right font-mono-num text-slate-300 tabular-nums">{b.balls}</td>
                      <td className="py-2 px-1.5 text-right font-mono-num text-emerald-300 tabular-nums">{b.fours}</td>
                      <td className="py-2 px-1.5 text-right font-mono-num text-amber-300 tabular-nums">{b.sixes}</td>
                      <td className="py-2 pl-1.5 text-right font-mono-num text-slate-200 tabular-nums">{b.strikeRate.toFixed(1)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {yetToBat.length > 0 && (
          <div className="mt-2.5 pt-2 border-t border-white/[0.08] text-[11px] text-slate-400 leading-relaxed">
            <strong className="text-slate-200 uppercase text-[10px] tracking-wider mr-1.5">Yet to bat:</strong>
            {yetToBat.join(' · ')}
          </div>
        )}
      </div>

      {/* Full Bowling Scorecard */}
      <div>
        <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white border-b border-white/10 pb-2 mb-2">
          {scoreboard.bowlingTeam} — Bowling
        </h3>
        {scoreboard.bowlers.length === 0 ? (
          <p className="text-xs text-slate-400 py-2">No overs bowled yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-[10px] uppercase tracking-wider text-slate-400 border-b border-white/10">
                  <th className="py-1.5 pr-2">Bowler</th>
                  <th className="py-1.5 px-1.5 text-right">O</th>
                  <th className="py-1.5 px-1.5 text-right">R</th>
                  <th className="py-1.5 px-1.5 text-right">W</th>
                  <th className="py-1.5 px-1.5 text-right">Dots</th>
                  <th className="py-1.5 pl-1.5 text-right">Econ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {scoreboard.bowlers.map((bw) => (
                  <tr key={bw.name} className={bw.name === scoreboard.bowler ? 'bg-sky-500/10' : ''}>
                    <td className="py-2 pr-2 font-semibold text-white">
                      {bw.name}
                      {bw.name === scoreboard.bowler && (
                        <span className="ml-1.5 rounded bg-sky-500/25 px-1 py-0.5 text-[9px] font-bold uppercase text-sky-200">
                          Bowling
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-1.5 text-right font-mono-num text-slate-300 tabular-nums">{bw.overs}</td>
                    <td className="py-2 px-1.5 text-right font-mono-num text-slate-200 tabular-nums">{bw.runs}</td>
                    <td className="py-2 px-1.5 text-right font-mono-num font-bold text-red-400 tabular-nums">{bw.wickets}</td>
                    <td className="py-2 px-1.5 text-right font-mono-num text-slate-400 tabular-nums">{bw.dots}</td>
                    <td className="py-2 pl-1.5 text-right font-mono-num text-sky-200 tabular-nums">{bw.economy.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
