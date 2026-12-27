import { Stadium, type BallFlashEvent } from './components/Stadium';
import { ChaseDemo } from './components/ChaseDemo';
import { OverCompleteCard, type OverCompleteSummary } from './components/OverCompleteCard';
import { PulseBrand } from './components/PulseBrand';
import { VoiceToggle } from './components/VoiceToggle';
import {
  buildBallSpeechText,
  buildOverSummarySpeechText,
  getSelectedVoiceLabel,
  getVoiceProsody,
  loadVoiceLang,
  preloadVoices,
  saveVoiceLang,
  shouldUseRomanizedHindi,
  speakCommentary,
  stopSpeech,
  type VoiceLang,
} from './lib/voiceCommentary';
import { motion } from 'framer-motion';
import { WifiOff } from 'lucide-react';
import { addRecoveredBall, type ReplayRecap } from './lib/replayRecap';
import { ReplayRecapCard } from './components/ReplayRecapCard';
import { MatchIcon } from './components/MatchIcon';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { api, getStoredToken, setStoredToken } from './lib/api';
import { loadOfflineSnapshot, saveOfflineSnapshot } from './lib/offlineStore';
import { disableWicketPushAlerts, enableWicketPushAlerts, hasWicketPushSubscription } from './lib/pushClient';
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
import { AskPanel, type AskEntry } from './components/AskPanel';

import { BallFeed } from './components/BallFeed';
import { BroadcastHeader } from './components/BroadcastHeader';
import { ChartsPanel } from './components/ChartsPanel';
import { ChatPanel } from './components/ChatPanel';
const EngineRoomDrawer = lazy(() => import('./components/EngineRoomDrawer').then(m => ({ default: m.EngineRoomDrawer })));
const AuthModal = lazy(() => import('./components/AuthModal').then(m => ({ default: m.AuthModal })));
import { InningsSummaryBanner } from './components/InningsSummaryBanner';
import { PredictionsPanel } from './components/PredictionsPanel';
import { ScoreboardHero } from './components/ScoreboardHero';

const params = new URLSearchParams(window.location.search);
const roomId = params.get('chase') ?? '';
const chaseRoom = /^chase-[0-9a-f-]{36}$/.test(roomId);
const MATCH_ID = chaseRoom ? roomId : 'demo';
const observer = chaseRoom && params.get('watch') === '1';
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
  const [askHistory, setAskHistory] = useState<AskEntry[]>([]);
  const [user, setUser] = useState<PublicUser | null>(null);

  const [loading, setLoading] = useState(true);
  const [missingOver, setMissingOver] = useState(false);
  const pauseFeed = useRef(false);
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
  const [deskView, setDeskView] = useState<'feed' | 'charts'>('feed');
  const [desktopRailTab, setDesktopRailTab] = useState<'predict' | 'chat' | 'ask'>('predict');
  const [authOpen, setAuthOpen] = useState(false);
  const [engineOpen, setEngineOpen] = useState(false);
  const [highlightedSeq, setHighlightedSeq] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [simBusy, setSimBusy] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(true);
  useEffect(() => {
    let active = true;
    void hasWicketPushSubscription()
      .then(enabled => { if (active) setPushEnabled(enabled); })
      .catch(() => {})
      .finally(() => { if (active) setPushBusy(false); });
    return () => { active = false; };
  }, []);
  const [voiceLang, setVoiceLang] = useState<VoiceLang>(() => loadVoiceLang());
  const voiceLangRef = useRef<VoiceLang>(voiceLang);
  voiceLangRef.current = voiceLang;
  const [flashEvent, setFlashEvent] = useState<BallFlashEvent | null>(null);
  const [overSummary, setOverSummary] = useState<OverCompleteSummary | null>(null);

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
  const userRef = useRef(user);
  userRef.current = user;
  const chaosIntervalRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (chaosIntervalRef.current !== null) {
        clearInterval(chaosIntervalRef.current);
        chaosIntervalRef.current = null;
      }
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3600);
  }, []);

  useEffect(() => {
    preloadVoices();
    return () => stopSpeech();
  }, []);

  const handleChangeVoiceLang = useCallback((lang: VoiceLang) => {
    setVoiceLang(lang);
    saveVoiceLang(lang);
    if (lang === 'off') {
      stopSpeech();
      showToast('Voice commentary muted.');
      return;
    }
    const useHinglish = lang === 'hi' && shouldUseRomanizedHindi();
    const ok = speakCommentary(
      lang === 'hi'
        ? (useHinglish ? 'Hindi live commentary chalu hai.' : 'हिन्दी लाइव कमेंट्री चालू है।')
        : 'English live commentary enabled.',
      lang,
      {
        immediate: true,
        fallbackText: lang === 'hi' ? 'Hindi live commentary chalu hai.' : 'English live commentary enabled.',
        onError: (reason) => showToast(`Browser voice error: ${reason}. Check audio/voice settings.`),
      }
    );
    if (!ok) {
      showToast('Voice commentary is not supported in this browser.');
    } else if (useHinglish) {
      showToast(`Hinglish fallback (${getSelectedVoiceLabel(lang)})`);
    } else {
      showToast(`${lang === 'hi' ? 'Hindi' : 'English'} voice: ${getSelectedVoiceLabel(lang)}`);
    }
  }, [showToast]);

  const [ready, setReady] = useState(false);
  const [snapshotSavedAt, setSnapshotSavedAt] = useState<string | null>(null);
  const [recovery, setRecovery] = useState<ReplayRecap | null>(null);
  const pendingRecap = useRef<ReplayRecap | null>(null);
  const firstRetainedSeq = useRef<number | undefined>(undefined);
  const hasWatched = useRef(false);
  const lastPlay = useRef<{ cycle: number; innings: number } | null>(null);
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => { isMountedRef.current = false; };
  }, []);

  useEffect(() => {
    if (!scoreboard || offlineBanner) return;
    const savedAt = new Date().toISOString();
    setSnapshotSavedAt(savedAt);
    void saveOfflineSnapshot({
      matchId: MATCH_ID, scoreboard, balls,
      lastSeq: Math.min(scoreboard.lastSeq, lastSeqRef.current),
      savedAt,
    });
  }, [scoreboard, balls, offlineBanner]);

  const hydrateMatch = useCallback(async () => {
    try {
      const matchRes = await api.getMatchWithMeta(MATCH_ID);
      const liveMatch = matchRes.data.match;
      const isFromCache = matchRes.fromCache;

      // Always render the scoreboard independently — a chat or leaderboard error must NEVER hide the score!
      setScoreboard((prev) => (prev && prev.lastSeq > liveMatch.lastSeq ? prev : liveMatch));
      if (!wsClientRef.current && liveMatch.lastSeq >= lastSeqRef.current) {
        lastSeqRef.current = liveMatch.lastSeq;
        lastPlay.current = { cycle: liveMatch.cycle, innings: liveMatch.currentInnings };
      }

      if (isFromCache) {
        // A SW-cached response is NOT proof we are back online — preserve offline banner & snapshot time.
        const cached = await loadOfflineSnapshot(MATCH_ID);
        setSnapshotSavedAt(matchRes.cachedAt ?? cached?.savedAt ?? null);
        setOfflineBanner(true);
        hasWatched.current = true;
      } else {
        setOfflineBanner(false);
        setSnapshotSavedAt(new Date().toISOString());
      }
      setError(null);
      setReady(true);
      setLoading(false);

      // Fetch balls, chat, and leaderboard independently so a failure in any secondary panel never breaks the match.
      await Promise.allSettled([
        api.getBallsSinceWithMeta(MATCH_ID, liveMatch.cycleStartSeq).then(({ data }) => {
          setBalls(prev => {
            const cycle = Math.max(liveMatch.cycle, prev.at(-1)?.cycle ?? 0);
            return mergeBallsBySeq(prev, data.balls).filter(ball => ball.cycle >= cycle);
          });
        }).catch(async () => {
          if (!isFromCache) return;
          const cached = await loadOfflineSnapshot(MATCH_ID);
          if (cached?.balls.length) setBalls(prev => prev.length ? prev : cached.balls);
        }),
        !isFromCache && api.getChat(MATCH_ID).then(({ messages }) => setChatMessages(messages)),
        api.getLeaderboard(MATCH_ID).then(({ leaderboard }) => setLeaderboard(leaderboard)),
      ]);
    } catch {
      // Offline PWA fallback: hydrate immediately from IndexedDB with its original snapshot time!
      const cached = await loadOfflineSnapshot(MATCH_ID);
      if (!wsClientRef.current && cached && cached.lastSeq >= lastSeqRef.current) {
        setScoreboard(cached.scoreboard);
        setBalls(cached.balls);
        setSnapshotSavedAt(cached.savedAt);
        lastSeqRef.current = cached.lastSeq;
        lastPlay.current = { cycle: cached.scoreboard.cycle, innings: cached.scoreboard.currentInnings };
        hasWatched.current = true;
        setReady(true);
        setOfflineBanner(true);
        setError(null);
      } else if (!lastSeqRef.current) {
        setError('The live score is temporarily unavailable. Check your connection and try again in a few seconds.');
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

  // Load user's predictions whenever auth changes (clear immediately & guard stale responses across account switches)
  useEffect(() => {
    setMyPredictions([]);
    if (!user) return;
    let cancelled = false;
    api
      .getMyPredictions(MATCH_ID)
      .then((res) => {
        if (!cancelled && isMountedRef.current) setMyPredictions(res.predictions);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [user?.id, scoreboard?.cycle, wsState]);

  // Initial load
  useEffect(() => {
    void hydrateMatch();
  }, [hydrateMatch]);

  // Browser online/offline listeners for PWA banner + automatic catch-up
  useEffect(() => {
    const onOnline = () => {
      if (pauseFeed.current || chaosRef.current.active) return;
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
    (msg: Record<string, unknown>, catchingUp: boolean) => {
      const type = msg.type;

      if (type === 'connected') {
        if (typeof msg.instanceId === 'string') setInstanceId(msg.instanceId);
        setOfflineBanner(false);
        const recovered = Number(msg.replayedCount ?? 0);
        if (pendingRecap.current || recovered > 0) {
          if (pendingRecap.current) setRecovery({ ...pendingRecap.current, firstRetainedSeq: firstRetainedSeq.current });
          firstRetainedSeq.current = undefined;
          pendingRecap.current = null;
          void hydrateMatch();
        }
        hasWatched.current = true;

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
        if (ball.seq <= lastSeqRef.current) return;
        if (catchingUp && hasWatched.current) {
          pendingRecap.current = addRecoveredBall(pendingRecap.current, ball, lastPlay.current);
        }
        lastPlay.current = { cycle: ball.cycle, innings: ball.innings };

        if (!replayed && ball.emittedAt) {
          const latency = Date.now() - Date.parse(ball.emittedAt);
          setLastE2eMs(Number.isFinite(latency) && latency >= 0 ? latency : null);
        }

        lastSeqRef.current = Math.max(lastSeqRef.current, ball.seq);
        setBalls((prev) => {
          const next = mergeBallsBySeq(prev, [ball]);
          return next;
        });

        // Trigger kinetic broadcast flash animation for every live delivery (strictly grounded facts!)
        if (!replayed && !catchingUp) {
          const sLast = ball.striker.split(' ').slice(-1)[0];
          const bLast = ball.bowler.split(' ').slice(-1)[0];
          if (ball.isWicket) {
            const outLast = (ball.dismissed ?? ball.striker).split(' ').slice(-1)[0];
            setFlashEvent({
              id: ball.seq,
              kind: 'wicket',
              label: 'WICKET',
              sub: `${outLast} · ${ball.wicketKind ?? 'out'}`,
            });
          } else if (ball.extraType === 'wide') {
            setFlashEvent({
              id: ball.seq,
              kind: 'wide',
              label: 'WIDE',
              sub: `${bLast} · +${ball.totalRuns}`,
            });
          } else if (ball.extraType === 'noball') {
            setFlashEvent({
              id: ball.seq,
              kind: 'noball',
              label: ball.runsOffBat > 0 ? `NB+${ball.runsOffBat}` : 'NO BALL',
              sub: `${bLast} · +${ball.totalRuns} total`,
            });
          } else if (ball.isSix) {
            setFlashEvent({
              id: ball.seq,
              kind: 'six',
              label: 'SIX',
              sub: `${sLast} off ${bLast}`,
            });
          } else if (ball.isBoundary) {
            setFlashEvent({
              id: ball.seq,
              kind: 'four',
              label: 'FOUR',
              sub: `${sLast} off ${bLast}`,
            });
          } else if (ball.runsOffBat === 0) {
            setFlashEvent({
              id: ball.seq,
              kind: 'dot',
              label: 'NO RUN',
              sub: `${bLast} to ${sLast}`,
            });
          } else {
            setFlashEvent({
              id: ball.seq,
              kind: 'run',
              label: `${ball.runsOffBat} ${ball.runsOffBat === 1 ? 'RUN' : 'RUNS'}`,
              sub: `${sLast} off ${bLast}`,
            });
          }

          const completedOver = ball.isLegal && ball.legalBalls > 0 && ball.legalBalls % 6 === 0;
          const snapForOver = msg.scoreboard as MatchScoreboard | undefined;
          let overSummaryData: OverCompleteSummary | null = null;
          if (completedOver && snapForOver?.inningsCards) {
            const card = snapForOver.inningsCards.find((c) => c.innings === ball.innings);
            const overRow = card?.overs.find((o) => o.over === ball.over);
            const finishingBowler = card?.bowlers.find((bw) => bw.name === ball.bowler) ?? null;
            const creaseBatters = [snapForOver.striker, snapForOver.nonStriker].filter(
              (b): b is NonNullable<MatchScoreboard['striker']> => Boolean(b)
            );
            overSummaryData = {
              id: `${ball.cycle}-${ball.innings}-${ball.over}-${ball.seq}`,
              over: ball.over,
              innings: ball.innings,
              battingTeam: ball.battingTeam,
              bowlingTeam: ball.bowlingTeam,
              overRuns: overRow?.runs ?? 0,
              overWickets: overRow?.wickets ?? 0,
              labels: overRow?.labels ?? [],
              inningsRuns: ball.inningsRuns,
              inningsWickets: ball.inningsWickets,
              oversDisplay: ball.oversDisplay,
              oversLimit: snapForOver.oversLimit,
              batters: creaseBatters,
              bowler: finishingBowler,
            };
            setOverSummary(overSummaryData);
          }

          if (voiceLangRef.current !== 'off') {
            const lang = voiceLangRef.current;
            const useHinglish = lang === 'hi' && shouldUseRomanizedHindi();
            if (overSummaryData) {
              const spoken = buildOverSummarySpeechText(overSummaryData, lang, useHinglish);
              const fallbackText = buildOverSummarySpeechText(overSummaryData, 'hi', true);
              speakCommentary(spoken, lang, { rate: 0.90, pitch: 1.0, protectMs: 6500, fallbackText });
            } else {
              const spoken = buildBallSpeechText(ball, lang, useHinglish);
              const fallbackText = lang === 'hi' ? buildBallSpeechText(ball, 'hi', true) : spoken;
              speakCommentary(spoken, lang, { ...getVoiceProsody(ball), fallbackText });
            }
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
        if (userRef.current) {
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
        if (msg.reason === 'history_pruned' && typeof msg.seq === 'number') {
          firstRetainedSeq.current = msg.seq + 1;
          showToast('Older deliveries have expired. Recovering available match history.');
        } else {
          showToast(`New match · Cycle #${msg.cycle}`);
        }
        setMyPredictions([]);
        setLeaderboard([]);
        setBalls(prev => prev.filter(ball => ball.cycle === msg.cycle));
      }
    },
    [hydrateMatch, showToast]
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
    if (!pauseFeed.current) client.connect();
    return () => {
      client.disconnect();
      wsClientRef.current = null;
    };
  }, [handleWsMessage, ready]);

  // Clear flash banner after wipe animation completes
  useEffect(() => {
    if (!flashEvent) return;
    const t = setTimeout(() => setFlashEvent(null), 2200);
    return () => clearTimeout(t);
  }, [flashEvent]);

  // Auto-dismiss end-of-over summary card after 6.5s
  useEffect(() => {
    if (!overSummary) return;
    const t = setTimeout(() => setOverSummary(null), 6500);
    return () => clearTimeout(t);
  }, [overSummary]);

  // Keyboard shortcuts (M7 accessibility): "/" -> Ask, "C" -> Chat, "E" -> Engine Room, "Esc" -> Close overlays
  useEffect(() => {
    if (chaseRoom) return;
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
        setDesktopRailTab('ask');
        setTimeout(() => document.getElementById('ask-input')?.focus(), 50);
      } else if (e.key.toLowerCase() === 'c') {
        e.preventDefault();
        setMobileTab('chat');
        setDesktopRailTab('chat');
        setTimeout(() => document.getElementById('chat-input')?.focus(), 50);
      } else if (e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setEngineOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const availableSeqs = new Set(balls.map((b) => b.seq));
  const handleJumpToSeq = useCallback((seq: number) => {
    if (!balls.some((b) => b.seq === seq)) {
      showToast(`Delivery #${seq} is from an earlier match cycle and is no longer in the live feed.`);
      return;
    }
    setMobileTab('feed');
    setDeskView('feed');
    setHighlightedSeq(seq);
    setTimeout(() => {
      const article = document.getElementById(`ball-seq-${seq}`);
      article?.focus({ preventScroll: true });
      article?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'center' });
    }, 80);
    setTimeout(() => setHighlightedSeq((cur) => (cur === seq ? null : cur)), 4000);
  }, [balls, showToast]);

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
    if (chaosIntervalRef.current !== null) clearInterval(chaosIntervalRef.current);
    const interval = window.setInterval(() => {
      remaining -= 1;
      setChaosCountdown(Math.max(0, remaining));
      if (remaining <= 0) {
        clearInterval(interval);
        chaosIntervalRef.current = null;
        chaosRef.current.reconnectStartedAt = performance.now();
        wsClientRef.current?.connect();
      }
    }, 1000);
    chaosIntervalRef.current = interval;
  }, [chaosRunning]);

  async function missScriptedOver() {
    if (!chaseRoom || observer || pauseFeed.current || wsState !== 'live') return;
    pauseFeed.current = true;
    setMissingOver(true);
    setRecovery(null);
    wsClientRef.current?.disconnect();
    try {
      await api.playChase(MATCH_ID);
    } catch {
      showToast('Playback interrupted. Reconnecting to the last recorded delivery.');
    } finally {
      pauseFeed.current = false;
      setMissingOver(false);
      wsClientRef.current?.connect();
    }
  }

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
        if (!await disableWicketPushAlerts()) throw new Error('Subscription still active');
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
    // Defense-in-depth: clear any legacy SW match cache on sign-out.
    if (typeof caches !== 'undefined') {
      void caches.delete('krikbuzz-matches-api').catch(() => {});
    }
    showToast('Signed out.');
  }, [showToast]);



  return (
    <div className="min-h-screen flex flex-col pb-20 lg:pb-8">
      {chaseRoom ? <header className="masthead border-b border-white/10">
        <div className="mx-auto flex max-w-[1680px] items-center justify-between gap-2">
          <PulseBrand />
          <div className="flex items-center gap-2">
            <VoiceToggle value={voiceLang} onChange={handleChangeVoiceLang} />
            <span role="status" className="text-xs font-bold uppercase tracking-wide text-slate-300">
              {missingOver ? 'Feed paused' : wsState === 'live' ? 'Connected' : wsState}
            </span>
          </div>
        </div>
      </header> : <BroadcastHeader
        wsState={wsState}
        instanceId={instanceId}
        offlineBanner={offlineBanner}
        user={user}
        pushEnabled={pushEnabled}
        pushBusy={pushBusy}
        voiceLang={voiceLang}
        onChangeVoiceLang={handleChangeVoiceLang}
        onTogglePush={() => void handleTogglePush()}
        onOpenEngineRoom={() => setEngineOpen(true)}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={handleLogout}
      />}

      {offlineBanner && (
        <div role="status" aria-live="polite" className="bg-amber-500/20 border-b border-amber-400/35 px-4 py-1.5 text-center text-xs font-semibold text-amber-200 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5">
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>
            Offline mode — showing saved scorecard
            {snapshotSavedAt ? ` from ${new Date(snapshotSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : ''}
            {' '}· resyncs automatically via ?since={lastSeqRef.current}
          </span>
        </div>
      )}

      {toast && (
        <div role="status" className="fixed bottom-20 lg:bottom-5 right-4 z-40 rounded-xl border border-emerald-400/35 bg-[#0A1322]/95 px-4 py-2.5 text-xs font-medium text-emerald-100 shadow-2xl backdrop-blur-xl animate-pop-in">
          {toast}
        </div>
      )}

      <main className="match-page mx-auto w-full max-w-[1680px] flex-1">
        <ChaseDemo room={chaseRoom} observer={observer} live={wsState === 'live' && !chaosRunning}
          finished={Boolean(chaseRoom && scoreboard && scoreboard.lastSeq >= 7)}
          busy={missingOver} onMiss={() => void missScriptedOver()} />
        {recovery && !offlineBanner && scoreboard && (
          <ReplayRecapCard recap={recovery}
            chase={scoreboard.cycle === recovery.last.cycle && recovery.last.innings === 2 && scoreboard.target !== null
              ? { target: scoreboard.target, oversLimit: scoreboard.oversLimit } : undefined}
            canJump={balls.some(ball => ball.seq === recovery.highlight.seq)}
            onJump={handleJumpToSeq} onDismiss={() => setRecovery(null)} />
        )}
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
                isAdmin={!chaseRoom && user?.role === 'admin'}
                simBusy={simBusy}
                onSimulate={(ev) => void handleSimulate(ev)}
                onJumpToSeq={handleJumpToSeq}
              />

              <OverCompleteCard summary={overSummary} onDismiss={() => setOverSummary(null)} />
              <InningsSummaryBanner summaries={scoreboard.summaries} />

              {chaseRoom ? <BallFeed balls={balls} highlightedSeq={highlightedSeq} /> : desktop ? (
              <div className="console match-desk">
                <section className="match-coverage studio-panel" aria-label="Match coverage">
                  <div className="coverage-nav" role="group" aria-label="Coverage view">
                    {(['feed', 'charts'] as const).map(view => (
                      <button type="button" key={view} aria-pressed={deskView === view} onClick={() => setDeskView(view)}>
                        <MatchIcon name={view} />
                        {view === 'feed' ? 'Live feed' : 'Analysis'}
                        {deskView === view && <motion.span layoutId="coverage-line" className="coverage-line"
                          transition={{ type: 'spring', stiffness: 450, damping: 36 }} />}
                      </button>
                    ))}
                  </div>
                  <div hidden={deskView !== 'feed'}>
                  <BallFeed balls={balls} highlightedSeq={highlightedSeq} />
                  </div>
                  <div hidden={deskView !== 'charts'}>
                  <ChartsPanel scoreboard={scoreboard} onJumpToSeq={handleJumpToSeq} />
                  </div>
                </section>

                <aside
                  className="fan-tools studio-panel"
                  aria-label="Interactive match tools"
                >
                  <div
                    className="fan-tool-nav grid grid-cols-3 gap-1"
                    role="group"
                    aria-label="Match tools"
                  >
                    {(
                      [
                        { id: 'predict', label: 'Predict' },
                        { id: 'chat', label: 'Chat' },
                        { id: 'ask', label: 'Ask AI' },
                      ] as const
                    ).map(({ id, label }) => {
                      const active = desktopRailTab === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setDesktopRailTab(id)}
                          className={`relative flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-extrabold tracking-wide uppercase transition ${
                            active
                              ? 'text-slate-950'
                              : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="rail-active-tab"
                              className="absolute inset-0 rounded-xl bg-emerald-400"
                              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                            />
                          )}
                          <MatchIcon name={id} className="relative z-10" />
                          <span className="relative z-10">{label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <motion.div
                    key={desktopRailTab}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18 }}
                    className="fan-tool-content flex flex-col"
                  >
                    {desktopRailTab === 'predict' && (
                      <PredictionsPanel
                        scoreboard={scoreboard}
                        user={user}
                        myPredictions={myPredictions}
                        leaderboard={leaderboard}
                        onPredicted={(p) => setMyPredictions((prev) => [p, ...prev])}
                        onRequireAuth={() => setAuthOpen(true)}
                      />
                    )}
                    {desktopRailTab === 'chat' && (
                      <ChatPanel
                        matchId={MATCH_ID}
                        messages={chatMessages}
                        user={user}
                        onRequireAuth={() => setAuthOpen(true)}
                      />
                    )}
                    {desktopRailTab === 'ask' && (
                      <AskPanel
                        matchId={MATCH_ID}
                        currentCycle={scoreboard.cycle}
                        availableSeqs={availableSeqs}
                        history={askHistory}
                        onAddEntry={(entry) => setAskHistory((prev) => [entry, ...prev].slice(0, 10))}
                        onJumpToSeq={handleJumpToSeq}
                      />
                    )}
                  </motion.div>
                </aside>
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
                {mobileTab === 'ask' && (
                  <AskPanel
                    matchId={MATCH_ID}
                    currentCycle={scoreboard.cycle}
                    availableSeqs={availableSeqs}
                    history={askHistory}
                    onAddEntry={(entry) => setAskHistory((prev) => [entry, ...prev].slice(0, 10))}
                    onJumpToSeq={handleJumpToSeq}
                  />
                )}
              </motion.div>
              )}
            </>
          )
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      {!chaseRoom && <nav
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-white/10 bg-[#050911]/95 backdrop-blur-xl lg:hidden"
        aria-label="Match centre sections"
      >
        {(
          [
            { id: 'feed', label: 'Feed' },
            { id: 'charts', label: 'Charts' },
            { id: 'predict', label: 'Predict' },
            { id: 'chat', label: 'Chat' },
            { id: 'ask', label: 'Ask AI' },
          ] as const
        ).map(({ id, label }) => {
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
              <motion.span animate={{ y: active ? -2 : 0 }} transition={{ type: 'spring', stiffness: 400, damping: 28 }}>
                <MatchIcon name={id} size={19} />
              </motion.span>
              <span>{label}</span>
            </button>
          );
        })}
      </nav>}

      <Suspense fallback={null}>
        {engineOpen && <EngineRoomDrawer
          open={engineOpen}
          matchId={MATCH_ID}
          instanceId={instanceId}
          lastE2eMs={lastE2eMs}
          onClose={() => setEngineOpen(false)}
          chaosRunning={chaosRunning}
          chaosCountdown={chaosCountdown}
          chaosReport={chaosReport}
          onRunChaosReplay={handleRunChaosReplay}
          onViewRecap={recovery && !offlineBanner && recovery.last.seq === chaosReport?.reconnectedAtSeq ? () => {
            setEngineOpen(false);
            requestAnimationFrame(() => document.getElementById('replay-recap')?.focus());
          } : undefined}
        />}

        {authOpen && <AuthModal
          open={authOpen}
          fixture={scoreboard ? `${scoreboard.teamAShort} / ${scoreboard.teamBShort}` : undefined}
          onClose={() => setAuthOpen(false)}
          onAuthenticated={(u) => {
            setUser(u);
            showToast(`Welcome to Krikbuzz Pulse, ${u.name}!`);
          }}
        />}
      </Suspense>
    </div>
  );
}
export default App;
