# Scaling Playbook: 50 Fans → 100,000 Concurrent Fans

## What Works Today
- Verified domain correctness across cricket rules, predictions locking, `CatchUpBuffer` zero-gap replay, sliding-window rate limits, and anti-hallucination numeric checks.
- Single backend instance handles **50+ concurrent WebSockets** with sub-second fan-out (`scripts/loadtest-50.ts`).
- `docker-compose.yml` demonstrates **2 horizontal Node.js WS instances** (`api-1` simulator leader + `api-2` follower) synchronized via **Redis Pub/Sub (`G1`)**.

## Ordered Failure Analysis at 100,000 Concurrent Fans

| # | First Bottleneck | Why It Breaks | Concrete Fix |
|---|---|---|---|
| **1** | **WS Gateway Memory / FDs / JSON Serialization** | 100k TLS sockets exceed one container's memory and single-threaded `JSON.stringify` loop. | Deploy 10–20 stateless WS gateway pods behind L4/L7 LB; serialize each ball JSON **once per match into a `Buffer`** and reuse across all sockets. |
| **2** | **Reconnect Thundering Herd on Postgres** | A mobile network blip dropping 40k clients triggers 40k simultaneous `WHERE seq > S` queries, exhausting the DB pool. | Add a **Redis Streams ring-buffer** (`XADD` / `XREVRANGE`) holding the last 500 balls per match so 99.9% of reconnect replays hit RAM; keep client **jittered exponential backoff** (`wsClient.ts`). |
| **3** | **Pub/Sub Fan-Out & LLM Rate Limits** | Broadcast amplification across pods and Gemini RPM limits under heavy `Ask` traffic. | Shard channels / migrate to NATS or Kafka; keep commentary generated **once per ball** asynchronously (already implemented); cache hot `Ask` queries by `(matchId, lastSeq, normalizedIntent)`. |
| **4** | **Write Contention on `Match.lastSeq` & Settlement** | Row lock contention if ingest rate rises and heavy synchronous prediction updates at over-end. | Single-writer match shard actor per `matchId`; settle predictions via async queued batch workers (`FOR UPDATE SKIP LOCKED`). |

## Honest Current Trade-Offs
- **Entity-Bound Verifier v2 scope:** `numericVerifier.ts` now validates both numeric existence (blocking invented numbers) *and* clause-level entity binding (blocking swapped stats between two players). Ambiguous multi-player sentences without clause separators still fall back to Layer A existence checking; future hardening can move to structured slot templates exclusively.
- **Demo match looping:** `demo` runs 5-over innings (`MAX_OVERS_PER_INNINGS=5`) so judges can witness innings breaks, prediction settlements, `G2` 3-highlight summaries, and cycle resets quickly — while keeping `seq` strictly monotonic forever.
