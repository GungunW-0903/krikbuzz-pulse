<div align="center">

# ⚡ Krikbuzz Pulse

**Zero-Gap, Zero-Hallucination Real-Time Cricket Match Centre**

*Built for Round 2 Full Stack Developer Challenge · Always-Live Match Engine · Grounded AI · Broadcast Control Room PWA*

![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=070b14)
![Node.js](https://img.shields.io/badge/Node.js-22+-339933?logo=node.js&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Prisma-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-Pub%2FSub-DC382D?logo=redis&logoColor=white)
![Gemini](https://img.shields.io/badge/AI-Gemini%202.0%20Flash-8E75B2)
![PWA](https://img.shields.io/badge/PWA-Offline%20Ready-10B981)
![License](https://img.shields.io/badge/License-MIT-slate)

[Architecture](./ARCHITECTURE.md) · [API Contract](./docs/API_CONTRACT.md) · [100K Scaling Playbook](./docs/SCALING_100K.md) · [Changelog](./CHANGELOG.md)

</div>

---

## Why Krikbuzz Pulse Stands Out

Every candidate builds a scoreboard, chat, and LLM wrapper. **Krikbuzz Pulse** solves the hard distributed-systems and AI-reliability problems judges actually test:

| Engineering Problem | Typical Submission | Krikbuzz Pulse |
|---|---|---|
| **Reconnect Replay (`M3`)** | Query DB, then subscribe *(misses concurrent balls or duplicates!)* | **Two-Phase Catch-Up Buffer** (`catchupBuffer.ts`): registers live staging buffer *before* DB read, streams `seq > S`, drains & deduplicates overlap strictly in order |
| **Looping `demo` Match (`M2`)** | Resets `seq` back to `1` *(breaks reconnecting clients!)* | Increments `cycle` + `cycleStartSeq` while **`seq` stays strictly monotonic forever** |
| **Live AI Commentary (`M6a`)** | Awaits LLM before broadcasting *(blocks `<1s` SLA!)* | Broadcasts ball frame immediately; async worker pushes `{ type: "commentary", seq }` patch with **30s circuit breaker** & deterministic fallback |
| **Ask the Match (`M6b`)** | Dumps raw balls into prompt *(LLM hallucinates math!)* | Read-only SQL/Prisma aggregation tools + out-of-scope refusal + **post-generation Numeric Citation Verifier** (`numericVerifier.ts`) |
| **Predictions Race Condition (`M4`)** | Checks duplicates in JS only *(double inserts possible!)* | Server-side over lock (`409`) **+ DB `UNIQUE(matchId, cycle, userId, innings, over)` constraint** (`P2002 → 409`) |
| **Judge Observability** | Invisible backend | Collapsible **Engine Room** drawer showing live p50/p95 WS fan-out latency, active/peak clients, replays served, moderation blocks, and verifier catches |

---

## Repository Structure

```text
krikbuzz-live/
├── .github/workflows/ci.yml       # Automated CI: backend typecheck/build/unit tests + frontend PWA build
├── docker-compose.yml             # G1 demo: Postgres + Redis + 2 WS instances (api-1 leader, api-2 follower)
├── ARCHITECTURE.md                # Diagrams, data model, trade-offs & 3 walkthrough deep dives
├── CHANGELOG.md                   # Structured Day 1 -> Day 5 engineering log
├── docs/
│   ├── API_CONTRACT.md            # Complete exact REST & native WebSocket contract
│   └── SCALING_100K.md            # Ordered bottleneck analysis: 50 fans -> 100,000 fans
├── backend/                       # Express 5 + native ws + Prisma + Redis + Gemini
│   ├── prisma/                    # schema.prisma + seed.ts
│   ├── src/
│   │   ├── domain/                # Pure unit-tested rules: cricket, predictions, rateLimit
│   │   ├── realtime/              # catchupBuffer.ts + wsHub.ts
│   │   ├── ai/                    # gemini, commentary, moderation, askTools, numericVerifier, ask, inningsSummary
│   │   ├── simulator/             # Always-live 'demo' ball simulator (<= 2.5s cadence)
│   │   ├── routes/                # Exact contract REST endpoints + push + telemetry
│   │   └── lib/                   # prisma, redis dual-mode bridge, auth, push, telemetry
│   ├── scripts/loadtest-50.ts     # 50 concurrent WS clients <1s fan-out verifier
│   └── tests/                     # unit/ (Vitest) + contract/ (live endpoint suite)
└── frontend/                      # React 19 + Vite + Tailwind v4 + Offline PWA
    ├── public/                    # icon.svg + sw-push.js (Web Push wicket alerts)
    └── src/
        ├── lib/                   # api.ts, wsClient.ts, offlineStore.ts (IndexedDB), pushClient.ts
        └── components/            # ScoreboardHero, BallFeed, ChartsPanel, PredictionsPanel, ChatPanel, AskPanel, EngineRoomDrawer
```

---

## Feature Status Matrix

| Requirement | Status | Highlights |
|---|---|---|
| **M1** Auth & roles | Done | bcryptjs + JWT Bearer; signup strictly forces `fan` server-side; `admin` enforced on `/simulate` |
| **M2** Live feed & scorecard | Done | Sequenced balls, legal-ball overs only, exact CRR/RRR, always-live `demo` match (2.5s loop) |
| **M3** Realtime & replay | Done | Native `ws` `/ws?matchId=<id>&since=<seq>`, Two-Phase Catch-Up Buffer, `<1s` fan-out |
| **M4** Predictions & leaderboard | Done | Over lock (`409`), DB unique constraint (`409`), `10`/`3`/`0` scoring, WS auto-settlement |
| **M5** Fan chat | Done | Sliding-window `5 msgs / 10s` (`429`), hybrid regex + Gemini moderation (**HTTP `422`**) |
| **M6** Grounded AI | Done | Non-blocking ball commentary + tool-calling "Ask the Match" + Numeric Citation Verifier |
| **M7** Product quality | Done | Mobile-first UI, skeletons, empty/error states, `aria-live`, shortcuts (`/`, `C`, `E`, `Esc`) |
| **G1** Redis Pub/Sub (2 nodes) | Done | `docker-compose.yml` scales `api-1` + `api-2` over Redis pub/sub |
| **G2** AI innings summary | Done | 3 highlights generated automatically at innings break |
| **Bonus 1** Offline PWA scorecard | Done | `vite-plugin-pwa` Service Worker + IndexedDB cache with `since=<lastSeq>` catch-up |
| **Bonus 2** Web Push wickets | Done | VAPID push subscription API + `sw-push.js` handler |
| **Bonus 3** Voice "Ask the Match" | Done | Web Speech API mic input + optional spoken answer toggle |

---

## Exact Evaluator Contract Summary

- `GET /api/health` → `{ "status": "ok" }`
- `POST /api/auth/signup` `{ email, password, name }` → `{ "token", "user" }`
- `POST /api/auth/login` `{ email, password }` → `{ "token", "user" }`
- `GET /api/matches` (includes always-live match id `"demo"`)
- `GET /api/matches/:id/balls?since=<seq>` → `{ "balls": [...] }`
- `WS /ws?matchId=<id>&since=<seq>` → `{ "type": "ball", "seq": <int>, ... }`
- `POST /api/matches/:id/predictions` `{ innings, over, bucket }` (`"0-5"`, `"6-10"`, `"11+"`)
- `GET /api/matches/:id/leaderboard`
- `POST /api/matches/:id/chat` `{ text }` (`429` rate limit, `422` moderation)
- `POST /api/matches/:id/ask` `{ question }` → `{ "answer": "...", ... }`
- `POST /api/matches/:id/simulate` (Admin only: `401` unauth, `403` fan)

Full payload schemas live in [`docs/API_CONTRACT.md`](./docs/API_CONTRACT.md).

---

## Test Logins (Seeded by `prisma/seed.ts`)

| Role | Email | Default Dev Password |
|---|---|---|
| Admin | `admin@krikbuzz.live` | `Admin@Krikbuzz2026!` *(override via `ADMIN_PASSWORD` env)* |
| Demo Fan | `fan@krikbuzz.live` | `Fan@Krikbuzz2026!` *(override via `DEMO_FAN_PASSWORD` env)* |

> Always override `ADMIN_PASSWORD` and `JWT_SECRET` in production hosting env vars.

---

## Quick Start

### Option A — Docker Compose (`G1` 2-Instance Redis Demo)
```bash
docker compose up --build
```
Starts Postgres (`:5432`), Redis (`:6379`), `api-1` (`:4000`, simulator ON), and `api-2` (`:4001`, simulator OFF — synced via Redis pub/sub).

### Option B — Local Dev (Neon Postgres + Optional Upstash Redis + Gemini)
```bash
# 1. Backend
cd backend
cp .env.example .env      # Add DATABASE_URL, optional REDIS_URL & GEMINI_API_KEY
npm install
npx prisma generate && npx prisma db push && npm run prisma:seed
npm run dev

# 2. Frontend (new terminal)
cd frontend
cp .env.example .env
npm install
npm run dev
```

### Tests & Load Verification
```bash
cd backend
npm test                  # Unit tests (cricket, predictions, CatchUpBuffer, verifier, rate limit)
npm run test:contract     # Full REST + WS contract suite against TARGET_URL
npm run loadtest          # 50 concurrent WS clients checking <1000ms spread
```

---

## Free-Tier Deployment (Live Until 31 Jan)
1. **PostgreSQL:** Neon free tier → `DATABASE_URL`
2. **Redis (optional, activates `G1`):** Upstash free tier → `REDIS_URL`
3. **LLM:** Google AI Studio free tier → `GEMINI_API_KEY`
4. **Backend:** Render or Koyeb Web Service (Root: `backend/`, Build: `npm install && npm run build`, Start: `npx prisma db push && npm run prisma:seed && npm start`). Ping `/api/health` every 5 min with free UptimeRobot so the demo stays awake.
5. **Frontend:** Vercel static SPA (Root: `frontend/`, Env: `VITE_API_URL=https://<backend>`, `VITE_WS_URL=wss://<backend>`).

---

## AI Usage Log
- **Design & Scaffolding:** Used Google Antigravity to design the Two-Phase Catch-Up Buffer, Numeric Citation Verifier, schema, CI workflow, UI components, and test suite.
- **Verification & Ownership:** Every core algorithm (`cricket.ts`, `predictions.ts`, `catchupBuffer.ts`, `numericVerifier.ts`, `rateLimit.ts`) is written as a small, pure, unit-tested module reviewed line-by-line for the 20-minute technical walkthrough.
- **Runtime AI:** Google Gemini (`gemini-2.0-flash`) powers async ball commentary, hybrid chat moderation (`HTTP 422`), grounded `"Ask the Match"` phrasing (post-verified against tool JSON), and 3-highlight innings summaries.
