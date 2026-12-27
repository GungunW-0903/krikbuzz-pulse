import { ArrowDown, ArrowRight, ArrowUpRight, Radio, Waves } from 'lucide-react';
import { useState } from 'react';
import { matchFeatures } from '../lib/matchFeatures';
import type { MatchScoreboard } from '../types';
import { PulseBrand } from './PulseBrand';

const groups = ['All features', 'Coverage', 'Fan zone', 'Match labs'] as const;

export function MatchdayHome({ scoreboard, connected }: { scoreboard: MatchScoreboard | null; connected: boolean }) {
  const [group, setGroup] = useState<typeof groups[number]>('All features');
  const [delivery, setDelivery] = useState(0);
  const explore = () => {
    const heading = document.getElementById('feature-heading');
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };
  return <div className="matchday">
    <header className="home-header">
      <div className="home-width home-bar">
        <a href="#/" aria-label="Krikbuzz Pulse home"><PulseBrand /></a>
        <nav aria-label="Home navigation">
          <a href="#/" aria-current="page">Matchday</a>
          <button type="button" onClick={explore}>Features</button>
        </nav>
        <a className="header-score" href="#/scoreboard"><Radio size={16} /> Scoreboard <ArrowUpRight size={15} /></a>
      </div>
    </header>
    <main>
      <section className="home-hero" aria-labelledby="home-title">
        <div className="hero-photo" aria-hidden="true" />
        <div className="home-width hero-inner">
          <div className="hero-copy">
            <p className="hero-kicker"><span /> Cricket matchday</p>
            <h1 id="home-title" tabIndex={-1}>Every ball.<br /><em>Every beat.</em></h1>
            <p className="hero-intro">Follow the score, read the game and call the next over from your own cricket match centre.</p>
            <div className="hero-actions">
              <a href="#/scoreboard">Open scoreboard <ArrowRight size={17} /></a>
              <button type="button" onClick={explore}>Explore features <ArrowDown size={16} /></button>
            </div>
          </div>
          <svg key={'shot-' + delivery} className="shot-tracer" viewBox="0 0 400 190" aria-hidden="true">
            <path className="shot-trace" pathLength="1" d="M18 140 Q74 142 129 168 Q168 140 197 128 Q261 52 376 22" />
            <ellipse className="shot-bounce" cx="129" cy="168" rx="12" ry="4" />
            <circle className="shot-contact" cx="197" cy="128" r="8" />
          </svg>
          <button className="delivery-replay" type="button" onClick={() => setDelivery(value => value + 1)} aria-label="Replay the illustrated delivery">
            <svg key={delivery} aria-hidden="true" viewBox="0 0 100 38" width="100" height="38">
              <path d="M5 31h90M64 34V16" fill="none" stroke="#ffffff6b" />
              <path d="M78 29V12m3 17V12m3 17V12" stroke="#e6c393" strokeWidth="1.8" />
              <g className="crease-bat"><path d="m66 5 2 7" stroke="#d5edbc" strokeWidth="2" /><path d="m68 12 4 14" stroke="#f9d2a1" strokeWidth="5" strokeLinecap="round" /></g>
              <circle className="crease-ball" cx="8" cy="15" r="3" fill="#fb795e" />
            </svg>
            Replay delivery
          </button>
        </div>
      </section>
      {scoreboard ? <a className="fixture-strip" href="#/scoreboard" aria-label="Open current match scoreboard">
        <div className="home-width"><span className="fixture-state"><Radio size={15} />{!connected ? 'Last score' : scoreboard.status === 'live' ? 'Live match' : scoreboard.status === 'innings_break' ? 'Innings break' : 'Result'}</span>
          <strong>{scoreboard.teamAShort} <small>vs</small> {scoreboard.teamBShort}</strong>
          <span className="strip-score">{scoreboard.battingTeam} <b key={scoreboard.lastSeq}>{scoreboard.runs}/{scoreboard.wickets}</b> <small>({scoreboard.oversDisplay} ov)</small></span>
          <ArrowUpRight size={15} />
        </div>
      </a> : (
        <a className="fixture-strip" href="#/scoreboard" aria-label="Open live match scoreboard">
          <div className="home-width"><span className="fixture-state"><Radio size={15} />Live match</span>
            <strong>IND <small>vs</small> AUS</strong>
            <span className="strip-score"><small>Connecting to live score…</small></span>
            <ArrowUpRight size={15} />
          </div>
        </a>
      )}
      <section className="home-width feature-directory" aria-labelledby="feature-heading">
        <div className="directory-head">
          <h2 id="feature-heading" tabIndex={-1}>Match centre<span>.</span></h2>
          <div className="feature-filters" role="group" aria-label="Filter features">
            {groups.map(item => <button type="button" key={item} aria-pressed={group === item} onClick={() => setGroup(item)}>{item}</button>)}
          </div>
        </div>
        <div className="feature-grid">
          {matchFeatures.filter(item => group === 'All features' || group === item.group).map(({ id, title, icon: Icon, color, group: category, description }) =>
            <a key={id} className={'feature-card tone-' + color} href={'#/' + id} aria-label={title}>
              <div className="card-top"><span className="feature-icon"><Icon size={24} strokeWidth={1.8} /></span><ArrowUpRight className="card-arrow" size={18} /></div>
              <span className="card-group">{category}</span><h3>{title}</h3><p>{description}</p>
            </a>
          )}
        </div>
      </section>
    </main>
    <footer className="home-width home-footer"><Waves size={16} /> Krikbuzz Pulse</footer>
  </div>;
}
