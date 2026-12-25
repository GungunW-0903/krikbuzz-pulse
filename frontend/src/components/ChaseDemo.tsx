import { useState } from 'react';
import { api } from '../lib/api';

interface Props {
  room: boolean;
  observer: boolean;
  live: boolean;
  finished: boolean;
  busy: boolean;
  onMiss: () => void;
}

export function ChaseDemo({ room, observer, live, finished, busy, onMiss }: Props) {
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const observerUrl = new URL(window.location.href);
  observerUrl.searchParams.set('watch', '1');

  async function createRoom() {
    setCreating(true);
    setError('');
    try {
      const { matchId } = await api.createChase();
      window.location.assign('?chase=' + encodeURIComponent(matchId));
    } catch {
      setError('Could not open a chase room. Please try again.');
      setCreating(false);
    }
  }

  return <section className="chase-demo" aria-labelledby="chase-title">
    <div>
      <h2 id="chase-title">{observer ? 'Live observer' : 'Miss an over'}</h2>
      <p aria-live="polite">{!room ? 'Step away for six legal balls, then see what changed in the chase.'
        : busy ? 'Your feed is paused while the over plays on the live screen.'
        : finished ? 'Over complete. Select a delivery below to inspect the score.'
        : observer ? 'Keep this screen open. Start the over on the other screen to watch it here.'
        : 'Open the live observer on a second screen, then pause this feed for one over.'}</p>
      {error && <p role="alert">{error}</p>}
    </div>
    <div className="chase-actions">
      {room && !observer && <a href={observerUrl.href} target="_blank" rel="noreferrer">Open live observer ↗</a>}
      {(!room || (finished && !observer)) && <button disabled={creating} onClick={() => void createRoom()}>
        {creating ? 'Opening…' : room ? 'Run again' : 'Open scripted chase'}
      </button>}
      {room && !observer && !finished && <button onClick={onMiss} disabled={!live || busy}>
        {busy ? 'Missing the over…' : 'Miss an over'}
      </button>}
      {room && <a href={window.location.pathname}>Back to match centre</a>}
    </div>
  </section>;
}
