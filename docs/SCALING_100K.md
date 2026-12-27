# Scaling Playbook: 50 Fans → 100,000 Concurrent Fans

## What Works Today
- Verified domain correctness across cricket rules, predictions locking, `CatchUpBuffer` zero-gap replay, sliding-window rate limits, and anti-hallucination numeric checks.
- Single backend instance handles **50+ concurrent WebSockets** with sub-second fan-out (`scripts/loadtest-50.ts`).
- `docker-compose.yml` demonstrates **2 horizontal Node.js WS instances** (`api-1` simulator leader + `api-2` follower) synchronized via **Redis Pub/Sub (`G1`)**.

## Delivery budget

Measure serialized frame bytes on the deployed service. For example, a 12 KB scoreboard sent every 2.5 seconds to 100,000 clients requires roughly 480 MB/s of outbound traffic before transport overhead. The server serializes one snapshot per ball instead of asking every browser to fetch a scoreboard. At higher concurrency send compact deltas and occasional snapshots, distribute sockets across gateways, and monitor queued bytes, open file descriptors, event loop delay and end-to-end latency. A slow socket closes so it can replay from its last received sequence.

Completed commentary jobs and abandoned scripted-chase rooms are eligible for cleanup after 24 hours. The worker removes at most 500 completed jobs every ten minutes per instance. Commentary remains on the ball record. Pending and in-progress jobs remain available for recovery.

The simulator leader also enforces a rolling `Ball` retention window (`BALL_RETENTION_MAX`, default `25,000` completed-cycle deliveries — ~20+ hours / 350+ full cycles, keeping Postgres far below 512 MB indefinitely while preserving monotonic `seq`). When a client requests a sequence older than the retained prefix, REST `/balls` starts at the oldest retained delivery and WebSocket replay emits `match_reset` before streaming the retained window contiguously. REST and WebSocket replay both page in chunks of 128 deliveries. Before running a large multi-match production deployment, budget for storage, backups and a partitioned archive.

## Ordered Failure Analysis at 100,000 Concurrent Fans

| # | First Bottleneck | Why It Breaks | Concrete Fix |
|---|---|---|---|
| **1** | **WS Gateway Memory / FDs / JSON Serialization** | 100k TLS sockets exceed one container's memory and increase write scheduling and egress pressure. | Deploy 10–20 stateless WS gateway pods behind L4/L7 LB; serialize each ball JSON **once per match into a `Buffer`** and reuse across all sockets. |
| **2** | **Reconnect Thundering Herd on Postgres** | A mobile network blip dropping 40k clients triggers 40k simultaneous `WHERE seq > S` queries, exhausting the DB pool. | Add a **Redis Streams ring-buffer** (`XADD` / `XREVRANGE`) holding the last 500 balls per match to handle recent replays from memory; keep client **jittered exponential backoff** (`wsClient.ts`). |
| **3** | **Pub/Sub Fan-Out & LLM Rate Limits** | Broadcast amplification across pods and Gemini RPM limits under heavy `Ask` traffic. | Shard channels / migrate to NATS or Kafka; keep commentary generated **once per ball** asynchronously (already implemented); cache hot `Ask` queries by `(matchId, lastSeq, normalizedIntent)`. |
| **4** | **Write Contention on `Match.lastSeq` & Settlement** | Row lock contention if ingest rate rises and heavy synchronous prediction updates at over-end. | Single-writer match shard actor per `matchId`; settle predictions via async queued batch workers (`FOR UPDATE SKIP LOCKED`). |

## Honest Current Trade-Offs
- **Entity-Bound Verifier v2 scope:** `numericVerifier.ts` now validates both numeric existence (blocking invented numbers) *and* clause-level entity binding (blocking swapped stats between two players). Ask also requires the response to match complete precomputed facts before it can be shown.
- **Demo match looping:** `demo` runs 5-over innings (`MAX_OVERS_PER_INNINGS=5`) so judges can witness innings breaks, prediction settlements, `G2` 3-highlight summaries, and cycle resets quickly — while keeping `seq` strictly monotonic forever.
