import { ArrowUpRight, History, X } from 'lucide-react';
import { motion } from 'framer-motion';
import type { ReplayRecap } from '../lib/replayRecap';

export function ReplayRecapCard({ recap, canJump, onJump, onDismiss }: {
  recap: ReplayRecap; canJump: boolean; onJump: (seq: number) => void; onDismiss: () => void;
}) {
  const { last, highlight, count, inningsCount, runs, wickets } = recap;
  const context = recap.newCycle ? 'A new match started. ' : recap.newInnings ? 'The innings changed. ' : '';
  const label = highlight.isWicket ? 'View wicket' : highlight.isSix ? 'View six' : highlight.isBoundary ? 'View boundary' : 'View delivery';
  return (
    <motion.section id="replay-recap" tabIndex={-1} className="replay-story" aria-label="While you were away"
      initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .2 }}>
      <History size={23} aria-hidden="true" />
      <div role="status">
        <h2>While you were away</h2>
        <p>{context}{count} {count === 1 ? 'delivery' : 'deliveries'} recovered. {last.battingTeam} added <b>{runs} {runs === 1 ? 'run' : 'runs'}</b> and lost <b>{wickets} {wickets === 1 ? 'wicket' : 'wickets'}</b>{count !== inningsCount ? ' in the latest innings' : ''}.</p>
        <small>At reconnect · Match {last.cycle}, innings {last.innings} · {last.battingTeam} {last.inningsRuns}/{last.inningsWickets} ({last.oversDisplay} ov)</small>
      </div>
      {canJump && <button type="button" className="replay-jump" onClick={() => onJump(highlight.seq)}>{label} <ArrowUpRight size={15} /></button>}
      <button type="button" className="replay-dismiss" onClick={onDismiss} aria-label="Dismiss reconnect recap"><X size={17} /></button>
    </motion.section>
  );
}
