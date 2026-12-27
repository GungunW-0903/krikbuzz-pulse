# API & WebSocket Contract Reference

Every required endpoint and WebSocket message shape kept **exact** for automated evaluator compatibility.

## REST Endpoints

| Method | Path | Auth | Request | Response |
|---|---|---|---|---|
| `GET` | `/api/health` | Public | — | `200` `{ "status": "ok" }` |
| `POST` | `/api/auth/signup` | Public | `{ email, password, name }` | `201` `{ "token", "user": { id, email, name, role: "fan" } }` |
| `POST` | `/api/auth/login` | Public | `{ email, password }` | `200` `{ "token", "user": { id, email, name, role } }` |
| `GET` | `/api/auth/me` | Bearer | — | `200` `{ "user": {...} }` |
| `GET` | `/api/matches` | Public | — | `200` `{ "matches": [ ...includes id="demo"... ] }` |
| `GET` | `/api/matches/:id` | Public | — | `200` `{ "match": MatchScoreboard }` |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Public | Query `since` (int) | `200` `{ "balls": BallEvent[], "lastSeq": int }` |
| `POST` | `/api/matches/:id/predictions` | Bearer | `{ innings, over, bucket: "0-5" \| "6-10" \| "11+" }` | `201` `{ "prediction": {...} }` (`409` if locked or duplicate) |
| `GET` | `/api/matches/:id/predictions/me` | Bearer | — | `200` `{ "predictions": [...] }` |
| `GET` | `/api/matches/:id/leaderboard` | Public | — | `200` `{ "leaderboard": [...] }` |
| `GET` | `/api/matches/:id/chat` | Public | — | `200` `{ "messages": [...] }` |
| `POST` | `/api/matches/:id/chat` | Bearer | `{ text }` | `201` `{ "message", "remainingQuota" }` · `429` rate limit (`5/10s`) · **`422`** moderation block |
| `POST` | `/api/matches/:id/ask` | Optional | `{ question }` | `200` `{ "answer", "grounded", "refused", "toolsUsed", "citations", "verifierPassed" }` |
| `POST` | `/api/matches/:id/simulate` | **Admin only** | `{ event?, count? }` (optional) | `200` `{ "simulated", "ball", "scoreboard" }` (`401` unauth, `403` fan) |
| `GET` | `/api/matches/:id/telemetry` | Public | — | `200` live p50/p95 latency, clients, replays, AI guardrails |
| `GET` | `/api/push/vapid-public-key` | Public | — | `200` `{ "enabled", "publicKey" }` |
| `POST` | `/api/push/subscribe` | Optional | `{ matchId, subscription }` | `201` `{ "subscribed": true }` (`503` if push disabled, `404` unknown match, `400` non-push host) |
| `DELETE` | `/api/push/unsubscribe` | Public | `{ endpoint }` | `200` `{ "subscribed": false }` |
| `POST` | `/api/chases` | Public | — | `201` `{ "matchId": "chase-<uuid>" }` (creates isolated 7-delivery scripted chase room) |
| `POST` | `/api/chases/:id/play` | Public | — | `200` `{ "lastSeq": 7 }` (plays scripted over at 1.4s/ball; `404` if expired/invalid) |

## WebSocket Contract

- **URL:** `/ws?matchId=<id>&since=<seq>` (native WebSocket — *not* Socket.IO)
- **Server → Client JSON Messages:**
  - Ball frame (replayed or live): `{ "type": "ball", "seq": <monotonic int>, "ball": {...}, "scoreboard"?: {...}, "replayed"?: true }`. Live frames carry the full scoreboard. Replay frames carry stored ball data and the client refreshes the scoreboard once after catch-up.
  - Connected ack after catch-up finishes: `{ "type": "connected", "matchId", "instanceId", "replayedCount", "lastSeq", "serverTime" }`
  - Async commentary patch: `{ "type": "commentary", "seq", "commentary", "source": "gemini" | "fallback" }`
  - Chat broadcast: `{ "type": "chat", "message": {...} }`
  - Leaderboard settlement: `{ "type": "leaderboard", "matchId", "leaderboard": [...], "settledOver"?: {...} }`
  - Innings summary (`G2`): `{ "type": "innings_summary", "matchId", "cycle", "summary": { headline, highlights: [3 items] } }`
  - Demo loop cycle reset (`seq` stays monotonic!): `{ "type": "match_reset", "matchId", "seq", "cycle", "resultText" }`
- A retention reset also carries `reason: "history_pruned"`. Its `seq` is one less than the oldest retained delivery. A scoreboard with `freeHitNext: true` indicates that the batting side has a free hit pending.
- **Client → Server JSON Messages (optional):**
  - `{ "type": "ping" }` → `{ "type": "pong", "serverTime" }`
  - `{ "type": "sync", "since": <seq> }` → streams missed balls after `seq`
