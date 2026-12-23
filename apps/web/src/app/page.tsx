'use client';

import {
  createDemoMatchMeta,
  formatBallCommentary,
  replayBalls,
  toScoreboardSnapshot,
  type BallEvent,
  type CommentaryTone,
  type LeaderboardEntry,
  type PredictionBucket,
  type PublicUser,
  type ReactionEmoji,
  type ScoreboardSnapshot,
} from '@krikbuzz/shared';
import { Compass, MessageSquare, Mic, Radio } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthDialog } from '@/components/AuthDialog';
import { BallFeedCard } from '@/components/BallFeedCard';
import { CatchUpReel } from '@/components/CatchUpReel';
import { PressBoxDrawer } from '@/components/PressBoxDrawer';
import { RightRail } from '@/components/RightRail';
import { StadiumHero } from '@/components/StadiumHero';
import {
  api,
  getToken,
  getWsUrl,
  loadOfflineCache,
  saveOfflineCache,
  setToken,
  type ChatItem,
  type InningsSummaryItem,
} from '@/lib/api';
import { radioEngine } from '@/lib/radioEngine';
import { toggleWicketPushAlerts } from '@/lib/pushClient';

const MATCH_ID = 'demo';
type MobileTab = 'live' | 'predict' | 'chat' | 'ask';

export default function KrikbuzzLivePage() {
  const [scoreboard, setScoreboard] = useState<ScoreboardSnapshot | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatItem[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [summaries, setSummaries] = useState<InningsSummaryItem[]>([]);
  const [myPredictions, setMyPredictions] = useState<Array<{ id: string; innings: number; over: number; bucket: PredictionBucket; actual_runs: number | null; points: number | null }>>([]);
  const [user, setUser] = useState<PublicUser | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Realtime & X-Ray Telemetry
  const [wsState, setWsState] = useState<'LIVE' | 'REPLAYING' | 'TUNNEL'>('REPLAYING');
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [bufferPeak, setBufferPeak] = useState(0);
  const [duplicatesDropped, setDuplicatesDropped] = useState(0);
  const [recentFrames, setRecentFrames] = useState<string[]>([]);
  const [offlineSavedAt, setOfflineSavedAt] = useState<number | null>(null);
  const [tunnelSimulated, setTunnelSimulated] = useState(false);
  const [missedReel, setMissedReel] = useState<BallEvent[]>([]);

  // UI State
  const [radioOn, setRadioOn] = useState(false);
  const [radioSpeaking, setRadioSpeaking] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [tone, setTone] = useState<CommentaryTone>('classic');
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const [railTab, setRailTab] = useState<'predict' | 'chat' | 'ask'>('predict');
  const [mobileTab, setMobileTab] = useState<MobileTab>('live');
  const [xrayOpen, setXrayOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [flashBanner, setFlashBanner] = useState<{ label: string; kind: 'four' | 'six' | 'wicket' } | null>(null);
  const [floatingReactions, setFloatingReactions] = useState<Array<{ id: number; emoji: ReactionEmoji }>>([]);
  const [srAnnouncement, setSrAnnouncement] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const lastSeqRef = useRef(0);
  const pingSentRef = useRef<number | null>(null);
  const tunnelActiveRef = useRef(false);
  const tunnelReplayCollectorRef = useRef<BallEvent[]>([]);
  const radioRef = useRef(false);
  const toneRef = useRef<CommentaryTone>('classic');
  radioRef.current = radioOn;
  toneRef.current = tone;

  const showToast = useCallback((m: string) => {
    setToast(m);
    setTimeout(() => setToast((cur) => (cur === m ? null : cur)), 3200);
  }, []);

  const speakLine = useCallback((text: string) => {
    radioEngine.enqueue(text, 'high');
  }, []);

  useEffect(() => {
    radioEngine.setListener(setRadioSpeaking);
    return () => radioEngine.setEnabled(false);
  }, []);

  const toggleRadio = useCallback(() => {
    setRadioOn((prev) => {
      const next = !prev;
      radioEngine.setEnabled(next);
      return next;
    });
  }, []);

  // Register PWA Service Worker (v2 offline-first caching!)
  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((reg) => {
          void reg.update();
        })
        .catch(() => {});
    }
  }, []);

  // Restore session
  useEffect(() => {
    if (!getToken()) return;
    api.me().then((r) => setUser(r.user)).catch(() => setToken(null));
  }, []);

  const loadMyPredictions = useCallback(() => {
    if (!getToken()) { setMyPredictions([]); return; }
    api.getMyPredictions(MATCH_ID).then((r) => setMyPredictions(r.predictions)).catch(() => {});
  }, []);

  useEffect(() => { loadMyPredictions(); }, [user, loadMyPredictions]);

  const hydrate = useCallback(async () => {
    try {
      const [mRes, cRes, lRes, sRes] = await Promise.all([
        api.getMatch(MATCH_ID),
        api.getChat(MATCH_ID),
        api.getLeaderboard(MATCH_ID),
        api.getSummaries(MATCH_ID),
      ]);
      // Fetch the latest window safely so fresh loads after long demo uptime never miss current cycle balls
      const sinceWindow = Math.max(0, mRes.match.lastSeq - 300);
      const bRes = await api.getBallsSince(MATCH_ID, sinceWindow);
      setScoreboard(mRes.match);
      setBalls(bRes.balls);
      setChatMessages(cRes.messages);
      setLeaderboard(lRes.leaderboard);
      setSummaries(sRes.summaries);
      lastSeqRef.current = Math.max(mRes.match.lastSeq, bRes.lastSeq);
      saveOfflineCache(mRes.match, bRes.balls);
      setOfflineSavedAt(null);
      setError(null);
    } catch {
      const cached = loadOfflineCache();
      if (cached) {
        setScoreboard(cached.scoreboard);
        setBalls(cached.balls);
        lastSeqRef.current = cached.scoreboard.lastSeq;
        setOfflineSavedAt(cached.savedAt);
        setWsState('TUNNEL');
        setError(null);
      } else {
        setError('Unable to reach the Krikbuzz Live API. Make sure @krikbuzz/api is running.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void hydrate(); }, [hydrate]);

  const connectWs = useCallback(() => {
    if (tunnelActiveRef.current) return;
    wsRef.current?.close();
    setWsState('REPLAYING');

    const url = getWsUrl(MATCH_ID, lastSeqRef.current);
    const ws = new WebSocket(url);
    wsRef.current = ws;

    let pingTimer: number | null = null;
    ws.onopen = () => {
      pingTimer = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          pingSentRef.current = performance.now();
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 10_000);
      pingSentRef.current = performance.now();
      ws.send(JSON.stringify({ type: 'ping' }));
    };

    ws.onmessage = (ev) => {
      const raw = String(ev.data);
      setRecentFrames((prev) => [raw.slice(0, 260), ...prev].slice(0, 5));
      try {
        const msg = JSON.parse(raw) as Record<string, unknown>;
        if (msg.type === 'pong' && pingSentRef.current !== null) {
          setPingMs(Math.round(performance.now() - pingSentRef.current));
          return;
        }
        if (msg.type === 'connected') {
          setWsState('LIVE');
          if (typeof msg.bufferPeak === 'number') setBufferPeak((p) => Math.max(p, msg.bufferPeak as number));
          if (typeof msg.duplicatesDropped === 'number') setDuplicatesDropped((d) => d + (msg.duplicatesDropped as number));
          if (typeof msg.lastSeq === 'number') lastSeqRef.current = Math.max(lastSeqRef.current, msg.lastSeq);
          if (tunnelReplayCollectorRef.current.length > 0) {
            setMissedReel([...tunnelReplayCollectorRef.current].sort((a, b) => a.seq - b.seq));
            tunnelReplayCollectorRef.current = [];
          }
          return;
        }
        if (msg.type === 'ball') {
          const ball = msg.ball as BallEvent;
          const sb = msg.scoreboard as ScoreboardSnapshot;
          lastSeqRef.current = Math.max(lastSeqRef.current, ball.seq);
          if (msg.replayed) tunnelReplayCollectorRef.current.push(ball);

          setBalls((prev) => {
            if (prev.some((x) => x.seq === ball.seq)) return prev;
            const next = [...prev, ball].sort((a, b) => a.seq - b.seq).slice(-240);
            if (sb) saveOfflineCache(sb, next);
            return next;
          });
          if (sb) setScoreboard(sb);

          if (!msg.replayed) {
            const isOverEnd = ball.isLegal && ball.legalBallsAfter % 6 === 0;
            if (ball.isWicket) {
              setFlashBanner({ label: 'WICKET!', kind: 'wicket' });
              radioEngine.enqueue(
                toneRef.current === 'hinglish'
                  ? `Wicket! ${ball.dismissedPlayer ?? ball.striker} out ho gaye.`
                  : `Wicket! ${ball.dismissedPlayer ?? ball.striker} is dismissed off ${ball.bowler}.`,
                'high'
              );
              setSrAnnouncement(`Wicket at seq ${ball.seq}: ${sb.runs} for ${sb.wickets}`);
            } else if (ball.runsOffBat === 6) {
              setFlashBanner({ label: 'SIX!', kind: 'six' });
              radioEngine.enqueue(formatBallCommentary(ball, toneRef.current), 'high');
              setSrAnnouncement(`Six runs! Score now ${sb.runs} for ${sb.wickets}`);
            } else if (ball.runsOffBat === 4) {
              setFlashBanner({ label: 'FOUR!', kind: 'four' });
              radioEngine.enqueue(formatBallCommentary(ball, toneRef.current), 'high');
              setSrAnnouncement(`Four runs! Score now ${sb.runs} for ${sb.wickets}`);
            }

            // Automatic clear End-of-Over summary announcement (runs + wickets + total score!)
            if (isOverEnd) {
              radioEngine.announceOverEnd(ball, sb, toneRef.current);
            }
          }
          return;
        }
        if (msg.type === 'commentary') {
          const seq = msg.seq as number;
          const text = msg.text as string;
          const source = msg.source as BallEvent['commentarySource'];
          setBalls((prev) => prev.map((b) => (b.seq === seq ? { ...b, commentary: text, commentarySource: source } : b)));
          return;
        }
        if (msg.type === 'chat') {
          const item = msg as unknown as ChatItem;
          setChatMessages((prev) => (prev.some((m) => m.id === item.id) ? prev : [...prev.slice(-79), item]));
          return;
        }
        if (msg.type === 'leaderboard_update') {
          setLeaderboard(msg.leaderboard as LeaderboardEntry[]);
          loadMyPredictions();
          return;
        }
        if (msg.type === 'reaction') {
          const id = Date.now() + Math.random();
          setFloatingReactions((prev) => [...prev.slice(-5), { id, emoji: msg.emoji as ReactionEmoji }]);
          setTimeout(() => setFloatingReactions((prev) => prev.filter((r) => r.id !== id)), 1500);
          return;
        }
        if (msg.type === 'innings_summary') {
          const s = msg as unknown as InningsSummaryItem;
          setSummaries((prev) => [...prev.filter((x) => x.innings !== s.innings), s].sort((a, b) => a.innings - b.innings));
          return;
        }
        if (msg.type === 'cycle_reset') {
          setScrubIndex(null);
          void hydrate();
        }
      } catch { /* ignore */ }
    };

    ws.onclose = () => {
      if (pingTimer) clearInterval(pingTimer);
      if (!tunnelActiveRef.current) {
        setWsState('REPLAYING');
        setTimeout(() => { if (!tunnelActiveRef.current) connectWs(); }, 1800);
      }
    };
  }, [hydrate, loadMyPredictions, speakLine]);

  const hydratedRef = useRef(false);

  useEffect(() => {
    if (loading || !scoreboard || hydratedRef.current) return;
    hydratedRef.current = true;
    // Reset guard on mount so React StrictMode's dev double-invoke never permanently blocks WS connect!
    tunnelActiveRef.current = false;
    connectWs();
    return () => {
      hydratedRef.current = false;
      tunnelActiveRef.current = true;
      wsRef.current?.close();
    };
  }, [loading, scoreboard !== null, connectWs]);

  useEffect(() => {
    if (!flashBanner) return;
    const t = setTimeout(() => setFlashBanner(null), 2100);
    return () => clearTimeout(t);
  }, [flashBanner]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setXrayOpen(false); setAuthOpen(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onOff = () => { tunnelActiveRef.current = true; setTunnelSimulated(true); setWsState('TUNNEL'); wsRef.current?.close(); };
    const onOn = () => { tunnelActiveRef.current = false; setTunnelSimulated(false); connectWs(); };
    window.addEventListener('offline', onOff);
    window.addEventListener('online', onOn);
    return () => { window.removeEventListener('offline', onOff); window.removeEventListener('online', onOn); };
  }, [connectWs]);

  const toggleTunnel = () => {
    if (!tunnelSimulated) {
      tunnelActiveRef.current = true;
      tunnelReplayCollectorRef.current = [];
      setTunnelSimulated(true);
      setWsState('TUNNEL');
      setMissedReel([]);
      wsRef.current?.close();
      showToast('Offline test active — balls keep playing on server!');
    } else {
      tunnelActiveRef.current = false;
      setTunnelSimulated(false);
      connectWs();
    }
  };

  const cycleBalls = useMemo(
    () => (scoreboard ? balls.filter((b) => b.cycle === scoreboard.currentCycle) : balls),
    [balls, scoreboard]
  );

  const displayedScoreboard = useMemo(() => {
    if (!scoreboard || scrubIndex === null || cycleBalls.length === 0) return scoreboard;
    const inn1Balls = cycleBalls.filter((b) => b.innings === 1);
    const activeInnBalls = cycleBalls.filter((b) => b.innings === scoreboard.innings);
    const sliceActive = activeInnBalls.slice(0, Math.max(1, Math.min(activeInnBalls.length, scrubIndex + 1)));
    const combined = scoreboard.innings === 2 ? [...inn1Balls, ...sliceActive] : sliceActive;
    return toScoreboardSnapshot(replayBalls(createDemoMatchMeta(scoreboard.oversLimit), combined, scoreboard.currentCycle));
  }, [scoreboard, scrubIndex, cycleBalls]);

  const displayedBalls = useMemo(() => {
    const activeInnBalls = scoreboard
      ? cycleBalls.filter((b) => b.innings === scoreboard.innings)
      : cycleBalls;
    if (scrubIndex === null) return activeInnBalls;
    return activeInnBalls.slice(0, Math.max(1, Math.min(activeInnBalls.length, scrubIndex + 1)));
  }, [cycleBalls, scrubIndex, scoreboard]);

  const sendReaction = (emoji: ReactionEmoji) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'reaction', emoji }));
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-[1320px] px-4 py-6 space-y-4">
        <div className="h-14 stadium-card rounded-2xl animate-pulse" />
        <div className="h-44 stadium-card rounded-2xl animate-pulse" />
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <div className="h-96 stadium-card rounded-2xl animate-pulse" />
          <div className="h-96 stadium-card rounded-2xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !displayedScoreboard) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="hero-rim rounded-2xl p-8 max-w-md text-center space-y-3">
          <h1 className="font-display text-2xl font-bold text-white">Krikbuzz Live Offline</h1>
          <p className="text-sm text-slate-300">{error}</p>
          <button type="button" onClick={() => { setLoading(true); void hydrate(); }} className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950">
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-20 lg:pb-8">
      <div className="sr-only" aria-live="polite">{srAnnouncement}</div>

      {toast && (
        <div className="fixed bottom-20 lg:bottom-5 right-4 z-40 rounded-xl border border-sky-400/40 bg-[#0b1927]/95 px-4 py-2.5 text-xs font-medium text-sky-100 shadow-2xl backdrop-blur animate-pop-ball">
          {toast}
        </div>
      )}

      <main className="mx-auto max-w-[1320px] px-3 py-3 sm:px-5 sm:py-4 space-y-3.5">
        <StadiumHero
          scoreboard={displayedScoreboard}
          wsState={wsState}
          pingMs={pingMs}
          tunnelSimulated={tunnelSimulated}
          onToggleTunnel={toggleTunnel}
          radioOn={radioOn}
          radioSpeaking={radioSpeaking}
          onToggleRadio={toggleRadio}
          onOpenXRay={() => setXrayOpen(true)}
          onAlertsClick={() => {
            void toggleWicketPushAlerts(pushEnabled, MATCH_ID)
              .then((r) => {
                setPushEnabled(r.enabled);
                showToast(r.message);
              })
              .catch(() => showToast('Could not update push subscription.'));
          }}
          alertsOn={pushEnabled}
          userLabel={user?.name ?? null}
          isAdmin={user?.role === 'admin'}
          onAuthClick={() => setAuthOpen(true)}
          onLogout={() => { setToken(null); setUser(null); setMyPredictions([]); }}
          flashBanner={flashBanner}
          cycleBalls={cycleBalls}
          scrubIndex={scrubIndex}
          onScrub={setScrubIndex}
          onSimulate={(p) => void api.simulate(MATCH_ID, p)}
        />

        {/* Offline PWA Cached Scorecard Banner */}
        {(tunnelSimulated || offlineSavedAt !== null || wsState === 'TUNNEL') && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/45 bg-amber-950/60 px-4 py-2 text-xs text-amber-100"
          >
            <span>
              <strong>Offline Mode</strong> — Showing cached scorecard & commentary
              {offlineSavedAt ? ` (saved ${new Date(offlineSavedAt).toLocaleTimeString()})` : ''}.
              Will catch up automatically via <code className="font-mono-num text-amber-300">?since={lastSeqRef.current}</code> when back online.
            </span>
          </div>
        )}

        {/* Emerald -> Gold "Caught Up" Numbered Replay Strip (after Offline Test / tunnel reconnect) */}
        <CatchUpReel missedBalls={missedReel} onDismiss={() => setMissedReel([])} />

        {/* Desktop Broadcast Desk: 2 Balanced Symmetrical Columns */}
        <div className="hidden lg:grid lg:grid-cols-[1.45fr_1fr] gap-4 items-start">
          <BallFeedCard
            scoreboard={displayedScoreboard}
            balls={displayedBalls}
            tone={tone}
            onChangeTone={setTone}
            summaries={summaries}
            onReact={sendReaction}
            floatingReactions={floatingReactions}
          />

          <RightRail
            matchId={MATCH_ID}
            scoreboard={displayedScoreboard}
            activeTab={railTab}
            onTabChange={setRailTab}
            user={user}
            onRequireAuth={() => setAuthOpen(true)}
            chatMessages={chatMessages}
            leaderboard={leaderboard}
            myPredictions={myPredictions}
            onPredicted={loadMyPredictions}
            radioOn={radioOn}
            onToggleRadio={toggleRadio}
            onSpeak={speakLine}
          />
        </div>

        {/* Mobile Thumb-Zone Tabs */}
        <div className="lg:hidden">
          {mobileTab === 'live' && (
            <BallFeedCard
              scoreboard={displayedScoreboard}
              balls={displayedBalls}
              tone={tone}
              onChangeTone={setTone}
              summaries={summaries}
              onReact={sendReaction}
              floatingReactions={floatingReactions}
            />
          )}
          {mobileTab !== 'live' && (
            <RightRail
              matchId={MATCH_ID}
              scoreboard={displayedScoreboard}
              activeTab={mobileTab}
              onTabChange={(t) => setMobileTab(t)}
              user={user}
              onRequireAuth={() => setAuthOpen(true)}
              chatMessages={chatMessages}
              leaderboard={leaderboard}
              myPredictions={myPredictions}
              onPredicted={loadMyPredictions}
              radioOn={radioOn}
              onToggleRadio={toggleRadio}
              onSpeak={speakLine}
            />
          )}
        </div>
      </main>

      {/* Mobile Bottom Nav (Matches Reference Image #2!) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-white/15 bg-[#08121d]/95 backdrop-blur-xl lg:hidden">
        {(
          [
            { id: 'live', label: 'Live', Icon: Radio },
            { id: 'predict', label: 'Predict', Icon: Compass },
            { id: 'chat', label: 'Chat', Icon: MessageSquare },
            { id: 'ask', label: 'Ask', Icon: Mic },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = mobileTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setMobileTab(id)}
              className={`flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-bold transition ${
                active ? 'text-sky-300' : 'text-slate-400'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          );
        })}
      </nav>

      <PressBoxDrawer
        open={xrayOpen}
        onClose={() => setXrayOpen(false)}
        matchId={MATCH_ID}
        wsState={wsState}
        pingMs={pingMs}
        lastSeq={lastSeqRef.current}
        bufferPeak={bufferPeak}
        duplicatesDropped={duplicatesDropped}
        recentFrames={recentFrames}
      />

      <AuthDialog open={authOpen} onClose={() => setAuthOpen(false)} onAuthed={(u) => setUser(u)} />
    </div>
  );
}
