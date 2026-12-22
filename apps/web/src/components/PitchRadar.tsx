'use client';

import type { BallEvent } from '@krikbuzz/shared';

interface PitchRadarProps {
  lastBall: BallEvent | null;
  recentBalls: BallEvent[];
}

/**
 * Zero-video, live SVG 22-Yard Broadcast Pitch & Wagon-Wheel Radar.
 * Purely derived from real `BallEvent` WS frames (deterministic angle from seq
 * so the same delivery ALWAYS replays identically during Time-Travel Scrub!).
 */
export function PitchRadar({ lastBall, recentBalls }: PitchRadarProps) {
  const trail = recentBalls.slice(-8);

  // Deterministic shot angle (in radians) from seq + outcome so replays are 100% consistent
  const angleForBall = (b: BallEvent) => {
    const seed = ((b.seq * 73 + b.runsOffBat * 19) % 360) * (Math.PI / 180);
    return seed;
  };

  const cx = 190;
  const cy = 62;

  const shotTarget = (b: BallEvent) => {
    if (b.isWicket) return { x: cx + 10, y: cy, color: '#ef4444', dist: 0 };
    if (b.extraType === 'wide') return { x: cx + 14, y: cy + 20, color: '#38bdf8', dist: 24 };
    if (b.extraType === 'noball') return { x: cx + 22, y: cy - 18, color: '#60a5fa', dist: 28 };
    const ang = angleForBall(b);
    const radius =
      b.runsOffBat === 6 ? 158 : b.runsOffBat === 4 ? 128 : b.runsOffBat === 2 ? 78 : b.runsOffBat === 1 ? 52 : 18;
    const x = cx + Math.cos(ang) * radius;
    const y = cy + Math.sin(ang) * (radius * 0.34);
    const color =
      b.runsOffBat === 6 ? '#f5b942' : b.runsOffBat === 4 ? '#22c55e' : b.runsOffBat === 0 ? '#64748b' : '#38bdf8';
    return { x, y, color, dist: radius };
  };

  const active = lastBall ? shotTarget(lastBall) : null;

  return (
    <div className="relative overflow-hidden rounded-xl border border-emerald-500/20 bg-gradient-to-b from-[#071f1a]/90 via-[#0b2f24]/90 to-[#061813]/95 px-3 py-2">
      <div className="flex items-center justify-between text-[10px] font-mono-num uppercase tracking-wider text-emerald-200/75 mb-1">
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          Live Pitch Radar
        </span>
        {lastBall ? (
          <span className={lastBall.isWicket ? 'text-red-300 font-bold' : lastBall.runsOffBat === 6 ? 'text-amber-300 font-bold' : 'text-sky-200'}>
            {lastBall.isWicket
              ? `TIMBER! · ${lastBall.wicketType ?? 'out'}`
              : lastBall.runsOffBat === 6
                ? 'MAXIMUM · OVER THE ROPE'
                : lastBall.runsOffBat === 4
                  ? 'BOUNDARY · FOUR'
                  : lastBall.extraType
                    ? `${lastBall.extraType.toUpperCase()} · +${lastBall.totalRuns}`
                    : `SEQ #${lastBall.seq} · ${lastBall.runsOffBat} RUN${lastBall.runsOffBat === 1 ? '' : 'S'}`}
          </span>
        ) : (
          <span>Standby</span>
        )}
      </div>

      <svg viewBox="0 0 380 124" className="w-full h-[96px]" role="img" aria-label="Live cricket pitch radar and shot trajectory">
        {/* Outfield turf oval + inner 30-yard circle */}
        <ellipse cx={cx} cy={cy} rx="152" ry="52" fill="rgba(16,185,129,0.08)" stroke="rgba(226,232,240,0.22)" strokeWidth="1.2" />
        <ellipse cx={cx} cy={cy} rx="86" ry="30" fill="none" stroke="rgba(226,232,240,0.16)" strokeDasharray="4 4" />

        {/* Subtle mowed pitch stripes */}
        <rect x={cx - 32} y={cy - 7} width="64" height="14" rx="2" fill="#b49a67" fillOpacity="0.32" stroke="rgba(245,235,205,0.4)" strokeWidth="0.9" />
        {/* Creases */}
        <line x1={cx - 26} y1={cy - 7} x2={cx - 26} y2={cy + 7} stroke="rgba(255,255,255,0.65)" strokeWidth="1" />
        <line x1={cx + 26} y1={cy - 7} x2={cx + 26} y2={cy + 7} stroke="rgba(255,255,255,0.65)" strokeWidth="1" />
        {/* Stumps */}
        <line x1={cx - 30} y1={cy - 3} x2={cx - 30} y2={cy + 3} stroke="#f8fafc" strokeWidth="1.8" />
        <line x1={cx + 30} y1={cy - 3} x2={cx + 30} y2={cy + 3} stroke={lastBall?.isWicket ? '#ef4444' : '#f8fafc'} strokeWidth="1.8" />

        {/* Previous ball faint wagon-wheel rays */}
        {trail.slice(0, -1).map((b) => {
          if (b.runsOffBat === 0 && !b.isWicket) return null;
          const t = shotTarget(b);
          return (
            <line
              key={b.seq}
              x1={cx}
              y1={cy}
              x2={t.x}
              y2={t.y}
              stroke={t.color}
              strokeWidth="1"
              strokeOpacity="0.28"
            />
          );
        })}

        {/* Active latest delivery animation */}
        {lastBall && active && (
          <g key={lastBall.seq} className="animate-pop-ball">
            {lastBall.isWicket ? (
              <>
                {/* Bowled crimson seam + flying bails */}
                <line x1={cx - 28} y1={cy} x2={cx + 30} y2={cy} stroke="#ef4444" strokeWidth="2.4" strokeDasharray="4 2" />
                <line x1={cx + 30} y1={cy - 4} x2={cx + 46} y2={cy - 18} stroke="#fde047" strokeWidth="2.4" strokeLinecap="round" />
                <line x1={cx + 32} y1={cy + 3} x2={cx + 48} y2={cy + 14} stroke="#fde047" strokeWidth="2.2" strokeLinecap="round" />
                <circle cx={cx + 30} cy={cy} r="10" fill="none" stroke="#ef4444" strokeWidth="1.6" opacity="0.85" />
              </>
            ) : lastBall.runsOffBat === 6 ? (
              <>
                {/* High soaring parabolic SIX arc */}
                <path
                  d={`M ${cx} ${cy} Q ${(cx + active.x) / 2} ${Math.min(cy, active.y) - 42} ${active.x} ${active.y}`}
                  fill="none"
                  stroke="#f5b942"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
                <circle cx={active.x} cy={active.y} r="6.5" fill="none" stroke="#f5b942" strokeWidth="1.6" opacity="0.8" />
                <circle cx={active.x} cy={active.y} r="3.5" fill="#fde68a" />
              </>
            ) : (
              <>
                {/* Grounded shot / extra */}
                <line
                  x1={cx}
                  y1={cy}
                  x2={active.x}
                  y2={active.y}
                  stroke={active.color}
                  strokeWidth={lastBall.runsOffBat === 4 ? '2.5' : '1.8'}
                  strokeDasharray={lastBall.extraType ? '4 3' : undefined}
                  strokeLinecap="round"
                />
                <circle cx={active.x} cy={active.y} r={lastBall.runsOffBat === 4 ? '4.5' : '3'} fill={active.color} />
              </>
            )}
          </g>
        )}

        {/* Free-hit glowing ring on next delivery */}
        {lastBall?.extraType === 'noball' && (
          <circle cx={cx} cy={cy} r="16" fill="none" stroke="#38bdf8" strokeWidth="1.5" strokeDasharray="3 3" />
        )}
      </svg>
    </div>
  );
}
