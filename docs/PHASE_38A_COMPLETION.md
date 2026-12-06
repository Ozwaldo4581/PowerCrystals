# Phase 38A completion

## Starting revision

The clean `work` checkout and GitHub `main` both pointed to `4ac93346b10356927bd83528cc07708f9412d5bd`, the Phase 37C merge. The local `origin/main` tracking ref still pointed to `bbc859f` and was refreshed before creating `codex/phase-38a-multiplayer-connectivity`. [Phase 37C merge](https://github.com/Ozwaldo4581/PowerCrystals/pull/29) · [Phase 37C verification](PHASE_37C_COMPLETION.md)

Implementation revision `755a39488c01c03d96a3073de089af4c4bd8059b`. [Implementation commit](https://github.com/Ozwaldo4581/PowerCrystals/commit/755a39488c01c03d96a3073de089af4c4bd8059b)

## Hosting and architecture

The standalone browser client uses the `power-crystals-poc` Cloudflare Worker. The Worker validates origins and routes each invitation to a separate Durable Object, which owns both seats and the shared counter. The Wrangler configuration enables `workers.dev`, serves the static client separately from the room API, and provisions the `Room` class with an initial `new_sqlite_classes` migration. [Wrangler configuration](../multiplayer-poc/wrangler.jsonc) · [Cloudflare Durable Objects setup](https://developers.cloudflare.com/durable-objects/get-started/) · [Cloudflare configuration reference](https://developers.cloudflare.com/workers/wrangler/configuration/)

The registered account subdomain is `powercrystals.workers.dev`. The expected public URL is `https://power-crystals-poc.powercrystals.workers.dev`. Wrangler will report the actual URL during the user's first deployment.

Workers Free includes 100,000 Worker requests, 100,000 Durable Object requests, 13,000 GB-s of Durable Object compute, five million SQLite row reads and 100,000 row writes per day, plus 5 GB of total Durable Object storage. Daily limits reset at 00:00 UTC. Actual usage depends on the mix of operations and account activity. [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) · [Dashboard usage checks](../multiplayer-poc/README.md#workers-free-allowances-and-usage)

## Room protocol and state

| Entry point | Purpose |
| --- | --- |
| `POST /api/rooms` | Generate a 96-bit invitation code, create a room and issue the Player 1 credential. |
| `POST /api/rooms/<code>/join` | Claim Player 2 in an existing room and issue a separate credential. |
| `/api/rooms/<code>/socket` | Upgrade to WebSocket for authentication, readiness, turns, presence and closure. The deployed HTTPS site uses WSS. |

Each WebSocket message carries `v: 1`. Clients send `auth` with the private token, `ready` with a boolean, `turn` with an action ID and expected revision, or `leave`. The room sends `authenticated`, `snapshot`, `ack`, `error`, and `closed` messages. Each snapshot includes creation and last activity timestamps, lifecycle and revision, both seats' presence and readiness, and the shared counter and active seat. The 256-bit tokens travel in the seat-claim response and the private authentication exchange. The browser saves its token under a key scoped to the backend origin, and the room stores its hash. [Worker routing](../multiplayer-poc/src/worker.js) · [Room implementation](../multiplayer-poc/src/room.js)

The room persists a versioned record in SQLite-backed Durable Object storage. Both connected players must be ready before Player 1 can take the first turn. A valid action from the active seat increments the counter, switches the active seat and advances the revision. The room writes state before acknowledging the action or broadcasting the new snapshot. The server uses bounded deduplication to acknowledge a committed retry without incrementing again. It rejects out-of-turn actions, stale revisions, invalid messages and actions from sockets that have lost ownership.

Hibernatable sockets use `acceptWebSocket` and per-socket attachments to recover identity and ownership when the object is reconstructed. Disconnect preserves the seat, readiness, revision and progress. The room pauses turns until both players are connected and ready. Reconnect uses the private seat credential and replaces any previous connection. The browser keeps only its current room credential in a dedicated storage namespace and bounds reconnect retries. [Cloudflare WebSocket hibernation](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) · [Cloudflare server example](https://developers.cloudflare.com/durable-objects/examples/websocket-hibernation-server/)

Successful creation, joining, authentication, readiness changes and turns reset the 24-hour inactivity deadline. Idle connections, network disconnects and rejected messages leave the deadline in place. The alarm deletes the state and credentials, closes connected clients and retains a reason-only closure marker for up to 24 more hours. Cleanup then deletes the alarm and all remaining storage. **Leave Room** closes the room and invalidates both seats immediately. [Cloudflare storage cleanup](https://developers.cloudflare.com/durable-objects/best-practices/access-durable-objects-storage/)

The origin allowlist applies to HTTP room requests and WebSocket upgrades. The implementation uses separate private seat credentials, bounds messages and action rates, and limits room records. Browser storage can be blocked or partitioned, and cleared credentials require a fresh room. The public API remains subject to abuse, quota exhaustion and outages. [External origins and browser storage](../multiplayer-poc/README.md#external-origin-and-itchio-package) · [Troubleshooting](../multiplayer-poc/README.md#what-happens-to-a-room)

## Verification

| Milestone | Status |
| --- | --- |
| Implementation | Complete for review |
| Local runtime and browser checks | Passed |
| Public Worker deployment | Pending user deployment |
| Two participants on separate internet connections, including itch.io | Pending live checklist |
| Actual account-level Workers Free usage | Pending post-deployment dashboard inspection |

### Local connectivity

| Check | Executed result |
| --- | --- |
| Locked dependencies and bundle | `npm ci` and Wrangler 4.171.0 `deploy --dry-run` passed. The bundle includes four static assets and the Room Durable Object binding. |
| Cloudflare Worker runtime | `npm test` passed all 19 tests against the actual Worker and SQLite-backed Durable Object in local workerd. Coverage includes concurrent joins and turns, persistence before acknowledgement, a lost acknowledgement retry, seat replacement, origin enforcement, and alarm cleanup. |
| Object reconstruction | Cloudflare's test API forcibly evicted the object and verified a new instance resumed both existing hibernatable sockets with their attachments and persisted state. Natural hibernation on the deployed service remains a live check. |
| Standalone browser | `npm run test:browser` passed all three Chromium scenarios with zero uncaught page errors. At 1366×768 and 390×844, independent contexts verified keyboard access, copying the invite, room state convergence, refresh, reopen, network interruption, manual reconnect and Leave. The expiration scenario ran at 320×568. |
| External HTTPS origin | A local cross-origin iframe used the real Worker over HTTPS and WSS. With browser storage deliberately denied, the session recovered while its page remained open. The iframe also exercised the clipboard selection fallback. |
| Transport stress and live diagnostic rehearsal | A local Wrangler run exercised 20 rooms, 160 overlapping join attempts and 260 competing turn actions with one winning seat claim and one committed turn per room. The documented out-of-turn diagnostic separately returned `out_of_turn` in independent Chromium contexts with one counter increment. |
| itch.io ZIP | Verified archive integrity, four files at the root including `index.html`, and byte-for-byte parity with `public/`. The separate itch.io upload is a live check. |

### Production game

The production catalogue verified all 487 definitions, including 471 ordinary cards, five named generated forms, and 11 reserved Rival Specials. All 2,557 deterministic expansion tests passed. Vite 7.3.8 built 220 modules, and the build contains no proof-of-concept assets. All additions are in `multiplayer-poc/` and this report.

The built game reported 548 passes and the same 12 historical failures across the 32 Chromium verification suites, with zero uncaught errors. The 14 Phase 36 and 26 Phase 37 through 37C focused browser checks passed. [Historical failure IDs](PHASE_37C_COMPLETION.md#regression-verification)

## Deploy and verify

The [deployment README](../multiplayer-poc/README.md) includes exact Windows PowerShell commands for local development and deployment, the external HTTPS origin allowlist, the separate itch.io ZIP, dashboard checks, troubleshooting and service removal. Run the [live checklist](../multiplayer-poc/README.md#live-verification-checklist) after deployment. It covers a friend on a separate network, 20 alternating turns, 15 minutes of inactivity, reconnection, reopening both browsers, the actual itch.io iframe and free-tier usage. Live results determine infrastructure acceptance for Phase 38A.
