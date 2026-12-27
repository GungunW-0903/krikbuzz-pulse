# Krikbuzz Pulse submission review

Reviewed December 27, 2026. The strongest part of this project is the experience of coming back to a match. A fan can see how the chase changed, inspect the wicket they missed, and compare their recovered score with a live observer. Lead the submission with that experience. The engineering behind it gives the judges something concrete to investigate.

## What I verified

| Area | Evidence |
| --- | --- |
| Public guest experience | Fresh Chrome sessions at 1440 × 900 and 390 × 844 both received live deliveries. On the deployed site, a separate observer reached 8/1 while the returning fan saw seven recovered deliveries, eight runs, one wicket, and the change from 23 off 12 to 15 off six. |
| Offline | After a successful visit, the public site reloaded offline and showed a timestamped saved scorecard. Local browser tests also verified reconnection. |
| Builds and domain logic | Both production builds passed. All 55 unit tests passed. |
| Contracts | On a fresh local PostgreSQL database, all four contract suites passed, including auth and roles, chat moderation and rate limits, scoring and voiding predictions, the scripted chase, and 501 consecutive deliveries across cycles through REST and WebSocket. |
| Desktop and mobile journeys | 13 Playwright cases passed. The desktop keyboard case is deliberately skipped in the mobile project. The old local failure artifact concerns an ambiguous text selector. The current keyboard case passed. |
| Fan-out | On one local API instance, all 50 clients received all four sampled live deliveries. Worst arrival spread was 59.2 ms. The conservative emission-to-receipt upper bound was 63 ms. Ten reconnects recovered three deliveries each with zero gaps or duplicates. This was a ten-second local sample. |
| Published source | GitHub's public main revision was `0f5d31f`. It contains the reviewed branch commit `37fc3a8`. All three main CI jobs passed, including the backend job configured to exercise a Redis follower. [Public CI run](https://github.com/GungunW-0903/krikbuzz-pulse/actions/runs/52079460801) |

## Fix before the submission

### 1. Give the evaluator an unambiguous URL

The public UI works. Its browser requests go directly to Render for both REST and WebSocket. On the **frontend** hostname, both `/api/health` and `/api/matches/demo` returned HTTP 200 with the app's HTML, even with an explicit JSON Accept header. The Render health URL returned the correct JSON. A judge pasting the frontend origin into an API evaluator would see a successful HTTP status followed by a JSON parse failure.

For a two-URL submission, put **Open the match** and **API base for automated checks** side by side and give the exact WebSocket URL. If the submission takes a single base URL, finish the Worker proxy and release it with the frontend configured to use that origin. The local Worker file is untracked and its Wrangler configuration is modified. Public main still has the static-assets configuration. A release check should parse the health JSON, open a socket on the advertised host, observe its acknowledgement and a new delivery, then run the guest chase in a fresh browser. [Frontend](https://krikbuzz-pulse.wadhwagungun09.workers.dev) · [API health](https://krikbuzz-pulse-api.onrender.com/api/health) · [Public Worker configuration](https://github.com/GungunW-0903/krikbuzz-pulse/blob/0f5d31f/frontend/wrangler.jsonc)

### 2. Show the score as soon as it arrives

On one public guest visit, the match response arrived about 3.3 seconds after navigation. The scoreboard became visible at 6.0 seconds, just after the leaderboard finished. The initial desktop and mobile samples showed the board at roughly 6.1 and 10.3 seconds respectively. These are individual observations. The code explains an avoidable part of the delay. It stores the scoreboard immediately, then awaits delivery history, chat and leaderboard before clearing the loading flag that hides the board.

Render a usable scoreboard after the match response and let the other panels load independently. Verify this by deliberately delaying the leaderboard in a browser test and asserting the score and chase equation are already visible. Also make a failed first visit tell a fan when to retry. The current message asks them to make sure the backend is running. [Initial hydration](../frontend/src/App.tsx#L213) · [Loading gate](../frontend/src/App.tsx#L801)

### 3. Make the README's claims as precise as its tests

* Replace the headline “Zero-Hallucination” with the specific promise that Ask answers use verified match facts and link to deliveries. Ask checks exact computed text. Free-form ball commentary has narrower number and outcome checks. In the public feed I saw a dot described as “beating” the batter. The recorded outcome establishes a dot ball, while the shot detail is unrecorded. [Ask verification](../backend/src/ai/ask.ts) · [Commentary checks](../backend/src/ai/commentary.ts)
* State the replay retention boundary alongside the zero-gap result. A client older than the retained history receives a reset and the retained deliveries. Give the returning fan an explicit message when an earlier part of their absence has expired. Add an integration case for that sequence covering REST, WebSocket and the recap. [Replay implementation](../backend/src/realtime/wsHub.ts) · [Current reset handling](../frontend/src/App.tsx#L561)
* Use 2.5 seconds for the configured simulator interval. Identify the measured 50-viewer environment, revision, sample duration and date. Keep 100,000 viewers in the scaling-design discussion. Remove the promise that the entire database stays below 512 MB indefinitely. The ball cleanup bounds one part of storage, while fan accounts, chat and other records have separate growth patterns. [Deployment config](../render.yaml) · [Scaling notes](SCALING_100K.md)
* Move the header latency figure into Engine Room or label it as a clock-dependent estimate. I saw **1 ms** on the public masthead. The client clamps negative and sub-millisecond clock differences to 1 ms. Use the clock-bounded load-test result when discussing latency with judges. [Browser measurement](../frontend/src/App.tsx#L398)

## Frontend and cricket details

| What a judge experiences | Recommended change | Acceptance check |
| --- | --- | --- |
| The oversized score, team colours, stadium and player table read well on desktop. The mobile bottom navigation keeps Feed, Charts, Predict, Chat and Ask within reach. | Preserve this visual identity. Give the runs-needed equation more prominence and move cycle, server and sequence detail into Engine Room where practical. Keep delivery IDs on citations. | Someone seeing the app for the first time can say who is batting and what they need in five seconds. |
| At 390 px the page fit. At a configured 320 px mobile viewport the layout expanded to 369 px, with the Join button's right edge near 368 px. Several mobile header controls measured only 30–36 px wide and 32 px high. | Compact the narrow header, group secondary actions, and enlarge the interactive hit areas. Reduce the height of the chase invitation while keeping it easy to find. | No sideways pan or automatic scale-down at 320, 360 and 390 px. Voice, alerts and navigation remain easy to tap. |
| The temporary over-complete card inserts a full row above the score, then disappears after 6.5 seconds. The event flash also uses an assertive announcement. | Place the over recap below the score or in reserved space. Use one concise live announcement per important event. | Watch an over finish while navigating by keyboard and with a screen reader. The score stays put and routine deliveries do not interrupt the reader. [Layout](../frontend/src/App.tsx#L790) · [Event announcement](../frontend/src/components/ScoreboardHero.tsx#L89) |
| The turning-point chip showed an over and a signed percentage. A viewer could not tell from the chip which innings or team the swing belonged to. | Use a short label such as “Innings 1 · IND +5 percentage points” and retain the jump to commentary. | The chip, chart and Ask answer identify the same delivery and the same team's change. [Scoreboard](../frontend/src/components/ScoreboardHero.tsx) |
| The simulator generates no-balls, but carries no free-hit state into the following delivery. It can select a caught, bowled or lbw wicket immediately afterward. | If using T20 playing conditions, implement the free hit and show it on the scorecard. If the five-over fixture intentionally uses simplified rules, say which rules apply. | Test no-ball → wide → free hit, restricted dismissals, and the return to normal play. [Delivery generator](../backend/src/domain/cricket.ts#L231) · [ICC clause 21.19](https://www.icc-cricket.com/news/mens-t20i-match-clause-21-no-ball) |

## What to put in front of judges

**Suggested README opening**

> **Miss an over? See exactly what changed.**
>
> Krikbuzz Pulse is a simulated live cricket match centre. Pause a chase at 23 needed off 12, let a second screen follow it live, then reconnect. See the new equation, the runs and wicket you missed, and the delivery that explains it. Try it as a guest.

Follow that with the live link, API base, a current phone screenshot and a short captioned recording of the complete chase. A local WebM already exists in the ignored Playwright results directory. Review and trim it, then publish an accessible copy and verify the link while signed out. Move the feature matrix and architecture diagrams below the walkthrough. Replace the “Typical Submission” column with measured results from your own tests. Keep the AI usage log and trade-offs for judges who want to go deeper.

**One addition worth building:** give the chase a **Watch on my phone** QR code generated from its existing observer link. Keep the current same-device link beside it. A judge can hold the live observer while the presenter disconnects the laptop. The two people can then compare 8/1 on their own screens. This adds a memorable interaction using a capability the project already has.

| Time | Demonstration |
| --- | --- |
| 0–15 seconds | Open the guest chase. Point out “23 off 12.” Give the judge the observer screen. |
| 15–35 seconds | Select **Miss an over**. Let the observer follow the deliveries while the presenter screen is paused. |
| 35–55 seconds | Read the recovered equation and eight-run, one-wicket recap. Open **View wicket #7**. Both screens agree on 8/1. |
| 55–90 seconds | Return to the regular match centre. Ask “What changed the match?” and open a citation. If asked how replay works, show Engine Room and the measured load result. |

## Remaining sign-off

The official judging brief and submission form were absent from this checkout. Map each required item to a public URL, test or demo step, especially the accepted number of URLs, required video length and submission revision. Device-delivered wicket notifications, physical iPhone installation, actual Hindi speech output, and a screen-reader walkthrough still need real-device verification. The automated push test covers restoration of subscription state. Production received ordinary guest traffic during this review. The load and account-writing tests used a disposable local database.
