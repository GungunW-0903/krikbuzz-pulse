import { PulseBrand } from './PulseBrand';
import { ArrowUpRight, Eye, EyeOff, X } from 'lucide-react';
import { motion } from 'framer-motion';
import { useState, useEffect, useRef } from 'react';
import { api, ApiError, setStoredToken } from '../lib/api';
import type { PublicUser } from '../types';

interface AuthModalProps {
  open: boolean;
  fixture?: string;
  onClose: () => void;
  onAuthenticated: (user: PublicUser) => void;
}

export function AuthModal({ open, ...props }: AuthModalProps) {
  return open ? <FanAccount {...props} /> : null;
}

function FanAccount({ fixture, onClose, onAuthenticated }: Omit<AuthModalProps, 'open'>) {
  const [mode, setMode] = useState<'login' | 'signup'>('signup');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);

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
    <dialog ref={dialog} onCancel={onClose} aria-labelledby="account-title" className="auth-dialog">
      <div className="fan-account">
        <div className="fan-pass" aria-hidden="true">
          <div className="pass-brand"><PulseBrand /></div>
          <motion.img src="/delivery.svg" alt="" className="pass-ball"
            initial={{ opacity: 0, rotate: -22, y: 16 }} animate={{ opacity: 1, rotate: 0, y: 0 }}
            transition={{ duration: .42, ease: 'easeOut' }} />
          <div className="pass-stub">
            <span>Matchday fan pass</span>
            <strong>{mode === 'signup' && name.trim() ? name.trim() : fixture || 'Match centre'}</strong>
          </div>
        </div>
        <div className="account-form">
        <button
          type="button"
          onClick={onClose}
          className="account-close"
          aria-label="Close modal"
        >
          <X className="h-4 w-4" />
        </button>

        <h2 id="account-title" className="account-title">
          {mode === 'login' ? 'Welcome back.' : 'Join the match.'}
        </h2>
        <p className="text-sm text-slate-400">
          {mode === 'login'
            ? 'Sign in to see your picks and points.'
            : 'Call the next over and join the live fan chat.'}
        </p>

        <div className="account-modes" role="group" aria-label="Account access">
          {(['signup', 'login'] as const).map(option => (
          <button
            key={option}
            type="button"
            disabled={busy}
            aria-pressed={mode === option}
            onClick={() => { setMode(option); setError(null); setPassword(''); setShowPassword(false); }}
          >
            {mode === option && <motion.span className="account-mode-indicator" layoutId="account-mode"
              transition={{ type: 'spring', stiffness: 450, damping: 36 }} />}
            <span className="relative">{option === 'signup' ? 'Sign up' : 'Sign in'}</span>
          </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {mode === 'signup' && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1" htmlFor="fan-name">Display Name</label>
              <input
                type="text" id="fan-name" autoComplete="name"
                required maxLength={80} pattern=".*\S.*"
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
              required maxLength={180}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-white/12 bg-slate-950/70 px-3 py-2 text-xs text-white focus:border-emerald-400/60 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-300 mb-1" htmlFor="fan-password">Password</label>
            <div className="password-input"><input
              type={showPassword ? 'text' : 'password'} id="fan-password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
              minLength={mode === 'signup' ? 6 : 1} maxLength={mode === 'signup' ? 128 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'signup' ? 'At least 6 characters' : 'Your password'}
              className="w-full rounded-xl border border-white/12 bg-slate-950/70 px-3 py-2 text-xs text-white focus:border-emerald-400/60 focus:outline-none"
            />
              <button type="button" onClick={() => setShowPassword(value => !value)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}>
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/35 bg-red-500/15 px-3 py-2 text-xs text-red-200" role="alert">
              {error}
            </div>
          )}

          <motion.button whileTap={{ scale: .985 }}
            type="submit"
            disabled={busy}
            className="account-submit"
          >
            {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create fan account'}
            <ArrowUpRight size={18} aria-hidden="true" />
          </motion.button>
        </form>
        </div>
      </div>
    </dialog>
  );
}
