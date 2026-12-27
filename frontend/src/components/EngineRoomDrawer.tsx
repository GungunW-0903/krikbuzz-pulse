import { Activity, AlertTriangle, CheckCircle2, Cpu, Database, FlaskConical, RefreshCw, Shield, X, Zap } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, NODE_SWITCHER_ENABLED } from '../lib/api';
import type { ChaosReplayReport, TelemetrySnapshot } from '../types';

interface EngineRoomDrawerProps {
  open: boolean;
  inline?: boolean;
  matchId: string;
  instanceId?: string;
  lastE2eMs?: number | null;
  wsLive?: boolean;
  onClose: () => void;
  chaosRunning: boolean;
  chaosCountdown: number;
  chaosReport: ChaosReplayReport | null;
  onRunChaosReplay: () => void;
  onViewRecap?: () => void;
}

export function EngineRoomDrawer({
  open,
  inline = false,
  matchId,
  instanceId,
  lastE2eMs,
  wsLive = true,
  onClose,
  chaosRunning,
  chaosCountdown,
  chaosReport,
  onRunChaosReplay,
  onViewRecap,
}: EngineRoomDrawerProps) {
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState(false);

  async function refresh() {
    setLoading(true);
    try {
      const snap = await api.getTelemetry(matchId);
      setTelemetry(snap);
      setFetchError(false);
    } catch {
      setFetchError(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    void refresh();
    const t = setInterval(() => void refresh(), 2500);
    return () => clearInterval(t);
  }, [open, matchId]);

  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!open) return;
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, [open, inline]);
  if (!open) return null;

  const content = (
      <div className={inline ? 'engine-page' : 'relative flex h-full w-full max-w-md flex-col border-l border-white/12 bg-[#070D18] shadow-2xl'}>
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="font-display text-xl font-extrabold tracking-wide text-white uppercase">
                {inline ? 'Live Telemetry' : 'Engine Room'}
              </h2>
              <p className="text-[10px] font-mono-num text-slate-400">
                Process telemetry · match #{telemetry?.lastSeq ?? 0}{fetchError ? ' · update failed' : ''}{!inline && ' · Press Esc to close'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void refresh()}
              className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:text-white"
              aria-label="Refresh telemetry"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            {!inline && <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:text-white"
              aria-label="Close Engine Room"
            >
              <X className="h-4 w-4" />
            </button>}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 scroll-thin">
          {/* Signature Chaos Replay Lab */}
          <div className="rounded-2xl border border-amber-400/35 bg-gradient-to-br from-amber-500/12 to-emerald-500/6 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FlaskConical className="h-4 w-4 text-amber-300" />
                <h3 className="font-display text-lg font-bold uppercase tracking-wide text-white">
                  8s Chaos Replay Lab
                </h3>
              </div>
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-amber-200">
                LIVE PROOF
              </span>
            </div>
            <p className="text-xs leading-relaxed text-slate-300">
              Intentionally drops this browser’s WebSocket for 8 seconds while the match keeps playing live, then reconnects using <code className="font-mono-num text-emerald-300">?since=&lt;lastSeq&gt;</code> to prove <strong>zero gaps</strong> and <strong>zero duplicates</strong>.
            </p>
            <button
              type="button"
              disabled={chaosRunning || !wsLive}
              onClick={onRunChaosReplay}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-60"
            >
              <Zap className="h-4 w-4" />
              {chaosRunning
                ? `Simulated Outage — Reconnecting in ${chaosCountdown}s...`
                : !wsLive
                  ? 'Waiting for live connection...'
                  : 'Run 8s Chaos Replay Test'}
            </button>

            {chaosReport && (() => {
              const hasIssue = chaosReport.gaps > 0 || chaosReport.duplicates > 0 || !chaosReport.monotonic;
              return (
              <div className={`rounded-xl border bg-slate-950/75 p-3 text-xs space-y-2 ${hasIssue ? 'border-red-500/45' : 'border-emerald-500/35'}`}>
                <div className={`flex items-center justify-between font-bold ${hasIssue ? 'text-red-300' : 'text-emerald-300'}`}>
                  <span className="flex items-center gap-1.5">
                    {hasIssue ? <AlertTriangle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                    {hasIssue
                      ? 'Replay needs review' : chaosReport.replayedSeqs.length ? 'Ordered replay verified' : 'No missed deliveries'}
                  </span>
                  <span className="font-mono-num">{chaosReport.catchupMs.toFixed(0)} ms</span>
                </div>
                <div className="grid grid-cols-3 gap-2 font-mono-num text-center">
                  <div className="rounded-lg bg-white/5 p-1.5">
                    <div className="text-[10px] text-slate-400">GAPS</div>
                    <div className={`text-sm font-bold ${chaosReport.gaps === 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {chaosReport.gaps}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white/5 p-1.5">
                    <div className="text-[10px] text-slate-400">DUPS</div>
                    <div className={`text-sm font-bold ${chaosReport.duplicates === 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {chaosReport.duplicates}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white/5 p-1.5">
                    <div className="text-[10px] text-slate-400">REPLAYED</div>
                    <div className="text-sm font-bold text-sky-300">{chaosReport.replayedSeqs.length}</div>
                  </div>
                </div>
                <div className="text-[10px] font-mono-num text-slate-400 break-all">
                  Range: #{chaosReport.disconnectedAtSeq} → #{chaosReport.reconnectedAtSeq} · Order:{' '}
                  <strong className={chaosReport.monotonic ? 'text-emerald-400' : 'text-red-400'}>
                    {chaosReport.monotonic ? 'strictly monotonic ✓' : 'out-of-order'}
                  </strong>
                  {chaosReport.replayedSeqs.length > 0 && (
                    <div>Seqs: [{chaosReport.replayedSeqs.join(', ')}]</div>
                  )}
                </div>
                {onViewRecap && <button type="button" className="replay-jump rounded-lg py-2" onClick={onViewRecap}>View match recap</button>}
              </div>
              );
            })()}
          </div>

          {/* Live Server Telemetry */}
          {telemetry ? (
            <>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="glass-panel-subtle rounded-xl p-3">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-slate-400">
                    <Database className="h-3.5 w-3.5 text-emerald-400" />
                    DB Transaction Time
                  </div>
                  <div className="mt-1 font-mono-num text-lg font-extrabold text-white">
                    {telemetry.commitMs.p50}ms <span className="text-[10px] text-slate-400">p50</span>
                  </div>
                  <div className="font-mono-num text-[10px] text-emerald-300">
                    p95: {telemetry.commitMs.p95}ms · last: {telemetry.commitMs.last}ms
                  </div>
                  <div className="mt-0.5 text-[9.5px] text-slate-500">
                    Full tx ({telemetry.commitMs.count} samples): match + ball + outbox + settlement + commit
                  </div>
                </div>

                <div className="glass-panel-subtle rounded-xl p-3">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-slate-400">
                    <Cpu className="h-3.5 w-3.5 text-sky-400" />
                    Node & Pub/Sub
                  </div>
                  <div className="mt-1 font-mono-num text-lg font-extrabold text-white">
                    {telemetry.instanceId ?? instanceId ?? 'api-1'}
                  </div>
                  <div className="font-mono-num text-[10px] uppercase text-sky-300">
                    {telemetry.redisMode ?? 'memory'} · {telemetry.activeWsClients} local WS · {telemetry.environment ?? 'unknown'}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[9.5px] text-slate-400">
                    <span className="font-mono-num">seq #{telemetry.lastSeq ?? 0}</span>
                    {NODE_SWITCHER_ENABLED && (
                      <a
                        href={`?node=${(telemetry.instanceId ?? instanceId) === 'api-2' ? 'api-1' : 'api-2'}#/engine`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-emerald-300 underline underline-offset-2 hover:text-emerald-200"
                      >
                        Open {(telemetry.instanceId ?? instanceId) === 'api-2' ? 'leader (api-1)' : 'follower (api-2)'} ↗
                      </a>
                    )}
                  </div>
                </div>

                <div className="glass-panel-subtle rounded-xl p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Server Send Loop</div>
                  <div className="mt-1 font-mono-num text-lg font-extrabold text-white">
                    {telemetry.fanoutMs.p95}ms <span className="text-[10px] text-slate-400">p95</span>
                  </div>
                  <div className="font-mono-num text-[10px] text-slate-400">
                    p50: {telemetry.fanoutMs.p50}ms · {telemetry.activeWsClients} local WS
                  </div>
                  <div className="mt-0.5 text-[9.5px] text-slate-500">
                    {telemetry.ballsPublished} committed here · pre-serialized fan-out
                  </div>
                </div>

                <div className="glass-panel-subtle rounded-xl p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Emission → Receipt</div>
                  <div className="mt-1 font-mono-num text-lg font-extrabold text-white">
                    {lastE2eMs !== null && lastE2eMs !== undefined ? `${Math.round(lastE2eMs)}ms` : '—'}
                  </div>
                  <div className="font-mono-num text-[10px] text-slate-400">
                    Replays: {telemetry.replaysServed} ({telemetry.totalReplayedBalls} balls · p50 {telemetry.catchupMs.p50}ms)
                  </div>
                  <div className="mt-0.5 text-[9.5px] text-slate-500">
                    Client receipt minus server emittedAt (needs synced clock)
                  </div>
                </div>
              </div>

              {/* AI Guardrails Telemetry */}
              <div className="glass-panel-subtle rounded-xl p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-purple-300 text-[10px]">
                    <Shield className="h-3.5 w-3.5" />
                    AI Guardrail & Outbox Metrics
                  </span>
                  <span
                    title={telemetry.ai.lastError ?? undefined}
                    className={`rounded-full px-2 py-0.5 font-mono-num text-[10px] font-bold uppercase ${
                      telemetry.ai.circuitState === 'closed'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-red-500/20 text-red-300'
                    }`}
                  >
                    Circuit: {telemetry.ai.circuitState}{telemetry.ai.circuitState === 'open' && telemetry.ai.lastError ? ` (${telemetry.ai.lastError})` : ''}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5 font-mono-num text-[11px]">
                  <div className="flex justify-between rounded bg-white/5 px-2 py-1">
                    <span className="text-slate-400">Pending Outbox</span>
                    <span className="text-white font-bold">{telemetry.pendingOutbox ?? 0}</span>
                  </div>
                  <div className="flex justify-between rounded bg-white/5 px-2 py-1">
                    <span className="text-slate-400">Mod 422 Blocks</span>
                    <span className="text-red-300 font-bold">{telemetry.ai.moderationBlocks}</span>
                  </div>
                  <div className="flex justify-between rounded bg-white/5 px-2 py-1">
                    <span className="text-slate-400">Ask Grounded</span>
                    <span className="text-emerald-300 font-bold">{telemetry.ai.askGrounded}</span>
                  </div>
                  <div className="flex justify-between rounded bg-white/5 px-2 py-1">
                    <span className="text-slate-400">Ask Refused</span>
                    <span className="text-amber-300 font-bold">{telemetry.ai.askRefused}</span>
                  </div>
                  <div className="flex justify-between rounded bg-white/5 px-2 py-1">
                    <span className="text-slate-400">Verifier Catches</span>
                    <span className="text-purple-300 font-bold">{telemetry.ai.askVerifierCatches}</span>
                  </div>
                  <div className="flex justify-between rounded bg-white/5 px-2 py-1">
                    <span className="text-slate-400">Entity Swaps</span>
                    <span className="text-pink-300 font-bold">{telemetry.ai.entitySwapCatches}</span>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="text-center text-xs text-slate-400 py-8">
              {fetchError ? 'Live telemetry is temporarily unavailable. Retrying...' : 'Loading live metrics...'}
            </div>
          )}
        </div>
      </div>
  );
  if (inline) return content;
  return <dialog ref={dialog} onCancel={onClose} className="engine-drawer" aria-label="Engine Room">{content}</dialog>;
}
