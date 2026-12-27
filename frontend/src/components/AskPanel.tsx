import { CheckCircle2, Mic, MicOff, Send, ShieldAlert, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useAskVoice } from '../lib/useAskVoice';
import { api } from '../lib/api';
import type { AskResponse } from '../types';

export interface AskEntry {
  id: number;
  cycle?: number;
  question: string;
  response: AskResponse;
}

interface AskPanelProps {
  matchId: string;
  currentCycle?: number;
  availableSeqs?: Set<number>;
  history: AskEntry[];
  onAddEntry: (entry: AskEntry) => void;
  onJumpToSeq: (seq: number) => void;
}

const QUICK_PROMPTS = [
  'Who is the top scorer?',
  'Who is the best bowler?',
  'Summary of wickets fallen',
  'What changed the match?',
  'What is the weather in Mumbai?', // Intentional out-of-scope refusal demo chip!
];

export function AskPanel({ matchId, currentCycle, availableSeqs, history, onAddEntry, onJumpToSeq }: AskPanelProps) {
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const voice = useAskVoice();
  const [speakReplies, setSpeakReplies] = useState(() => {
    try { return localStorage.getItem('krikbuzz_ask_spoken_replies') === 'on'; }
    catch { return false; }
  });
  const autoRead = useRef(speakReplies);
  const pending = useRef(false);
  const mounted = useRef(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  function toggleReplies() {
    const enabled = !autoRead.current;
    autoRead.current = enabled;
    setSpeakReplies(enabled);
    if (!enabled && voice.speakingId !== null) voice.stop();
    try { localStorage.setItem('krikbuzz_ask_spoken_replies', enabled ? 'on' : 'off'); }
    catch { /* This session still uses the selected preference. */ }
  }

  async function submitQuestion(rawQ: string) {
    const q = rawQ.trim();
    if (!q || pending.current) return;
    pending.current = true;
    voice.stop();
    voice.clearNotice();
    setBusy(true);
    setError(null);
    try {
      const response = await api.askMatch(matchId, q);
      const id = Date.now();
      onAddEntry({ id, cycle: currentCycle, question: q, response });
      if (!mounted.current) return;
      setQuestion('');
      if (autoRead.current) voice.read(id, response.answer);
    } catch {
      if (mounted.current) setError('Unable to reach the match analyst. Please try again.');
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <div className="ask-studio studio-panel rounded-2xl flex flex-col flex-1 min-h-0 overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] px-4 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="analyst-mark"><Sparkles size={19} /></span>
          <h2 className="font-display text-lg font-bold tracking-wide text-white uppercase truncate">
            Ask the Match
          </h2>
        </div>

        <button
          type="button"
          onClick={toggleReplies}
          aria-pressed={speakReplies}
          className={`ask-speaker rounded-lg p-1.5 transition ${
            speakReplies
              ? 'bg-purple-500/20 text-purple-200'
              : 'text-slate-400 hover:bg-white/[0.06] hover:text-white'
          }`}
          title={speakReplies ? 'Spoken replies ON' : 'Toggle spoken replies (Web Speech)'}
          aria-label="Toggle spoken replies"
        >
          {speakReplies ? <Volume2 size={16} /> : <VolumeX size={16} />} Spoken replies
        </button>
      </div>

      <div className="flex flex-col flex-1 min-h-0 p-3.5 gap-2.5">
        {/* Quick Prompt Chips */}
        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={busy}
              onClick={() => void submitQuestion(chip)}
              className="rounded-full bg-white/[0.05] px-2.5 py-1 text-[10.5px] text-slate-300 transition hover:bg-purple-500/20 hover:text-white disabled:opacity-50"
            >
              {chip}
            </button>
          ))}
        </div>

        {/* Input Row with Voice Mic */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitQuestion(question);
          }}
          className="flex gap-1.5"
        >
          <input
            id="ask-input" aria-label="Ask a match question"
            type="text"
            value={question}
            onChange={(e) => {
              if (voice.listening) voice.stop();
              setQuestion(e.target.value);
            }}
            readOnly={busy}
            placeholder="Ask about this match…"
            className="min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-purple-400/60 focus:outline-none"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setError(null);
              voice.listen(setQuestion, text => void submitQuestion(text));
            }}
            aria-pressed={voice.listening}
            className={`flex items-center justify-center rounded-xl border px-2.5 py-2 transition ${
              voice.listening
                ? 'border-red-400 bg-red-500/20 text-red-200'
                : 'border-white/10 bg-white/[0.04] text-slate-200 hover:bg-purple-500/20'
            }`}
            title="Voice Ask the Match (en-IN)"
            aria-label={voice.listening ? 'Finish voice question' : 'Voice Ask the Match'}
          >
            {voice.listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            <span className="ml-1.5 hidden sm:inline text-xs font-bold">{voice.listening ? 'Finish' : 'Speak'}</span>
          </button>
          <button
            type="submit"
            disabled={busy || !question.trim()}
            className="flex items-center justify-center rounded-xl bg-purple-500 px-3 py-2 text-xs font-bold text-white transition hover:bg-purple-400 disabled:opacity-50"
            aria-label="Submit question"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>

        {(voice.listening || voice.speakingId !== null || busy || voice.notice) && <div role="status" className="ask-voice-status">
          {(voice.listening || voice.speakingId !== null) && <span className="voice-wave" aria-hidden="true"><i /><i /><i /><i /><i /></span>}
          {voice.listening ? 'Listening. Pause to send, or tap the mic to finish.'
            : busy ? 'Checking the match record…' : voice.speakingId !== null ? 'Reading your answer aloud…' : voice.notice}
        </div>}
        {error && (
          <div role="alert" className="rounded-lg bg-red-500/15 px-3 py-1.5 text-[11px] text-red-200">
            {error}
          </div>
        )}

        {/* Answer Feed */}
        <div aria-live="polite" className="flex-1 min-h-[100px] space-y-2 overflow-y-auto pr-1 scroll-thin">
          {history.length === 0 ? (
            <p className="text-[11px] text-slate-500 pt-2">
              Ask about a batter, a wicket or a turning point. Open a cited delivery to see the ball behind the answer.
            </p>
          ) : (
            history.map((item) => {
              const fromEarlierCycle = currentCycle !== undefined && item.cycle !== undefined && item.cycle !== currentCycle;
              return (
              <div key={item.id} className="border-t border-white/[0.06] pt-2 first:border-t-0 first:pt-0 text-xs space-y-1.5 animate-pop-in">
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-purple-300">
                  <span>Q: {item.question}</span>
                  {fromEarlierCycle && (
                    <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-300">
                      Previous cycle
                    </span>
                  )}
                </div>
                <p className="leading-relaxed text-slate-100">{item.response.answer}</p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button type="button" className="answer-read" disabled={busy || voice.listening}
                    aria-pressed={voice.speakingId === item.id}
                    onClick={() => voice.speakingId === item.id ? voice.stop() : voice.read(item.id, item.response.answer)}>
                    <Volume2 size={13} />{voice.speakingId === item.id ? 'Stop reading' : 'Read aloud'}
                  </button>
                  {item.response.refused ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                      <ShieldAlert className="h-3 w-3" />
                      {item.response.toolsUsed.length > 0
                        ? 'Waiting for Match Data'
                        : 'Refused · Out of Scope'}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" />
                      {fromEarlierCycle ? 'Earlier cycle DB' : 'Verified from DB'}
                    </span>
                  )}
                  {!item.response.verifierPassed && (
                    <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-[10px] font-bold text-red-200">
                      Caught {item.response.verifierReason ?? 'mismatch'}
                    </span>
                  )}
                  {item.response.citations.map((seq) => {
                    const missing = availableSeqs !== undefined && !availableSeqs.has(seq);
                    return (
                      <button
                        key={seq}
                        aria-label={missing ? `Delivery ${seq} from an earlier match cycle` : `Jump to delivery ${seq}`}
                        title={missing ? `Delivery #${seq} is from an earlier cycle and is no longer in the live feed.` : `Jump to delivery #${seq}`}
                        type="button"
                        onClick={() => onJumpToSeq(seq)}
                        className={`rounded px-1.5 py-0.5 font-mono-num text-[10px] font-semibold transition ${
                          missing
                            ? 'bg-white/10 text-slate-400 hover:bg-white/15'
                            : 'bg-sky-500/15 text-sky-300 hover:bg-sky-500/30'
                        }`}
                      >
                        #{seq}{missing ? ' (prev)' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
