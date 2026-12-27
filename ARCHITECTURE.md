# Architecture — Krikbuzz Pulse

## High-Level System Diagram

```mermaid
flowchart LR
  subgraph Client["Mobile-First PWA (React + Vite + Cloudflare Workers)"]
    UI["Broadcast Control Room UI"]
    IDB["IndexedDB Ball Cache + SW"]
    Voice["Web Speech API + Web Push"]
  end

  subgraph Edge["Node.js Backend Instances (G1: api-1 & api-2)"]
    API["Express REST API\n(Exact Evaluator Contract)"]
    WS["Native ws Hub\n(/ws?matchId=<id>&since=<seq>)"]
    BUF["Two-Phase Catch-Up Buffer\n(Zero-Gap, Zero-Dup Replay)"]
    SIM["Ball Simulator\n(always-live demo, 2.5s interval)"]
    MOD["Rate Limit (5/10s) +\nHybrid AI Moderation (422)"]
    CMT["Async Non-Blocking\nCommentary Worker"]
    RAG["SQL Tool Engine +\nNumeric Citation Verifier"]
  end

  subgraph Data["Persistent & Pub/Sub Layer"]
    PG[("PostgreSQL (Neon)\nSource of Truth")]
    RD[("Redis (Upstash)\nPub/Sub + Rate-Limit ZSET")]
    LLM["Google Gemini API\n(Circuit Breaker + Fallback)"]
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

## Data Model (PostgreSQL via Prisma)

- **`User`**: `id`, `email` (unique), `name`, `passwordHash` (bcrypt), `role` (`fan` | `admin`). Signup always enforces `fan`.
- **`Match`**: `id` (includes `"demo"`), `status` (`live` | `innings_break` | `completed`), `cycle`, `cycleStartSeq`, `currentInnings`, `lastSeq` (strictly monotonic across cycles), `target`, `resultText`.
- **`Ball`**: `UNIQUE(matchId, seq)`, indexed on `(matchId, cycle, innings, over)`. Stores exact cumulative snapshot (`inningsRuns`, `inningsWickets`, `oversDisplay`, `runRate`), delivery flags (`isLegal`, `extraType`, `isWicket`), `commitMs`, and async `commentary` + `commentarySrc`.
- **`CommentaryJob`**: Durable transactional outbox table (`UNIQUE(matchId, seq)`, FK to `Match` with `onDelete: Cascade`) written inside the same Postgres transaction as the `Ball` row so async commentary generation survives process crashes and never blocks live WS fan-out.
- **`Prediction`**: `UNIQUE(matchId, cycle, userId, innings, over)` guarantees one prediction per fan per over at the database layer. Settled automatically when over finishes (`10` exact / `3` adjacent / `0` far).
- **`ChatMessage`**: Persisted only after passing both sliding-window rate limit (`5 / 10s`) and hybrid AI moderation (`HTTP 422` on abuse).
- **`InningsSummary`**: `UNIQUE(matchId, cycle, innings)` storing headline + exactly 3 highlights (`G2`).
- **`PushSubscription`**: Stores Web Push VAPID endpoints for wicket alerts (stale `404`/`410` subscriptions pruned automatically).

---

## Walkthrough Deep Dive #1: How a Reconnecting Fan Gets Missed Balls

A naive implementation queries Postgres for `seq > S`, sends those rows, and *then* attaches the socket to live broadcasts. If ball `S+3` commits during the DB query, the fan **permanently misses `S+3`** (or receives duplicates if queried again).

**Our solution — `CatchUpBuffer` (`backend/src/realtime/catchupBuffer.ts`):**
1. Client reconnects to `/ws?matchId=demo&since=S`.
2. Hub **first registers** the socket's `CatchUpBuffer(S)` into the match room listener (`mode = "catching_up"`). Any live ball arriving during the DB read is appended to `staging[]` instead of sent out-of-order.
3. The hub captures the current sequence H after subscribing. It reads up to 128 balls per query with `WHERE matchId = :id AND seq > S AND seq <= H ORDER BY seq ASC`, moving S forward after each batch.
4. **Phase 1 (`replayFromDb`)** streams missed DB rows strictly in order and tracks `highestSentSeq`.
5. **Phase 2 (`flushToLive`)** sorts `staging[]` by `seq`, drops anything `<= highestSentSeq` (deduplicating overlap), emits the remaining frames, and flips `mode = "live"`.
6. **Looping demo match safety:** When the demo match finishes Innings 2 and restarts, `cycle` increments and `cycleStartSeq` advances, while `seq` **never resets backwards**. Reconnecting clients stay monotonic. If their cursor predates retained history, the hub sends a reset carrying the retained boundary before replay.

---

## Walkthrough Deep Dive #2: How We Stop the AI from Inventing Stats

1. **Non-blocking commentary via transactional outbox (`M6a`)**: The simulator atomically persists the `Ball` row + a `CommentaryJob` outbox row inside one Prisma transaction and broadcasts one shared scoreboard snapshot with the live `ball` frame before waiting for commentary. An async outbox worker passes *only* that delivery's fact JSON to Gemini and pushes a `{ type: "commentary", seq, commentary, source }` patch later. If Gemini times out or rate-limits, a deterministic ball-only fallback runs and a circuit breaker opens for 30s.
2. **Tool-calling SQL RAG (`M6b`)**: For `"Ask the match"`, the LLM **never computes math over raw ball logs**. Intent selection runs read-only aggregation tools (`get_top_scorers`, `get_top_bowlers`, `get_over_breakdown`, `get_wickets`, `get_player_stats`, `get_partnerships`, `get_match_summary`) directly against Postgres-derived state.
3. **Out-of-scope refusal**: Historical, external, or unrecorded queries (weather, speed gun, IPL trivia, future overs) are deterministically refused before calling the LLM.
4. **Post-generation Entity-Bound Numeric Citation Verifier v2 (`numericVerifier.ts`)**: Layer A verifies every numeric token in the LLM's draft exists in the authoritative tool output JSON (catching invented stats). Layer B splits the draft into entity-scoped clauses and ensures numbers cited next to a player name actually belong to that player (catching swapped player stats!). The final check only permits complete sentences copied from the server-computed answer. This also catches a correct number attached to the wrong metric. Rejected drafts increment the verifier counter and return the computed text with clickable ball `seq` citations.

---

## Walkthrough Deep Dive #3: What Breaks First at 100,000 Fans?

Ranked in order of failure:
1. **Single-node WebSocket RAM, CPU & file descriptors**: 100k TLS WS connections exceed one container's memory/FD budget and single-threaded JSON serialization loop.
   - *Fix*: Run 10–20 stateless WS gateway pods behind a Layer-4/7 load balancer (ALB / Envoy), share pre-serialized JSON buffers per broadcast frame (serialize once per match, not 100k times!).
2. **Reconnect thundering herd hitting Postgres**: If a brief blip drops 50k fans and all hit `/ws?since=S` simultaneously, 50k identical DB range queries saturate Postgres.
   - *Fix*: Maintain a **Redis Streams / ring-buffer hot cache** of the last 500 serialized balls per match (`XREVRANGE`), serving recent reconnects from memory with Postgres fallback, plus jittered exponential backoff on the client (already implemented in `wsClient.ts`).
3. **Broadcast fan-out amplification & LLM rate limits**:
   - *Fix*: Shard Redis Pub/Sub channels or migrate to NATS/Kafka; keep LLM commentary generated **once per ball** (already decoupled!), never per viewer; cache hot `"Ask the match"` questions by normalized intent + `lastSeq`.
4. **Write contention on `Match.lastSeq` / `Prediction` settlement**:
   - *Fix*: Move ball ingestion to a single-writer match shard worker (actor model per `matchId`), and settle predictions asynchronously via a background batch job rather than blocking the delivery write path.

## Key Engineering Trade-Offs
- **Native `ws` vs Socket.IO**: Native `ws` strictly honors the raw WebSocket contract `/ws?matchId=<id>&since=<seq>` with lower framing overhead. Trade-off: we wrote ~90 lines of clean reconnect/heartbeat logic ourselves (`wsClient.ts`).
- **Dual-mode Redis Bridge**: Real Redis Pub/Sub + ZSET rate limiting activates whenever `REDIS_URL` is set (`docker-compose` / Upstash). In-memory fallback guarantees zero crashes on minimal local or single-node dev setups.
- **Deterministic SVG charts vs Recharts**: Hand-built SVG Momentum Worm and Manhattan Chart cut frontend bundle weight, load instantly offline, and are trivial to explain during the walkthrough.
