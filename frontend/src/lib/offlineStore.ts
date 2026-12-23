import type { BallEvent, MatchScoreboard } from '../types';

const DB_NAME = 'krikbuzz_pulse_offline_v1';
const DB_VERSION = 1;
const STORE_SNAPSHOT = 'snapshots';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_SNAPSHOT)) {
        db.createObjectStore(STORE_SNAPSHOT, { keyPath: 'matchId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export interface OfflineMatchSnapshot {
  matchId: string;
  scoreboard: MatchScoreboard;
  balls: BallEvent[];
  lastSeq: number;
  savedAt: string;
}

export async function saveOfflineSnapshot(snapshot: OfflineMatchSnapshot): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SNAPSHOT, 'readwrite');
      tx.objectStore(STORE_SNAPSHOT).put({
        ...snapshot,
        balls: snapshot.balls.slice(-120),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Graceful no-op in restricted incognito contexts
  }
}

export async function loadOfflineSnapshot(matchId = 'demo'): Promise<OfflineMatchSnapshot | null> {
  try {
    const db = await openDb();
    const res = await new Promise<OfflineMatchSnapshot | null>((resolve, reject) => {
      const tx = db.transaction(STORE_SNAPSHOT, 'readonly');
      const req = tx.objectStore(STORE_SNAPSHOT).get(matchId);
      req.onsuccess = () => resolve((req.result as OfflineMatchSnapshot | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return res;
  } catch {
    return null;
  }
}
