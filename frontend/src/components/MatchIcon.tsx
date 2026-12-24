import type { ReactNode } from 'react';

const shapes = {
  feed: <><path d="M4 6h13M4 12h8m-8 6h6"/><circle cx="17" cy="16" r="4"/><path d="m15 13 4 5"/></>,
  charts: <><path d="M3 4v16h18M6 14l4-5 4 3 6-7"/><circle cx="20" cy="5" r="1" fill="currentColor"/></>,
  predict: <><rect x="6" y="3" width="12" height="18" rx="3"/><path d="M9 7h6m-6 10h6m-4-4 2-2"/><circle cx="13" cy="11" r="1.4"/></>,
  chat: <><path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-6 4v-4H4a1 1 0 0 1-1-1V6a2 2 0 0 1 2-2Z"/><path d="M7 11h2l2-3 2 5 2-3h2"/></>,
  ask: <><path d="m13 3 2.2 5.8L21 11l-5.8 2.2L13 19l-2.2-5.8L5 11l5.8-2.2Z"/><path d="M4 16v5m-2.5-2.5h5"/></>,
  bat: <><path d="m17 7 4-4M15 7l2 2a2 2 0 0 1 0 3l-8 8a2 2 0 0 1-3 0l-2-2a2 2 0 0 1 0-3l8-8a2 2 0 0 1 3 0Z"/></>,
  ball: <><circle cx="12" cy="12" r="8.5"/><path d="M5 7q8 2 12 12M7 5q9 3 12 12"/></>,
} satisfies Record<string, ReactNode>;

export function MatchIcon({ name, size = 18, className }: {
  name: keyof typeof shapes;
  size?: number;
  className?: string;
}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
    {shapes[name]}
  </svg>;
}
