import { ArrowUpRight, History, X } from 'lucide-react';
import { motion } from 'framer-motion';
import type { ReplayRecap } from '../lib/replayRecap';

export function ReplayRecapCard({ recap, chase, canJump, onJump, onDismiss }: {
  recap: ReplayRecap; canJump: boolean; onJump: (seq: number) => void; onDismiss: () => void;
  chase?: { target: number; oversLimit: number };
}) {
  const { last, highlight, count, inningsCount, runs, wickets } = recap;
  const remaining = chase ? chase.oversLimit * 6 - last.legalBalls : 0;
  const context = recap.newCycle ? 'A new match started. ' : recap.newInnings ? 'The innings changed. ' : '';
  const label = highlight.isWicket ? 'View wicket' : highlight.isSix ? 'View six' : highlight.isBoundary ? 'View boundary' : 'View delivery';
  return (
    <motion.section id="replay-recap" tabIndex={-1} className="replay-story" aria-label="While you were away"
      initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .2 }}>
      <History size={23} aria-hidden="true" />
      <div role="status">
        <h2>While you were away</h2>
        {recap.firstRetainedSeq !== undefined && <p>Earlier deliveries have expired. Available history starts at delivery #{recap.firstRetainedSeq}.</p>}
        {chase && <div className="chase-equation" aria-label="Chase equation">
          <span>{recap.firstRetainedSeq || count !== inningsCount ? 'Before recovered deliveries' : 'Before'} <b>{chase.target - last.inningsRuns + runs} off {remaining + recap.legalBalls}</b></span>
          <i aria-hidden="true">→</i>
          <span>At reconnect <b>{Math.max(0, chase.target - last.inningsRuns)} off {remaining}</b></span>
        </div>}
        <p>{context}{count} {count === 1 ? 'delivery' : 'deliveries'} recovered. {last.battingTeam} added <b>{runs} {runs === 1 ? 'run' : 'runs'}</b> and lost <b>{wickets} {wickets === 1 ? 'wicket' : 'wickets'}</b>{count !== inningsCount ? ' in the latest innings' : ''}.</p>
        <small>At reconnect · Match {last.cycle}, innings {last.innings} · {last.battingTeam} {last.inningsRuns}/{last.inningsWickets} ({last.oversDisplay} ov)</small>
      </div>
      {canJump && <button type="button" className="replay-jump" onClick={() => onJump(highlight.seq)}>{label} #{highlight.seq} <ArrowUpRight size={15} /></button>}
      <button type="button" className="replay-dismiss" onClick={onDismiss} aria-label="Dismiss reconnect recap"><X size={17} /></button>
    </motion.section>
  );
}
