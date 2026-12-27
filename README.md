
# Krikbuzz Pulse

**Miss an over? See exactly what changed.** Krikbuzz Pulse is a simulated live cricket match centre. Step away with Australia needing 23 runs off 12 balls. When you return, see the new equation, the runs and wicket you missed, and the delivery behind the score.

[Open the live match centre](https://krikbuzz-pulse.wadhwagungun09.workers.dev) · [Watch / download guest demo (WebM)](https://github.com/GungunW-0903/krikbuzz-pulse/raw/main/docs/media/miss-an-over.webm) · [View the mobile scorecard](docs/media/mobile-scorecard.png)

## Explore Matchday locally

Open the frontend at `http://localhost:5173` after starting it with the setup below. **Open scoreboard** follows the current simulated match. **Explore features** moves to the eight feature cards. Each card opens its own shareable URL, and the browser Back button returns to the directory. **Replay delivery** repeats the illustrated shot. The interface respects the device’s reduced-motion preference.

| Feature | Local route | Try it |
| --- | --- | --- |
| Live scoreboard | `/#/scoreboard` | Find the highlighted striker, open the full scorecard or select a recent delivery. |
| Ball-by-ball | `/#/feed` | Follow deliveries and read their commentary. |
| Match analysis | `/#/charts` | Compare runs per over or select a point on the win-probability chart. |
| Predictions | `/#/predict` | Sign in, predict the next over and check the leaderboard after settlement. |
| Fan chat | `/#/chat` | Sign in to send a message to the match room. |
| Ask AI | `/#/ask` | Ask a question by voice or text, hear the answer and open a cited ball. |
| Scripted chase | `/#/chase` | Play a repeatable chase as a guest, with an optional second-screen observer. |
| Engine Room | `/#/engine` | Inspect match telemetry and run the eight-second reconnect experiment. |

### Ask a question by voice

1. Open **Ask AI** and enable **Spoken replies** if you want answers read automatically. The browser remembers that preference. The **EN / HI** control in the match header selects the language of live delivery commentary.
2. Tap the microphone, allow access and ask “Who is the top scorer?” Watch the transcript as you speak. Pause after the question to send it or tap the microphone again to finish.
3. Use **Read aloud** to replay any answer and **Stop reading** to end playback. During dictation and answer playback, incoming deliveries continue updating the screen while their spoken callouts wait for the next live delivery.

Voice input uses the browser’s English speech recognition and requires microphone access on HTTPS or localhost. If recognition stops early, the field keeps the words received so you can edit and send them. On a device without speech recognition, use a quick prompt or type. If audio playback is blocked, select **Read aloud** directly. [Browser speech recognition support](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition)

## Try the chase as a guest

1. In the Matchday directory, select **Scripted chase**, then **Open scripted chase**. The regular match continues in its own room.
2. Choose **Open live observer** in a second tab. Builds with **Watch on my phone** also show a QR code for the same observer. Keep that screen connected.
3. On the first screen, choose **Miss an over**. Compare **23 off 12** with **15 off six** on reconnect, then choose **View wicket #7**. The observer and returning fan both show **8/1**.

| Judging entry point | Address |
| --- | --- |
| Website for fans | [Open the match centre](https://krikbuzz-pulse.wadhwagungun09.workers.dev) |
| API base for automated checks | `https://krikbuzz-pulse-api.onrender.com` · [Check the JSON health response](https://krikbuzz-pulse-api.onrender.com/api/health) |
| Native WebSocket (50-client tests) | `wss://krikbuzz-pulse-api.onrender.com/ws?matchId=demo&since=0` |

> **Note for 50-client load tests:** Use the direct Render WebSocket URL above (`wss://krikbuzz-pulse-api.onrender.com/ws`). The `workers.dev` URL proxies `/api/*` and `/ws` cleanly for normal browsing and single-client checks, while Cloudflare Workers' free tier can throttle 50 simultaneous proxied WebSocket connections.

**Measured replay.** In a ten-second local run on December 27, 2026 (revision `37fc3a8`, one API instance), all 50 viewers received all four live deliveries. The largest arrival spread was 59.2 ms. Ten returning viewers each recovered three deliveries in order with zero duplicates. The [production measurements](#verified-test-results) identify the deployment and sample separately.

## What the demo demonstrates

| Fan action | What drives it |
| --- | --- |
| Reconnect mid-over | The server stages live deliveries while reading retained history, then sends each sequence in order. When older history has expired, recovery starts at the earliest retained delivery. |
| Ask what changed the match and open a citation | The server computes facts from stored deliveries. Ask verifies the selected text and its numbers before showing an answer. Ball-by-ball commentary runs separately and has a deterministic fallback. |
| Predict the next over | The first delivery locks that over. Database uniqueness prevents duplicate picks. Settlement awards 10, 3 or 0 points. |
| Follow the same score on two servers | The Docker setup runs a simulator leader and a WebSocket follower joined by Redis. Engine Room shows which instance served the socket. |
| Turn on live spoken commentary (`OFF \| EN \| HI`) | Header toggle reads each live delivery and end-of-over recap aloud via the Web Speech API in English or Hindi (with automatic Romanized Hinglish fallback when no local Hindi voice is installed). |

[Architecture](ARCHITECTURE.md) · [API and WebSocket contract](docs/API_CONTRACT.md) · [Scaling design](docs/SCALING_100K.md) · [CI workflow](https://github.com/GungunW-0903/krikbuzz-pulse/actions/workflows/ci.yml) · [Engineering log](CHANGELOG.md)

## System Architecture

```mermaid
flowchart LR
  subgraph Client["Mobile-First Broadcast PWA"]
    UI["Live Scoreboard · Charts · Chat · Ask AI"]
    IDB["IndexedDB Ball Cache + Service Worker"]
    EXT["Web Speech Voice + Web Push Wickets"]
  end

  subgraph Cluster["Horizontally Scalable Node.js Layer (G1)"]
    API["Express 5 REST API<br/>(Exact Evaluator Contract)"]
    WS["Native ws Hub<br/>/ws?matchId=id&since=seq"]
    BUF["Two-Phase Catch-Up Buffer<br/>(Zero-Gap · Zero-Dup)"]
    SIM["Demo Ball Simulator<br/>(2.5s · Monotonic seq)"]
    MOD["Sliding Rate Limit (5/10s)<br/>+ Hybrid AI Mod (HTTP 422)"]
    CMT["Non-Blocking Async<br/>Commentary Worker"]
    RAG["SQL Tool Engine +<br/>Numeric Citation Verifier"]
  end

  subgraph Data["Persistence · Pub/Sub · LLM"]
    PG[("PostgreSQL (Neon)<br/>ACID Source of Truth")]
    RD[("Redis (Upstash)<br/>Pub/Sub + ZSET Limiter")]
    LLM["Google Gemini 3.5 Flash-Lite<br/>(Circuit Breaker + Fallback)"]
  end

  UI <--> API
  UI <--> WS
  IDB <--> API
  SIM --> PG
  SIM --> RD
  SIM --> CMT
  RD <--> WS
  WS <--> BUF
  BUF --> PG
  API --> MOD
  MOD --> LLM
  API --> RAG
  RAG --> PG
  RAG --> LLM
  CMT --> PG
  CMT --> RD
  CMT --> LLM
```

---

## Signature Backend Deep Dive: Zero-Gap Reconnect Replay

```mermaid
sequenceDiagram
  autonumber
  participant Fan as Reconnecting Fan (?since=10)
  participant Hub as WS Hub + CatchUpBuffer
  participant Redis as Redis Pub/Sub (Live Stream)
  participant DB as PostgreSQL (Ball Ledger)

  Fan->>Hub: Connect /ws?matchId=demo&since=10
  Hub->>Hub: Register CatchUpBuffer(10) in "catching_up" mode FIRST
  Hub->>DB: SELECT * FROM Ball WHERE matchId='demo' AND seq > 10 ORDER BY seq ASC
  Redis-->>Hub: Live ball seq=12 arrives DURING DB read
  Hub->>Hub: Stage seq=12 in staging[] (do not emit out of order)
  DB-->>Hub: Returns missed balls [seq=11, seq=12]
  Hub->>Fan: Phase 1 — Replay seq=11, seq=12 (replayed: true)
  Hub->>Hub: Phase 2 — Drain staging[], drop seq<=12 (dedup!), flip to LIVE
  Redis-->>Hub: Live ball seq=13 arrives
  Hub->>Fan: Stream seq=13 immediately (<1s)
  Hub->>Fan: Send connected ack { replayedCount: 2, lastSeq: 13 }
```

> **Result:** Strictly ordered `[11, 12, 13]` with **zero missed balls** and **zero duplicates**, even under concurrent writes.

---

## 4-Layer Anti-Hallucination Pipeline (`Ask the Match`)

```text
User Question
   │
   ▼
[1] Out-of-Scope Guard      ──▶ Rejects weather, speed-gun, historical trivia & unbowled overs (refused: true)
   │
   ▼
[2] Deterministic SQL Tools ──▶ Runs exact aggregations over Postgres state (get_top_scorers, get_wickets, etc.)
   │
   ▼
[3] Gemini 3.5 Flash-Lite        ──▶ Selects complete, precomputed statements
   │
   ▼
[4] Numeric Citation Verify ──▶ Checks numbers, player bindings and exact fact text
                                ├─ PASS ──▶ Return answer + Verified from DB badge + ball seq citations
                                └─ FAIL ──▶ Discard draft, increment verifier catch metric, return exact DB template
```

---

## Feature Delivery Matrix

### Core Platform (Mandatory)

| Capability | Milestone | Status | Engineering Implementation |
|---|---|---|---|
| **Auth & Roles (`M1`)** | Day 1 | ✅ Live on `main` | bcryptjs + JWT Bearer; signup strictly forces `fan`; `/simulate` enforces `admin` (`401`/`403`) |
| **Live Feed & Scorecard (`M2`)** | Day 2 | ✅ Live on `main` | Monotonic `seq`, exact legal-ball overs (wides/no-balls excluded), CRR/RRR, always-live `demo` (2.5s), openers/bowler visible pre-ball |
| **Realtime WS & Replay (`M3`)** | Day 2 | ✅ Live on `main` | Native `ws` `/ws?matchId=<id>&since=<seq>`, Two-Phase Catch-Up Buffer, 1 MB slow-consumer guard, strict contiguous client verification (`4001` retry) |
| **Predictions & Leaderboard (`M4`)** | Day 3 | ✅ Live on `main` | Over lock (`409`), DB `UNIQUE` constraint (`409`), `10` exact / `3` adjacent / `0` far, **in-transaction settlement + unplayed-over voiding (`Over not played`) + startup crash-recovery sweep** |
| **Moderated Fan Chat (`M5`)** | Day 3 | ✅ Live on `main` | Sliding-window `ZSET` rate limit (`5/10s → 429`), fast filter + Gemini moderation (`HTTP 422`) |
| **Grounded AI Suite (`M6`)** | Day 4 | ✅ Live on `main` | Durable `CommentaryJob` outbox + SQL-tool RAG + **Entity-Bound Verifier v2** + refusal guard |
| **Responsive UI & A11y (`M7`)** | Day 5 | ✅ Live on `main` | 2-column Broadcast Desk, `LivePlayerCard` full scorecard modal, skeletons, empty/error states, `aria-live`, shortcuts (`/`, `C`, `E`, `Esc`) |

### Scale & Advanced Extensions

| Capability | Milestone | Status | Engineering Implementation |
|---|---|---|---|
| **Horizontal WS Scaling (`G1`)** | Day 2 | ✅ Live on `main` | `docker-compose.yml` scales `api-1` (leader) & `api-2` (follower) via Redis Pub/Sub |
| **AI Innings Summary (`G2`)** | Day 4 | ✅ Live on `main` | Auto-generated headline + exactly **3 highlights** on innings break |
| **Offline PWA Scorecard** | Day 5 | ✅ Live on `main` | `vite-plugin-pwa` Service Worker + IndexedDB cache with auto-sync via `since=<lastSeq>` |
| **Web Push Wicket Alerts** | Day 3 / 5 | ✅ Live on production | VAPID push subscription API + `sw-push.js` background wicket notifications *(iOS Safari requires "Add to Home Screen")* |
| **Live Voice Commentary (`EN / HI`)** | Day 5 | ✅ Live on `main` | Header `OFF \| EN \| HI` toggle using Web Speech API (`voiceCommentary.ts`) for grounded ball-by-ball callouts, end-of-over spoken recaps, and automatic Hinglish fallback *(availability depends on device/browser voices)* |
| **Voice "Ask the Match"** | Day 5 | ✅ Live on `main` | Web Speech API mic input (`en-IN`) + optional spoken reply toggle |
| **`While You Were Away` Recap** | Day 4 | ✅ Live on `main` | Constant-memory reconnect recap showing missed deliveries, runs, wickets & jump link to key highlight |
| **Turning-Point Citation Journey** | Day 4 | ✅ Live on `main` | `"What changed the match?"` cites exact `turningPoint.seq`, with Ask history preserved across mobile tab switches |
| **8s Chaos Replay Lab** | Day 5 | ✅ Live on `main` | Interactive network-drop simulator proving `gaps=0, dups=0, catchupMs` live in the UI |
| **Match Turning Point** | Day 2 | ✅ Live on `main` | Deterministic largest win-probability swing (`Δ Win Prob`, **heuristic logistic estimate**) highlighted on the scoreboard |
| **Browser E2E CI Suite** | Day 5 | ✅ Live on `main` | Playwright desktop (`1440×900`) & mobile (`390×844`) PWA tests covering reconnect recap, Ask citations across tabs, cycle reset, prediction settlement, and keyboard scorecard navigation |

---

## Verified Test Results

On December 26, 2026, the public API served all three measured live deliveries to all 50 viewers during a ten-second sample. The widest arrival spread was **231 ms**. The conservative upper bound for emission to receipt was **726 ms**. Ten reconnecting viewers each received at least two deliveries with zero gaps and zero duplicates. The load tester bracketed the server clock with WebSocket ping/pong probes before and after the sample. The public test used one server, `api-1`.

### Public Production (`Render` + `Neon` + `Upstash Redis` + `Cloudflare Workers`)

```text
# Latest run: 50-Client WS Load & 10-Client Reconnect Replay on Render (2026-12-27)
Run: 2026-12-27T08:51:03.123Z | rev=8253d45 | target=https://krikbuzz-pulse-api.onrender.com
Connected: 50/50. Listening for 10 seconds...
Instances serving sockets: api-1
Observed 4 unique live balls; 4 delivered to ALL 50 clients.
Worst-case fan-out spread across all clients: 87.5 ms (SLA: < 1000 ms)
Reconnect replay (10 clients from seq #15107): totalReplayed=40 | minPerClient=4 | gaps=0 | duplicates=0
Worst emission-to-receipt latency, conservative upper bound: 785 ms
```

### Docker Local (`api-1` + `api-2` + Redis + Postgres)

```text
# 50-Client WS Load & 10-Client Reconnect Replay on follower api-2 (npm run loadtest)
Run: 2026-12-25T10:48:19.337Z | rev=80f8cb2 | target=http://127.0.0.1:4001 | node=v24.20.0 | env=default
Connected: 50/50. Listening for 9 seconds...
Instances serving sockets: api-2
Observed 3 unique live balls; 3 delivered to ALL 50 clients.
Worst-case fan-out spread across all clients: 19.5 ms (SLA: < 1000 ms)
Reconnect replay (10 clients from seq #10541): totalReplayed=20 | minPerClient=2 | gaps=0 | duplicates=0
Worst emission-to-receipt latency (requires synchronized clocks): 25 ms
LOAD TEST PASSED (< 1000 ms fan-out + zero-gap/zero-dup replay SLA)!

# Nginx Node-Proxy & Full Transaction Timing Verification (2026-12-25)
GET /node/api-1/api/matches/demo/telemetry -> instanceId=api-1 env=production redisMode=redis lastSeq=10435 commitMs={count:95, p50:14, p95:27, last:15}
GET /node/api-2/api/matches/demo/telemetry -> instanceId=api-2 env=production redisMode=redis lastSeq=10435 commitMs={count:0, p50:0, p95:0, last:0}

# G1 Cross-Instance Redis Pub/Sub Verification (client on api-2 :4001, simulator OFF)
G1_CONNECTED instance=api-2 lastSeq=1299
G1_PASS api-2 received ball seq=1300 from api-1 via Redis!

# Order 3 Atomic Prediction Settlement & Order 4 Turning-Point Citation
PREDICTED status=201 I1 O5 bucket=6-10
ORDER3_ATOMIC_SETTLED actual=6 points=10 settledAt=2026-12-24T15:13:15.080Z leaderboardRank=1 lbPts=10
TP_SEQ=4238 -> ASK={"toolsUsed":["get_turning_point"],"citations":[4238],"grounded":true,"verifierPassed":true}
```

---

## Walkthrough

**Miss an over.** Choose **Open scripted chase** in the match centre. Open **Open live observer** in a second tab or send that link to a phone that can reach the same server. On the first screen, choose **Miss an over**. The observer follows seven deliveries live while the first screen pauses its WebSocket. On reconnect, compare 23 needed off 12 with 15 off six, then choose **View wicket #7** to focus the decisive delivery. **Run again** opens a fresh room. The regular demo continues independently. The scripted chase works as a guest with the deterministic commentary fallback.

1. Open the live match centre at **https://krikbuzz-pulse.wadhwagungun09.workers.dev** (or `http://localhost:5173` after `docker compose up --build`). Toggle **EN / HI** in the header to hear grounded live voice commentary and end-of-over recaps (browser voice support varies), and select a recent delivery or a win probability (heuristic estimate) marker to focus its commentary.
2. Press **E** to open Engine Room. Compare **DB Transaction Time** (full `prisma.$transaction` commit), **Emission → Receipt**, and **Server Send Loop** alongside the active client count and environment. In the **local Docker Compose demo**, click **Open follower (api-2) ↗** to open a second tab routed through nginx to `api-2` (`?node=api-2`) and confirm both tabs show the same `seq` while served by different instances (`api-1` vs `api-2`). On either deployment, run the eight-second disconnect and compare the last sequence, replayed deliveries, gaps and duplicates.
3. Ask “Who is the top scorer?” and open a cited ball. Ask for the weather to see a refusal. The server builds verified sentences from stored deliveries. Gemini can select complete sentences. A failed numeric, entity or text check returns the computed answer.
4. Sign in as a fan. Pick an over bucket, watch the six legal-ball markers and check the leaderboard after settlement. A wide locks an over but does not consume a legal ball.
5. Reload offline after the PWA has installed, then reconnect. Test the deployed URL with the load command below. The [scaling notes](docs/SCALING_100K.md) cover the 100,000-fan question.

**Deployment checks** — Set a private JWT secret and admin password before first boot. Use HTTPS/WSS and configure the frontend origin. Set `GEMINI_API_KEY` for model-backed commentary, moderation, answers and highlights. Without it, the server uses deterministic fallbacks. Generate one persistent key pair with `npm run vapid:generate` in `backend/`. Store `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` in Render’s service environment, deploy, and confirm `/api/push/vapid-public-key` returns `enabled: true`. Use the same pair on both API instances for wicket alerts (on **iOS Safari**, users must first tap **Share → Add to Home Screen** before Web Push notifications can subscribe). Voice availability depends on the device and browser.

## Repository Structure

```text
krikbuzz-pulse/
├── .github/workflows/ci.yml       # Automated CI: backend typecheck/build/Vitest + frontend PWA build
├── docker-compose.yml             # G1 demo: Postgres + Redis + api-1 (leader) + api-2 (follower)
├── ARCHITECTURE.md                # Trade-offs, data model & 3 walkthrough deep dives
├── CHANGELOG.md                   # Day-by-day engineering log
├── docs/
│   ├── API_CONTRACT.md            # Complete exact REST & WebSocket contract
│   └── SCALING_100K.md            # Ordered bottleneck analysis: 50 → 100,000 fans
├── backend/                       # Express 5 + native ws + Prisma + Redis + Gemini
│   ├── prisma/                    # schema.prisma + seed.ts
│   ├── src/
│   │   ├── domain/                # Pure unit-tested rules: cricket, predictions, rateLimit
│   │   ├── realtime/              # catchupBuffer.ts + wsHub.ts
│   │   ├── ai/                    # gemini, commentary, moderation, askTools, numericVerifier, ask, inningsSummary
│   │   ├── simulator/             # Always-live 'demo' ball simulator (2.5s configured interval)
│   │   ├── routes/                # Exact contract endpoints + push + telemetry
│   │   └── lib/                   # prisma, redis dual-mode bridge, auth, push, telemetry
│   ├── scripts/loadtest-50.ts     # 50 concurrent WS clients <1000ms verifier
│   └── tests/                     # unit/ (Vitest) + contract/ (live endpoint suite)
└── frontend/                      # React 19 + Vite + Tailwind v4 + Offline PWA
    ├── public/                    # icon.svg + sw-push.js
    └── src/
        ├── lib/                   # api.ts, wsClient.ts, offlineStore.ts (IndexedDB), pushClient.ts
        └── components/            # ScoreboardHero, BallFeed, ChartsPanel, PredictionsPanel, ChatPanel, AskPanel, EngineRoomDrawer
```

---

<details>
<summary><b>Exact Required API & WebSocket Contract</b> (click to expand)</summary>

| Endpoint / Channel | Contract |
|---|---|
| `GET /api/health` | `{ "status": "ok" }` |
| `POST /api/auth/signup` | `{ email, password, name }` → `{ "token", "user" }` (`role` always `"fan"`) |
| `POST /api/auth/login` | `{ email, password }` → `{ "token", "user" }` (Bearer auth) |
| `GET /api/matches` | Lists matches including always-live id `"demo"` |
| `GET /api/matches/:id/balls?since=<seq>` | `{ "balls": [...] }` strictly after `seq` |
| `WS /ws?matchId=<id>&since=<seq>` | JSON frames with `"type": "ball"` and monotonic integer `"seq"` |
| `POST /api/matches/:id/predictions` | `{ innings, over, bucket }` where `bucket` ∈ `0-5`, `6-10`, `11+` |
| `GET /api/matches/:id/leaderboard` | Live sorted prediction leaderboard |
| `POST /api/matches/:id/chat` | `{ text }` (`429` rate limit 5/10s, **`422`** AI moderation block) |
| `POST /api/matches/:id/ask` | `{ question }` → `{ "answer": "...", grounded, refused, citations, verifierPassed }` |
| `POST /api/matches/:id/simulate` | Admin only (`401` unauth, `403` fan, `200` admin) |

Full schema reference: [`docs/API_CONTRACT.md`](./docs/API_CONTRACT.md).

</details>

<details>
<summary><b>Quick Start & Local Setup</b> (Docker G1 & Manual Dev)</summary>

### Option A — One-Command Docker Compose (`G1` 2-Instance Redis Demo)
```bash
docker compose up --build
```
Open http://localhost:5173. Compose starts Postgres (`:5432`), Redis (`:6379`), `api-1` (`:4000`, simulator ON), and `api-2` (`:4001`, simulator OFF — fans out via Redis pub/sub).

### Option B — Manual Local Setup (Neon + Optional Upstash + Gemini)
```bash
# 1. Backend
cd backend
cp .env.example .env      # Fill DATABASE_URL, optional REDIS_URL & GEMINI_API_KEY
npm install
npx prisma generate && npx prisma db push && npm run prisma:seed
npm run dev

# 2. Frontend (separate terminal)
cd frontend
cp .env.example .env
npm install
npm run dev
```

### Verify Unit Tests, Contract Suite & 50-Client WS Load Test

The CI workflow runs `npm run test:season` in the backend on a fresh loopback test database with the simulator stopped. It verifies a wide opening the over, duplicate picks, 10/3 settlement and 501 consecutive deliveries through both REST and WebSocket replay. Use a disposable database for this test.

For the live load test, set `TARGET_URL` to the deployment origin. The tester bounds clock offset using timed server replies. When testing a follower, the publisher and follower must share a synchronized clock. The script checks every observed sequence at all 50 clients and reports both emission-to-receipt time and fan-out spread. Run the contract test against a test deployment because it creates users, sends chat and simulates a delivery.

```bash
cd backend
npm test                  # Unit tests (cricket, predictions, CatchUpBuffer, verifier, rate limit)
npm run test:contract     # Full REST + WS contract suite against TARGET_URL
npm run loadtest          # 50 concurrent WS clients checking <1000ms spread
```

</details>

<details>
<summary><b>Test Logins & Environment Templates</b></summary>

Seeded by `backend/prisma/seed.ts` (always override passwords & `JWT_SECRET` in production):

| Role | Email | Default Dev Password |
|---|---|---|
| Admin | `admin@krikbuzz.live` | `Admin@Krikbuzz2026!` *(env: `ADMIN_PASSWORD`)* |
| Demo Fan | `fan@krikbuzz.live` | `Fan@Krikbuzz2026!` *(env: `DEMO_FAN_PASSWORD`)* |

Templates committed with zero secrets: [`backend/.env.example`](./backend/.env.example) · [`frontend/.env.example`](./frontend/.env.example).

</details>

<details>
<summary><b>Deployment configuration</b></summary>

1. **PostgreSQL:** Neon free tier → `DATABASE_URL`
2. **Redis (optional, enables `G1`):** Upstash free tier → `REDIS_URL`
3. **LLM:** Google AI Studio free tier → `GEMINI_API_KEY`
4. **Backend:** Render or Koyeb Web Service
   - Root: `backend/` · Build: `npm ci --include=dev && npm run build`
   - Start: `npm run prisma:migrate && npm start`. Startup creates the demo accounts and applies the configured production admin password. The migration command also recognizes a matching legacy schema created by `db push`. It stops on schema drift.
   - Keep alive with a free **UptimeRobot** monitor pinging `/api/health` every 5 minutes
5. **Frontend on Cloudflare Workers.** From `frontend/`, run `npm ci` and `npm run build`. Leave `VITE_API_URL` and `VITE_WS_URL` empty to use same-origin REST and WebSocket.
   - Deploy `npx wrangler deploy` from `frontend/` to publish the Worker with its assets. `API_ORIGIN` optionally overrides the upstream Render API.
   - Verify `/api/health` on the frontend hostname returns JSON, open `/ws?matchId=demo` on the same host, and wait for an acknowledgement and a delivery before submitting a single URL. The direct Render API base above works for two-URL submissions.

</details>

<details>
<summary><b>AI Usage Log</b></summary>

- **Architecture & Scaffolding:** Used Codex for interface design, replay and prediction changes, and integration testing. Used Google Antigravity to iterate on the Two-Phase Catch-Up Buffer, Numeric Citation Verifier, Prisma schema, CI workflow, Broadcast PWA UI, and test harness.
- **Verification & Ownership:** Every core invariant (`cricket.ts`, `predictions.ts`, `catchupBuffer.ts`, `numericVerifier.ts`, `rateLimit.ts`) is isolated as a small, pure, unit-tested TypeScript module reviewed line-by-line for the 20-minute AI walkthrough.
- **Runtime AI:** Google Gemini (`gemini-3.5-flash-lite`, configurable via `GEMINI_MODEL`) powers non-blocking ball commentary, hybrid chat moderation (`HTTP 422`), grounded `"Ask the Match"` **verified sentence selection** (exact-match post-verified against tool JSON and Entity-Bound Verifier v2), and 3-highlight innings summaries. *(Note: `gemini-3.5-flash-lite` ignores custom `temperature`/`topK`/`topP` parameters, so exact-sentence verification enforces determinism.)*
- **Note on Win Probability:** The displayed win probability is a **heuristic logistic estimate** based on run rate, target, and wickets in hand — not a trained ML prediction model.

</details>

---

<div align="center">

*Designed & built solo by [GungunW-0903](https://github.com/GungunW-0903) · MIT License © 2026*

</div>
