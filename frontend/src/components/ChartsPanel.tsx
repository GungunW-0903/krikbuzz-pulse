import { useId, useState } from 'react';
import { ChartNoAxesCombined } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import type { InningsCard, MatchScoreboard } from '../types';

interface ChartsPanelProps {
  scoreboard: MatchScoreboard;
  onJumpToSeq: (seq: number) => void;
}

function bucketBarColor(bucket: '0-5' | '6-10' | '11+'): string {
  if (bucket === '11+') return '#F59E0B';
  if (bucket === '6-10') return '#10B981';
  return '#38BDF8';
}

function ScorecardTable({ card }: { card: InningsCard }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs border-b border-white/[0.08] pb-1.5">
        <span className="font-display text-base font-bold uppercase tracking-wide text-white">
          {card.battingTeam} <span className="text-slate-400 font-sans text-[11px] font-normal ml-1">Inn {card.innings}</span>
        </span>
        <span className="font-mono-num font-bold text-emerald-300">
          {card.runs}/{card.wickets} <span className="text-slate-400 font-normal">({card.oversDisplay})</span>
        </span>
      </div>

      <table className="w-full text-left text-[11px]">
        <thead>
          <tr className="text-[10px] uppercase tracking-wider text-slate-500 border-b border-white/[0.06]">
            <th className="py-1 pr-2">Batter</th>
            <th className="py-1 px-1 text-right">R</th>
            <th className="py-1 px-1 text-right">B</th>
            <th className="py-1 px-1 text-right">4s</th>
            <th className="py-1 px-1 text-right">6s</th>
            <th className="py-1 pl-1 text-right">SR</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.04]">
          {card.batters.map((b) => (
            <tr key={b.name} className={b.onStrike ? 'bg-emerald-500/[0.06]' : ''}>
              <td className="py-1.5 pr-2">
                <div className={`font-medium ${b.out ? 'text-slate-400' : 'text-slate-100'}`}>
                  {b.name}{b.onStrike && <span className="ml-0.5 text-emerald-400">*</span>}
                </div>
                <div className="text-[9px] text-slate-500">{b.out ? b.dismissal : 'not out'}</div>
              </td>
              <td className="py-1.5 px-1 text-right font-mono-num font-bold text-white">{b.runs}</td>
              <td className="py-1.5 px-1 text-right font-mono-num text-slate-400">{b.balls}</td>
              <td className="py-1.5 px-1 text-right font-mono-num text-emerald-400/90">{b.fours}</td>
              <td className="py-1.5 px-1 text-right font-mono-num text-amber-400/90">{b.sixes}</td>
              <td className="py-1.5 pl-1 text-right font-mono-num text-slate-300">{b.strikeRate.toFixed(0)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {card.bowlers.length > 0 && (
        <table className="w-full text-left text-[11px] border-t border-white/[0.08]">
          <thead>
            <tr className="text-[10px] uppercase tracking-wider text-slate-500 border-b border-white/[0.06]">
              <th className="py-1.5 pr-2">Bowler</th>
              <th className="py-1.5 px-1 text-right">O</th>
              <th className="py-1.5 px-1 text-right">R</th>
              <th className="py-1.5 px-1 text-right">W</th>
              <th className="py-1.5 pl-1 text-right">Econ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.04]">
            {card.bowlers.map((bw) => (
              <tr key={bw.name}>
                <td className="py-1 pr-2 font-medium text-slate-200">{bw.name}</td>
                <td className="py-1 px-1 text-right font-mono-num text-slate-400">{bw.oversDisplay}</td>
                <td className="py-1 px-1 text-right font-mono-num text-slate-300">{bw.runs}</td>
                <td className="py-1 px-1 text-right font-mono-num font-bold text-red-400">{bw.wickets}</td>
                <td className="py-1 pl-1 text-right font-mono-num text-slate-300">{bw.economy.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function ChartsPanel({ scoreboard, onJumpToSeq }: ChartsPanelProps) {
  const [view, setView] = useState<'worm' | 'manhattan' | 'scorecard'>('worm');
  const still = useReducedMotion();
  const fillId = useId();
  const points = scoreboard.momentum;
  const activeCard =
    scoreboard.inningsCards.find((c) => c.innings === scoreboard.currentInnings) ??
    scoreboard.inningsCards[0];

  const W = 520;
  const H = 170;
  const padX = 20;
  const padY = 20;
  const innerW = W - padX * 2;
  const innerH = H - padY * 2;

  const polyline = points
    .map((p, i) => {
      const x = padX + (points.length <= 1 ? 0 : (i / (points.length - 1)) * innerW);
      const y = padY + ((100 - p.winProbTeamA) / 100) * innerH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const areaPath =
    points.length > 1
      ? `M ${padX},${padY + innerH / 2} L ${polyline.split(' ').join(' L ')} L ${padX + innerW},${padY + innerH / 2} Z`
      : '';

  const overs = activeCard?.overs ?? [];
  const maxOverRuns = Math.max(14, ...overs.map((o) => o.runs));

  return (
    <div className="analytics studio-panel rounded-2xl overflow-hidden flex flex-col">
      {/* Segmented Header */}
      <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-2">
        <h2 className="font-display text-lg font-bold tracking-wide text-white uppercase">
          <ChartNoAxesCombined size={18} /> Match Analytics
        </h2>
        <div className="flex rounded-lg bg-slate-950/60 p-0.5 text-[11px] font-semibold">
          {(
            [
              { id: 'worm', label: 'Win Worm' },
              { id: 'manhattan', label: 'Overs' },
              { id: 'scorecard', label: 'Scorecard' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setView(t.id)}
              className={`rounded-md px-2.5 py-1 transition ${
                view === t.id
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* View Content */}
      <motion.div key={view} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .24 }} className="p-4">
        {view === 'worm' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>{scoreboard.teamAShort} win probability swing · click dots to jump</span>
              <span className="flex items-center gap-2.5 text-[10px]">
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-red-500" /> Wkt</span>
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-400" /> 4/6</span>
              </span>
            </div>
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[185px]" role="group" aria-label="Win probability by delivery">
              <defs>
                <linearGradient id={fillId} x2="0" y2="1">
                  <stop stopColor="#c0fa47" stopOpacity=".52" />
                  <stop offset="1" stopColor="#c0fa47" stopOpacity=".05" />
                </linearGradient>
              </defs>
              <line x1={padX} y1={padY + innerH / 2} x2={W - padX} y2={padY + innerH / 2} stroke="rgba(148,163,184,0.22)" strokeDasharray="4 4" />
              <line x1={padX} y1={padY} x2={W - padX} y2={padY} stroke="rgba(148,163,184,0.08)" />
              <line x1={padX} y1={padY + innerH} x2={W - padX} y2={padY + innerH} stroke="rgba(148,163,184,0.08)" />
              <text x={padX} y={padY - 5} fill="#60A5FA" fontSize="9.5" fontWeight="700">{scoreboard.teamAShort} FAV</text>
              <text x={padX} y={H - 5} fill="#FBBF24" fontSize="9.5" fontWeight="700">{scoreboard.teamBShort} FAV</text>
              <text x={W - padX} y={padY + innerH / 2 - 4} fill="#a9acc1" fontSize="8.5" textAnchor="end">50%</text>

              {areaPath && <path d={areaPath} fill={`url(#${fillId})`} />}
              {points.length > 1 && (
                <motion.polyline initial={still ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: .65 }} fill="none" stroke="#c0fa47" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" points={polyline} />
              )}
              {points.length > 1 && (
                <g pointerEvents="none" transform={`translate(${W - padX}, ${padY + (100 - points[points.length - 1].winProbTeamA) / 100 * innerH})`}>
                  <circle className="worm-pulse" r="9" fill="#c0fa47" opacity=".3" />
                  <circle r="4" fill="white" stroke="#c0fa47" strokeWidth="2" />
                </g>
              )}
              {points.map((p, i) => {
                if (!p.isWicket && !p.isBoundary && scoreboard.turningPoint?.seq !== p.seq) return null;
                const x = padX + (points.length <= 1 ? 0 : (i / (points.length - 1)) * innerW);
                const y = padY + ((100 - p.winProbTeamA) / 100) * innerH;
                const isTP = scoreboard.turningPoint?.seq === p.seq;
                return (
                  <g key={p.seq} role="button" tabIndex={0}
                    aria-label={`Jump to delivery ${p.seq}, score ${p.runs} for ${p.wickets}`}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onJumpToSeq(p.seq); }
                    }}
                    className="cursor-pointer" onClick={() => onJumpToSeq(p.seq)}>
                    {isTP && <circle cx={x} cy={y} r="7.5" fill="none" stroke="#F59E0B" strokeWidth="1.6" />}
                    <circle cx={x} cy={y} r={p.isWicket ? 4 : 2.8} fill={p.isWicket ? '#EF4444' : '#F59E0B'} stroke="#0c1422" strokeWidth="1">
                      <title>{`#${p.seq} (${p.oversDisplay}): ${p.runs}/${p.wickets} · ${scoreboard.teamAShort} ${p.winProbTeamA}%`}</title>
                    </circle>
                  </g>
                );
              })}
            </svg>
          </div>
        )}

        {view === 'manhattan' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Runs per over ({activeCard?.battingTeam ?? scoreboard.battingTeam})</span>
              <span className="flex items-center gap-2 font-mono-num text-[10px]">
                <span className="text-sky-300">■ 0–5</span>
                <span className="text-emerald-300">■ 6–10</span>
                <span className="text-amber-300">■ 11+</span>
              </span>
            </div>
            <div className="grid gap-2 items-end h-[175px] pt-3 overflow-x-auto" style={{ gridTemplateColumns: `repeat(${scoreboard.oversLimit}, minmax(32px, 1fr))` }}>
              {Array.from({ length: scoreboard.oversLimit }, (_, idx) => {
                const ovNum = idx + 1;
                const row = overs.find((o) => o.over === ovNum);
                const hPct = row ? Math.max(12, Math.round((row.runs / maxOverRuns) * 100)) : 8;
                return (
                  <div key={ovNum} className="flex flex-col items-center gap-1.5 h-full justify-end">
                    <span className="font-mono-num text-xs font-bold text-slate-100">
                      {row ? row.runs : '—'}
                    </span>
                    <div className="relative flex w-full max-w-[48px] flex-1 items-end rounded-t-lg bg-white/[0.04] overflow-hidden">
                      <div
                        className="w-full rounded-t-lg transition-all duration-500"
                        style={{
                          height: `${hPct}%`,
                          backgroundColor: row ? bucketBarColor(row.bucket) : 'rgba(148,163,184,0.1)',
                          opacity: row && !row.complete ? 0.65 : 1,
                        }}
                      />
                      {row && row.wickets > 0 && (
                        <div className="absolute top-1.5 inset-x-0 flex justify-center gap-0.5">
                          {Array.from({ length: Math.min(3, row.wickets) }).map((_, w) => (
                            <span key={w} className="h-2.5 w-2.5 rounded-full bg-red-500 ring-1 ring-slate-950" />
                          ))}
                        </div>
                      )}
                    </div>
                    <span className="font-mono-num text-[10px] text-slate-400">Ov {ovNum}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {view === 'scorecard' && (
          <div className="space-y-4 max-h-[260px] overflow-y-auto pr-1 scroll-thin">
            {scoreboard.inningsCards.map((card) => (
              <ScorecardTable key={card.innings} card={card} />
            ))}
          </div>
        )}
      </motion.div>
    </div>
  );
}
