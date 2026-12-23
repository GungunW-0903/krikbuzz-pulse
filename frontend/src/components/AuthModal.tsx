import { X } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import { api, ApiError, setStoredToken } from '../lib/api';
import type { PublicUser } from '../types';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (user: PublicUser) => void;
}

export function AuthModal({ open, onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!open) return;
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, [open]);
  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.signup(email, password, name);
      setStoredToken(res.token);
      onAuthenticated(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} onCancel={onClose} aria-label="Sign in or sign up" className="auth-dialog">
      <div className="glass-panel relative w-full max-w-sm rounded-2xl p-5">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-3 top-3 rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
          aria-label="Close modal"
        >
          <X className="h-4 w-4" />
        </button>

        <h2 className="font-display text-2xl font-extrabold uppercase tracking-wide text-white">
          {mode === 'login' ? 'Join the Stadium' : 'Create Fan Account'}
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          {mode === 'login'
            ? 'Predict overs, climb the leaderboard, and chat live.'
            : 'New accounts are always created with the fan role.'}
        </p>

        <div className="mt-4 grid grid-cols-2 rounded-xl bg-white/5 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => { setMode('login'); setError(null); }}
            className={`rounded-lg py-1.5 transition ${mode === 'login' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300'}`}
          >
            Log In
          </button>
          <button
            type="button"
            onClick={() => { setMode('signup'); setError(null); }}
            className={`rounded-lg py-1.5 transition ${mode === 'signup' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300'}`}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {mode === 'signup' && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1" htmlFor="fan-name">Display Name</label>
              <input
                type="text" id="fan-name" autoComplete="name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Viratian"
                className="w-full rounded-xl border border-white/12 bg-slate-950/70 px-3 py-2 text-xs text-white focus:border-emerald-400/60 focus:outline-none"
              />
            </div>
          )}
          <div>
            <label className="block text-[11px] font-semibold text-slate-300 mb-1" htmlFor="fan-email">Email</label>
            <input
              type="email" id="fan-email" autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-white/12 bg-slate-950/70 px-3 py-2 text-xs text-white focus:border-emerald-400/60 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-300 mb-1" htmlFor="fan-password">Password</label>
            <input
              type="password" id="fan-password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••"
              className="w-full rounded-xl border border-white/12 bg-slate-950/70 px-3 py-2 text-xs text-white focus:border-emerald-400/60 focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/35 bg-red-500/15 px-3 py-2 text-xs text-red-200" role="alert">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
          >
            {busy ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>
      </div>
    </dialog>
  );
}
