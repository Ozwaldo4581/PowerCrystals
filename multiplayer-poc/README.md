# Power Crystals multiplayer connectivity test

This standalone Phase 38A project uses two players and a shared counter to exercise private rooms, authoritative turns and reconnection. The browser talks to a Cloudflare Worker, which routes each room to its own SQLite-backed Durable Object. [Phase report and verification](../docs/PHASE_38A_COMPLETION.md)

| Cloudflare setting | Value |
| --- | --- |
| Plan | Workers Free |
| Registered account subdomain | `powercrystals.workers.dev` |
| Worker name | `power-crystals-poc` |
| Expected public test page | `https://power-crystals-poc.powercrystals.workers.dev` |

The public URL becomes usable after deployment. Wrangler provisions the named Worker and the SQLite-backed room class on first deployment. The config enables `workers.dev`, serves `public/` as static assets, and sends `/api/*` to the Worker. Migration `v1` uses `new_sqlite_classes`. [Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/) · [Initial SQLite migration](https://developers.cloudflare.com/durable-objects/reference/durable-object-class-migrations-legacy/#create-migration) · [workers.dev routing](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)

## Local development on Windows

Use Node.js 22.12 or later in the 22.x LTS line, or Node.js 24.x LTS, with npm 10 or later. Start PowerShell in the `PowerCrystals` repository root. The lockfile pins Wrangler 4.171.0, and the commands use the local installation.

```powershell
Set-Location .\multiplayer-poc
npm.cmd ci
npx.cmd wrangler dev
```

Open `http://localhost:8787` or use the loopback URL printed by Wrangler. Use two separate browser profiles or one regular window and one private window. Open the same exact URL in each, create a room in one, and join from the other using only its invitation code. Select **Ready** in both and alternate **Take Turn**. Browser tabs in the same profile generally share reconnect storage and can open the same seat.

From a second PowerShell window in `multiplayer-poc`, run the protocol tests with `npm.cmd test` and check the deployment bundle with `npx.cmd wrangler deploy --dry-run`. A dry run compiles the Worker without publishing it. [Wrangler Worker commands](https://developers.cloudflare.com/workers/wrangler/commands/workers/)

To run the independent browser contexts on desktop and mobile viewports, install the test browser and run the browser suite from `multiplayer-poc`.

```powershell
npx.cmd playwright-core install chromium
npm.cmd run test:browser
```

## Deploy on Windows

After merging the implementation, start PowerShell in your local `PowerCrystals` checkout. Pull the merged `main` and sign in to Cloudflare through Wrangler's browser flow.

```powershell
git switch main
git pull --ff-only
Set-Location .\multiplayer-poc
npm.cmd ci
npx.cmd wrangler login
npx.cmd wrangler whoami
```

Check that the signed-in account owns `powercrystals.workers.dev` and is on Workers Free. If Wrangler prompts for an account during deployment, select that account. [Wrangler authentication commands](https://developers.cloudflare.com/workers/wrangler/commands/general/)

```powershell
npx.cmd wrangler deploy
```

Open the HTTPS URL printed by Wrangler and verify it serves the connectivity test. The expected result is [the Power Crystals test page](https://power-crystals-poc.powercrystals.workers.dev). If Wrangler prints a different host, check the configured Worker name and the authenticated account's `workers.dev` subdomain in **Workers & Pages**. Correct any account or configuration mismatch. For an intentional endpoint change, set the new origin in `public/backend-config.js` before packaging the external client. [Cloudflare workers.dev setup](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)

For an update, pull `main` from the repository root, run `npm.cmd ci` in `multiplayer-poc`, and redeploy from that directory. For a deployment error, read the Wrangler output, run `npx.cmd wrangler whoami` to check the account, and use `npx.cmd wrangler deploy --dry-run` to check the local bundle. For a deployed runtime error, run `npx.cmd wrangler tail power-crystals-poc --status error` or inspect the Worker in **Workers & Pages**. Keep private reconnect credentials and invitation codes out of shared transcripts and screenshots. [Wrangler deploy and tail](https://developers.cloudflare.com/workers/wrangler/commands/workers/)

## External origin and itch.io package

Files in `public/` form the entire static client. With its default configuration, the deployed Worker page and loopback pages use their own origin. Other hosted pages use `https://power-crystals-poc.powercrystals.workers.dev`. To override this behavior, set the exported `configuredBackendOrigin` in `public/backend-config.js` to your backend's absolute origin. Set it explicitly if you serve the static files and Worker on different loopback ports. The browser uses HTTPS for deployed room requests and `wss://power-crystals-poc.powercrystals.workers.dev/api/rooms/<code>/socket` for the deployed connection. HTTP and `ws:` are for loopback development.

The Worker allows browser requests from its own origin and explicitly configured origins. In `wrangler.jsonc`, set `vars.ALLOWED_ORIGINS` to a comma-separated list of exact HTTPS origins, such as `https://test.example.org,https://other.example.org`, then redeploy. Use scheme, hostname and non-default port where applicable. Omit paths, trailing slashes and wildcards. Local testing can use loopback HTTP origins when the backend is also on loopback. WebSocket upgrades enforce the same origin policy, and cross-origin HTTP uses explicit CORS responses without cookies.

From `multiplayer-poc`, build an itch.io upload in PowerShell.

```powershell
Compress-Archive -Path '.\public\*' -DestinationPath '.\power-crystals-poc-itch.zip' -Force
```

Open the ZIP and verify `index.html` sits at the archive root alongside its local assets. Create a separate itch.io test project, select **HTML Game**, upload the ZIP, and designate it for playback in the browser. Preview the test project. [PowerShell archive command](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.archive/compress-archive#example-4-compress-a-directory-that-excludes-the-root-directory) · [itch.io HTML5 upload guide](https://itch.io/docs/creators/html5)

Find the origin of the running iframe in browser DevTools. In the Console, select the frame containing the connectivity test and evaluate `self.origin`. The `Origin` request header on the room API call or WebSocket upgrade in the Network tab can confirm the value. Use the iframe origin in `ALLOWED_ORIGINS`, since the outer project page and the iframe may have different hosts. If the iframe sends the opaque `null` origin, use the direct Worker page for that browser or hosting configuration. [itch.io embedding and asset hosting](https://itch.io/docs/creators/html5#getting-started)

Refresh the iframe after redeploying. Browser storage can be partitioned by the top-level site or blocked entirely. Retest reconnection from the same browser profile, origin and embedding context. If the page reports storage is unavailable, it can still reconnect while kept open. Refreshing or closing it can lose its private seat credential. Start a fresh room if this happens.

## What happens to a room

A new room assigns Player 1. A friend uses the invite to claim Player 2. Each seat has a separate private reconnect credential stored under a prototype-specific browser key. Selecting **Ready** in both browsers enables Player 1's turn. The server persists accepted turns, advances the shared revision, and sends the authoritative counter and active player to both browsers. Network interruptions preserve each seat, readiness, state revision and progress. **Leave Room** ends the room for both players and invalidates both credentials.

Rooms expire after 24 hours of inactivity. Creating a room, claiming the second seat, successful socket authentication, changing readiness and committing a turn count as activity. Idle sockets, failed requests and disconnects do not extend the deadline. The room alarm removes saved state and invalidates credentials. A closure marker retains the reason and its cleanup deadline for up to another 24 hours so returning browsers can distinguish a closed or expired room. The browser automatically retries interrupted connections with bounded backoff, and **Reconnect** resumes attempts manually.

A room invite protects access to an available seat. Keep it between participants. The public endpoint can still be abused, potentially exhausting account-level Free quotas. This prototype relies on browser-held seat credentials and has no user account recovery. Outages, network interruptions and browser storage restrictions can affect continuity. After a connection failure, verify both browsers use the intended backend, try **Reconnect**, and use a new room if the prior one expired, was left or its credentials were lost.

## Workers Free allowances and usage

Cloudflare's documented allowances as of December 6, 2026 apply to the account. Actual throughput depends on the operation mix and other account usage. Daily allowances reset at midnight UTC. On Workers Free, operations that exceed their allowance fail. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)

| Meter | Workers Free allowance |
| --- | --- |
| Worker requests | 100,000 per day |
| Durable Object requests | 100,000 per day |
| Durable Object compute duration | 13,000 GB-s per day |
| Durable Object SQLite rows read | 5,000,000 per day |
| Durable Object SQLite rows written | 100,000 per day |
| Durable Object SQLite storage | 5 GB total |

Direct static asset requests are free. The Worker counts the initial WebSocket upgrade as a request. For Durable Object compute request billing, Cloudflare counts incoming messages at a 20:1 ratio and dashboards can show raw message counts. The room uses hibernatable sockets, small snapshots, bounded action records and inactivity alarms. While idle and eligible to hibernate, the room avoids duration charges. [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) · [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) · [WebSocket hibernation](https://developers.cloudflare.com/durable-objects/best-practices/websockets/)

In the Cloudflare dashboard, select the authenticated account. Open **Workers & Pages → power-crystals-poc** for Worker requests and errors. Open **Durable Objects**, select the room namespace and its **Metrics** tab for requests, compute usage, and **Total storage** where shown. Select the time range covering your test. Confirm Workers Free in the Workers overview and review **Manage Account → Billing → Subscriptions** for any paid subscription. [Worker metrics](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/) · [Durable Object metrics](https://developers.cloudflare.com/durable-objects/observability/metrics-and-analytics/) · [SQLite storage chart](https://developers.cloudflare.com/changelog/post/2026-07-20-durable-objects-total-storage-metrics/) · [Billing dashboard](https://developers.cloudflare.com/billing/understand/how-billing-works/#the-billing-dashboard)

## Live verification checklist

Run the checks after deployment with two browsers on genuinely separate internet connections. For example, have one participant use home internet and the other use mobile data with Wi-Fi off. Record the actual Worker URL, browsers, connection types, timing, counter, revision, and checks that pass or fail. Keep room codes and seat credentials private.

- [ ] **A. Initial connection.** Create a room on the deployed page and send its invitation code privately. Have your friend open the same page and join. Both select **Ready**. Verify the shared counter starts at 0 and Player 1 is active on both screens.
- [ ] **B. Turn synchronization.** Complete at least 20 alternating turns. Compare the counter, revision and active player on both screens. Use the live diagnostic below to check that the server rejects an out-of-turn action without changing the counter again.
- [ ] **C. Inactivity.** Leave both clients idle for at least 15 minutes, then resume. Verify the same room and existing progress on both screens. Record runtime reconstruction evidence if available. A successful idle-and-resume check alone demonstrates continuity.
- [ ] **D. Reconnection.** Refresh one browser, then interrupt its internet access and restore it. Verify it reclaims the same seat, both browsers report the same authoritative snapshot, and turns resume from the existing counter and active player.
- [ ] **E. Longer interruption.** Close both browsers without selecting **Leave Room**. Reopen the same browser profiles within the inactivity window. Verify both original seats and the previous counter and active player, then complete more alternating turns.
- [ ] **F. itch.io.** Upload the separate ZIP, allowlist its actual iframe origin and confirm the `wss:` upgrade. Exercise room creation, joining, turns, refresh and reconnection in the hosted iframe. Try with storage restricted and record whether a page refresh can recover. Keep the production game upload separate.
- [ ] **G. Cost.** Verify Workers Free is still active. Record Worker requests, room namespace requests, Durable Object compute usage, and SQLite storage where available. Check billing subscriptions and record any limits or failures observed during the test.

### Out-of-turn diagnostic for Test B

Use a disposable test room. With both players ready and connected, open the active player's DevTools Console. Ask the friend to wait until the check finishes. Run the following and select **Take Turn** once. After the server acknowledges the normal turn, the diagnostic submits one more action from the same seat with a fresh action ID and the current revision. The temporary send handler restores itself after the click.

```js
const originalSend = WebSocket.prototype.send;
WebSocket.prototype.send = function (data) {
  const action = JSON.parse(data);
  if (action.type !== "turn") return originalSend.call(this, data);
  WebSocket.prototype.send = originalSend;
  const actionId = crypto.randomUUID();
  const report = ({ data: response }) => {
    const reply = JSON.parse(response);
    if (reply.type === "ack" && reply.actionId === action.actionId) {
      originalSend.call(this, JSON.stringify({
        ...action, actionId, expectedRevision: reply.revision,
      }));
    }
    if (reply.actionId !== actionId) return;
    this.removeEventListener("message", report);
    console.log(reply.type, reply.code);
  };
  this.addEventListener("message", report);
  originalSend.call(this, data);
};
```

Both screens should advance by one turn, and the Console should show `error out_of_turn`. Reload the tab if the test is interrupted before the click.

## Disable or remove the test

To pause public access, open **Workers & Pages → power-crystals-poc → Settings → Domains & Routes** and disable its `workers.dev` route. Set `workers_dev` and `preview_urls` to `false` in the Wrangler configuration if you intend to redeploy while disabled. [Cloudflare route controls](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/#disabling-workersdev)

For permanent deletion, first confirm the authenticated account with `npx.cmd wrangler whoami`. From `multiplayer-poc`, `npx.cmd wrangler delete power-crystals-poc` deletes the Worker and its associated resources, including room data. Check **Workers & Pages** and **Durable Objects** for removal. Unpublish or remove the separate itch.io test upload if one was created. [Wrangler delete](https://developers.cloudflare.com/workers/wrangler/commands/workers/#delete)
