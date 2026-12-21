# Changelog — Krikbuzz Pulse

Structured 5-day Round 2 engineering log (21 Dec – 27 Dec 2026).

## Day 1 — 2026-12-21 · Foundation, Schema & Auth
- Fresh monorepo layout (`backend/`, `frontend/`, `docs/`, `.github/workflows/ci.yml`).
- PostgreSQL + Prisma schema (`User`, `Match`, `Ball`, `Prediction`, `ChatMessage`, `InningsSummary`, `PushSubscription`) with DB-layer uniqueness constraints for monotonic `seq` and one prediction per fan per over.
- Zod-validated environment configuration and `.env.example` templates (zero secrets committed).
- Auth & RBAC (`M1`): bcryptjs password hashing, JWT Bearer auth, server-enforced `fan` default on signup and `admin`-only protection.

## Day 2 — Live Feed, Simulator & Zero-Gap WS Hub (Planned)
- Pure cricket rules engine (`M2`): legal-ball overs, strike rotation, CRR/RRR, Manhattan & Win Probability worm.
- Always-live `demo` match simulator (`<= 2.5s`) preserving monotonic `seq` across looping cycles.
- Native `ws` hub (`/ws?matchId=<id>&since=<seq>`) with Two-Phase Catch-Up Buffer (`M3`) and Redis Pub/Sub bridge (`G1`).

## Day 3 — Predictions, Leaderboard & Moderated Chat (Planned)
- Transactional over prediction locking (`409`), duplicate guard (`P2002`), auto-settlement (`10`/`3`/`0`), live leaderboard push (`M4`).
- Sliding-window rate limiter (`5 msgs / 10s` → `429`) + hybrid regex & Gemini moderation (`HTTP 422`) (`M5`).

## Day 4 — Grounded AI Suite (Planned)
- Async non-blocking ball-only commentary worker with Gemini circuit breaker and fallback (`M6a`).
- Read-only SQL/Prisma aggregation tools + out-of-scope refusal + post-generation Numeric Citation Verifier (`M6b`).
- Automatic 3-highlight AI innings summary on innings break (`G2`).

## Day 5 — Broadcast PWA UI, Bonuses, Tests & Live Deploy (Planned)
- Mobile-first Broadcast Control Room UI, accessibility (`aria-live`, keyboard shortcuts), Engine Room observability drawer (`M7`).
- All 3 bonus features: Offline PWA scorecard (IndexedDB), Web Push wicket alerts (VAPID), Voice "Ask the Match".
- Contract test suite, 50-client WS load test, Neon + Upstash + Render + Vercel deployment verified in incognito.
