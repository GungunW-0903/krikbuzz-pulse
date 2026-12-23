import { Stadium } from './components/Stadium';
import { motion } from 'framer-motion';
import {
  BarChart3,
  MessageSquare,
  Radio,
  Sparkles,
  Trophy,
  WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, getStoredToken, setStoredToken } from './lib/api';
import { loadOfflineSnapshot, saveOfflineSnapshot } from './lib/offlineStore';
import { disableWicketPushAlerts, enableWicketPushAlerts } from './lib/pushClient';
import { PulseWsClient, type WsConnectionState } from './lib/wsClient';
import type {
  BallEvent,
  ChaosReplayReport,
  ChatMessageDTO,
  InningsSummaryDTO,
  LeaderboardEntry,
  MatchScoreboard,
  PredictionDTO,
  PublicUser,
} from './types';
import { AskPanel } from './components/AskPanel';
import { AuthModal } from './components/AuthModal';
import { BallFeed } from './components/BallFeed';
import { BroadcastHeader } from './components/BroadcastHeader';
import { ChartsPanel } from './components/ChartsPanel';
import { ChatPanel } from './components/ChatPanel';
import { EngineRoomDrawer } from './components/EngineRoomDrawer';
import { InningsSummaryBanner } from './components/InningsSummaryBanner';
import { PredictionsPanel } from './components/PredictionsPanel';
import { ScoreboardHero } from './components/ScoreboardHero';

const MATCH_ID = 'demo';
type MobileTab = 'feed' | 'charts' | 'predict' | 'chat' | 'ask';

function mergeBallsBySeq(existing: BallEvent[], incoming: BallEvent[]): BallEvent[] {
  const map = new Map<number, BallEvent>();
  for (const b of existing) map.set(b.seq, b);
  for (const b of incoming) {
    const prev = map.get(b.seq);
    map.set(b.seq, {
      ...prev,
      ...b,
      commentary: b.commentary ?? prev?.commentary ?? null,
      commentarySrc: b.commentarySrc !== 'pending' ? b.commentarySrc : prev?.commentarySrc ?? 'pending',
      replayed: b.replayed ?? prev?.replayed,
    });
  }
  return Array.from(map.values())
    .sort((a, b) => a.seq - b.seq)
    .slice(-300);
}

export function App() {
  const [scoreboard, setScoreboard] = useState<MatchScoreboard | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessageDTO[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myPredictions, setMyPredictions] = useState<PredictionDTO[]>([]);
  const [user, setUser] = useState<PublicUser | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offlineBanner, setOfflineBanner] = useState(!navigator.onLine);
  const [wsState, setWsState] = useState<WsConnectionState>('connecting');
  const [instanceId, setInstanceId] = useState('api-1');
  const [lastE2eMs, setLastE2eMs] = useState<number | null>(null);

  const [desktop, setDesktop] = useState(() => matchMedia('(min-width: 1024px)').matches);
  useEffect(() => {
    const query = matchMedia('(min-width: 1024px)');
    const update = () => setDesktop(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  const [mobileTab, setMobileTab] = useState<MobileTab>('feed');
  const [authOpen, setAuthOpen] = useState(false);
  const [engineOpen, setEngineOpen] = useState(false);
  const [highlightedSeq, setHighlightedSeq] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [simBusy, setSimBusy] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [flashEvent, setFlashEvent] = useState<{
    id: number;
    kind: 'four' | 'six' | 'wicket';
    label: string;
    sub: string;
  } | null>(null);

  // 8s Chaos Replay Lab state
  const [chaosRunning, setChaosRunning] = useState(false);
  const [chaosCountdown, setChaosCountdown] = useState(0);
  const [chaosReport, setChaosReport] = useState<ChaosReplayReport | null>(null);
  const chaosRef = useRef<{
    active: boolean;
    disconnectSeq: number;
    reconnectStartedAt: number;
    capturedSeqs: number[];
  }>({ active: false, disconnectSeq: 0, reconnectStartedAt: 0, capturedSeqs: [] });

  const lastSeqRef = useRef(0);
  const wsClientRef = useRef<PulseWsClient | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3600);
  }, []);

  const [ready, setReady] = useState(false);
  const [recovery, setRecovery] = useState<number | null>(null);
  useEffect(() => {
    if (!scoreboard || offlineBanner) return;
    void saveOfflineSnapshot({
      matchId: MATCH_ID, scoreboard, balls,
      lastSeq: Math.min(scoreboard.lastSeq, lastSeqRef.current),
      savedAt: new Date().toISOString(),
    });
  }, [scoreboard, balls, offlineBanner]);

  const hydrateMatch = useCallback(async () => {
    try {
      const matchRes = await api.getMatch(MATCH_ID);
      const [ballsRes, chatRes, lbRes] = await Promise.all([
        api.getBallsSince(MATCH_ID, matchRes.match.cycleStartSeq),
        api.getChat(MATCH_ID),
        api.getLeaderboard(MATCH_ID),
      ]);
      setScoreboard(prev => prev && prev.lastSeq > matchRes.match.lastSeq ? prev : matchRes.match);
      setBalls(prev => mergeBallsBySeq(prev.filter(ball => ball.cycle >= matchRes.match.cycle), ballsRes.balls));
      setChatMessages(chatRes.messages);
      setLeaderboard(lbRes.leaderboard);
      // Resume at the snapshot boundary. Any balls fetched concurrently are deduplicated.
      lastSeqRef.current = Math.max(lastSeqRef.current, matchRes.match.lastSeq);
      setError(null);
      setOfflineBanner(false);
      setReady(true);
    } catch {
      // Offline PWA fallback: hydrate immediately from IndexedDB!
      const cached = await loadOfflineSnapshot(MATCH_ID);
      if (cached && cached.lastSeq >= lastSeqRef.current) {
        setScoreboard(cached.scoreboard);
        setBalls(cached.balls);
        lastSeqRef.current = cached.lastSeq;
        setReady(true);
        setOfflineBanner(true);
        setError(null);
      } else if (!lastSeqRef.current) {
        setError('Unable to connect to the live cricket backend. Make sure the API is running and retry.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  // Restore user session on boot
  useEffect(() => {
    if (!getStoredToken()) return;
    api
      .me()
      .then((res) => setUser(res.user))
      .catch(error => {
        if (error.status === 401) setStoredToken(null);
      });
  }, []);

  // Load user's predictions whenever auth changes
  useEffect(() => {
    if (!user) {
      setMyPredictions([]);
      return;
    }
    api
      .getMyPredictions(MATCH_ID)
      .then((res) => setMyPredictions(res.predictions))
      .catch(() => {});
  }, [user, scoreboard?.cycle, wsState]);

  // Initial load
  useEffect(() => {
    void hydrateMatch();
  }, [hydrateMatch]);

  // Browser online/offline listeners for PWA banner + automatic catch-up
  useEffect(() => {
    const onOnline = () => {
      setOfflineBanner(false);
      showToast('Back online — syncing missed balls...');
      if (wsClientRef.current) wsClientRef.current.connect();
      else void hydrateMatch();
    };
    const onOffline = () => setOfflineBanner(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [hydrateMatch, showToast]);

  // Handle incoming native WebSocket frames
  const handleWsMessage = useCallback(
    (msg: Record<string, unknown>) => {
      const type = msg.type;

      if (type === 'connected') {
        if (typeof msg.instanceId === 'string') setInstanceId(msg.instanceId);
        setOfflineBanner(false);
        const recovered = Number(msg.replayedCount ?? 0);
        if (recovered > 0) {
          setRecovery(recovered);
          void hydrateMatch();
        }

        // Complete 8s Chaos Replay Lab proof report!
        if (chaosRef.current.active && chaosRef.current.reconnectStartedAt > 0) {
          const catchupMs = performance.now() - chaosRef.current.reconnectStartedAt;
          const seqs = chaosRef.current.capturedSeqs;
          const disconnectSeq = chaosRef.current.disconnectSeq;
          const serverSeq = typeof msg.lastSeq === 'number' ? msg.lastSeq : disconnectSeq;

          const uniqueSet = new Set(seqs);
          const duplicates = seqs.length - uniqueSet.size;
          let monotonic = true;
          for (let i = 1; i < seqs.length; i += 1) {
            if (seqs[i] <= seqs[i - 1]) monotonic = false;
          }
          let gaps = 0;
          if (serverSeq > disconnectSeq) {
            for (let s = disconnectSeq + 1; s <= serverSeq; s += 1) {
              if (!uniqueSet.has(s)) gaps += 1;
            }
          }

          setChaosReport({
            disconnectedAtSeq: disconnectSeq,
            reconnectedAtSeq: serverSeq,
            replayedSeqs: seqs,
            gaps,
            duplicates,
            monotonic,
            catchupMs,
            completedAt: new Date().toISOString(),
          });
          chaosRef.current.active = false;
          chaosRef.current.reconnectStartedAt = 0;
          setChaosRunning(false);
          showToast(`Chaos Replay complete: ${seqs.length} balls recovered, gaps=${gaps}, dups=${duplicates}`);
        }
        return;
      }

      if (type === 'ball') {
        const ball = msg.ball as BallEvent;
        if (!ball) return;
        const replayed = Boolean(msg.replayed);
        if (replayed) ball.replayed = true;

        if (chaosRef.current.active && chaosRef.current.reconnectStartedAt > 0) {
          chaosRef.current.capturedSeqs.push(ball.seq);
        }

        if (!replayed && ball.emittedAt) {
          const latency = Math.max(1, Date.now() - Date.parse(ball.emittedAt));
          if (latency < 15_000) setLastE2eMs(latency);
        }

        lastSeqRef.current = Math.max(lastSeqRef.current, ball.seq);
        setBalls((prev) => {
          const next = mergeBallsBySeq(prev, [ball]);
          return next;
        });

        // Trigger kinetic broadcast flash banner on big moments (live only)
        if (!replayed) {
          if (ball.isWicket) {
            setFlashEvent({
              id: ball.seq,
              kind: 'wicket',
              label: 'WICKET!',
              sub: `${ball.dismissed ?? ball.striker} (${ball.wicketKind ?? 'out'})`,
            });
          } else if (ball.isSix) {
            setFlashEvent({
              id: ball.seq,
              kind: 'six',
              label: 'MAXIMUM · 6',
              sub: `${ball.striker} launches ${ball.bowler.split(' ').slice(-1)[0]}`,
            });
          } else if (ball.isBoundary) {
            setFlashEvent({
              id: ball.seq,
              kind: 'four',
              label: 'FOUR!',
              sub: `${ball.striker} threads the gap`,
            });
          }
        }

        // Replays refresh once at the connected acknowledgement, never per ball.
        if (!replayed) {
          const snapshot = msg.scoreboard as MatchScoreboard | undefined;
          if (snapshot?.inningsCards && snapshot.lastSeq === ball.seq) {
            setScoreboard(prev => prev && prev.lastSeq > snapshot.lastSeq ? prev : snapshot);
          } else {
            // Support earlier servers which send only a partial scoreboard.
            void api.getMatch(MATCH_ID).then(({ match }) =>
              setScoreboard(prev => prev && prev.lastSeq > match.lastSeq ? prev : match)
            ).catch(() => {});
          }
        }
        return;
      }

      if (type === 'commentary') {
        const seq = msg.seq as number;
        const commentary = msg.commentary as string;
        const source = msg.source as 'gemini' | 'fallback';
        setBalls((prev) =>
          prev.map((b) => (b.seq === seq ? { ...b, commentary, commentarySrc: source } : b))
        );
        return;
      }

      if (type === 'chat') {
        const chatMsg = msg.message as ChatMessageDTO;
        setChatMessages((prev) =>
          prev.some((m) => m.id === chatMsg.id) ? prev : [...prev.slice(-79), chatMsg]
        );
        return;
      }

      if (type === 'leaderboard') {
        const lb = msg.leaderboard as LeaderboardEntry[];
        setLeaderboard(lb);
        if (user) {
          api.getMyPredictions(MATCH_ID).then((r) => setMyPredictions(r.predictions)).catch(() => {});
        }
        return;
      }

      if (type === 'innings_summary') {
        const summary = msg.summary as InningsSummaryDTO;
        setScoreboard((prev) => {
          if (!prev || (msg.cycle !== undefined && prev.cycle !== msg.cycle)) return prev;
          const filtered = prev.summaries.filter((s) => s.innings !== summary.innings);
          return { ...prev, summaries: [...filtered, summary].sort((a, b) => a.innings - b.innings) };
        });
        return;
      }

      if (type === 'match_reset') {
        showToast(`New match · Cycle #${msg.cycle}`);
        setMyPredictions([]);
        setLeaderboard([]);
        setBalls([]);
      }
    },
    [hydrateMatch, showToast, user]
  );

  // Connect native WebSocket client once mounted
  useEffect(() => {
    if (!ready) return;
    const client = new PulseWsClient({
      matchId: MATCH_ID,
      getSinceSeq: () => lastSeqRef.current,
      onMessage: handleWsMessage,
      onStateChange: setWsState,
    });
    wsClientRef.current = client;
    client.connect();
    return () => {
      client.disconnect();
      wsClientRef.current = null;
    };
  }, [handleWsMessage, ready]);

  useEffect(() => {
    if (!recovery) return;
    const timer = setTimeout(() => setRecovery(null), 5500);
    return () => clearTimeout(timer);
  }, [recovery]);

  // Clear flash banner after wipe animation completes
  useEffect(() => {
    if (!flashEvent) return;
    const t = setTimeout(() => setFlashEvent(null), 2200);
    return () => clearTimeout(t);
  }, [flashEvent]);

  // Keyboard shortcuts (M7 accessibility): "/" -> Ask, "C" -> Chat, "E" -> Engine Room, "Esc" -> Close overlays
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'Escape') {
        setEngineOpen(false);
        setAuthOpen(false);
        return;
      }
      if (inInput || document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('[aria-modal="true"]')) return;

      if (e.key === '/') {
        e.preventDefault();
        setMobileTab('ask');
        setTimeout(() => document.getElementById('ask-input')?.focus(), 50);
      } else if (e.key.toLowerCase() === 'c') {
        e.preventDefault();
        setMobileTab('chat');
        setTimeout(() => document.getElementById('chat-input')?.focus(), 50);
      } else if (e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setEngineOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleJumpToSeq = useCallback((seq: number) => {
    setMobileTab('feed');
    setHighlightedSeq(seq);
    setTimeout(() => {
      const article = document.getElementById(`ball-seq-${seq}`);
      article?.focus({ preventScroll: true });
      article?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'center' });
    }, 80);
    setTimeout(() => setHighlightedSeq((cur) => (cur === seq ? null : cur)), 4000);
  }, []);

  const handleRunChaosReplay = useCallback(() => {
    if (chaosRunning || !wsClientRef.current) return;
    const disconnectSeq = lastSeqRef.current;
    chaosRef.current = {
      active: true,
      disconnectSeq,
      reconnectStartedAt: 0,
      capturedSeqs: [],
    };
    setChaosRunning(true);
    setChaosCountdown(8);
    setChaosReport(null);
    wsClientRef.current.disconnect();

    let remaining = 8;
    const interval = setInterval(() => {
      remaining -= 1;
      setChaosCountdown(Math.max(0, remaining));
      if (remaining <= 0) {
        clearInterval(interval);
        chaosRef.current.reconnectStartedAt = performance.now();
        wsClientRef.current?.connect();
      }
    }, 1000);
  }, [chaosRunning]);

  const handleSimulate = useCallback(
    async (event?: string) => {
      setSimBusy(true);
      try {
        await api.simulateBall(MATCH_ID, event);
      } catch {
        showToast('Admin simulate failed — verify admin token.');
      } finally {
        setSimBusy(false);
      }
    },
    [showToast]
  );

  const handleTogglePush = useCallback(async () => {
    setPushBusy(true);
    try {
      if (pushEnabled) {
        await disableWicketPushAlerts();
        setPushEnabled(false);
        showToast('Wicket push alerts disabled.');
      } else {
        const res = await enableWicketPushAlerts(MATCH_ID);
        setPushEnabled(res.ok);
        showToast(res.message);
      }
    } catch {
      showToast('Could not update push subscription.');
    } finally {
      setPushBusy(false);
    }
  }, [pushEnabled, showToast]);

  const handleLogout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    setMyPredictions([]);
    showToast('Signed out.');
  }, [showToast]);



  return (
    <div className="min-h-screen flex flex-col pb-20 lg:pb-8">
      <BroadcastHeader
        wsState={wsState}
        instanceId={instanceId}
        lastE2eMs={lastE2eMs}
        offlineBanner={offlineBanner}
        user={user}
        pushEnabled={pushEnabled}
        pushBusy={pushBusy}
        onTogglePush={() => void handleTogglePush()}
        onOpenEngineRoom={() => setEngineOpen(true)}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={handleLogout}
      />

      {offlineBanner && (
        <div className="bg-amber-500/20 border-b border-amber-400/35 px-4 py-1.5 text-center text-xs font-semibold text-amber-200 flex items-center justify-center gap-2">
          <WifiOff className="h-3.5 w-3.5" />
          Offline PWA mode — showing cached scorecard from IndexedDB (will resync automatically via ?since={lastSeqRef.current})
        </div>
      )}

      {recovery && !offlineBanner && (
        <motion.div role="status" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
          className="fixed left-1/2 -translate-x-1/2 bottom-20 z-40 flex gap-2 items-center bg-emerald-400 text-slate-950 py-2 px-4 rounded-full text-xs font-bold shadow-lg whitespace-nowrap">
          <Radio size={16} /> Back live · {recovery} {recovery === 1 ? 'ball' : 'balls'} recovered
        </motion.div>
      )}
      {toast && (
        <div role="status" className="fixed bottom-20 lg:bottom-5 right-4 z-40 rounded-xl border border-emerald-400/35 bg-[#0A1322]/95 px-4 py-2.5 text-xs font-medium text-emerald-100 shadow-2xl backdrop-blur-xl animate-pop-in">
          {toast}
        </div>
      )}

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-3 py-4 sm:px-5 space-y-4">
        {loading ? (
          <div className="space-y-4" aria-busy="true" aria-label="Loading live match">
            <div className="h-56 rounded-2xl shimmer-bar" />
            <div className="grid gap-4 lg:grid-cols-3">
              <div className="h-80 rounded-2xl shimmer-bar" />
              <div className="h-80 rounded-2xl shimmer-bar" />
              <div className="h-80 rounded-2xl shimmer-bar" />
            </div>
          </div>
        ) : error ? (
          <div role="alert" className="connection glass-panel rounded-2xl">
            <Stadium />
            <h1>Match centre offline</h1>
            <p className="text-sm text-red-300 font-medium">{error}</p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                void hydrateMatch();
              }}
              className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
            >
              Retry Connection
            </button>
          </div>
        ) : (
          scoreboard && (
            <>
              <ScoreboardHero
                scoreboard={scoreboard}
                balls={balls}
                flashEvent={flashEvent}
                isAdmin={user?.role === 'admin'}
                simBusy={simBusy}
                onSimulate={(ev) => void handleSimulate(ev)}
                onJumpToSeq={handleJumpToSeq}
              />

              <InningsSummaryBanner summaries={scoreboard.summaries} />

              {/* Desktop Symmetrical 3-Column Studio Control Room Grid */}
              {desktop ? (
              <div className="console hidden lg:grid lg:grid-cols-[1.08fr_1.15fr_0.95fr] gap-4 items-stretch">
                {/* Left Column: Live Ball-by-Ball Feed */}
                <BallFeed balls={balls} highlightedSeq={highlightedSeq} />

                {/* Center Column: Tabbed Analytics + Voice Ask AI (Both Visible Above the Fold!) */}
                <div className="flex flex-col gap-4 lg:h-[710px] min-w-0">
                  <ChartsPanel scoreboard={scoreboard} onJumpToSeq={handleJumpToSeq} />
                  <div className="flex-1 min-h-0 flex flex-col">
                    <AskPanel matchId={MATCH_ID} onJumpToSeq={handleJumpToSeq} />
                  </div>
                </div>

                {/* Right Column: Predictions + Leaderboard + Fan Chat Cleanly Aligned */}
                <div className="flex flex-col gap-4 lg:h-[710px] min-w-0 min-h-0">
                  <PredictionsPanel
                    scoreboard={scoreboard}
                    user={user}
                    myPredictions={myPredictions}
                    leaderboard={leaderboard}
                    onPredicted={(p) => setMyPredictions((prev) => [p, ...prev])}
                    onRequireAuth={() => setAuthOpen(true)}
                  />
                  <ChatPanel
                    matchId={MATCH_ID}
                    messages={chatMessages}
                    user={user}
                    onRequireAuth={() => setAuthOpen(true)}
                  />
                </div>
              </div>

              ) : (
              <motion.div key={mobileTab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="lg:hidden">
                {mobileTab === 'feed' && <BallFeed balls={balls} highlightedSeq={highlightedSeq} />}
                {mobileTab === 'charts' && <ChartsPanel scoreboard={scoreboard} onJumpToSeq={handleJumpToSeq} />}
                {mobileTab === 'predict' && (
                  <PredictionsPanel
                    scoreboard={scoreboard}
                    user={user}
                    myPredictions={myPredictions}
                    leaderboard={leaderboard}
                    onPredicted={(p) => setMyPredictions((prev) => [p, ...prev])}
                    onRequireAuth={() => setAuthOpen(true)}
                  />
                )}
                {mobileTab === 'chat' && (
                  <ChatPanel
                    matchId={MATCH_ID}
                    messages={chatMessages}
                    user={user}
                    onRequireAuth={() => setAuthOpen(true)}
                  />
                )}
                {mobileTab === 'ask' && <AskPanel matchId={MATCH_ID} onJumpToSeq={handleJumpToSeq} />}
              </motion.div>
              )}
            </>
          )
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-white/10 bg-[#050911]/95 backdrop-blur-xl lg:hidden"
        aria-label="Match centre sections"
      >
        {(
          [
            { id: 'feed', label: 'Feed', Icon: Radio },
            { id: 'charts', label: 'Charts', Icon: BarChart3 },
            { id: 'predict', label: 'Predict', Icon: Trophy },
            { id: 'chat', label: 'Chat', Icon: MessageSquare },
            { id: 'ask', label: 'Ask AI', Icon: Sparkles },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = mobileTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setMobileTab(id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 py-2.5 text-[10px] font-semibold transition ${
                active ? 'text-emerald-400' : 'text-slate-400'
              }`}
              aria-current={active ? 'page' : undefined}
            >
              {active && <motion.span layoutId="active-tab" className="absolute top-0 h-0.5 w-10 bg-emerald-400" />}
              <Icon className="h-4 w-4" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      <EngineRoomDrawer
        open={engineOpen}
        matchId={MATCH_ID}
        onClose={() => setEngineOpen(false)}
        chaosRunning={chaosRunning}
        chaosCountdown={chaosCountdown}
        chaosReport={chaosReport}
        onRunChaosReplay={handleRunChaosReplay}
      />

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={(u) => {
          setUser(u);
          showToast(`Welcome to Krikbuzz Pulse, ${u.name}!`);
        }}
      />
    </div>
  );
}
export default App;
