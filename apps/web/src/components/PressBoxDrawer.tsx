'use client';

import { Code2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, type TelemetryPayload } from '@/lib/api';

interface PressBoxDrawerProps {
  open: boolean;
  onClose: () => void;
  matchId: string;
  wsState: 'LIVE' | 'REPLAYING' | 'TUNNEL';
  pingMs: number | null;
  lastSeq: number;
  bufferPeak: number;
  duplicatesDropped: number;
  recentFrames: string[];
}

export function PressBoxDrawer({
  open,
  onClose,
  matchId,
  wsState,
  pingMs,
  lastSeq,
  bufferPeak,
  duplicatesDropped,
  recentFrames,
}: PressBoxDrawerProps) {
  const [serverTelemetry, setServerTelemetry] = useState<TelemetryPayload | null>(null);

  useEffect(() => {
    if (!open) return;
    const load = () => api.getTelemetry(matchId).then(setServerTelemetry).catch(() => {});
    void load();
    const t = setInterval(() => void load(), 2500);
    return () => clearInterval(t);
  }, [open, matchId]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Press Box X-Ray Drawer">
      <div className="flex h-full w-full max-w-md flex-col bg-[#08121d] border-l border-white/15 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <Code2 className="h-4 w-4 text-sky-400" />
            <div>
              <h2 className="font-display text-base font-bold">Press Box X-Ray</h2>
              <p className="text-[10px] font-mono-num text-slate-400">Live telemetry · Esc to close</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 text-slate-300 hover:bg-white/10" aria-label="Close drawer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs scroll-stadium">
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { label: 'Socket State', value: wsState },
              { label: 'Ping Latency', value: pingMs !== null ? `${pingMs} ms` : '—' },
              { label: 'Current seq', value: `#${lastSeq}` },
              { label: 'Buffer Peak', value: `${bufferPeak} frames` },
              { label: 'Dups Dropped', value: `${duplicatesDropped}` },
              { label: 'Adapter', value: serverTelemetry?.adapter ?? '—' },
            ].map((item) => (
              <div key={item.label} className="stadium-card rounded-xl p-2.5">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">{item.label}</div>
                <div className="font-mono-num text-sm font-bold text-sky-300 mt-0.5 tabular-nums">{item.value}</div>
              </div>
            ))}
          </div>

          {serverTelemetry && (
            <div className="stadium-card rounded-xl p-3 space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                AI & Quota-Shield Telemetry ({serverTelemetry.instanceId})
              </div>
              <div className="grid grid-cols-2 gap-1.5 font-mono-num text-[11px] tabular-nums text-slate-200">
                <div className="flex justify-between"><span>Gemini LLM</span><strong>{serverTelemetry.ai.geminiCalls}</strong></div>
                <div className="flex justify-between"><span>Groq Fallback</span><strong>{serverTelemetry.ai.groqCalls}</strong></div>
                <div className="flex justify-between"><span>Quota Shield</span><strong>{serverTelemetry.ai.quotaShieldHits}</strong></div>
                <div className="flex justify-between"><span>Template Lines</span><strong>{serverTelemetry.ai.fallbackCalls}</strong></div>
                <div className="flex justify-between"><span>Verifier Rejects</span><strong className="text-red-400">{serverTelemetry.ai.verificationRejects}</strong></div>
                <div className="flex justify-between"><span>422 Mod Blocks</span><strong className="text-red-400">{serverTelemetry.ai.moderationBlocks}</strong></div>
              </div>
            </div>
          )}

          <div className="stadium-card rounded-xl p-3 space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Last 5 Raw WebSocket JSON Frames
            </div>
            <div className="space-y-1.5">
              {recentFrames.length === 0 ? (
                <p className="text-slate-500">Waiting for frames…</p>
              ) : (
                recentFrames.map((f, i) => (
                  <pre key={i} className="overflow-x-auto rounded-lg bg-slate-950/90 p-2 font-mono-num text-[9.5px] leading-snug text-emerald-300 border border-white/10">
                    {f}
                  </pre>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
