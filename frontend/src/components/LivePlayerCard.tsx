import { useRef } from 'react';
import { MatchIcon } from './MatchIcon';
import { ArrowUpRight, UserRound, X } from 'lucide-react';
import { motion } from 'framer-motion';
import type { MatchScoreboard } from '../types';
import { ScorecardTable } from './ScorecardTable';

export function LivePlayerCard({ scoreboard }: { scoreboard: MatchScoreboard }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { striker, nonStriker, currentBowler, inningsCards, status } = scoreboard;
  const battingFirst = scoreboard.currentInnings === 1;
  const batTeam = battingFirst ? scoreboard.teamAShort : scoreboard.teamBShort;
  const bowlTeam = battingFirst ? scoreboard.teamBShort : scoreboard.teamAShort;

  return (
    <section className="player-card" aria-label="Player scoreboard">
      <header>
        <h2>Player scoreboard</h2>
        <button type="button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
          Full scorecard <ArrowUpRight size={15} aria-hidden="true" />
        </button>
      </header>
      {status === 'live' ? (
        <>
          <table className="crease-table" aria-label={batTeam + ' batting'}>
            <thead><tr>
              <th scope="col"><MatchIcon name="bat" size={16} /> Batting · {batTeam}</th>
              <th scope="col">Runs</th><th scope="col">Balls</th>
            </tr></thead>
            <tbody>{[striker, nonStriker].map((batter, index) => (
              <tr key={index} className={index === 0 ? 'on-strike' : ''}>
                <th scope="row">
                  <div className="player-identity"><span className="player-avatar"><UserRound size={17} /></span><div>
                  <span className="player-role">{index === 0 ? 'On strike' : 'Non-striker'}</span>
                  <motion.span className="player-name" key={batter?.name} initial={{ opacity: .6 }} animate={{ opacity: 1 }}>
                    {batter?.name ?? 'Awaiting batter'}
                  </motion.span></div></div>
                </th>
                <td>{batter?.runs ?? '—'}</td><td>{batter?.balls ?? '—'}</td>
              </tr>
            ))}</tbody>
          </table>
          <div className="bowler-line">
            <div className="player-identity"><span className="player-avatar"><UserRound size={17} /></span><div><span className="player-role"><MatchIcon name="ball" size={15} /> Bowling · {bowlTeam}</span>
              <strong className="player-name">{currentBowler?.name ?? 'Awaiting bowler'}</strong></div>
            </div>
            {currentBowler && <div className="bowler-figures">
              <strong aria-label={currentBowler.wickets + ' wickets for ' + currentBowler.runs + ' runs'}>
                {currentBowler.wickets}/{currentBowler.runs}
              </strong>
              <span>{currentBowler.oversDisplay} ov · Econ {currentBowler.economy.toFixed(1)}</span>
            </div>}
          </div>
        </>
      ) : (
        <div className="innings-totals">
          <span className="player-role">Innings totals</span>
          {inningsCards.map(card => <p key={card.innings}><b>{card.battingTeam}</b>
            <span>{card.runs}/{card.wickets} ({card.oversDisplay} ov)</span></p>)}
        </div>
      )}
      <dialog ref={dialog} className="full-scorecard" aria-label="Full scorecard">
        <header><h2>Full scorecard</h2>
          <button type="button" aria-label="Close scorecard" onClick={() => dialog.current?.close()}><X size={20} /></button>
        </header>
        <div className="innings-tables">
          {inningsCards.map(card => <ScorecardTable key={card.innings} card={card} />)}
        </div>
      </dialog>
    </section>
  );
}
