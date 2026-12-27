<div align="center">

# Krikbuzz Pulse

**Miss an over? See exactly what changed.**

A zero-gap real-time cricket match centre built with a Two-Phase Catch-Up Buffer, atomic prediction settlement, Redis pub/sub horizontal scaling, grounded AI answers with numeric citation verification, and an offline-capable PWA.

[![Live Match Centre](https://img.shields.io/badge/Live_Demo-workers.dev-c0fa47?style=for-the-badge&labelColor=0b1408)](https://krikbuzz-pulse.wadhwagungun09.workers.dev)
[![API Health](https://img.shields.io/badge/API_Health-Render-38bdf8?style=for-the-badge&labelColor=081420)](https://krikbuzz-pulse-api.onrender.com/api/health)
[![CI](https://img.shields.io/badge/CI-GitHub_Actions-22c55e?style=for-the-badge&logo=githubactions&logoColor=white&labelColor=0b1710)](https://github.com/GungunW-0903/krikbuzz-pulse/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-a855f7?style=for-the-badge&labelColor=130c1f)](LICENSE)

[**Open Match Centre**](https://krikbuzz-pulse.wadhwagungun09.workers.dev) · [**Scripted Chase**](https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/chase) · [**Engine Room**](https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/engine) · [**Guest Demo (WebM)**](https://github.com/GungunW-0903/krikbuzz-pulse/raw/main/docs/media/miss-an-over.webm) · [**API Contract**](docs/API_CONTRACT.md)

</div>

---

## 60-Second Judging Tour

| Step | Open Directly | What You'll See |
| :---: | :--- | :--- |
| **1** | [Matchday Home](https://krikbuzz-pulse.wadhwagungun09.workers.dev) | Landing directory with live fixture strip, feature filters, and animated delivery replay |
| **2** | [Live Scoreboard](https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/scoreboard) | Monotonic `seq`, clear **`BATTING`** vs **`YET TO BAT`** / **`BOWLING`** badges, CRR/RRR, legal-ball overs, and full scorecard modal |
| **3** | [Scripted Chase](https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/chase) | Guest-ready **"Miss an over"** lab: compare **23 off 12** → **15 off 6** on reconnect, optional second-screen observer/QR, jump to **wicket #7** |
| **4** | [Engine Room](https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/engine) | Live process telemetry (`commitMs`, `fanoutMs`, `catchupMs`, Redis mode, AI guardrails + `lastError`) & **8s Chaos Replay Lab** (`LIVE PROOF`: `GAPS: 0`, `DUPS: 0`) |
| **5** | [Ask AI](https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/ask) | Voice/text match Q&A with deterministic SQL tools, exact-sentence verification, refusal guard (try *"weather"*), and clickable ball citations |
| **6** | [Match Analysis](https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/charts) · [Predictions](https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/predict) · [Fan Chat](https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/chat) | Runs-per-over & win-probability swings, atomic over-bucket settlement (`10 / 3 / 0`), and `ZSET` rate-limited moderated chat (`429` / `422`) |

> **Live Links (quick access)**
>
> - **Live App (Frontend PWA):** [https://krikbuzz-pulse.wadhwagungun09.workers.dev](https://krikbuzz-pulse.wadhwagungun09.workers.dev)
> - **Live Scoreboard:** [https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/scoreboard](https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/scoreboard)
> - **Scripted Chase Demo:** [https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/chase](https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/chase)
> - **Engine Room (Telemetry & Chaos Lab):** [https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/engine](https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/engine)
> - **Backend API Health:** [https://krikbuzz-pulse-api.onrender.com/api/health](https://krikbuzz-pulse-api.onrender.com/api/health)
> - **Native WebSocket (50-client tests):** `wss://krikbuzz-pulse-api.onrender.com/ws?matchId=demo&since=0`
>
> *Use the direct Render WebSocket URL above for 50-client load tests — Cloudflare Workers' free tier can throttle 50 simultaneous proxied WebSocket connections, while normal browsing and single-client checks use the same-origin proxy cleanly.*

---

## Preview

### Matchday Landing Page & Live Broadcast Scoreboard

<table>
  <tr>
    <td width="50%" align="center">
      <a href="https://krikbuzz-pulse.wadhwagungun09.workers.dev">
        <img src="docs/media/matchday-home.png" alt="Krikbuzz Pulse Matchday landing page" />
      </a>
      <br />
      <strong>Matchday Home</strong> — live fixture strip, feature filters &amp; animated delivery replay
    </td>
    <td width="50%" align="center">
      <a href="https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/scoreboard">
        <img src="docs/media/scoreboard-live.png" alt="Krikbuzz Pulse live desktop scoreboard with BATTING and BOWLING badges" />
      </a>
      <br />
      <strong>Live Scoreboard</strong> — clear <code>BATTING</code> / <code>YET TO BAT</code> / <code>BOWLING</code> pills, crease card &amp; over recap
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/ask">
        <img src="docs/media/ask-ai.png" alt="Ask the Match grounded AI answer with clickable ball citations" />
      </a>
      <br />
      <strong>Ask AI (Voice &amp; Text)</strong> — <code>Verified from DB</code> badge &amp; clickable ball citations
    </td>
    <td width="50%" align="center">
      <a href="https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/engine">
        <img src="docs/media/engine-room.png" alt="Engine Room live telemetry and 8s Chaos Replay Lab" />
      </a>
      <br />
      <strong>Engine Room</strong> — live telemetry, circuit status &amp; <code>8s Chaos Replay Lab</code>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/feed">
        <img src="docs/media/ball-feed.png" alt="Ball-by-ball commentary feed with extras and free-hit tracking" />
      </a>
      <br />
      <strong>Ball-by-Ball Commentary</strong> — monotonic seq ledger with grounded callouts &amp; extras
    </td>
    <td width="50%" align="center">
      <a href="https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/charts">
        <img src="docs/media/charts-analysis.png" alt="Match analysis Win Worm probability swing chart" />
      </a>
      <br />
      <strong>Match Analysis</strong> — heuristic win-probability worm, overs &amp; scorecard tabs
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="60%" valign="middle">
      <h3 align="center">Guest Demo — "Miss an Over" + Scripted Chase</h3>
      <p align="center">
        <a href="https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/chase">
          <img src="docs/media/scripted-chase.png" alt="Scripted chase Miss an over guest lab" />
        </a>
      </p>
      <p align="center">
        <a href="https://github.com/GungunW-0903/krikbuzz-pulse/raw/main/docs/media/miss-an-over.webm">
          <strong>▶ Watch / download guest demo video (WebM, 5.8 MB)</strong>
        </a>
        <br />
        <sub>GitHub does not play <code>.webm</code> inline — link downloads or plays directly in your browser.</sub>
      </p>
    </td>
    <td width="40%" align="center" valign="middle">
      <img src="docs/media/mobile-scorecard.png" alt="Krikbuzz Pulse mobile live scorecard PWA" width="240" />
      <br />
      <strong>Mobile PWA Scorecard</strong> (<code>390×844</code>)
    </td>
  </tr>
</table>

---

## Daily Engineering Log (Dec 21 – Dec 27, 2026)

Every day of the build is backed by verified commits on [`main`](https://github.com/GungunW-0903/krikbuzz-pulse/commits/main). See [`CHANGELOG.md`](CHANGELOG.md) for the milestone breakdown.

| Day & Date | Focus | Key Deliverables & Verified Commits |
| :--- | :--- | :--- |
| **Day 1** · Dec 21 | Foundation, Schema & Auth (`M1`) | Initialized monorepo & GitHub Actions CI (`7aea42e`), Prisma schema with FKs & uniqueness constraints, bcrypt + JWT RBAC hardening (`25e257c`), durable `CommentaryJob` outbox & `commitMs` telemetry (`f1e2841`), Mermaid architecture docs (`85fdc9d`) |
| **Day 2** · Dec 22 | Core Rules, Moderation & AI (`M5`–`M6`) | Pure cricket reducer & SQL migrations (`0dd8fc1`), hybrid `HTTP 422` chat moderation, SQL Ask verifier, Gemini Quota Shield & innings summaries (`e5e56dd`), tuned `balls?since` limit to `2500` & simulator pacing (`dfcf344`) |
| **Day 3** · Dec 23 | Realtime WS Hub, Redis & Frontend (`M2`–`M3`, `G1`) | Standardized stack on `backend/` + `frontend/` (`33f8540`), animated stadium scoreboard UI (`1db80ad`), Redis pub/sub bridge & Web Push VAPID alerts (`fe88cdb`, `0d4840a`), 50-WS load test & 1 MB `bufferedAmount` slow-consumer guard (`d946595`) |
| **Day 4** · Dec 24 | Zero-Gap Replay, Atomic Settlement & UI Polish (`M4`, `M7`) | Contiguous WS replay verification + **While You Were Away** recap card (`f6195cb`), atomic in-transaction prediction settlement + startup recovery (`02a76df`), `LivePlayerCard` scorecard modal & brand lockup (`919fd66`), turning-point citations across tabs (`6fa1961`), 501-ball CI test (`cb8a9f9`) |
| **Day 5** · Dec 25 | Scripted Chase, Voice, E2E & Production Deploy | Isolated **Miss an over** scripted chase demo (`80f8cb2`), voided-prediction contract tests & Playwright E2E CI (`31e4566`, `91a5564`), EN/HI/Hinglish voice commentary & over-complete card (`40326c0`), Render + Cloudflare Workers deployment & live 50-client test (`c4d6c98`, `1d60b69`, `31cbde7`) |
| **Day 6** · Dec 26 | Release Hardening & Baseline Migrations | Hardened replay, baseline Prisma migration (`0001_baseline`), rate limits, E2E coverage & Wrangler preview config (`3b2a2a1`, `74d2a8f`), merged PR #1 `release/demo-readiness` (`f4ec45e`) |
| **Day 7** · Dec 27 | Matchday Launch, Polish & Final Audit | Free-hit rule, single-origin Worker proxy & QR chase (`25df17a`), 2.5s cadence & auto-pruning retention (`37fc3a8`, `91ec383`), Matchday landing page + 8 hash routes + Voice Ask (`8253d45`), `NetworkFirst` SW (`aa771d3`), Engine Room Chaos Replay & `ai.lastError` fixes (`70fed87`), `BATTING` / `YET TO BAT` / `BOWLING` badges (`4c79ee3`), visual README gallery (`047f014`) |

---

## Key Highlights at a Glance

| Engineering Problem | Krikbuzz Pulse Solution |
| :--- | :--- |
| **Missed balls during reconnect race** | **Two-Phase `CatchUpBuffer`** subscribes and stages live events *before* reading PostgreSQL, replays history strictly in order, deduplicates overlap, then flips atomically to `live` |
| **Stale frontend after deploys** | **`NetworkFirst` Service Worker** navigation rule serves fresh HTML online immediately while falling back to cached `index.html` offline |
| **LLM hallucinations in sports Q&A** | **4-layer pipeline:** out-of-scope refusal guard → deterministic SQL aggregation tools → Gemini sentence selection → Entity-Bound Numeric Citation Verifier v2 |
| **Lost prediction points on crash** | Over lock (`409`), DB `UNIQUE` (`409`), **in-transaction settlement & unplayed-over voiding (`Over not played`)**, plus startup crash-recovery sweep |
| **Multi-instance WebSocket scaling** | Leader/follower Node.js instances (`api-1` / `api-2`) joined by **Redis Pub/Sub**, `ZSET` sliding rate limit (`5/10s → 429`), and pre-serialized JSON fan-out |
| **Free-tier LLM rate limits** | Timeout-bounded circuit breaker with deterministic grounded fallback commentary — Engine Room surfaces exact `ai.lastError` (e.g., `HTTP 429`) when open |

**Measured replay snapshot:** On December 27, 2026 (public Render API `api-1`, `rev=8253d45`), **50/50** concurrent viewers received all **4** live deliveries with **87.5 ms** worst-case fan-out spread (`SLA < 1000 ms`). All **10** reconnecting viewers recovered **4** deliveries each with **0 gaps** and **0 duplicates**. See [full measurements](#verified-test-results).

[Architecture](ARCHITECTURE.md) · [API & WS Contract](docs/API_CONTRACT.md) · [Scaling to 100K Fans](docs/SCALING_100K.md) · [CI Workflow](https://github.com/GungunW-0903/krikbuzz-pulse/actions/workflows/ci.yml) · [Engineering Log](CHANGELOG.md)

---

## System Architecture

```mermaid
flowchart LR
  subgraph Client["Mobile-First Broadcast PWA"]
    UI["Matchday · Scoreboard · Charts · Chat · Ask AI"]
    IDB["IndexedDB Cache + NetworkFirst SW"]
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

## Signature Deep Dive: Zero-Gap Reconnect Replay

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

> **Invariant:** Strictly contiguous `[11, 12, 13]` with **zero missed balls** and **zero duplicates**, even under concurrent writes. Client verifies contiguity and retries with close code `4001` on any anomaly.

---

## 4-Layer Anti-Hallucination Pipeline (`Ask the Match`)

```text
User Question (Voice or Text)
   │
   ▼
[1] Out-of-Scope Guard      ──▶ Rejects weather, speed-gun, historical trivia & unbowled overs (refused: true)
   │
   ▼
[2] Deterministic SQL Tools ──▶ Runs exact aggregations over Postgres state (get_top_scorers, get_wickets, etc.)
   │
   ▼
[3] Gemini 3.5 Flash-Lite   ──▶ Selects complete, precomputed statements only
   │
   ▼
[4] Numeric Citation Verify ──▶ Checks numbers, player bindings, and exact fact text
                                ├─ PASS ──▶ Return answer + Verified from DB badge + clickable ball seq citations
                                └─ FAIL ──▶ Discard draft, increment verifier catch metric, return exact DB template
```

---

## Feature Delivery Matrix

### Core Platform

| Capability | Status | Engineering Implementation |
| :--- | :---: | :--- |
| **Auth & Roles** | ✅ Live | `bcryptjs` + JWT Bearer; signup forces `fan`; `/simulate` enforces `admin` (`401`/`403`) |
| **Live Feed & Scoreboard** | ✅ Live | Monotonic `seq`, legal-ball overs (wides/no-balls excluded), CRR/RRR, **`BATTING` / `YET TO BAT` / `BOWLING`** badges, always-live `demo` (2.5s), full scorecard modal |
| **Realtime WS & Replay** | ✅ Live | Native `ws` `/ws?matchId=<id>&since=<seq>`, Two-Phase `CatchUpBuffer`, 1 MB slow-consumer guard, contiguous client verification (`4001` retry) |
| **Predictions & Leaderboard** | ✅ Live | Over lock (`409`), DB `UNIQUE` (`409`), `10 / 3 / 0` points, **in-transaction settlement + unplayed-over voiding (`Over not played`) + startup crash-recovery sweep** |
| **Moderated Fan Chat** | ✅ Live | Sliding-window `ZSET` rate limit (`5/10s → 429`), fast filter + Gemini moderation (`HTTP 422`) |
| **Grounded AI Suite** | ✅ Live | Durable `CommentaryJob` outbox + SQL-tool RAG + **Entity-Bound Verifier v2** + refusal guard + circuit breaker with `lastError` telemetry |
| **Responsive UI & A11y** | ✅ Live | Matchday directory with hash routes, Broadcast Desk, skeletons, empty/error states, `aria-live`, keyboard shortcuts (`/`, `C`, `E`, `Esc`), reduced-motion support |

### Scale & Bonus Extensions

| Capability | Status | Engineering Implementation |
| :--- | :---: | :--- |
| **Horizontal WS Scaling (`G1`)** | ✅ Live | `docker-compose.yml` scales `api-1` (leader) & `api-2` (follower) via Redis Pub/Sub |
| **AI Innings Summary (`G2`)** | ✅ Live | Auto-generated headline + exactly **3 highlights** at innings break |
| **Offline PWA Scorecard** | ✅ Live | `vite-plugin-pwa` with `NetworkFirst` navigation + IndexedDB snapshot cache + auto-resync via `?since=<lastSeq>` |
| **Web Push Wicket Alerts** | ✅ Live | VAPID push subscription API + `sw-push.js` background notifications *(iOS Safari requires "Add to Home Screen")* |
| **Live Voice Commentary (`EN / HI`)** | ✅ Live | Header `OFF \| EN \| HI` toggle via Web Speech API with end-of-over spoken recaps and automatic Romanized Hinglish fallback |
| **Voice "Ask the Match"** | ✅ Live | Browser speech recognition (`en-IN`) + optional persistent spoken-reply toggle |
| **`While You Were Away` Recap** | ✅ Live | Constant-memory reconnect recap showing missed deliveries, runs, wickets, and jump link to the key highlight |
| **8s Chaos Replay Lab (`LIVE PROOF`)** | ✅ Live | Interactive WS disconnect simulator proving `GAPS: 0`, `DUPS: 0`, monotonic order, and catch-up time live in Engine Room |
| **Match Turning Point** | ✅ Live | Largest win-probability swing (`Δ Win Prob`, heuristic logistic estimate) linked straight to the decisive delivery |
| **Playwright E2E CI Suite** | ✅ Live | Desktop (`1440×900`) & mobile (`390×844`) PWA tests for reconnect recap, Ask citations, cycle reset, prediction settlement, and offline reload |

---

## Verified Test Results

### Public Production (`Render` + `Neon` + `Upstash Redis` + `Cloudflare Workers`)

```text
# 50-Client WS Load & 10-Client Reconnect Replay on Render (2026-12-27)
Run: 2026-12-27T08:51:03.123Z | rev=8253d45 | target=https://krikbuzz-pulse-api.onrender.com
Connected: 50/50. Listening for 10 seconds...
Instances serving sockets: api-1
Observed 4 unique live balls; 4 delivered to ALL 50 clients.
Worst-case fan-out spread across all clients: 87.5 ms (SLA: < 1000 ms)
Reconnect replay (10 clients from seq #15107): totalReplayed=40 | minPerClient=4 | gaps=0 | duplicates=0
Worst emission-to-receipt latency, conservative upper bound: 785 ms
```

*Separate December 26, 2026 sample:* 50/50 viewers received all 3 live deliveries (`231 ms` max spread, `726 ms` conservative emission-to-receipt upper bound), and 10 reconnecting viewers recovered ≥2 deliveries each with zero gaps/duplicates. *Separate local December 27, 2026 run (`rev=37fc3a8`, single instance):* 50/50 received all 4 deliveries (`59.2 ms` max spread), 10 returning viewers recovered 3 each with zero duplicates.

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

# Atomic Prediction Settlement & Turning-Point Citation
PREDICTED status=201 I1 O5 bucket=6-10
ORDER3_ATOMIC_SETTLED actual=6 points=10 settledAt=2026-12-24T15:13:15.080Z leaderboardRank=1 lbPts=10
TP_SEQ=4238 -> ASK={"toolsUsed":["get_turning_point"],"citations":[4238],"grounded":true,"verifierPassed":true}
```

---

## Try It Step by Step

1. **Miss an over (guest mode):** Open [Scripted Chase](https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/chase) → click **Open scripted chase** → click **Open live observer** in a second tab (or scan the QR code on your phone) → back on tab 1, click **Miss an over**. Compare **23 off 12** with **15 off 6** on reconnect, then click **View wicket #7**. Both screens show **8/1**.
2. **Live scoreboard & voice:** Open [Live Scoreboard](https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/scoreboard). Spot the **`BATTING`** vs **`YET TO BAT`** / **`BOWLING`** pills, toggle **`OFF | EN | HI`** for spoken commentary, or select any delivery pill / win-probability marker to jump to its commentary.
3. **Engine Room & Chaos Replay:** Press **`E`** (or open [`/#/engine`](https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/engine)). Inspect `commitMs`, `fanoutMs`, `catchupMs`, `local WS`, Redis mode, and AI circuit breaker state (`lastError`). Run **8s Chaos Replay Test** while live to verify `GAPS: 0`, `DUPS: 0`, and strictly monotonic order. In local Docker Compose, click **Open follower (api-2) ↗** to compare two server instances tracking the same `seq`.
4. **Ask AI (voice or text):** Open [Ask AI](https://krikbuzz-pulse.wadhwagungun09.workers.dev/#/ask). Enable **Spoken replies** if desired, tap the mic (English speech recognition, HTTPS/localhost), and ask *"Who is the top scorer?"* — click the cited ball to verify. Ask *"What is the weather?"* to verify the refusal guard.
5. **Predictions & offline PWA:** Sign in, pick an over bucket before the first ball locks the over, and track settlement on the leaderboard. After the PWA installs, toggle offline in DevTools, reload, and watch it restore from IndexedDB and automatically catch up on reconnect.

---

## Repository Structure

```text
krikbuzz-pulse/
├── .github/workflows/ci.yml       # Backend typecheck/build/Vitest + contract + 2-node load test + frontend + Playwright E2E
├── docker-compose.yml             # G1 demo: Postgres + Redis + api-1 (leader) + api-2 (follower)
├── ARCHITECTURE.md                # Trade-offs, data model & 3 walkthrough deep dives
├── CHANGELOG.md                   # Day-by-day engineering log
├── docs/
│   ├── API_CONTRACT.md            # Complete exact REST & WebSocket contract
│   ├── SCALING_100K.md            # Ordered bottleneck analysis: 50 → 100,000 fans
│   └── media/                     # mobile-scorecard.png + miss-an-over.webm
├── backend/                       # Express 5 + native ws + Prisma + Redis + Gemini
│   ├── prisma/                    # schema.prisma + migrations + seed.ts
│   ├── src/
│   │   ├── domain/                # Pure unit-tested rules: cricket, predictions, rateLimit
│   │   ├── realtime/              # catchupBuffer.ts + wsHub.ts
│   │   ├── ai/                    # gemini, commentary, moderation, askTools, numericVerifier, ask, inningsSummary
│   │   ├── simulator/             # Always-live 'demo' ball simulator (2.5s interval)
│   │   ├── routes/                # Exact contract endpoints + push + telemetry
│   │   └── lib/                   # prisma, redis dual-mode bridge, auth, push, telemetry
│   ├── scripts/loadtest-50.ts     # 50 concurrent WS clients <1000ms verifier
│   └── tests/                     # unit/ (Vitest) + contract/ (live endpoint suite)
└── frontend/                      # React 19 + Vite + Tailwind v4 + Offline PWA
    ├── public/                    # matchday.jpg, icon assets, sw-push.js
    └── src/
        ├── lib/                   # api.ts, wsClient.ts, offlineStore.ts, pushClient.ts, voiceCommentary.ts, useAskVoice.ts
        └── components/            # MatchdayHome, ScoreboardHero, BallFeed, ChartsPanel, PredictionsPanel, ChatPanel, AskPanel, EngineRoomDrawer
```

---

<details>
<summary><b>Exact Required API & WebSocket Contract</b> (click to expand)</summary>

| Endpoint / Channel | Contract |
| :--- | :--- |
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
Open `http://localhost:5173`. Compose starts Postgres (`:5432`), Redis (`:6379`), `api-1` (`:4000`, simulator ON), and `api-2` (`:4001`, simulator OFF — fans out via Redis pub/sub).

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

```bash
cd backend
npm test                  # 56 unit tests (cricket, predictions, CatchUpBuffer, verifier, rate limit, voice)
npm run test:contract     # Full REST + WS contract suite against TARGET_URL (use a test DB)
npm run loadtest          # 50 concurrent WS clients checking <1000ms spread
```

CI also runs `npm run test:season` against a disposable loopback database (simulator off) covering a wide opening an over, duplicate picks, 10/3 settlement, and 501 consecutive deliveries across REST and WS replay.

</details>

<details>
<summary><b>Test Logins & Environment Templates</b></summary>

Seeded by `backend/prisma/seed.ts` (always override passwords & `JWT_SECRET` in production):

| Role | Email | Default Dev Password |
| :--- | :--- | :--- |
| Admin | `admin@krikbuzz.live` | `Admin@Krikbuzz2026!` *(env: `ADMIN_PASSWORD`)* |
| Demo Fan | `fan@krikbuzz.live` | `Fan@Krikbuzz2026!` *(env: `DEMO_FAN_PASSWORD`)* |

Templates committed with zero secrets: [`backend/.env.example`](./backend/.env.example) · [`frontend/.env.example`](./frontend/.env.example).

</details>

<details>
<summary><b>Deployment Configuration</b></summary>

1. **PostgreSQL:** Neon free tier → `DATABASE_URL`
2. **Redis (optional, enables `G1`):** Upstash free tier → `REDIS_URL`
3. **LLM:** Google AI Studio free tier → `GEMINI_API_KEY` *(when rate-limited with `HTTP 429`, the circuit breaker seamlessly serves deterministic fallbacks and reports `lastError` in Engine Room)*
4. **Web Push:** Generate one persistent key pair with `npm run vapid:generate` in `backend/`, set `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` across all API instances, and verify `/api/push/vapid-public-key` returns `enabled: true`. *(On iOS Safari, tap **Share → Add to Home Screen** first.)*
5. **Backend (Render / Koyeb):** Root `backend/` · Build: `npm ci --include=dev && npm run build` · Start: `npm run prisma:migrate && npm start` · Keep-alive ping `/api/health` every 5 min.
6. **Frontend (Cloudflare Workers):** Root `frontend/` · Build: `npm ci && npm run build` · Leave `VITE_API_URL` and `VITE_WS_URL` empty for same-origin proxy · Deploy with `npx wrangler deploy` (or GitHub auto-deploy).

</details>

<details>
<summary><b>AI Usage Log</b></summary>

- **Architecture & Scaffolding:** Used Codex for interface design, replay and prediction changes, and integration testing. Used Google Antigravity for the Two-Phase Catch-Up Buffer, Numeric Citation Verifier, Prisma schema, CI workflow, Broadcast PWA UI, Engine Room audit, and test harness.
- **Verification & Ownership:** Every core invariant (`cricket.ts`, `predictions.ts`, `catchupBuffer.ts`, `numericVerifier.ts`, `rateLimit.ts`) is isolated as a small, pure, unit-tested TypeScript module reviewed line-by-line.
- **Runtime AI:** Google Gemini (`gemini-3.5-flash-lite`, configurable via `GEMINI_MODEL`) powers non-blocking ball commentary, hybrid chat moderation (`HTTP 422`), grounded `"Ask the Match"` **verified sentence selection**, and 3-highlight innings summaries. *(Note: `gemini-3.5-flash-lite` ignores custom `temperature`/`topK`/`topP` parameters, so exact-sentence verification enforces determinism.)*
- **Note on Win Probability:** Displayed win probability is a **heuristic logistic estimate** based on run rate, target, and wickets in hand — not a trained ML model.

</details>

---

<div align="center">

*Designed & built solo by [GungunW-0903](https://github.com/GungunW-0903) · MIT License © 2026*

</div>
