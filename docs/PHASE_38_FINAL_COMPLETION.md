# Phase 38 FINAL completion

## Starting checkpoint

GitHub `main` was at `af32f076652cfe155d6f30f04dd53138c75852b7`, the Phase 38A merge. The clean local `work` branch was at Phase 37C, `4ac93346b10356927bd83528cc07708f9412d5bd`. The implementation branch starts at the verified merge. The standalone `multiplayer-poc/` remains available under its separate deployment. [Phase 38A merge](https://github.com/Ozwaldo4581/PowerCrystals/pull/30) · [Phase 37C report](PHASE_37C_COMPLETION.md)

The main implementation is `c91e35ea2cbd70ad0102941a25e35b610b29cf64` and the final browser dialog and completed-room fixes are `2437aae62c3fac61dfaa49d910de81dfb9d67859`. [Implementation](https://github.com/Ozwaldo4581/PowerCrystals/commit/c91e35ea2cbd70ad0102941a25e35b610b29cf64) · [Final browser fixes](https://github.com/Ozwaldo4581/PowerCrystals/commit/2437aae62c3fac61dfaa49d910de81dfb9d67859)

## Shared gameplay and recovery

The room uses the production state, pre-match setup, rules, combat pipeline, card catalogue and both fixed recipes. The headless runtime accepts typed intentions from either human seat. It advances automatic movement, arrival and combat consequences to the next legal decision, including mandatory choices controlled by the seat whose normal turn is inactive. Single-player orchestration still runs through `session.js` and its Rival evaluator. [Headless runtime](../multiplayer/runtime.js) · [Shared rules](../rules.js)

The versioned checkpoint stores both frozen recipes, both complete match card zones, board and economy, phase and action entitlements, obligations, pending decisions, combat, results, and monotonic match identities. It preserves aliases for exact card copies and quote references. Trusted definitions are rebound by stable ID. A separate private match identity key keeps card instance IDs opaque across deck cycles. Typed continuations restore sealed equipment, private pile decisions, debt after discard, and spell combat return destinations. [Checkpoint codec](../multiplayer/engine-state.js) · [Match identities](../match-identities.js)

A suspended combat stores its own starting checkpoint and transcript of committed choices, discards, generated copies and random samples. Reconstruction replays that one combat in an isolated workspace, checks the saved boundary, and rebinds the suspended resolver to the authoritative state. Earlier payments, draws, generated copies and deaths stay committed once. Freshly reconstructed immutable provenance may have different JavaScript object aliases with the same complete values. Recovery checks compare gameplay state and continuation values and separately verify the exact aliases used by the rules. [Combat continuation](../rules.js) · [Recovery fixtures](../multiplayer/test/engine-recovery.test.js)

Three separately keyed ChaCha20 streams cover setup, shuffle, and gameplay. The Worker initializes their keys from server entropy and stores the next word offsets. Invalid commands discard the entire transaction, including any provisional random advancement. Combat reconstruction consumes recorded outcomes, so restoring a match leaves its live stream positions identical. [Random streams](../multiplayer/random.js) · [Match transactions](../multiplayer/match.js)

## Room authority and information boundaries

The separate `power-crystals-pvp` Worker forwards private room routes to one SQLite-backed Durable Object per room. Only authenticated seats can propose actions. The versioned handshake compares a rules version and a SHA-256 catalogue fingerprint. Exact allowed origins govern HTTPS requests and WSS upgrades. Hibernatable connections store seat ownership in socket attachments, with a hashed credential in room storage. [Worker and routing](../multiplayer/worker.js) · [Wire protocol](../multiplayer/protocol.js) · [Room](../multiplayer/room.js)

Each action binds the authenticated actor, match, action ID, gameplay revision, decision identity and payload. The room persists state before acknowledging. Recent duplicate actions return the original committed revision. Earlier or old-match actions are rejected through revision and match checks. Presence and lobby changes leave the gameplay revision alone until a match launches. [Room transactions](../multiplayer/room.js)

The client receives both public hands, draw counts and board state. Future orders, starting recipes, sealed choices, internal continuations and random stream state are private. Seek Card receives only the eligible kinds for the caster. Private pile inspection options go only to the decision owner. The server recomputes legality, costs and targets at commitment. [Seat projection](../multiplayer/projection.js)

The browser keeps the engine's canonical `player` and `rival` IDs throughout the match. Each seat sees **You** and **Opponent**, with local cyan, opponent red and controls for eligible local decisions. The production board, Inspector, turn, spell, territory, status and combat views present server results. Dice, movement and card animations use ordered committed presentation events. Catch-up renders current state and skips older sequences. Both seats acknowledge **Continue** before leaving a settled combat. [Browser session](../multiplayer-session.js) · [Shared presentation](../main.js)

## Decks, reconnect and rematch

Both players submit a legal 50-card saved recipe. The browser checks it against its own collection. The server independently verifies size, registered IDs, quantities and ordinary starting eligibility. Generated forms remain available through gameplay, and Rival Specials remain reserved. Browser-local ownership cannot be independently proved by this server. [Room deck validation](../multiplayer/catalog.js)

Rooms pause gameplay when a seat disconnects. Reconnect uses the saved seat credential and restores the latest view, including scoped decisions and any outstanding combat acknowledgment. The client resends an unacknowledged intention with its original action ID. Replacing a stale connection keeps the authenticated seat. Clearing or partitioning browser storage can affect credential recovery. Meaningful activity extends the 24-hour room deadline. Expiration removes the match and credentials, then a reason-only closure marker expires. Browser closure acts as a disconnect. [Client transport](../multiplayer-client.js) · [Lifecycle and troubleshooting](../multiplayer/README.md)

Either human can confirm a concession, including while the other is disconnected. The room retains the final victory, loss or draw for both seats. Each seat can keep or change their deck for a rematch. A new match starts after both agree and both legal recipes are ready. It has a new ID, board, coin, token choices, hands, wallets and status state. Multiplayer leaves the single-player reward path, collection, shards and packs intact. [Rules decisions](RULES_OVERRIDES.md#phase-38-private-head-to-head)

## Verification

| Check | Local result |
| --- | --- |
| Catalogue | 487 definitions, 471 ordinary collectibles, five generated forms, 11 reserved Specials and both fixed recipes |
| Carried deterministic suite | 2,557 passed |
| Production Vite build and itch.io archive | 230 modules built. The 174-file ZIP had `index.html` at its root and passed archive and relative-path checks |
| Exact single-player replay comparison | 48 matched the verified Phase 38A checkpoint across fixed and obligation cohorts, both specified seeds and flexible post-movement ordering |
| Chromium regression | 548 passed, 12 historical failures, zero uncaught page errors |
| Layout, inspection and deployment cost | 33, 68 and 4 passed |
| Layered combat and historical smoke | 80 layered, 188 historical production, 22 D3 and 24 Phase 34 FINAL passed |
| Standalone profile, reward and audio | 13 profile, 9 reward and 58 audio passed, with one historical audio failure |
| Focused single-player workflows | Phase 36 passed 14. Phase 37 through 37C passed 26 |
| Phase 38A fallback | 19 workerd and three Chromium integration tests passed. Wrangler dry run passed |
| Multiplayer engine and browser session | 35 tests passed, including direct-rule parity, state recovery, previews and projection boundaries |
| Production room | 18 tests against workerd and the SQLite-backed Durable Object, including forced eviction and reseating |
| Production PvP browser scenarios | 4 passed in the final suite, including a normal Base victory, reconnect, completed-room recovery, rematch and concession |

The historical failure IDs remain `summon/10`, `summon/11`, `summon/12`, `summon/14`, `commands/K`, `debt/I`, `battle-presentation/L`, `battle-presentation/N`, `battle-presentation/P`, `creature-assist/M`, `token-movement/7` and `audio/1`. [Phase 37C reference failures](PHASE_37C_COMPLETION.md#regression-verification)

Run the repeatable automated checks from the repository root with the locked dependencies installed in both locations. The deployment guide includes browser installation and the Windows equivalents. [Local test commands](../multiplayer/README.md#test-locally-on-windows)

```sh
npm run validate:catalog
npm run test:expansion
npm run build
npm --prefix multiplayer run test:engine
npm --prefix multiplayer test
npm --prefix multiplayer run test:browser
node multiplayer/test/play-coverage.js fixed 200
node multiplayer/test/play-coverage.js expansion 480
```

Three full recovered-versus-uninterrupted headless matches reached ordinary Base victory. They used 2,064 typed commands, 88 forced reconstructions and 101 battles. Focused fixtures recover both setup orders, direction and Exchange, mandatory discard, private pile decisions, sealed equipment, intermediate combat choices, spell combat, final Continue, off-turn liquidation, an extra cast, Quick action, generated replacement, and the normal round-cap draw. [Full match recovery](../multiplayer/test/seeded-match.test.js) · [Focused recovery tests](../multiplayer/test/engine-recovery.test.js)

| Typed two-seat coverage | Fixed recipes | Ordinary expansion |
| --- | ---: | ---: |
| Complete matches | 200 | 480 |
| Authoritative commands | 114,712 | 366,455 |
| Battles | 5,892 | 11,926 |
| Base victories | 200 | 366 |
| Round-limit results | 0 | 114 |

The expansion policies used each ordinary card ID at least once through its matching typed cast, deployment, equipment or activation path. They observed 47 spell mechanics, 32 combat event types, 22 combat follow-up types, 967 Quick actions, 290 private pile decisions, 74 spell invasions, 3,457 spell-first and 3,074 board-first post-movement sequences. Four generated forms appeared naturally, and a focused two-seat fixture exercised consecutive Twin Golem and Titan Golem fusions. The existing randomized reserved-Special compatibility path completed 180 matches and 2,011 battles. The legacy ordinary runs reported all 480 Base wins, 5,596 battles and 244 distinct transformed creatures, then hit the legacy mode's existing summary guard after emitting results. These are headless coverage counts. [Coverage runner](../multiplayer/test/play-coverage.js) · [Generated forms fixture](../multiplayer/test/seeded-match.test.js)

The built browser lobby passed on 1366×768 desktop and 393×852 portrait profiles with distinct legal decks, both token placements, the same board and wallets, and a blocked third join. Two focused browser scenarios ran the production UI against a local Worker and test-provisioned checkpoints. They verified both spell windows, summoning, a Quick command and upgrade notification, a private pile choice through refresh, off-turn combat equipment, concealed choices through network interruption, mandatory discard, continuing combat choices and both Continue acknowledgments. [Browser checks](../multiplayer/test/browser.test.js) · [Focused gameplay browser checks](../multiplayer/test/browser-gameplay.test.js)

In the final suite, independent desktop and portrait profiles finished an unseeded match through the ordinary 5,000 Total Power Base rule in round 33, after 211 committed UI actions. The run used both spell phases, rolls, summons, Exchange and territory upgrades. It interrupted the network, refreshed a browser, returned to the title and resumed the completed room, then completed a fresh setup after mutual rematch agreement and checked the win after a confirmed concession. Both profiles' contents matched before and after the PvP results. The browser clock advanced presentation waits while the Worker used real gameplay and time. The run reported zero uncaught errors or rejected commands. The focused combat case also verified that incoming decisions stay accessible after dismissing the Match Menu. [Complete browser match](../multiplayer/test/browser.test.js) · [Combat dialog regression](../multiplayer/test/browser-gameplay.test.js)

## Local resource audit

Wrangler built a Worker bundle of 771.07 KiB, or 159.89 KiB gzip. Local first and subsequent room creation requests took approximately 138 ms and 70 ms, including routing, initialization and storage. A 30-command local WebSocket run measured 8.49 ms median and 42.23 ms p95 from send to acknowledgment and authoritative snapshot. Its largest complete snapshot message was 11,891 bytes. These are local end-to-end wall times. The route delegates gameplay to the Durable Object. The Worker carries no frontend assets. [Worker limits](https://developers.cloudflare.com/workers/platform/limits/)

Across three complete 60–67 round engine runs, match checkpoints peaked at 136–152 kB of UTF-8 JSON. Maximum projected per-seat snapshots were 37–40 kB before the small room envelope. Reconstruct-and-commit p95 main-thread CPU time ranged from 5.95 to 8.97 ms in Node 24.22.3. A focused suspended combat checkpoint ranged from 19.3 to 24.9 kB across two-death replacement and discard, sequential choice, and random-hit cases. Recovery work scales with the current checkpoint and one unresolved combat. The largest frontend asset was the 5.7 MB soundtrack, within the optional direct static host's per-file limit. [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/)

Each accepted gameplay action updates one SQLite-backed room record, then sends the tailored snapshots. The room retains the latest 160 log entries, eight battle records and 128 recent action acknowledgments. Expiry deletes the stored room and later the closure marker. Clients use no polling or keep-awake traffic. Two simultaneous private matches each have their own storage record and two authenticated sockets. Account billing combines any other usage. [Durable Object limits](https://developers.cloudflare.com/durable-objects/platform/limits/) · [Free plan limits and billing](https://developers.cloudflare.com/durable-objects/platform/pricing/)

## Deployment and live acceptance

The Windows guide contains the exact backend and frontend commands, account ownership check, origin configuration, itch.io packaging, direct HTTPS fallback, update, rollback, disabling instructions and live checklist. The expected production endpoint is `https://power-crystals-pvp.powercrystals.workers.dev`. [Windows and itch.io guide](../multiplayer/README.md) · [Live acceptance checklist](../multiplayer/README.md#live-acceptance-checklist)

| Milestone | Status |
| --- | --- |
| Implementation and local verification | Complete for review |
| Cloudflare production deployment | Pending user review, merge and Windows deployment |
| Two remote players on separate connections | Pending live playtest |
| Actual itch.io iframe and account-level Workers Free usage | Pending live origin and dashboard checks |

Reconnection depends on access to the same saved credential. The room can resume in a page with unavailable storage during an ordinary temporary network outage, but closing that page can lose the seat. The service depends on the Workers Free plan and the hosting origin, and the first deployment supplies the real origin allowlist. [Storage and external hosting](../multiplayer/README.md)
