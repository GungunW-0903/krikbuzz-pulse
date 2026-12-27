import { UserRound } from 'lucide-react';
import type { InningsCard } from '../types';

export function ScorecardTable({ card }: { card: InningsCard }) {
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
                  <UserRound size={13} aria-hidden="true" className="scorecard-person" />{b.name}{b.onStrike && <span className="ml-0.5 text-emerald-400">*</span>}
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
                <td className="py-1 pr-2 font-medium text-slate-200"><UserRound size={13} aria-hidden="true" className="scorecard-person" />{bw.name}</td>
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
