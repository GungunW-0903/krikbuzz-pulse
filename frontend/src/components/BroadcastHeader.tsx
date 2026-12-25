import {
  Activity,
  Bell,
  BellOff,
  LogOut,
  Shield,
  User as UserIcon,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { PulseBrand } from './PulseBrand';
import { VoiceToggle } from './VoiceToggle';
import type { PublicUser } from '../types';
import type { WsConnectionState } from '../lib/wsClient';
import type { VoiceLang } from '../lib/voiceCommentary';

interface HeaderProps {
  wsState: WsConnectionState;
  instanceId: string;
  lastE2eMs: number | null;
  offlineBanner: boolean;
  user: PublicUser | null;
  pushEnabled: boolean;
  pushBusy: boolean;
  voiceLang: VoiceLang;
  onChangeVoiceLang: (lang: VoiceLang) => void;
  onTogglePush: () => void;
  onOpenEngineRoom: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export function BroadcastHeader({
  wsState,
  instanceId,
  lastE2eMs,
  offlineBanner,
  user,
  pushEnabled,
  pushBusy,
  voiceLang,
  onChangeVoiceLang,
  onTogglePush,
  onOpenEngineRoom,
  onOpenAuth,
  onLogout,
}: HeaderProps) {
  const isLive = wsState === 'live' && !offlineBanner;

  return (
    <header className="masthead sticky top-0 z-30 border-b border-white/10 bg-[#050911]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1680px] items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
        <PulseBrand />

        {/* Live Telemetry & Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* WS Connection Pill */}
          <div
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-wide ${
              isLive
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                : wsState === 'reconnecting' || wsState === 'connecting'
                  ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                  : 'border-red-500/35 bg-red-500/10 text-red-300'
            }`}
            aria-live="polite"
            title={`WebSocket connection · ${instanceId}`}
          >
            {isLive ? (
              <>
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-live-dot" />
                <span>LIVE</span>
                <Wifi className="h-3 w-3 hidden sm:inline" />
                <span className="hidden sm:inline font-mono-num text-[10px] text-emerald-200/90 border-l border-emerald-500/25 pl-1.5">
                  {instanceId}
                </span>
                {lastE2eMs !== null && (
                  <span
                    className="hidden md:inline font-mono-num text-emerald-200/80 border-l border-emerald-500/25 pl-1.5"
                    title="Emission-to-receipt time (browser clock minus server emittedAt)"
                  >
                    {Math.round(lastE2eMs)}ms
                  </span>
                )}
              </>
            ) : (
              <>
                <WifiOff className="h-3 w-3" />
                <span className="uppercase">{offlineBanner ? 'OFFLINE' : wsState}</span>
              </>
            )}
          </div>

          {/* Engine Room Drawer Trigger */}
          <button
            type="button"
            onClick={onOpenEngineRoom}
            className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-emerald-400/40 hover:bg-emerald-500/10 hover:text-emerald-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            title="Open Engine Room & 8s Chaos Replay Lab (Shortcut: E)"
          >
            <Activity className="h-3.5 w-3.5 text-emerald-400" />
            <span className="hidden sm:inline">Engine Room</span>
            <kbd className="hidden lg:inline rounded bg-white/10 px-1 py-0.2 font-mono-num text-[10px] text-slate-400">E</kbd>
          </button>

          {/* Voice Commentary Toggle (OFF | EN | HI) */}
          <VoiceToggle value={voiceLang} onChange={onChangeVoiceLang} />

          {/* Web Push Wicket Alerts Toggle */}
          <button
            type="button"
            disabled={pushBusy}
            onClick={onTogglePush}
            className={`flex items-center justify-center rounded-lg border p-1.5 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
              pushEnabled
                ? 'border-amber-400/40 bg-amber-500/15 text-amber-300'
                : 'border-white/12 bg-white/5 text-slate-300 hover:border-amber-400/35 hover:text-amber-200'
            }`}
            aria-label={pushEnabled ? 'Disable wicket push alerts' : 'Enable wicket push alerts'}
            title={pushEnabled ? 'Wicket alerts ON' : 'Enable Web Push wicket alerts'}
          >
            {pushEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
          </button>

          {/* Auth Controls */}
          {user ? (
            <div className="flex items-center gap-1.5">
              <div className="hidden sm:flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs">
                {user.role === 'admin' ? (
                  <Shield className="h-3.5 w-3.5 text-amber-400" />
                ) : (
                  <UserIcon className="h-3.5 w-3.5 text-emerald-400" />
                )}
                <span className="max-w-[110px] truncate font-medium text-slate-100">{user.name}</span>
                {user.role === 'admin' && (
                  <span className="rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-bold tracking-wider text-amber-300 uppercase">
                    Director
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="rounded-lg border border-white/12 bg-white/5 p-1.5 text-slate-300 transition hover:border-red-400/40 hover:bg-red-500/10 hover:text-red-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="sign-in rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
            >
              Join match
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
