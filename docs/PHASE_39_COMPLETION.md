# Phase 39 FINAL completion

## Starting checkpoint

GitHub `main` and merged PR #31 were verified at `1cf3a95e048f7c004db4346c4c2e5ac14424c380` on `origin`, `https://github.com/Ozwaldo4581/PowerCrystals.git`. The initial local `work` checkout was clean at `af32f076652cfe155d6f30f04dd53138c75852b7`, the Phase 38A merge. The Phase 39 implementation starts at the verified Phase 38 FINAL merge on `codex/phase-39-unified-match-rewards`. [Phase 38 FINAL merge](https://github.com/Ozwaldo4581/PowerCrystals/pull/31) · [Phase 38 FINAL verification](PHASE_38_FINAL_COMPLETION.md)

The implementation revision is `35715fcfde1c699f8d456a2aa79d85a8afad95c7`. The final carried-browser fixture updates are in `226a9979ab11dbfa7f26f491ab69ab1e370903b8`. [Implementation](https://github.com/Ozwaldo4581/PowerCrystals/commit/35715fcfde1c699f8d456a2aa79d85a8afad95c7) · [Fixture updates](https://github.com/Ozwaldo4581/PowerCrystals/commit/226a9979ab11dbfa7f26f491ab69ab1e370903b8)

## Reward rules

Single-player and online multiplayer use match reward rules version 1. On a normal Base victory or round-limit finish, each human participant earns `floor(final Total Power / 100)` CR from their own immutable final result. The result records wallet crystals, owned territory value and share market value. The winner also earns one unopened standard booster pack. A legitimate round-limit win can award a pack at a Total Power below 5,000. [Shared reward calculator](../match-rewards.js) · [Authoritative result](../rules.js)

| Outcome | Final Total Power | CR | Standard packs |
| --- | ---: | ---: | ---: |
| Victory | 5,250 | 52 | 1 |
| Round-limit victory | 4,875 | 48 | 1 |
| Defeat | 3,000 | 30 | 0 |
| Draw | 4,250 | 42 | 0 |
| Defeat | 99 | 0 | 0 |
| Defeat | 100 | 1 | 0 |
| Concession win or loss | Any | 0 | 0 |

The explicit eligible reasons are `base-victory` and `round-limit`. Abandoned, expired, canceled and development results grant zero CR and zero packs. A match can still qualify after a temporary disconnect if it later finishes normally. The fixed 50 Crystal Shards victory payout ends with Phase 38 rules. [Phase 39 rules](RULES_OVERRIDES.md#phase-39-match-rewards)

CR replaces the CS abbreviation for the Crystal Shards balance held in `crystalShards`. In-match crystals use C. New profiles still start with 200 CR and two unopened standard packs. A standard pack costs 200 CR and uses the same random draws of five Common, three Uncommon and one Rare card. Destruction pays 5, 10 or 15 CR per eligible Common, Uncommon or Rare copy. Collections, saved decks, pack records, starter and deck protections, and profile reset follow their existing rules. [Profile and economy code](../profile-store.js)

## Credit and presentation

The shared calculator validates the reported match identity, reason, outcome, rules version and final participant data. Single-player uses the profile bound at launch. The browser re-reads the profile before writing. The IndexedDB profile transaction saves the CR increase, any pack identity and the versioned receipt together. The ledger is keyed by match ID within a profile and retains eligible zero-value receipts. A repeat claim returns the existing receipt, including an original pack reference if present. Concurrent tabs use the same transactional authority. Historical receipts and balances remain intact. [Reward calculation](../match-rewards.js) · [Profile transactions](../profile-store.js) · [IndexedDB storage](../profile-indexed-db.js)

The Match Rewards screen shows Victory, Defeat or Draw, final Total Power, earned CR and any earned pack. It distinguishes an eligible zero-value award, saving, saved, an existing credit, save failure and read-only practice. Saving runs independently of the screen. A failed save offers Retry and an explicit warning before the player abandons the pending reward. The title balance and pack count refresh after credit. Result sounds play once per presentation. [Result and profile integration](../main.js) · [Reward screen](../reward-view.js)

## Multiplayer delivery and recovery

The browser binds its local profile to an authenticated seat before readiness with an opaque launch identifier. The server holds that identifier with the seat and freezes it for the match. On eligible completion, the Durable Object applies the shared calculator to the authoritative final result, persists each seat's entitlement alongside match state, then sends it only to that seat. The public final result can still show both participants' statistics. The room accepts a reward acknowledgement scoped to the authenticated seat and entitlement. The server derives all reward amounts from its own result. [Room](../multiplayer/room.js) · [Protocol](../multiplayer/protocol.js)

The browser stages its received entitlement for recovery, then re-reads the original bound profile and commits through IndexedDB. It sends `reward-ack` after a successful credit or repeat receipt lookup. The server identifies it by the authenticated seat and the receipt ID, and can confirm it repeatedly. Lost delivery and lost acknowledgement can be retried after reconnect or room reconstruction. The per-profile ledger prevents another credit for the same match even if the browser encounters that match through another seat. Resetting the profile leaves the original entitlement bound to the deleted identity. [Browser transport](../multiplayer-client.js) · [Browser reward recovery](../multiplayer-rewards.js)

Pending entitlements survive rematch and remain recoverable through authenticated access after ordinary room closure. The room retains its 24-hour inactivity policy. Reconnecting, retrying delivery and acknowledging credit leave the original deadline in place. A rematch waits if either seat holds 64 outstanding receipts. The current acknowledged receipt remains available in the completed room, and acknowledged older receipts are pruned at the next launch. Browser-staged receipts can outlast room expiration while the data and original profile remain available. [Room lifecycle and troubleshooting](../multiplayer/README.md#match-rewards-and-recovery)

## Compatibility and recovery limits

Deploy the matched frontend and Worker from the same revision. The Phase 39 protocol, compatibility and persisted room schema versions are 2. Incompatible clients are rejected at auth. Stored Phase 38 matches retain Phase 38 reward eligibility. An unfinished Phase 38 match can continue after both users update their frontend, and a completed Phase 38 match receives no Phase 39 award. Fresh matches and rematches use Phase 39 reward rules. Finish active matches and save pending rewards before updating. [Compatibility and rollback](../multiplayer/README.md#updates-rollback-and-service-removal)

The browser profile and saved seat credential normally belong to the same browser storage and frontend origin. Losing both the server recovery window and a local staged receipt ends multiplayer reward recovery. Single-player retry uses the completed result in the active page. A deleted profile cannot receive a pending credit. The room service authenticates the entitlement source and seat. Collection contents still live in a browser-local database that the user can edit. Exactly-once applies to supported local transactions, including concurrent claims, retry and reconnect. [Storage and trust model](../multiplayer/README.md#match-rewards-and-recovery)

## Verification

| Check | Phase 38 FINAL | Phase 39 |
| --- | --- | --- |
| Catalogue validation | Passed | Passed |
| Deterministic expansion tests | 2,557 passed | 2,565 passed |
| Exact single-player gameplay replays | 48 matched | 48 matched |
| Chromium regression | 548 passed, 12 historical failures | 551 passed, same 12 historical failures |
| Inspection and layered combat | 68 and 80 passed | 68 and 80 passed |
| Layout and deployment cost | 33 and 4 passed | 33 and 4 passed |
| Historical production, D3 and Phase 34 FINAL smoke | 188, 22 and 24 passed | 188, 22 and 24 passed |
| Standalone profile and reward checks | 13 and 9 passed | 16 and 9 passed |
| Standalone audio | 58 passed, 1 historical failure | 58 passed, same historical failure |
| Focused Phase 36 browser workflows | 14 passed | 14 passed |
| Focused Phase 37 through 37C browser workflows | 26 passed | 26 passed |
| Multiplayer engine and session | 35 passed | 39 passed |
| Worker and Durable Object | 18 passed | 33 passed |
| Production multiplayer browser scenarios | 4 passed | 7 passed |
| Focused Phase 39 single-player browser scenarios | — | 5 passed |
| Headless typed PvP coverage | 680 matches, 471 ordinary cards | 680 matches, all 471 ordinary cards |
| Production build and deployment dry run | Passed | Passed, including a dry run with the confirmed itch.io origin |

Chromium 156.0.8078.79 completed all 32 carried browser suites with zero uncaught page errors on both the detached Phase 38 baseline and the Phase 39 build. The historical failure IDs are `summon/10`, `summon/11`, `summon/12`, `summon/14`, `commands/K`, `debt/I`, `battle-presentation/L`, `battle-presentation/N`, `battle-presentation/P`, `creature-assist/M`, `token-movement/7` and `audio/1`. [Phase 38 FINAL baseline](PHASE_38_FINAL_COMPLETION.md#verification)

The exact replay comparison used both fixed and obligation recipes, each in 12-match cohorts starting at `20270701` and `4294967246`. The randomized production setup and flexible post-movement action order matched in all four cohorts. The comparator normalizes generated identities and checks results, terminal state, settlements and gameplay event sequences. [Exact replay comparator](../scripts/compare-increment-10-b4-replays.mjs)

Headless PvP replayed the 200 fixed-recipe and 480 ordinary-expansion cohorts. The runs matched Phase 38's totals of 114,712 and 366,455 authoritative commands, 5,892 and 11,926 battles, 200 and 366 normal Base victories, and zero and 114 round-limit results. [PvP coverage runner](../multiplayer/test/play-coverage.js)

The 15 added Worker tests use workerd and the SQLite Durable Object. They exercise seat-scoped results, both winners and concessions, a draw, practice, protocol compatibility, failed delivery and lost acknowledgement, reconstruction, pending rematch rewards, closure and expiration. The normal round-limit fixtures also compare authoritative gameplay checkpoints. Four added browser-session tests cover local delivery, profile binding and retry. [Worker tests](../multiplayer/test/worker.test.js) · [Browser-session tests](../multiplayer/test/browser-session.test.js)

Wrangler's dry run with `ALLOWED_ORIGINS` set to `https://html-classic.itch.zone` produced a 779.60 KiB Worker bundle, 161.73 KiB gzip. The production deployment remains for the Windows handoff below.

Independent desktop and portrait browser profiles finished an ordinary multiplayer Base victory in round 33 with 214 committed UI actions in the final consolidated run. Both profiles received the calculated CR and the winner received one pack. The run returned to the title, resumed the completed room, refreshed after credit, rematched and verified no additional credit after concession. Focused Worker-backed browser cases covered lost acknowledgement, retry after a failed save, profile replacement and recovery after room closure. The five single-player reward scenarios used deterministic fixtures and actual production controls. [Complete browser match](../multiplayer/test/browser.test.js) · [Multiplayer browser fixtures](../multiplayer/test/browser-gameplay.test.js) · [Single-player browser fixtures](../multiplayer/test/browser-rewards.test.js)

The automated production browser verification used an isolated local Worker. The deployment checklist covers the separate live itch.io and Cloudflare run.

## Windows deployment and live checks

The production Worker remains `power-crystals-pvp` on `powercrystals.workers.dev`, using Workers Free and the `ROOMS` SQLite Durable Object binding and `v1` migration. The confirmed frontend origin is `https://html-classic.itch.zone`. Preserve your exact allowlist when pulling. The Windows guide covers pulling, installing locked dependencies, validating the Worker config and exact origin, running a dry run, deploying the existing Worker, building the frontend and publishing the itch.io ZIP. The Phase 38A prototype remains on its separate deployment. [PowerShell commands](../multiplayer/README.md#deploy-the-backend-on-windows) · [Frontend build and publication](../multiplayer/README.md#configure-the-frontend-and-package-for-itchio)

- [ ] After publishing the matched build, open it from the actual itch.io iframe on two separate devices or browser profiles and confirm the production backend and origin.
- [ ] Note each profile's CR and unopened packs, finish a normal multiplayer match, and check each seat's calculation and the winner's pack. Check single-player Match Rewards against the same rule.
- [ ] Interrupt the connection and return to the completed room from the original browser. Reload after credit and verify that receipt and balances stay consistent.
- [ ] Start a rematch, then concede. Check both profiles retain their existing balances and packs.
- [ ] Use a disposable profile to check a failed save and Retry. Verify that resetting a profile leaves a pending reward bound to the old identity.
- [ ] Check the deployed version and Workers Free usage in Cloudflare. [Full multiplayer acceptance checklist](../multiplayer/README.md#live-acceptance-checklist)
