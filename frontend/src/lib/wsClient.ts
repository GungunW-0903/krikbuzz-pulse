import { getNodeWsPath } from './api';

export type WsConnectionState = 'connecting' | 'live' | 'reconnecting' | 'offline';

export interface WsClientOptions {
  matchId: string;
  getSinceSeq: () => number;
  onMessage: (data: Record<string, unknown>, catchingUp: boolean) => void;
  onStateChange: (state: WsConnectionState) => void;
}

function buildWsUrl(matchId: string, since: number): string {
  const configured = (import.meta.env.VITE_WS_URL ?? '').replace(/\/$/, '');
  const origin = configured
    ? configured
    : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`;
  const path = configured ? '/ws' : getNodeWsPath();
  return `${origin}${path}?matchId=${encodeURIComponent(matchId)}&since=${encodeURIComponent(String(since))}`;
}

/**
 * Native WebSocket client with jittered exponential backoff (100K-scale thundering-herd defense!)
 * and automatic `?since=<lastSeq>` catch-up on every reconnect.
 */
export class PulseWsClient {
  private ws: WebSocket | null = null;
  private closedManually = false;
  private attempt = 0;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;

  constructor(private readonly opts: WsClientOptions) {}

  connect(): void {
    if (this.ws && this.ws.readyState <= WebSocket.OPEN) return;
    this.closedManually = false;
    this.clearTimers();
    this.opts.onStateChange(this.attempt === 0 ? 'connecting' : 'reconnecting');

    const since = this.opts.getSinceSeq();
    let contiguousSeq = since;
    let catchingUp = true;
    const url = buildWsUrl(this.opts.matchId, since);

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        if (ws !== this.ws) return;
        this.pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 20_000);
      };

      ws.onmessage = (ev) => {
        if (ws !== this.ws || ws.readyState !== WebSocket.OPEN) return;
        try {
          const parsed = JSON.parse(String(ev.data)) as Record<string, unknown>;
          if (catchingUp && parsed.type === 'match_reset' && typeof parsed.seq === 'number' && Number.isSafeInteger(parsed.seq)) {
            contiguousSeq = Math.max(contiguousSeq, parsed.seq);
          }
          if (parsed.type === 'ball') {
            const ball = parsed.ball as { seq?: number } | undefined;
            const seq = ball?.seq;
            if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq !== parsed.seq || seq > contiguousSeq + 1) {
              ws.close(4001, 'Resume from last contiguous delivery');
              return;
            }
            contiguousSeq = Math.max(contiguousSeq, seq);
          }
          if (parsed.type === 'connected') {
            if (parsed.lastSeq !== contiguousSeq) {
              ws.close(4001, 'Incomplete replay');
              return;
            }
            catchingUp = false;
            this.attempt = 0;
            this.opts.onStateChange('live');
          }
          this.opts.onMessage(parsed, catchingUp);
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onerror = () => {
        // onclose handles backoff
      };

      ws.onclose = () => {
        if (ws !== this.ws) return;
        this.ws = null;
        this.clearPing();
        if (this.closedManually) {
          this.opts.onStateChange('offline');
          return;
        }
        this.scheduleReconnect();
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    this.opts.onStateChange(navigator.onLine ? 'reconnecting' : 'offline');
    // Jittered exponential backoff: 500ms -> 1s -> 2s -> 4s -> max 8s (+ random jitter)
    const base = Math.min(8000, 500 * 2 ** this.attempt);
    const jitter = Math.floor(Math.random() * 350);
    this.attempt += 1;
    this.reconnectTimer = window.setTimeout(() => this.connect(), base + jitter);
  }

  disconnect(): void {
    this.closedManually = true;
    this.clearTimers();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.opts.onStateChange('offline');
  }

  private clearPing(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearPing();
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}
