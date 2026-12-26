# Changelog — Krikbuzz Pulse

Structured 5-day Round 2 engineering log (21 Dec – 27 Dec 2026).

## Day 1 — 2026-12-21 · Foundation, Schema & Auth (Complete + Hardened)
- Fresh monorepo layout (`backend/`, `frontend/`, `docs/`, `.github/workflows/ci.yml`).
- PostgreSQL + Prisma schema (`User`, `Match`, `Ball`, `CommentaryJob`, `Prediction`, `ChatMessage`, `InningsSummary`, `PushSubscription`) with DB-layer uniqueness constraints and FK cascades.
- Zod-validated environment configuration enforcing explicit `JWT_SECRET` in production and zero secrets committed.
- Auth & RBAC (`M1`): bcryptjs password hashing, JWT Bearer auth with strict role validation, `P2002` signup race handling, server-enforced `fan` default on signup and `admin`-only protection.

## Day 2 — Live Feed, Simulator & Zero-Gap WS Hub (Complete)
- Pure cricket rules engine (`M2`): legal-ball overs, strike rotation, CRR/RRR, Manhattan & Win Probability worm, Match Turning Point (`Δ Win Prob`).
- Always-live `demo` match simulator (`3s` configured interval) preserving monotonic `seq` across looping cycles.
- Native `ws` hub (`/ws?matchId=<id>&since=<seq>`) with Two-Phase Catch-Up Buffer (`M3`), batched replay, pre-serialized broadcast frames, and Redis Pub/Sub bridge (`G1`).

## Day 3 — Predictions, Leaderboard & Moderated Chat (Complete)
- Transactional over prediction locking (`409`), duplicate guard (`P2002`), auto-settlement (`10`/`3`/`0`), unplayed-over voiding, startup crash-recovery sweep, and live leaderboard push (`M4`).
- Sliding-window Redis `ZSET` rate limiter (`5 msgs / 10s` → `429`) + hybrid fast-filter & Gemini moderation (`HTTP 422`) (`M5`).

## Day 4 — Grounded AI Suite (Complete)
- Durable `CommentaryJob` transactional outbox worker with ball-only Gemini prompt, 30s circuit breaker, periodic pruning, and deterministic fallback (`M6a`).
- Read-only SQL/Prisma aggregation tools + out-of-scope refusal + **Entity-Bound Numeric Citation Verifier v2** (`M6b`).
- Automatic 3-highlight AI innings summary persisted transactionally on innings break (`G2`).

## Day 5 — Broadcast Control Room PWA, Bonuses, E2E & Deployment (Complete)
- Stadium Broadcast Control Room UI, accessibility (`aria-live`, keyboard shortcuts), Engine Room & 8s Chaos Replay Lab (`M7`), and isolated **Miss an over** scripted chase demo.
- Bonus features: Offline PWA scorecard (IndexedDB + Service Worker), Voice "Ask the Match" (`en-IN`) + EN/HI/Hinglish voice commentary, and Web Push wicket alerts (live on Render).
- Unit tests (Vitest), live REST + WS contract suites (`season`, `contract`, `chase`, `voided-prediction`), clock-offset-bounded 50-client WS load tester, and Playwright desktop/mobile E2E suite in GitHub CI.
- Baseline Prisma migration (`0001_baseline`) with legacy `db push` adoption script (`backend/scripts/deploy-schema.mjs`) and production deployment on Render + Neon + Upstash Redis + Cloudflare Workers.
