import { lazy, Suspense, useState } from 'react';
import { api, getSelectedNode } from '../lib/api';

const ObserverCode = lazy(() => import('qrcode.react').then(({ QRCodeSVG }) => ({ default: QRCodeSVG })));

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
  const [showCode, setShowCode] = useState(false);
  const [error, setError] = useState('');
  const observerUrl = new URL(window.location.pathname, window.location.origin);
  observerUrl.searchParams.set('chase', new URLSearchParams(window.location.search).get('chase') ?? '');
  observerUrl.searchParams.set('watch', '1');
  const selectedNode = getSelectedNode();
  if (selectedNode) observerUrl.searchParams.set('node', selectedNode);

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
      {room && !observer && <button type="button" aria-expanded={showCode} aria-controls="observer-qr"
        className="observer-toggle" onClick={() => setShowCode(value => !value)}>Watch on my phone</button>}
      {(!room || (finished && !observer)) && <button disabled={creating} onClick={() => void createRoom()}>
        {creating ? 'Opening…' : room ? 'Run again' : 'Open scripted chase'}
      </button>}
      {room && !observer && !finished && <button onClick={onMiss} disabled={!live || busy}>
        {busy ? 'Missing the over…' : 'Miss an over'}
      </button>}
      {room && <a href={window.location.pathname + '#/scoreboard'}>Back to match centre</a>}
    </div>
    {room && !observer && <div id="observer-qr" className="observer-qr" hidden={!showCode}>
      {showCode && <>
        <Suspense fallback={<p>Preparing QR code…</p>}>
          <ObserverCode value={observerUrl.href} size={176} marginSize={4} level="M" title="QR code for this chase’s live observer" />
        </Suspense>
        <p>Scan with your phone camera to follow this over live.</p>
      </>}
    </div>}
  </section>;
}
