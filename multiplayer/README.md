# Power Crystals private multiplayer

The production game uses a Cloudflare Worker named `power-crystals-pvp` on Workers Free. Each invitation routes to its own SQLite-backed Durable Object, which runs the shared Power Crystals rules and holds two authenticated seats. The Worker serves the room API. The game itself runs from the itch.io HTML build or a direct HTTPS frontend. The Phase 38A connectivity prototype has its own Worker. [Worker configuration](wrangler.jsonc) · [Phase 39 completion and verification](../docs/PHASE_39_COMPLETION.md) · [Phase 38A prototype](../multiplayer-poc/README.md)

| Setting | Value |
| --- | --- |
| Cloudflare account subdomain | `powercrystals.workers.dev` |
| Production Worker | `power-crystals-pvp` |
| Expected backend origin | `https://power-crystals-pvp.powercrystals.workers.dev` |
| Confirmed itch.io iframe origin | `https://html-classic.itch.zone` |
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

Finish active matches and save pending rewards before deployment. After the PR merges, start PowerShell at the root of your local Power Crystals repository. Keep your working `multiplayer/wrangler.jsonc`, including every intentional allowlisted origin. The checked-in file has an empty origin list. Make a backup before pulling the matched Worker and frontend revision.

```powershell
$workerConfig = (Resolve-Path '.\multiplayer\wrangler.jsonc').Path
$workerConfigBackup = [System.IO.Path]::GetTempFileName()
Copy-Item -LiteralPath $workerConfig -Destination $workerConfigBackup -Force -ErrorAction Stop
git switch main
if ($LASTEXITCODE -ne 0) { throw "Could not switch to main. Config backup is $workerConfigBackup" }
git pull --ff-only origin main
if ($LASTEXITCODE -ne 0) { throw "Pull failed. Config backup is $workerConfigBackup" }
git status --short
npm.cmd ci
if ($LASTEXITCODE -ne 0) { throw 'Frontend dependency installation failed' }
Set-Location .\multiplayer
npm.cmd ci
if ($LASTEXITCODE -ne 0) { throw 'Worker dependency installation failed' }
```

If Git stops because of local edits, review `git status` and preserve those edits before retrying. You can stash just the Worker configuration with `git stash push -m 'Preserve local Power Crystals Worker configuration' -- multiplayer/wrangler.jsonc` from the repository root, pull, and restore it with `git stash pop`. Resolve any conflict by keeping your exact allowlist and the repository's Worker name, Durable Object binding and migrations. The backup path remains in `$workerConfigBackup`.

From `multiplayer`, verify the effective config using the installed Wrangler parser. If the origin check fails, edit `vars.ALLOWED_ORIGINS` in `wrangler.jsonc` to include `https://html-classic.itch.zone` as an exact entry, keeping any other intentional entries. Rerun the check before deploying.

```powershell
@'
import { unstable_readConfig } from 'wrangler';
const config = unstable_readConfig({ config: 'wrangler.jsonc' });
const origins = (config.vars.ALLOWED_ORIGINS ?? '').split(',').map(value => value.trim());
if (!origins.includes('https://html-classic.itch.zone')) {
  throw new Error('Add the exact itch.io iframe origin to vars.ALLOWED_ORIGINS.');
}
if (config.name !== 'power-crystals-pvp' || !config.durable_objects.bindings.some(
  entry => entry.name === 'ROOMS' && entry.class_name === 'Room'
) || !config.migrations.some(
  entry => entry.tag === 'v1' && entry.new_sqlite_classes?.includes('Room')
)) {
  throw new Error('Check the production Worker name, ROOMS binding and v1 SQLite migration.');
}
console.log('Verified production Worker, room binding and origin.', origins.filter(Boolean));
'@ | node --input-type=module
if ($LASTEXITCODE -ne 0) { throw 'Production Worker configuration check failed' }
npx.cmd wrangler login
if ($LASTEXITCODE -ne 0) { throw 'Wrangler authentication failed' }
npx.cmd wrangler whoami
if ($LASTEXITCODE -ne 0) { throw 'Could not verify the Cloudflare account' }
```

In **Workers & Pages**, verify that the authenticated account owns `powercrystals.workers.dev` and uses Workers Free. Run the dry run first and check that the output names `power-crystals-pvp`, binds `ROOMS` to `Room` and contains the exact itch.io origin. [Wrangler authentication](https://developers.cloudflare.com/workers/wrangler/commands/general/) · [Workers subdomain setup](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)

```powershell
npx.cmd wrangler deploy --dry-run
if ($LASTEXITCODE -ne 0) { throw 'Wrangler dry run failed' }
```

Once the dry run and account checks pass, deploy the existing Worker from the same directory. [Wrangler deployment commands](https://developers.cloudflare.com/workers/wrangler/commands/workers/)

```powershell
npx.cmd wrangler deploy
if ($LASTEXITCODE -ne 0) { throw 'Worker deployment failed' }
```

Wrangler should print `https://power-crystals-pvp.powercrystals.workers.dev` and the SQLite room binding. Record the deployment version ID and startup time. The bare backend URL returns a JSON 404. Verify deployment from the updated, allowlisted frontend after publishing it.

## Configure the frontend and package for itch.io

`VITE_MULTIPLAYER_ORIGIN` is a build-time variable. The default is the production backend origin above. Use the backend's scheme, host and optional port. HTTPS pages use HTTPS for room creation and joining and WSS for authenticated gameplay. The HTTP and WS configuration in the local walkthrough is for loopback development.

Return to the repository root from `multiplayer`, build the game and place the contents of `dist` at the root of the ZIP.

```powershell
Set-Location ..
$env:VITE_MULTIPLAYER_ORIGIN = 'https://power-crystals-pvp.powercrystals.workers.dev'
npm.cmd run build
$buildExitCode = $LASTEXITCODE
Remove-Item Env:VITE_MULTIPLAYER_ORIGIN
if ($buildExitCode -ne 0) { throw 'Frontend build failed' }
Compress-Archive -Path '.\dist\*' -DestinationPath '.\power-crystals-itch.zip' -Force -ErrorAction Stop
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zipFile = (Resolve-Path '.\power-crystals-itch.zip').Path
$archive = [IO.Compression.ZipFile]::OpenRead($zipFile)
try {
  $entries = $archive.Entries.FullName
  if ('index.html' -notin $entries -or -not ($entries -match '^assets[\\/]')) {
    throw 'The ZIP must contain index.html and assets at its root'
  }
} finally {
  $archive.Dispose()
}
```

For a dashboard-based release, open the existing itch.io project, select **Edit game**, and upload `power-crystals-itch.zip` under **Uploads**. Keep **Kind of project** set to **HTML** and mark the new upload as **This file will be played in the browser**. Verify the game in the project preview and save the page with the intended visibility. Keep a copy of the previous ZIP for rollback. [Vite build configuration](../vite.config.js) · [itch.io HTML5 upload guide](https://itch.io/docs/creators/html5)

If the existing upload is managed with butler, use its existing `account/project` and browser-playable channel. Install butler first if you use this publishing path. Verify the uploaded file and browser-playable setting in the same itch.io dashboard afterward. [Butler installation](https://itch.io/docs/butler/installing.html) · [Butler publishing](https://itch.io/docs/butler/pushing.html)

```powershell
$itchProject = Read-Host 'Existing itch.io account/project'
$itchChannel = Read-Host 'Existing browser-playable butler channel'
if (-not $itchProject -or -not $itchChannel) { throw 'Enter the existing project and channel' }
butler login
if ($LASTEXITCODE -ne 0) { throw 'Butler authentication failed' }
butler push $zipFile "${itchProject}:$itchChannel"
if ($LASTEXITCODE -ne 0) { throw 'Butler upload failed' }
```

### Allow the actual game iframe origin

Open the embedded game on itch.io and open DevTools. In the Console, select the game iframe as the execution context and evaluate `self.origin`. The request's `Origin` header in the Network tab can confirm which origin the game actually sends when creating or joining a room or upgrading its WebSocket. The visible itch.io project URL can use a different host.

Edit `vars.ALLOWED_ORIGINS` in `multiplayer/wrangler.jsonc` to accept the exact origin. Use a comma-separated list for multiple frontends, for example `https://game.example.org,https://another-game.example.org`. Include a non-default port when present. Enter only serialized origins without a path, wildcard, or trailing slash. The same allowlist covers room HTTP requests and WebSocket upgrades. Redeploy the Worker and refresh the embedded game. Review the allowlist when changing upload, embed, or hosting configuration. [Origin enforcement](worker.js) · [itch.io iframe and asset hosting](https://itch.io/docs/creators/html5#getting-started)

If the iframe reports the opaque `null` origin, use a direct HTTPS frontend. Some browsers partition or block embedded browser storage. Test reconnection inside the same browser profile and embedding context. When storage is blocked, keeping the page open can preserve the in-memory seat for network reconnection. A reload or closing the browser can lose that seat. Browser-cleared or inaccessible storage has no cloud-account recovery.

### Optional direct HTTPS frontend

Upload the same `dist` directory to a static HTTPS host if the iframe cannot maintain a reliable seat. For example, create a Cloudflare Pages **Direct Upload** project and upload the built folder with `index.html` at its root. Add the resulting exact `https://<project>.pages.dev` origin to the same backend allowlist and redeploy the Worker. Use the same direct origin on both devices for subsequent play and browser-storage recovery. Workers Free backend deployment and the itch.io package still use their original locations. [Cloudflare Pages Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/)

For a Pages upload, check that the build is within 20,000 files and 25 MiB per file. The game is static and requires no Pages Functions. The PvP Worker deployment bundles rule data only. [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/)

## Room lifecycle and recovery

- A new room gives the creator Player 1 and generates a 24-character invitation code. Sharing the code privately lets one friend claim Player 2. Each seat receives its own reconnect credential. Rooms retain credential hashes, and the client uses its private credential to reclaim the same seat.
- Each player selects a saved deck. The server validates the 50-card recipe, integer counts, and ordinary collectible IDs using trusted catalogue definitions. Ownership lives in the browser profile. A recipe change clears that seat's readiness. Player 1 sets the shared Total Power target to 3,000 C (default), 5,000 C, or 7,000 C. A target change clears both seats' readiness. With two connected, ready seats, the room freezes both recipes and the target and starts setup.
- The room commits the randomized board, coin flip and reverse-order token decisions. Both seats see the same committed dice, board and attached equipment. Each seat receives its own hand and the other seat's count. An authorized chooser receives temporary options for the committed effect. During sealed battle commitment, the opponent's hand count and wallet stay at their pre-commit figures until reveal. [Information rules](../docs/PHASE_40_PROPOSAL.md#turn-and-information)
- Disconnecting preserves the seat, board, hands, match ID, revision, and pending decisions. Normal gameplay is suspended until both seats reconnect. Reload or reopen the original browser profile within the retention window to recover while the credential is available. A new socket for an existing seat replaces the older one.
- A room expires after 24 hours without meaningful activity. Creation, joining, deck and readiness changes, and committed gameplay extend the deadline. Opening idle sockets, reconnecting without gameplay, failed requests, and disconnects do not extend it. Room cleanup deletes the match and credentials and keeps the reason for up to another 24 hours.
- Closing a browser disconnects it. Conceding awards the win to the other seat. Before the match begins and after it finishes, explicitly leaving closes the room for both seats. An unfinished match requires concession before the room can close.
- Both seats can keep or change their legal recipe and agree to a rematch in the same room. The previous target carries into rematch setup and Player 1 can choose another before launch. A rematch starts a fresh match identity with new setup, hands and gameplay state. A previous match's action cannot advance the new match.
- The match stores its rule version with its engine state. New matches and rematches use private playtest rules version 42. Older active checkpoints resume their original rules and a completed match retains its existing result and receipts.

## Match rewards and recovery

Each seat earns `floor(final Total Power / 100)` CR after Base or round-limit completion and the victorious seat earns one unopened standard pack. Total Power comes from that participant's final wallet, territories and shares. Concessions grant zero CR and zero packs to both seats. [Shared reward rules](../docs/RULES_OVERRIDES.md#phase-39-match-rewards)

Before readiness, the browser binds the local profile to a match launch using an opaque identifier associated with its authenticated seat. The Worker uses its committed result to persist the entitlement and sends it only to the entitled seat. The browser stages the receipt and acknowledges it after the IndexedDB transaction credits the original profile. A retry returns the same receipt. Both local profile and saved seat belong to the same browser and frontend origin. Deleting or replacing the bound profile ends its eligibility for local credit.

Pending rewards remain recoverable through rematch or room closure using the saved seat. The room blocks a new rematch when either seat has 64 outstanding receipts. A closed room with pending rewards is available for authenticated reward recovery through its remaining inactivity window. Reconnecting and acknowledging a reward leave that deadline in place. Use **Retry** if saving fails, and use **Reconnect** from the same browser profile if the connection drops. Follow the explicit warning before forgetting a room with an unsaved reward. Room expiration ends server recovery. If the browser staged an entitlement before expiration, it can finish the local transaction while that data and original profile remain available. Clearing or losing browser storage can remove the profile, its pending receipts and seat credential.

The Worker authenticates both seats and computes amounts from authoritative match data. The collection and currency remain in the browser. A user who edits their own IndexedDB can alter their own collection. Exactly-once credit applies to supported profile transactions, including concurrent tabs and retry.

## Transport and action recovery

| Public route | Purpose |
| --- | --- |
| `POST /api/rooms` | Create a room and claim Player 1. |
| `POST /api/rooms/<code>/join` | Claim Player 2 in an existing room. |
| `GET /api/rooms/<code>/socket` | Upgrade to the room's hibernatable WebSocket. |

The POST requests have empty bodies. The socket first receives a versioned `auth` message with the seat token and matching game/catalogue version. The browser then sends deck, target selection, readiness, gameplay, rematch, leave and reward-acknowledgement messages. Readiness confirms the target shown in the current lobby snapshot. The room sends auth confirmations, seat-specific snapshots and reward entitlements, acknowledgements, errors and closure notices. Keep tokens out of invitation links, screenshots, and logs. [Protocol definition](protocol.js) · [Room implementation](room.js)

An action contains a unique ID, match ID, expected gameplay revision, decision ID and typed intention. The room derives the active sender from the authenticated socket and checks the shared rule transition. It saves the new checkpoint before acknowledging or broadcasting it. Recent action retries with the same match, seat and payload receive the original acknowledgement. An obsolete revision or changed decision is rejected, and a fresh snapshot resolves the mismatch. Presence is independent of the gameplay revision. [Match transaction and checkpoint](match.js) · [Seat-specific projection](projection.js)

The socket accepts up to 16 KiB in each client message and rate-limits repeated messages. The room retains at most 128 accepted action identities for the current match. Recovery uses the saved board and pending continuations, with bounded replay of the suspended combat when needed. The protocol, catalogue/rules compatibility and persisted schemas have separate versions. [Catalogue version](catalog-version.js) · [Engine state](engine-state.js)

## Updates, rollback and service removal

For a compatible update, pull `main`, run `npm.cmd ci` and tests in `multiplayer`, then run the dry run and deploy commands above. Keep the same Worker name, binding and Durable Object migration history. Publish a matched frontend build from the same revision and have both participants refresh when the build changes. Check that the deployed allowlist includes every supported frontend. An incompatible client is rejected at authentication and must refresh or update.

Finish active matches before deploying a rules, catalogue, or storage-format change. Phase 39 requires the updated frontend and Worker together. A stored Phase 38 match can continue in the updated frontend under its original reward eligibility, and completed Phase 38 matches retain their existing results. A fresh launch or rematch under Phase 39 starts with the new rules. Keep the prior ZIP and record the working Cloudflare version before updating. If both builds can read the rooms written since the update, select the previous version under **Workers & Pages → power-crystals-pvp → Deployments**, or use Wrangler from `multiplayer`.

```powershell
npx.cmd wrangler versions list
$previousVersion = Read-Host 'Known-good Worker version ID'
npx.cmd wrangler rollback $previousVersion
```

Enter the known-good version ID, review the target and confirm Wrangler's prompt. Restore the corresponding static frontend build. A Worker rollback switches code and may leave newer Durable Object records in place. Phase 38 cannot resume rooms written in Phase 39's room schema. Save pending rewards before switching to fresh rooms on a rollback, or use a forward fix to keep the newer rooms. [Cloudflare rollback behavior](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)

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
- [ ] Record both profiles' CR and unopened pack counts before and after the finish. Check CR against each seat's own final Total Power and verify one pack goes to the winner.
- [ ] Resolve human equipment commitments, combat actions and Continue. Verify each participant has access to the appropriate decisions and that results agree.
- [ ] Interrupt one connection during an ordinary turn. Verify the other player waits and the same turn and revision resume after reconnecting.
- [ ] Repeat during a mandatory decision. Verify the right participant can finish it and the match carries on from the saved state.
- [ ] Resume after an extended idle period, then close and reopen both browsers within the 24-hour retention window.
- [ ] Refresh both browsers after credit, reconnect to the completed room and verify the same rewards and unchanged balances. Agree to a rematch and verify a new match identity, setup and starting hands.
- [ ] Concede a rematch and verify both profiles retain their previous CR and pack counts. Exercise Reward **Retry** in a test profile before relying on it in a regular match.
- [ ] Repeat creation, joining, gameplay and reconnect checks in the real itch.io embed using the confirmed iframe origin.
- [ ] Record Workers Free status, Worker and room usage, SQLite storage and any quota or billing observations.
