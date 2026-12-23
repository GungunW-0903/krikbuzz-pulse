import { motion, useReducedMotion } from 'framer-motion';

type Highlight = { id: number; kind: 'four' | 'six' | 'wicket' };
const moments = {
  four: { text: 'FOUR', color: '#c0fa47', x: '35%', y: '-40%', turn: 70 },
  six: { text: 'SIX', color: '#ffd24a', x: '27%', y: '-47%', turn: 115 },
  wicket: { text: 'OUT', color: '#ff5069', x: '-32%', y: '37%', turn: -95 },
};

function Celebration({ kind }: Pick<Highlight, 'kind'>) {
  const moment = moments[kind];
  return (
    <div className="celebration" style={{ color: moment.color }}>
      <motion.span className="impact" initial={{ scale: .4, opacity: .9 }}
        animate={{ scale: 2.25, opacity: 0 }} transition={{ duration: .8 }} />
      {Array.from({ length: 18 }, (_, i) => (
        <span key={i} className="spark-axis" style={{ rotate: (20 * i) + 'deg' }}>
          <motion.i initial={{ y: 0, scaleY: .25 }}
            animate={{ y: i % 2 ? '-530%' : '-750%', opacity: [0, 1, 0], scaleY: [1, 1.6, .2] }}
            transition={{ duration: .7 + (i % 4) * .09, ease: 'easeOut' }} />
        </span>
      ))}
      <motion.b initial={{ scale: .45, opacity: 0 }}
        animate={{ scale: [ .45, 1.12, 1, 1, .85 ], opacity: [0, 1, 1, 1, 0] }}
        transition={{ duration: 2.1, times: [0, .14, .22, .82, 1] }}>
        {moment.text}
      </motion.b>
    </div>
  );
}

export function Stadium({ event }: { event?: Highlight | null }) {
  const still = useReducedMotion();
  const moment = event && !still ? moments[event.kind] : null;
  return (
    <div className="stadium" aria-hidden="true">
      <div className="beams"><i /><i /></div>
      <motion.div className="delivery"
        initial={still ? false : { x: 110, rotate: 95, opacity: 0 }}
        animate={{ x: 0, rotate: 0, opacity: 1 }}
        transition={{ duration: .75, ease: [.18, .76, .23, 1] }}>
        <svg className="orbit" viewBox="0 0 360 200" fill="none">
          <ellipse cx="180" cy="100" rx="165" ry="46" stroke="#d2caff" strokeOpacity=".45" strokeDasharray="2 6" />
          <ellipse cx="180" cy="100" rx="153" ry="40" stroke="#a49aff" strokeWidth="2" />
          <ellipse className="comet" cx="180" cy="100" rx="153" ry="40" pathLength="100"
            stroke="#d6ff7b" strokeWidth="3" strokeLinecap="round" strokeDasharray="16 84" />
        </svg>
        <motion.div key={moment ? 'ball-' + event?.id : 'idle'}
          animate={moment ? {
            x: ['0%', moment.x, moment.x, '0%'], y: ['0%', moment.y, moment.y, '0%'],
            rotate: [0, moment.turn, moment.turn, 0], scale: [1, .52, .52, 1],
          } : undefined}
          transition={{ duration: 2.12, times: [0, .18, .8, 1], ease: 'easeOut' }}>
          <motion.img src="/delivery.svg" alt=""
            animate={still ? undefined : { y: [0, -7, 0], rotate: [-4, 3, -4] }}
            transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }} />
        </motion.div>
        {moment && event && <Celebration key={'effect-' + event.id} kind={event.kind} />}
      </motion.div>
    </div>
  );
}
