import { Volume2, VolumeX } from 'lucide-react';
import type { VoiceLang } from '../lib/voiceCommentary';

interface VoiceToggleProps {
  value: VoiceLang;
  onChange: (lang: VoiceLang) => void;
}

const OPTIONS: Array<{ id: VoiceLang; label: string; title: string }> = [
  { id: 'off', label: 'OFF', title: 'Mute live commentary' },
  { id: 'en', label: 'EN', title: 'Live English voice commentary' },
  { id: 'hi', label: 'HI', title: 'Live Hindi voice commentary (हिन्दी)' },
];

const NEXT_LANG: Record<VoiceLang, VoiceLang> = {
  off: 'en',
  en: 'hi',
  hi: 'off',
};

export function VoiceToggle({ value, onChange }: VoiceToggleProps) {
  const next = NEXT_LANG[value];
  const label = value === 'off' ? 'Mute' : value.toUpperCase();
  return (
    <>
      {/* Compact single-button cycler on phones so the header stays on one clean row */}
      <button
        type="button"
        onClick={() => onChange(next)}
        aria-label={`Voice commentary: ${label}. Tap to switch to ${next.toUpperCase()}`}
        title={`Voice commentary: ${value.toUpperCase()} (tap for ${next.toUpperCase()})`}
        className={`flex sm:hidden items-center gap-1 rounded-lg border px-2 py-1.5 text-[10px] font-extrabold transition ${
          value === 'off'
            ? 'border-white/12 bg-white/5 text-slate-300'
            : 'border-emerald-400/45 bg-emerald-500/15 text-emerald-300'
        }`}
      >
        {value === 'off' ? (
          <VolumeX className="h-3.5 w-3.5" />
        ) : (
          <>
            <Volume2 className="h-3.5 w-3.5" />
            <span>{value.toUpperCase()}</span>
          </>
        )}
      </button>

      {/* Full segmented toggle on tablet & desktop */}
      <div
        role="group"
        aria-label="Voice commentary language"
        className="voice-toggle hidden sm:flex items-center gap-0.5 rounded-lg border border-white/12 bg-white/5 p-0.5 text-[10px] font-bold"
      >
        <span className="px-1 text-slate-400" aria-hidden="true">
          {value === 'off' ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5 text-emerald-400" />}
        </span>
        {OPTIONS.map((opt) => {
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              title={opt.title}
              onClick={() => onChange(opt.id)}
              className={`rounded-md px-2 py-1 transition ${
                active
                  ? opt.id === 'off'
                    ? 'bg-slate-600 text-white'
                    : 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </>
  );
}
