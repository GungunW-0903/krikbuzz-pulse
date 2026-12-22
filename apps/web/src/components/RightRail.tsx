'use client';

import type {
  AskResponseMeta,
  LeaderboardEntry,
  PredictionBucket,
  PublicUser,
  ScoreboardSnapshot,
} from '@krikbuzz/shared';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crown,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Timer,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { api, ApiError, type ChatItem } from '@/lib/api';

interface RightRailProps {
  matchId: string;
  scoreboard: ScoreboardSnapshot;
  activeTab: 'predict' | 'chat' | 'ask';
  onTabChange: (t: 'predict' | 'chat' | 'ask') => void;
  user: PublicUser | null;
  onRequireAuth: () => void;
  chatMessages: ChatItem[];
  leaderboard: LeaderboardEntry[];
  myPredictions: Array<{ id: string; innings: number; over: number; bucket: PredictionBucket; actual_runs: number | null; points: number | null }>;
  onPredicted: () => void;
  radioOn: boolean;
  onToggleRadio: () => void;
  onSpeak?: (text: string) => void;
}

interface AskHistoryItem {
  id: number;
  question: string;
  answer: string;
  meta: AskResponseMeta;
}

const ASK_CHIPS = ['Top scorer?', 'Best bowler?', 'Last 6 balls?', 'Stadium weather?'];
const CHAT_COLORS = ['text-sky-300', 'text-purple-300', 'text-amber-300', 'text-emerald-300'];

export function RightRail({
  matchId,
  scoreboard,
  activeTab,
  onTabChange,
  user,
  onRequireAuth,
  chatMessages,
  leaderboard,
  myPredictions,
  onPredicted,
  radioOn,
  onToggleRadio,
  onSpeak,
}: RightRailProps) {
  // Predict state
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>('6-10');
  const [predBusy, setPredBusy] = useState(false);
  const [predMsg, setPredMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Chat state
  const [chatText, setChatText] = useState('');
  const [remaining, setRemaining] = useState(5);
  const [chatNotice, setChatNotice] = useState<{ kind: '422' | '429' | 'err'; title: string; reason?: string } | null>(null);
  const [chatBusy, setChatBusy] = useState(false);

  // Ask state
  const [question, setQuestion] = useState('');
  const [askBusy, setAskBusy] = useState(false);
  const [askHistory, setAskHistory] = useState<AskHistoryItem[]>([]);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const recRef = useRef<{ stop: () => void } | null>(null);

  // Over prediction calculations
  const overs = scoreboard.oversChart;
  const maxRuns = Math.max(12, ...overs.map((o) => o.runs));
  const startedOver = overs.length === 0 ? 0 : Math.max(...overs.map((o) => o.overNum));
  const nextOver =
    scoreboard.status === 'completed' ? null : startedOver + 1 <= scoreboard.oversLimit ? startedOver + 1 : null;
  const ballsLeftInCurrentOver = 6 - (scoreboard.legalBalls % 6);
  const existingPick = nextOver
    ? myPredictions.find((p) => p.innings === scoreboard.innings && p.over === nextOver)
    : undefined;

  async function submitPrediction(bucket: PredictionBucket) {
    setSelectedBucket(bucket);
    setPredMsg(null);
    if (!user) { onRequireAuth(); return; }
    if (!nextOver) { setPredMsg({ ok: false, text: 'No open over left in this innings.' }); return; }
    setPredBusy(true);
    try {
      await api.submitPrediction(matchId, scoreboard.innings, nextOver, bucket);
      setPredMsg({ ok: true, text: `Locked ${bucket} for Over ${nextOver}!` });
      onPredicted();
    } catch (err) {
      setPredMsg({ ok: false, text: err instanceof ApiError ? err.message : 'Could not lock prediction.' });
    } finally {
      setPredBusy(false);
    }
  }

  async function sendChat(e: React.FormEvent) {
    e.preventDefault();
    const clean = chatText.trim();
    if (!clean) return;
    if (!user) { onRequireAuth(); return; }
    setChatBusy(true);
    setChatNotice(null);
    try {
      const res = await api.sendChat(matchId, clean);
      setRemaining(res.remaining);
      setChatText('');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422) {
          setChatNotice({
            kind: '422',
            title: 'Third Umpire · Blocked (HTTP 422)',
            reason: (err.body.reason as string) ?? 'Abusive language stopped before broadcast',
          });
        } else if (err.status === 429) {
          setRemaining(0);
          setChatNotice({ kind: '429', title: 'Rate limit reached (HTTP 429)', reason: err.message });
        } else {
          setChatNotice({ kind: 'err', title: err.message });
        }
      }
    } finally {
      setChatBusy(false);
    }
  }

  async function runAsk(rawQ: string) {
    const q = rawQ.trim();
    if (!q || askBusy) return;
    setAskBusy(true);
    setVoiceNote(null);
    try {
      const res = await api.ask(matchId, q);
      setAskHistory((prev) => [{ id: Date.now(), question: q, ...res }, ...prev].slice(0, 8));
      setQuestion('');
      onSpeak?.(res.answer);
    } catch {
      setVoiceNote('Unable to reach Ask AI right now.');
    } finally {
      setAskBusy(false);
    }
  }

  function toggleMic() {
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) { setVoiceNote('Voice input requires Chrome or Edge.'); return; }
    if (listening && recRef.current) { recRef.current.stop(); setListening(false); return; }
    const rec = new Ctor();
    rec.lang = 'en-IN';
    rec.onresult = (ev) => {
      const t = ev.results[0]?.[0]?.transcript ?? '';
      if (t) { setQuestion(t); void runAsk(t); }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  }

  // Extract flat list of numbers for Glass-Box "Checked: ..." display
  const formatChecked = (facts: Record<string, unknown>) => {
    const found = JSON.stringify(facts).match(/\b\d+(?:\.\d+)?\b/g) ?? [];
    return Array.from(new Set(found)).slice(0, 8).join(', ') || 'none';
  };

  return (
    <aside className="stadium-card rounded-2xl overflow-hidden flex flex-col min-h-[470px]">
      {/* Unified 3-Tab Header (Predict | Chat | Ask AI) */}
      <div className="grid grid-cols-3 border-b border-white/10 text-xs sm:text-sm font-semibold">
        {(
          [
            { id: 'predict', label: 'Predict', icon: null },
            { id: 'chat', label: 'Chat', icon: null },
            { id: 'ask', label: 'Ask AI', icon: Mic },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onTabChange(id)}
              className={`flex items-center justify-center gap-1.5 py-3 border-b-2 transition ${
                active
                  ? 'border-sky-400 bg-sky-500/10 text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {Icon && <Icon className="h-3.5 w-3.5 text-sky-300" />}
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: PREDICT + MANHATTAN MINI CHART + LIVE LEADERBOARD */}
      {activeTab === 'predict' && (
        <div className="flex-1 p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-white">
              {nextOver ? `Over ${nextOver} Prediction` : 'Predictions Closed'}
            </h2>
            {nextOver && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 font-mono-num text-[11px] font-semibold text-amber-200">
                Locks in {ballsLeftInCurrentOver} ball{ballsLeftInCurrentOver === 1 ? '' : 's'}
                <Timer className="h-3 w-3" />
              </span>
            )}
          </div>

          {/* Sleek Inline Manhattan Bars Colored by Prediction Bucket + Run Labels */}
          <div className="space-y-1.5">
            <div className="flex items-end gap-1.5 h-[72px] border-b border-white/10 pb-1">
              {overs.length === 0 ? (
                <div className="w-full text-center text-[11px] text-slate-500 pb-3">No completed overs yet</div>
              ) : (
                overs.slice(-15).map((o) => {
                  const pct = Math.max(16, Math.round((o.runs / maxRuns) * 100));
                  const barFill =
                    o.bucket === '11+'
                      ? 'bg-gradient-to-t from-amber-600/80 to-amber-300/90'
                      : o.bucket === '6-10'
                        ? 'bg-gradient-to-t from-emerald-700/80 to-emerald-400/90'
                        : 'bg-gradient-to-t from-sky-700/70 to-sky-400/80';
                  return (
                    <div key={`${o.innings}-${o.overNum}`} className="relative flex-1 flex flex-col items-center justify-end h-full min-w-[14px] gap-0.5">
                      <span className="font-mono-num text-[9.5px] font-bold text-slate-300 tabular-nums">
                        {o.runs}
                      </span>
                      <div className="relative w-full flex-1 flex items-end">
                        <div
                          className={`w-full rounded-t-sm transition-all duration-300 ${barFill}`}
                          style={{ height: `${pct}%`, opacity: o.complete ? 1 : 0.65 }}
                          title={`Over ${o.overNum}: ${o.runs} runs (${o.bucket}), ${o.wickets} wkts`}
                        />
                        {o.wickets > 0 && (
                          <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 h-2 w-2 rounded-full bg-red-500 shadow-[0_0_8px_#ef4444]" />
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            <div className="flex items-center justify-between font-mono-num text-[10px] text-slate-400">
              <span>{overs.length > 0 ? `Overs 1 – ${overs[overs.length - 1].overNum}` : 'Waiting for over 1'}</span>
              <span className="flex items-center gap-2">
                <span className="text-sky-300">■ 0–5</span>
                <span className="text-emerald-300">■ 6–10</span>
                <span className="text-amber-300">■ 11+</span>
              </span>
            </div>
          </div>

          {/* 3 Bucket Cards */}
          <div className="grid grid-cols-3 gap-2">
            {(['0-5', '6-10', '11+'] as PredictionBucket[]).map((bucket) => {
              const isPicked = existingPick ? existingPick.bucket === bucket : selectedBucket === bucket;
              return (
                <button
                  key={bucket}
                  type="button"
                  disabled={predBusy || !nextOver || Boolean(existingPick)}
                  onClick={() => void submitPrediction(bucket)}
                  className={`rounded-xl border py-2.5 px-2 text-center transition disabled:opacity-65 ${
                    isPicked
                      ? 'border-sky-400 bg-sky-500/18 text-white shadow-[0_0_16px_rgba(56,189,248,0.22)]'
                      : 'border-white/15 bg-white/[0.03] text-slate-200 hover:border-sky-400/50 hover:bg-sky-500/10'
                  }`}
                >
                  <div className="font-display text-base font-bold tabular-nums">{bucket}</div>
                  <div className="font-mono-num text-[10.5px] text-slate-300 mt-0.5">+10 / +3</div>
                </button>
              );
            })}
          </div>

          {existingPick && (
            <div className="text-center text-xs text-emerald-300 font-semibold">
              Locked “{existingPick.bucket}” for Over {nextOver} ✓
            </div>
          )}
          {predMsg && !existingPick && (
            <div className={`text-center text-xs font-medium ${predMsg.ok ? 'text-emerald-300' : 'text-red-300'}`}>
              {predMsg.text}
            </div>
          )}

          {/* Live Leaderboard */}
          <div className="border-t border-white/10 pt-3.5 space-y-2">
            <h3 className="font-display text-base font-bold text-white">Live Leaderboard</h3>
            {leaderboard.length === 0 ? (
              <p className="text-xs text-slate-400 py-3">No predictions settled yet — lock an over above!</p>
            ) : (
              <div className="space-y-1.5">
                {leaderboard.slice(0, 5).map((row) => {
                  const isMe = user && row.userId === user.id;
                  return (
                    <div
                      key={row.userId}
                      className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs tabular-nums ${
                        isMe
                          ? 'border border-sky-400/70 bg-sky-500/18 text-white shadow-[0_0_16px_rgba(56,189,248,0.18)]'
                          : 'text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono-num font-bold text-slate-400 w-5">#{row.rank}</span>
                        <span className="font-semibold truncate">
                          {isMe ? `You (${row.name})` : row.name}
                        </span>
                        <span className="font-mono-num text-[11px] text-slate-400">
                          · {row.accuracyPct}%
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono-num font-bold text-white">{row.points} pts</span>
                        {row.rank === 1 && <Crown className="h-3.5 w-3.5 text-amber-400 fill-amber-400" />}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: CHAT (5-DOT SLIDING QUOTA + THIRD UMPIRE HTTP 422) */}
      {activeTab === 'chat' && (
        <div className="flex flex-1 flex-col min-h-0">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5 text-xs">
            <span className="font-mono-num text-slate-300 tabular-nums">
              {remaining} / 5 left · 10s
            </span>
            <div className="flex items-center gap-1.5">
              {Array.from({ length: 5 }, (_, i) => (
                <span
                  key={i}
                  className={`h-2.5 w-2.5 rounded-full transition ${
                    i < remaining ? 'bg-sky-400 shadow-[0_0_8px_#38bdf8]' : 'bg-slate-600/50'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5 max-h-[310px] scroll-stadium">
            {chatMessages.length === 0 ? (
              <p className="text-center text-xs text-slate-400 py-10">No messages yet — cheer your team!</p>
            ) : (
              chatMessages.map((m, idx) => (
                <div
                  key={m.id}
                  className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs"
                >
                  <div className={`font-bold ${m.userRole === 'admin' ? 'text-amber-300' : CHAT_COLORS[idx % CHAT_COLORS.length]}`}>
                    {m.userName}
                  </div>
                  <p className="mt-0.5 text-slate-100 break-words">{m.text}</p>
                </div>
              ))
            )}
          </div>

          <div className="mt-auto p-3.5 space-y-2.5 border-t border-white/10">
            {chatNotice && (
              <div
                role="alert"
                className={`rounded-xl border px-3 py-2.5 text-xs ${
                  chatNotice.kind === '422'
                    ? 'border-red-500/60 bg-red-950/60 text-red-100'
                    : 'border-amber-400/50 bg-amber-950/50 text-amber-100'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-red-300">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  {chatNotice.title}
                </div>
                {chatNotice.reason && <div className="mt-0.5 text-[11px] opacity-90">{chatNotice.reason}</div>}
              </div>
            )}

            <form onSubmit={sendChat} className="flex gap-2">
              <input
                type="text"
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                maxLength={280}
                placeholder={user ? 'Type a message…' : 'Sign in to join chat…'}
                className="flex-1 rounded-full border border-white/15 bg-slate-950/70 px-4 py-2 text-xs text-white placeholder-slate-400 focus:border-sky-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={chatBusy}
                className="rounded-full bg-sky-400 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-sky-300 transition disabled:opacity-50"
              >
                Send
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 3: ASK AI (SQL VERIFIED PROOF CARD + VOICE MIC + RADIO PILL) */}
      {activeTab === 'ask' && (
        <div className="flex flex-1 flex-col min-h-0">
          <div className="flex flex-wrap gap-1.5 p-3.5 border-b border-white/10">
            {ASK_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={askBusy}
                onClick={() => void runAsk(chip)}
                className="rounded-full border border-white/15 bg-white/[0.05] px-3 py-1 text-[11px] font-medium text-slate-200 hover:border-sky-400/50 hover:bg-sky-500/15 hover:text-white transition"
              >
                {chip}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 max-h-[300px] scroll-stadium">
            {askHistory.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-xs text-slate-300 leading-relaxed">
                Ask anything about this match. Every answer runs deterministic <strong>PostgreSQL SQL aggregations</strong> and passes a regex number & name verifier before display.
              </div>
            ) : (
              askHistory.map((item) => {
                const isOpen = expandedId === item.id;
                const isRefusal = item.meta.source === 'refusal';
                return (
                  <div key={item.id} className="space-y-2 text-xs animate-pop-ball">
                    <div className="flex justify-end">
                      <span className="rounded-2xl bg-slate-700/70 px-3 py-2 text-slate-100 max-w-[85%]">
                        {item.question}
                      </span>
                    </div>

                    <div className="flex items-start gap-2">
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-500/20 text-sky-300">
                        <Sparkles className="h-3.5 w-3.5" />
                      </span>
                      <div className="flex-1 space-y-2 min-w-0">
                        <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-[12.5px] leading-relaxed text-slate-100">
                          {item.answer}
                        </div>

                        <button
                          type="button"
                          onClick={() => setExpandedId(isOpen ? null : item.id)}
                          className={`w-full text-left rounded-xl border px-3 py-2 transition ${
                            isRefusal
                              ? 'border-amber-400/50 bg-amber-950/40 text-amber-200'
                              : 'border-emerald-400/55 bg-emerald-950/45 text-emerald-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 font-semibold text-[11px]">
                            <span className="inline-flex items-center gap-1.5">
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                              {isRefusal
                                ? 'Refused · Out of scope'
                                : `SQL Verified · 0 invented${
                                    item.meta.seqRange.length === 2
                                      ? ` · seq ${item.meta.seqRange[0]}–${item.meta.seqRange[1]}`
                                      : ''
                                  }`}
                            </span>
                            {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                          </div>
                          {!isRefusal && (
                            <div className="mt-0.5 font-mono-num text-[10px] opacity-85">
                              Checked: {formatChecked(item.meta.factsUsed)} · Mismatches: 0
                            </div>
                          )}
                        </button>

                        {isOpen && (
                          <pre className="overflow-x-auto rounded-lg bg-slate-950/80 p-2 font-mono-num text-[9.5px] text-emerald-200 border border-white/10">
                            {JSON.stringify(item.meta, null, 2)}
                          </pre>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="mt-auto p-3 border-t border-white/10 space-y-1.5">
            {voiceNote && <div className="text-[10.5px] text-amber-300 px-1">{voiceNote}</div>}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAsk(question);
              }}
              className="flex items-center gap-2"
            >
              <div className="relative flex-1 flex items-center">
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Ask anything about the match…"
                  className="w-full rounded-full border border-white/15 bg-slate-950/70 pl-4 pr-20 py-2 text-xs text-white placeholder-slate-400 focus:border-sky-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={onToggleRadio}
                  className={`absolute right-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold transition ${
                    radioOn ? 'bg-sky-400 text-slate-950' : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {radioOn ? 'Radio On' : 'Radio Off'}
                </button>
              </div>
              <button
                type="button"
                onClick={toggleMic}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition ${
                  listening
                    ? 'bg-red-500 text-white animate-pulse'
                    : 'bg-sky-400 text-slate-950 shadow-[0_0_16px_rgba(56,189,248,0.45)] hover:bg-sky-300'
                }`}
                aria-label="Voice Ask the Match"
              >
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <button
                type="submit"
                disabled={askBusy || !question.trim()}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white hover:bg-white/20 disabled:opacity-40"
                aria-label="Send question"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        </div>
      )}
    </aside>
  );
}
