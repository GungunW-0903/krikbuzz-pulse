import { MessageSquare, Send, ShieldBan, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../lib/api';
import type { ChatMessageDTO, PublicUser } from '../types';

interface ChatPanelProps {
  matchId: string;
  messages: ChatMessageDTO[];
  user: PublicUser | null;
  onRequireAuth: () => void;
}

export function ChatPanel({ matchId, messages, user, onRequireAuth }: ChatPanelProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [remainingQuota, setRemainingQuota] = useState<number>(5);
  const [notice, setNotice] = useState<{ kind: '422' | '429' | 'err'; text: string } | null>(null);
  const messagesRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const panel = messagesRef.current;
    panel?.scrollTo({
      top: panel.scrollHeight,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }, [messages.length]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    if (!user) {
      onRequireAuth();
      return;
    }

    setSending(true);
    setNotice(null);
    try {
      const res = await api.sendChat(matchId, trimmed);
      setRemainingQuota(res.remainingQuota);
      setText('');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422) {
          setNotice({ kind: '422', text: `HTTP 422 · Blocked by AI Moderation: ${err.message}` });
        } else if (err.status === 429) {
          setNotice({ kind: '429', text: `HTTP 429 · Slow down! ${err.message}` });
        } else {
          setNotice({ kind: 'err', text: err.message });
        }
      } else {
        setNotice({ kind: 'err', text: 'Failed to send message.' });
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="studio-panel flex flex-col rounded-2xl overflow-hidden flex-1 min-h-[280px]">
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] px-4 py-2">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-emerald-400" />
          <h2 className="font-display text-lg font-bold tracking-wide text-white uppercase">
            Fan Chat
          </h2>
        </div>
        <div className="flex items-center gap-1" title="Sliding-window quota: 5 msgs / 10s">
          {Array.from({ length: 5 }).map((_, i) => (
            <span
              key={i}
              className={`h-1.5 w-1.5 rounded-full transition ${
                i < remainingQuota ? 'bg-emerald-400' : 'bg-white/15'
              }`}
            />
          ))}
          <span className="ml-1 font-mono-num text-[10px] text-slate-400">5/10s</span>
        </div>
      </div>

      {/* Messages */}
      <div ref={messagesRef} role="log" aria-label="Fan messages" className="flex-1 space-y-1.5 overflow-y-auto px-3.5 py-2.5 scroll-thin">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-500">
            <ShieldCheck className="h-6 w-6 mb-1.5 text-emerald-500/50" />
            AI-moderated live chat. Start the banter!
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="border-b border-white/[0.04] pb-1.5 last:border-b-0 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className={`font-semibold text-[11px] ${m.userRole === 'admin' ? 'text-amber-300' : 'text-emerald-300'}`}>
                  {m.userName}
                </span>
                <span className="font-mono-num text-[9.5px] text-slate-500">
                  {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <p className="text-slate-200 break-words leading-snug">{m.text}</p>
            </div>
          ))
        )}
      </div>

      <div className="p-3 pt-2 border-t border-white/[0.06] space-y-2">
        {notice && (
          <div
            className={`flex items-start gap-1.5 rounded-lg px-2.5 py-1.5 text-[10.5px] ${
              notice.kind === '422'
                ? 'bg-red-500/15 text-red-200'
                : notice.kind === '429'
                  ? 'bg-amber-500/15 text-amber-200'
                  : 'bg-white/10 text-slate-200'
            }`}
            role="alert"
          >
            <ShieldBan className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            <span>{notice.text}</span>
          </div>
        )}

        {/* Composer */}
        <form onSubmit={handleSend} className="flex gap-1.5">
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={280}
            placeholder={user ? 'Say something (press C)…' : 'Sign in to chat…'}
            id="chat-input" aria-label="Fan chat message"
            className="flex-1 rounded-xl border border-white/10 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-400/60 focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending}
            className="flex items-center justify-center rounded-xl bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
            aria-label="Send message"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
}
