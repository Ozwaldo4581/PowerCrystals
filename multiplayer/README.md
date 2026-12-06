# Power Crystals private multiplayer

The production game uses a separate Cloudflare Worker named `power-crystals-pvp` on Workers Free. Each invitation routes to its own SQLite-backed Durable Object, which runs the shared Power Crystals rules and holds two authenticated seats. The Worker serves the room API. The game itself runs from the usual itch.io HTML build or a direct HTTPS frontend. The [Phase 38A connectivity prototype](../multiplayer-poc/README.md) remains available at its own Worker. [Worker configuration](wrangler.jsonc) · [Phase 38 completion and verification](../docs/PHASE_38_FINAL_COMPLETION.md)

| Setting | Value |
| --- | --- |
| Cloudflare account subdomain | `powercrystals.workers.dev` |
| Production Worker | `power-crystals-pvp` |
| Expected backend origin | `https://power-crystals-pvp.powercrystals.workers.dev` |
| Room binding and first migration | `ROOMS` binds `Room`, created with `new_sqlite_classes` in migration `v1` |

## Test locally on Windows

Use Node.js 22.12 or later and npm 10 or later. Open PowerShell in the repository root. Run the production Worker and set its local allowlist for Vite development and preview.

```powershell
Set-Location .\multiplayer
npm.cmd ci
npx.cmd wrangler dev --ip 127.0.0.1 --port 8787 --var "ALLOWED_ORIGINS:http://127.0.0.1:5173,http://127.0.0.1:4173"
```

In a second PowerShell window at the repository root, set the backend origin for the development build.

```powershell
npm.cmd ci
$env:VITE_MULTIPLAYER_ORIGIN = 'http://127.0.0.1:8787'
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open `http://127.0.0.1:5173` in two separate browser profiles. A normal window and an incognito window also work for a session while both stay open. Create a room in one profile, give the other profile the invitation code, then select a legal saved deck and confirm readiness in both profiles. To check a production build locally, run `npm.cmd run build` with the same environment variable and then `npm.cmd run preview -- --host 127.0.0.1 --port 4173 --strictPort`. Keep the Worker running for either frontend. Use a fresh test room for disposable checks.

Run the engine checks, production Worker integration tests, and a non-publishing bundle check from `multiplayer`.

```powershell
npm.cmd run test:engine
npm.cmd test
npx.cmd wrangler deploy --dry-run
```

With the root project dependencies installed from the walkthrough, install Chromium and run the production browser checks from `multiplayer`. The test builds its own frontend and starts an isolated local Worker.

```powershell
npx.cmd playwright-core install chromium
npm.cmd run test:browser
```

## Deploy the backend on Windows

After merging, start PowerShell in your local Power Crystals repository. Pull the merged revision, install the locked dependencies, and authenticate through Wrangler's browser flow.

```powershell
git switch main
git pull --ff-only
Set-Location .\multiplayer
npm.cmd ci
npx.cmd wrangler login
npx.cmd wrangler whoami
```

In **Workers & Pages**, verify that this account owns `powercrystals.workers.dev` and uses Workers Free. Configure the frontend origins in `vars.ALLOWED_ORIGINS` in `wrangler.jsonc` before testing from those sites. Keep the Worker name at `power-crystals-pvp`. Then deploy from the same directory. [Wrangler authentication](https://developers.cloudflare.com/workers/wrangler/commands/general/) · [Workers subdomain setup](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)

```powershell
npx.cmd wrangler deploy --dry-run
npx.cmd wrangler deploy
```

Wrangler should print the expected backend origin above and the SQLite room binding. Record the deployment version ID and reported startup time. A visit to the bare backend URL returns a JSON 404 because the frontend is hosted separately. Verify the deployment by creating and joining a room from an allowlisted game page. [Wrangler deployment commands](https://developers.cloudflare.com/workers/wrangler/commands/workers/)

## Configure the frontend and package for itch.io

`VITE_MULTIPLAYER_ORIGIN` is a build-time variable. The default is the production backend origin above. Use the backend's scheme, host and optional port. HTTPS pages use HTTPS for room creation and joining and WSS for authenticated gameplay. The HTTP and WS configuration in the local walkthrough is for loopback development.

From the repository root, build the game and place the contents of `dist` at the root of the ZIP.

```powershell
npm.cmd ci
$env:VITE_MULTIPLAYER_ORIGIN = 'https://power-crystals-pvp.powercrystals.workers.dev'
npm.cmd run build
Compress-Archive -Path '.\dist\*' -DestinationPath '.\power-crystals-itch.zip' -Force
Remove-Item Env:VITE_MULTIPLAYER_ORIGIN
```

Check that the archive contains `index.html` and its `assets` directory at the root. The build uses relative paths for subdirectory hosting. In the itch.io project, select **HTML Game**, upload the ZIP, and choose playback in the browser. Test a private upload or the unpublished project preview before replacing the current release. [Vite build configuration](../vite.config.js) · [itch.io HTML5 upload guide](https://itch.io/docs/creators/html5)

### Allow the actual game iframe origin

Open the embedded game on itch.io and open DevTools. In the Console, select the game iframe as the execution context and evaluate `self.origin`. The request's `Origin` header in the Network tab can confirm which origin the game actually sends when creating or joining a room or upgrading its WebSocket. The visible itch.io project URL can use a different host.

Edit `vars.ALLOWED_ORIGINS` in `multiplayer/wrangler.jsonc` to accept the exact origin. Use a comma-separated list for multiple frontends, for example `https://game.example.org,https://another-game.example.org`. Include a non-default port when present. Enter only serialized origins without a path, wildcard, or trailing slash. The same allowlist covers room HTTP requests and WebSocket upgrades. Redeploy the Worker and refresh the embedded game. Review the allowlist when changing upload, embed, or hosting configuration. [Origin enforcement](worker.js) · [itch.io iframe and asset hosting](https://itch.io/docs/creators/html5#getting-started)

If the iframe reports the opaque `null` origin, use a direct HTTPS frontend. Some browsers partition or block embedded browser storage. Test reconnection inside the same browser profile and embedding context. When storage is blocked, keeping the page open can preserve the in-memory seat for network reconnection. A reload or closing the browser can lose that seat. Browser-cleared or inaccessible storage has no cloud-account recovery.

### Optional direct HTTPS frontend

Upload the same `dist` directory to a static HTTPS host if the iframe cannot maintain a reliable seat. For example, create a Cloudflare Pages **Direct Upload** project and upload the built folder with `index.html` at its root. Add the resulting exact `https://<project>.pages.dev` origin to the same backend allowlist and redeploy the Worker. Use the same direct origin on both devices for subsequent play and browser-storage recovery. Workers Free backend deployment and the itch.io package still use their original locations. [Cloudflare Pages Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/)

For a Pages upload, check that the build is within 20,000 files and 25 MiB per file. The game is static and requires no Pages Functions. The PvP Worker deployment bundles rule data only. [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/)

## Room lifecycle and recovery

- A new room gives the creator Player 1 and generates a 24-character invitation code. Sharing the code privately lets one friend claim Player 2. Each seat receives its own reconnect credential. Rooms retain credential hashes, and the client uses its private credential to reclaim the same seat.
- Each player selects a saved deck. The server validates the 50-card recipe, integer counts, and ordinary collectible IDs using trusted catalogue definitions. Ownership lives in the browser profile. A recipe change clears that seat's readiness. With two connected, ready seats, the room freezes both recipes and starts setup.
- The room commits the randomized board, coin flip and reverse-order token decisions. Both seats control their own choices, including off-turn mandatory decisions. Current public hands are visible to both participants. Future draws, opposing starting recipes, unrevealed equipment, and other seats' private inspection cards are kept private.
- Disconnecting preserves the seat, board, hands, match ID, revision, and pending decisions. Normal gameplay is suspended until both seats reconnect. Reload or reopen the original browser profile within the retention window to recover while the credential is available. A new socket for an existing seat replaces the older one.
- A room expires after 24 hours without meaningful activity. Creation, joining, deck and readiness changes, and committed gameplay extend the deadline. Opening idle sockets, reconnecting without gameplay, failed requests, and disconnects do not extend it. Room cleanup deletes the match and credentials and keeps the reason for up to another 24 hours.
- Closing a browser disconnects it. Conceding awards the win to the other seat. Before the match begins and after it finishes, explicitly leaving closes the room for both seats. An unfinished match requires concession before the room can close.
- Finished matches grant no persistent PvP rewards. Both seats can keep or change their legal recipe and agree to a rematch in the same room. A rematch starts a fresh match identity with new setup, hands and gameplay state. A previous match's action cannot advance the new match.

## Transport and action recovery

| Public route | Purpose |
| --- | --- |
| `POST /api/rooms` | Create a room and claim Player 1. |
| `POST /api/rooms/<code>/join` | Claim Player 2 in an existing room. |
| `GET /api/rooms/<code>/socket` | Upgrade to the room's hibernatable WebSocket. |

The POST requests have empty bodies. The socket first receives a versioned `auth` message with the seat token and matching game/catalogue version. Then the browser can send `deck`, `ready`, `action`, `rematch`, or `leave` messages. The room sends `authenticated`, seat-specific `snapshot` messages, `ack`, `error`, and `closed`. Keep tokens out of invitation links, screenshots, and logs. [Protocol definition](protocol.js) · [Room implementation](room.js)

An action contains a unique ID, match ID, expected gameplay revision, decision ID and typed intention. The room derives the active sender from the authenticated socket and checks the shared rule transition. It saves the new checkpoint before acknowledging or broadcasting it. Recent action retries with the same match, seat and payload receive the original acknowledgement. An obsolete revision or changed decision is rejected, and a fresh snapshot resolves the mismatch. Presence is independent of the gameplay revision. [Match transaction and checkpoint](match.js) · [Seat-specific projection](projection.js)

The socket accepts up to 16 KiB in each client message and rate-limits repeated messages. The room retains at most 128 accepted action identities for the current match. Recovery uses the saved board and pending continuations, with bounded replay of the suspended combat when needed. The protocol, catalogue/rules compatibility and persisted schemas have separate versions. [Catalogue version](catalog-version.js) · [Engine state](engine-state.js)

## Updates, rollback and service removal

For a compatible update, pull `main`, run `npm.cmd ci` and tests in `multiplayer`, then run the dry run and deploy commands above. Keep the same Worker name, binding and Durable Object migration history. Publish a matched frontend build from the same revision and have both participants refresh when the build changes. Check that the deployed allowlist includes every supported frontend. An incompatible client is rejected at authentication and must refresh or update.

Finish active matches before deploying a rules, catalogue, or storage-format change. An older room can resume only when the new build can read its stored format and continue under compatible rules. Use a fresh room for an incompatible change once both browsers have the matching new build. Keep the prior ZIP and record the working Cloudflare version before updating. If both builds can read the rooms written since the update, select the previous version under **Workers & Pages → power-crystals-pvp → Deployments**, or use Wrangler from `multiplayer`.

```powershell
npx.cmd wrangler versions list
$previousVersion = Read-Host 'Known-good Worker version ID'
npx.cmd wrangler rollback $previousVersion
```

Enter the known-good version ID, review the target and confirm Wrangler's prompt. Restore the corresponding static frontend build. A Worker rollback switches code and may leave newer Durable Object records in place. For incompatible records, use a forward fix, or finish remaining compatible sessions before rotating to fresh rooms. [Cloudflare rollback behavior](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)

To pause public access, disable the `workers.dev` route for **power-crystals-pvp** under **Settings → Domains & Routes**. Set `workers_dev` and `preview_urls` to `false` in the config before subsequent updates if the route should stay disabled. Remove any other routes you added for the PvP Worker. Room data still follows the inactivity policy. Leave the Phase 38A Worker in place. [Disabling workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/#disabling-workersdev)

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Browser reports a connection or origin failure | Confirm `VITE_MULTIPLAYER_ORIGIN` was applied when building. Verify the iframe's actual `Origin`, Worker allowlist, and HTTPS/WSS URLs in DevTools. |
| Old or incompatible game build | Deploy the backend and frontend from the same revision. Refresh both browsers and confirm the expected static upload is active. |
| Waiting for opponent | Have the missing participant return in the original browser profile and frontend context. Preserve the saved room credential. |
| Seat moves between tabs | Close the extra tab for that seat. Use independent browser profiles when testing both seats on one device. |
| Room is full, expired, or closed | Reclaim a seat using its saved credential. Start a fresh room when the original room has closed, expired, or lost its credential. |
| Deployment or runtime error | Check the selected account with `npx.cmd wrangler whoami`, rerun the dry run, and inspect **Workers & Pages → power-crystals-pvp**. Use `npx.cmd wrangler tail power-crystals-pvp --status error` for current Worker errors. |

## Workers Free limits and usage

These platform figures were checked on December 6, 2026. Daily allowances reset at 00:00 UTC and apply across the account. Compare actual usage in the dashboard after deploying. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [Durable Object limits](https://developers.cloudflare.com/durable-objects/platform/limits/) · [Durable Object pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)

| Meter or limit | Workers Free |
| --- | --- |
| Worker requests and route CPU | 100,000 per day and 10 ms per HTTP request |
| Worker bundle and startup | 64 MiB uncompressed and 1 second startup |
| Durable Object requests and duration | 100,000 requests and 13,000 GB-s per day |
| Durable Object active CPU | 30 seconds per invocation by default |
| SQLite reads and writes | 5 million rows read and 100,000 rows written per day |
| SQLite storage | 5 GB across the Free account, 10 GB platform ceiling per object, and 8 MB per combined key/value |
| Incoming Durable Object WebSocket message | 32 MiB platform maximum and 16 KiB application maximum |

Creation, joining and initial WebSocket connections use HTTP requests. Incoming WebSocket messages count at a 20:1 ratio for Durable Object compute request billing. Cloudflare can show higher raw counts in the dashboard. Each newly accepted action writes the current authoritative checkpoint. Ordinary idle time can hibernate, and the room uses an alarm for cleanup. For scale, a 750-action local test match would contribute roughly 750 action-related row writes, plus setup, connections, activity and cleanup. Two such rooms would contribute about 1,500 action-related writes combined. Actual limits apply to all account traffic and workloads. [WebSocket hibernation](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) · [Durable Object storage billing](https://developers.cloudflare.com/durable-objects/platform/pricing/#storage-billing)

Open **Workers & Pages → power-crystals-pvp** for requests, CPU, and errors. Open **Durable Objects** and find the production room namespace for requests, duration, and available storage metrics. Select the test period and check that the account remains on Workers Free in the plan and billing dashboard. Record Cloudflare readings separately from local dry runs and local performance tests. [Worker metrics](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/) · [Durable Object metrics](https://developers.cloudflare.com/durable-objects/observability/metrics-and-analytics/) · [Cloudflare billing dashboard](https://developers.cloudflare.com/billing/understand/how-billing-works/#the-billing-dashboard)

## Live acceptance checklist

After deployment, play with a friend using genuinely separate internet connections, such as home internet and mobile data. Record the deployed frontend and Worker versions, devices, browser profiles, network types, elapsed time, and observed results. Keep invitation codes and reconnect credentials private. Local tests and package inspection are separate from this live check.

- [ ] Both participants open the production frontend. Create and join a private room, select two different legal saved decks, and ready both seats.
- [ ] Verify the same randomized board and coin result, and place both tokens in reverse turn order.
- [ ] Play a complete match through a normal victory. Exercise movement, spells in both windows, summoning, and territory actions from both participant perspectives.
- [ ] Resolve human equipment commitments, combat actions and Continue. Verify each participant has access to the appropriate decisions and that results agree.
- [ ] Interrupt one connection during an ordinary turn. Verify the other player waits and the same turn and revision resume after reconnecting.
- [ ] Repeat during a mandatory decision. Verify the right participant can finish it and the match carries on from the saved state.
- [ ] Resume after an extended idle period, then close and reopen both browsers within the 24-hour retention window.
- [ ] Finish a match, agree to a rematch, and verify a new match identity, setup and starting hands.
- [ ] Repeat creation, joining, gameplay and reconnect checks in the real itch.io embed using the confirmed iframe origin.
- [ ] Record Workers Free status, Worker and room usage, SQLite storage and any quota or billing observations.
