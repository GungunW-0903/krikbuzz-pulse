'use client';

import { X } from 'lucide-react';
import { useState } from 'react';
import { api, ApiError, setToken } from '@/lib/api';
import type { PublicUser } from '@krikbuzz/shared';

interface AuthDialogProps {
  open: boolean;
  onClose: () => void;
  onAuthed: (u: PublicUser) => void;
}

export function AuthDialog({ open, onClose, onAuthed }: AuthDialogProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const res =
        mode === 'login' ? await api.login(email, password) : await api.signup(email, password, name);
      setToken(res.token);
      onAuthed(res.user);
      onClose();
    } catch (error) {
      setErr(error instanceof ApiError ? error.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
      <div className="hero-rim relative w-full max-w-sm rounded-2xl p-5">
        <button type="button" onClick={onClose} className="absolute right-3 top-3 rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white" aria-label="Close">
          <X className="h-4 w-4" />
        </button>

        <h2 className="font-display text-xl font-bold text-white">
          {mode === 'login' ? 'Sign in to Krikbuzz Live' : 'Create Fan Pass'}
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          New signups always receive the <code className="font-mono-num text-sky-300">fan</code> role server-side.
        </p>

        <div className="mt-3 grid grid-cols-2 rounded-lg bg-white/5 p-1 text-xs font-bold">
          <button type="button" onClick={() => setMode('login')} className={`rounded py-1.5 ${mode === 'login' ? 'bg-sky-500 text-slate-950' : 'text-slate-300'}`}>
            Log In
          </button>
          <button type="button" onClick={() => setMode('signup')} className={`rounded py-1.5 ${mode === 'signup' ? 'bg-sky-500 text-slate-950' : 'text-slate-300'}`}>
            Sign Up
          </button>
        </div>

        <form onSubmit={submit} className="mt-4 space-y-3 text-xs">
          {mode === 'signup' && (
            <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Display name" className="w-full rounded-lg border border-white/15 bg-slate-950/70 px-3 py-2 text-white focus:border-sky-400 focus:outline-none" />
          )}
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email address" className="w-full rounded-lg border border-white/15 bg-slate-950/70 px-3 py-2 text-white focus:border-sky-400 focus:outline-none" />
          <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (min 6 chars)" className="w-full rounded-lg border border-white/15 bg-slate-950/70 px-3 py-2 text-white focus:border-sky-400 focus:outline-none" />

          {err && <p className="rounded bg-red-500/20 px-2.5 py-1.5 text-red-200 font-medium">{err}</p>}

          <button type="submit" disabled={busy} className="w-full rounded-lg bg-sky-500 py-2.5 font-extrabold text-slate-950 hover:bg-sky-400 transition disabled:opacity-50">
            {busy ? 'Please wait…' : mode === 'login' ? 'Enter Stadium' : 'Create Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
