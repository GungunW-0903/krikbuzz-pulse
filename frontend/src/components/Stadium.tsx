import { motion, useReducedMotion } from 'framer-motion';

export type FlashKind = 'four' | 'six' | 'wicket' | 'wide' | 'noball' | 'run' | 'dot';

export interface BallFlashEvent {
  id: number;
  kind: FlashKind;
  label: string;
  sub: string;
}

const MOMENTS: Record<
  FlashKind,
  {
    color: string;
    x: string;
    y: string;
    turn: number;
    duration: number;
    beams: boolean;
    sparks: number;
    shake: boolean;
    sweep: boolean;
    drift: boolean;
    doubleRing: boolean;
  }
> = {
  four: { color: '#c0fa47', x: '35%', y: '-36%', turn: 75, duration: 2.0, beams: true, sparks: 16, shake: false, sweep: true, drift: false, doubleRing: false },
  six: { color: '#ffd24a', x: '27%', y: '-52%', turn: 125, duration: 2.2, beams: true, sparks: 20, shake: false, sweep: false, drift: false, doubleRing: false },
  wicket: { color: '#ff5069', x: '-28%', y: '34%', turn: -105, duration: 2.2, beams: true, sparks: 18, shake: true, sweep: false, drift: false, doubleRing: false },
  wide: { color: '#38bdf8', x: '44%', y: '-8%', turn: 40, duration: 1.8, beams: false, sparks: 0, shake: false, sweep: false, drift: true, doubleRing: false },
  noball: { color: '#fb923c', x: '0%', y: '-22%', turn: -30, duration: 1.9, beams: false, sparks: 8, shake: false, sweep: false, drift: false, doubleRing: true },
  run: { color: '#7dd3fc', x: '18%', y: '-14%', turn: 35, duration: 1.4, beams: false, sparks: 0, shake: false, sweep: false, drift: false, doubleRing: false },
  dot: { color: '#94a3b8', x: '0%', y: '4%', turn: 12, duration: 1.3, beams: false, sparks: 0, shake: false, sweep: false, drift: false, doubleRing: false },
};

function Celebration({ event }: { event: BallFlashEvent }) {
  const m = MOMENTS[event.kind];
  const displayText =
    event.kind === 'four'
      ? 'FOUR'
      : event.kind === 'six'
        ? 'SIX'
        : event.kind === 'wicket'
          ? 'OUT'
          : event.kind === 'wide'
            ? 'WIDE'
            : event.kind === 'noball'
              ? 'NO BALL'
              : event.label;

  return (
    <div className={`celebration celebration-${event.kind}`} style={{ color: m.color }}>
      {/* Primary expanding ring */}
      <motion.span
        className="impact"
        initial={{ scale: 0.4, opacity: event.kind === 'dot' ? 0.55 : 0.9 }}
        animate={{ scale: event.kind === 'dot' ? 1.55 : 2.35, opacity: 0 }}
        transition={{ duration: event.kind === 'dot' ? 0.9 : 0.85 }}
      />

      {/* Double warning ring for NO BALL */}
      {m.doubleRing && (
        <motion.span
          className="impact"
          initial={{ scale: 0.35, opacity: 0.85 }}
          animate={{ scale: 2.8, opacity: 0 }}
          transition={{ duration: 1.0, delay: 0.16 }}
        />
      )}

      {/* Horizontal ground boundary laser sweep for FOUR */}
      {m.sweep && (
        <motion.span
          className="boundary-sweep"
          initial={{ scaleX: 0, opacity: 0 }}
          animate={{ scaleX: [0, 1.8, 1.8], opacity: [0, 1, 0] }}
          transition={{ duration: 0.9, ease: 'easeOut' }}
        />
      )}

      {/* Wide sideways drift trail */}
      {m.drift && (
        <motion.span
          className="wide-trail"
          initial={{ x: '-35%', opacity: 0 }}
          animate={{ x: ['-35%', '48%'], opacity: [0, 0.95, 0] }}
          transition={{ duration: 0.85, ease: 'easeOut' }}
        />
      )}

      {/* Spark rays for boundaries, wickets, and no-balls */}
      {Array.from({ length: m.sparks }, (_, i) => (
        <span key={i} className="spark-axis" style={{ rotate: `${(360 / m.sparks) * i}deg` }}>
          <motion.i
            initial={{ y: 0, scaleY: 0.25 }}
            animate={{ y: i % 2 ? '-530%' : '-750%', opacity: [0, 1, 0], scaleY: [1, 1.6, 0.2] }}
            transition={{ duration: 0.7 + (i % 4) * 0.09, ease: 'easeOut' }}
          />
        </span>
      ))}

      {/* Kinetic callout label */}
      <motion.b
        initial={{ scale: 0.55, opacity: 0 }}
        animate={{
          scale: event.kind === 'dot' || event.kind === 'run'
            ? [0.65, 1.02, 1, 0.9]
            : [0.45, 1.15, 1, 1, 0.85],
          opacity: event.kind === 'dot' || event.kind === 'run'
            ? [0, 0.95, 0.95, 0]
            : [0, 1, 1, 1, 0],
        }}
        transition={{ duration: m.duration * 0.95 }}
        className={event.kind === 'dot' || event.kind === 'run' || event.kind === 'wide' || event.kind === 'noball' ? 'compact-callout' : undefined}
      >
        {displayText}
      </motion.b>
    </div>
  );
}

export function Stadium({ event }: { event?: BallFlashEvent | null }) {
  const still = useReducedMotion();
  const moment = event && !still ? MOMENTS[event.kind] : null;
  return (
    <div className="stadium" aria-hidden="true">
      {moment?.beams && <div className="beams"><i /><i /></div>}
      <motion.div
        className="delivery"
        initial={still ? false : { x: 110, rotate: 95, opacity: 0 }}
        animate={{ x: 0, rotate: 0, opacity: 1 }}
        transition={{ duration: 0.75, ease: [0.18, 0.76, 0.23, 1] }}
      >
        <svg className="orbit" viewBox="0 0 360 200" fill="none">
          <ellipse cx="180" cy="100" rx="165" ry="46" stroke="#d2caff" strokeOpacity=".45" strokeDasharray="2 6" />
          <ellipse cx="180" cy="100" rx="153" ry="40" stroke="#a49aff" strokeWidth="2" />
          <ellipse
            className="comet"
            cx="180"
            cy="100"
            rx="153"
            ry="40"
            pathLength="100"
            stroke="#d6ff7b"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray="16 84"
          />
        </svg>
        <motion.div
          key={moment ? `ball-${event?.id}` : 'idle'}
          animate={
            moment
              ? moment.shake
                ? {
                    x: ['0%', '-6%', '6%', '-4%', '0%', moment.x, '0%'],
                    y: ['0%', moment.y, moment.y, '0%'],
                    rotate: [0, moment.turn, moment.turn, 0],
                    scale: [1, 0.65, 0.65, 1],
                  }
                : {
                    x: ['0%', moment.x, moment.x, '0%'],
                    y: ['0%', moment.y, moment.y, '0%'],
                    rotate: [0, moment.turn, moment.turn, 0],
                    scale: [1, event?.kind === 'dot' ? 0.9 : 0.56, event?.kind === 'dot' ? 0.9 : 0.56, 1],
                  }
              : undefined
          }
          transition={{ duration: moment?.duration ?? 0.5, ease: 'easeOut' }}
        >
          <img src="/delivery.svg" alt="" />
        </motion.div>
        {moment && event && <Celebration key={`effect-${event.id}`} event={event} />}
      </motion.div>
    </div>
  );
}
