# Phase 37 completion

## Starting and implementation revisions

GitHub and the fetched `origin/main` agreed on `442022d3eb8212ddb1468895faa57d325969aff6`, the merge of Phase 36 PR #25. The supplied clean `work` branch pointed to the earlier Phase 35 merge at `275653fab4169a33fb27f4dbd0a165ca47d3aeac`. The branch `codex/phase-37-gameplay-actions` starts at the verified Phase 36 merge. [Phase 36 PR](https://github.com/Ozwaldo4581/PowerCrystals/pull/25)

The implementation revision is `1bbaacc9a1cb913b8818d6059c16655cc13c26b0`. [Implementation diff](https://github.com/Ozwaldo4581/PowerCrystals/commit/1bbaacc9a1cb913b8818d6059c16655cc13c26b0)

## Turn order and spell resolution

1. Start the active participant’s turn, run the normal draw step and resolve any mandatory discard.
2. Cast or pass in the first spell phase. Resolve any choices and card-granted extra casts.
3. Roll and move, or resolve the transportation that replaced the roll. Settle the landing, Exchange, combat and compulsory payments.
4. Take an available summon, invasion or territory command. Resolve movement, combat, entry effects and Quick actions that follow.
5. Choose **Finish Board Actions**. This is available when the ordinary allowance is still unused or no board action is legal.
6. Cast or pass in the second spell phase. Resolve any choices and card-granted extra casts, then end the turn.

The Player uses **End Turn** after the second spell phase settles. The Rival runs its normal turn orchestration and evaluates both spell windows independently. Both participants share spell eligibility, exact hand-copy binding, current cost and target checks, applicable protection, and the commitment path. Late movement statuses are evaluated against the next legal roll. Forecasts use public state and their own projections.

The Phase 36 setup still completes before the first draw. The 5,000 Total Power target at Base and the 100-round cap use the existing result and profile reward paths.

A pending spell carries its original phase through private pile choices, extra discards, movement, equipment selection, combat choices, manual **Continue**, and obligation settlement. After a first-phase spell, the turn advances to movement unless the effect resolves a skipped roll or grants a first-phase extra cast. After a second-phase spell, the turn reaches End unless the spell grants a second-phase extra cast. End-of-turn effects and round settlement run at the committed handoff.

Late transportation preserves the earlier roll. The caster’s landing still resolves applicable Base or checkpoint effects, Exchange, toll and eligible enemy landing combat. A legal late invasion can spend the turn’s original unused ordinary board allowance. A late vacant or friendly landing grants no ordinary summon or command window. Base Recall on the other participant relocates that participant without replaying the caster’s landing. Direct creature movement and remote combat retain their normal spell effects. Fixed-round spell statuses expire at the caster’s corresponding first or second spell boundary. A forced end through bankruptcy processes a due second-phase expiry if that turn skipped the phase. Next-roll and next-complete-turn statuses keep their existing consumption rules. [Rules overrides](RULES_OVERRIDES.md#phase-37-turn-and-spell-timing)

## Territory upgrades and action controls

Territory notifications consume authoritative level-increase events with per-match IDs. The event records the actor, position, live element and previous and new levels. A normal paid upgrade supplies its committed cost. The presentation queues rapid increases and highlights the affected spaces. Player uses cyan and Rival uses red. Reduced motion retains a static outline and fast Rival shortens its notices. Match teardown clears the queue and highlight.

Click or use the keyboard on a hand card to select its exact copy. The card’s pressed state and highlight persist through inspection. Mandatory discards still require confirmation, and repeated ordinary inspection can open the full-card viewer.

The Inspector shows action controls for its selection, including **Cast Spell** for an eligible Player spell in either phase. The board-center Turn Controls show currently legal categories even with no matching selection. They can open the same spell, summon, territory, ability and invasion windows. The shared summon cost window confirms even a zero-cost summon. It prompts for an exact hand slot when multiple creatures qualify and none is selected. The territory picker opens when several eligible spaces need disambiguation. Enemy landings still open their decision dialog. **Back to Board** leaves the decision pending while exposing center and Inspector invasion actions.

The Player and Rival HUD panels use equal fixed tracks at each layout size. Desktop sizing follows `clamp(104px, 15.12dvh, 166px)`, approximately 1.8× the Phase 36 sizing. Wallet and Total Power remain visible with aligned tabular numerals. The Details dialog remains available for expanded statistics. The Inspector can scroll in the remaining space, and the narrow and short layouts preserve hand access and board perimeter visibility.

## Main source files

| Area | Files |
| --- | --- |
| Rules and orchestration | `rules.js`, `session.js`, `state.js`, `shared-status.js`, `transportation-spells.js` |
| Rival and simulations | `rival-candidates.js`, `rival-evaluator.js`, `rival-public.js`, `match-simulation.js`, `simulation-audit.js`, simulation and replay scripts |
| Actions and HUD | `index.html`, `main.js`, `ui.js`, `turn-action-options.js`, `hands-view.js`, `spell-view.js`, `territory-view.js`, `deployment-cost-view.js`, `match-layout.css` |
| Committed upgrades | `territory-upgrades.js`, `territory-upgrade-view.js`, `territory-upgrade-view.css`, board spell and combat settlement |
| Regression coverage | Phase 37 deterministic cases, production browser runner, responsive layout checks and carried fixture adaptations |

## Verification

### Commands

```sh
npm ci --cache /tmp/power-crystals-phase37-npm
npm run validate:catalog
npm run test:expansion
npm run build
npm run preview
```

Node.js 24.22.3, npm 11.19.1, Vite 7.3.8 and Chromium 156.0.8078.79 were used. The first npm install could not create the default cache. The cache path above completed the locked install. The build transformed 220 modules. Catalog validation passed for 471 ordinary collectibles, five generated forms, eleven reserved Specials and both original 50-card recipes. All 2,499 deterministic checks passed, including 43 Phase 37 gameplay cases and seven upgrade cases.

### Production browser checks

Run the fresh production workflows against the built preview with the system Chromium executable and an existing Playwright installation.

```sh
PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs CHROMIUM_PATH=/usr/bin/chromium \
  node scripts/check-phase-37-browser.mjs PREVIEW_URL
PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs CHROMIUM_PATH=/usr/bin/chromium \
  node scripts/check-phase-36-browser.mjs PREVIEW_URL SUBDIRECTORY_URL
```

| Check | Exact Phase 36 | Phase 37 |
| --- | ---: | ---: |
| Chromium regression, 32 suites | 543 passed, 13 failed | 543 passed, 13 failed |
| Layout | 23 passed, 3 failed | 33 passed |
| Inspection | 68 passed | 68 passed |
| Deployment cost | 4 passed | 4 passed |
| Layered combat | 80 passed | 80 passed |
| Historical production smoke | 188 checks passed | 188 checks passed |
| D3 production smoke | 22 passed | 22 passed |
| Phase 34 FINAL production smoke | 24 passed | 24 passed |
| Standalone profile and reward | 13 and 9 passed | 13 and 9 passed |
| Standalone audio | 54 passed, 1 failed | 54 passed, 1 failed |
| Phase 36 focused production scenarios | 14 passed | 14 passed |
| Phase 37 focused production scenarios | — | 10 passed |

The two seventh-slot discard failures and the 1920×1080 wrapped turn-prompt failure passed. The seventh-slot assertions still check card geometry, reachability and selection. The other regression failures match the exact Phase 36 case IDs.

- Summon and territory failures include `summon/10`, `summon/11`, `summon/12`, `summon/14`, `commands/K` and `debt/I`.
- Combat presentation and assist failures include `battle-presentation/L`, `battle-presentation/N`, `battle-presentation/P` and `creature-assist/M`.
- Movement and audio failures include `movement-status/O`, `token-movement/7` and `audio/1`.

The 14 focused setup and economy scenarios include both coin results, reverse placement, conversion protection, reroll, Skip, canceled and rejected setups, subdirectory deployment, Play Match, Rematch, exact-once rewards, profile replacement and pack opening.

The ten Phase 37 workflows use the built app’s actual controls, with the starting hand and board seeded for focused cases. They cover exact Inspector spell selection and unselected center Cast and Summon, paid and granted upgrades, both upgrade colors during combat, second-phase remote combat with Continue, late participant relocation, activated ability guidance, seventh-slot keyboard discard, the landing invasion and toll controls, and independent Rival casting. The observed production runs reported zero uncaught browser errors.

The layout route checks equal participant heights, complete ten-digit Wallet and Total Power, selected-state and status visibility, and absence of internal stat scrolling.

| Viewport | Player and Rival height |
| --- | ---: |
| 1280×720 | 108.86 px |
| 1920×1080 | 163.28 px |
| 393×852 | 112 px |
| 852×393 | 94 px |
| 320×568 | 112 px |

### Replay verification

The test-only single-phase flow is independent of the fixed-board initializer. The historical comparator matched events, settlements, metrics, results and terminal state after normalizing generated identities and added observer fields.

| Replay cohort | Start seed `20270701` | Start seed `4294967246` |
| --- | ---: | ---: |
| Fixed recipes, exact Phase 36 comparison | 100/100 | 100/100 |
| Obligations and protection, exact Phase 36 comparison | 24/24 | 24/24 |
| Randomized boards with legacy turn flow, exact Phase 36 comparison | 8/8 | 8/8 |
| Randomized boards with both spell phases, two independent captures | 8/8 | 8/8 |

Capture with `node scripts/compare-increment-10-b4-replays.mjs capture CHECKOUT PROFILE SEED COUNT OUTPUT.gz`. Add `randomized` for the production setup and `--two-spell-phases` for the new turn flow. Compare matching captures with `node scripts/compare-increment-10-b4-replays.mjs compare-exact BASELINE.gz CANDIDATE.gz`.

### Randomized simulation

```sh
node scripts/phase-36-audit.mjs 20270701 100
node scripts/phase-36-audit.mjs 4294967246 100
node scripts/simulate-phase-34-final.mjs 20270701 120 0 --randomized
node scripts/simulate-phase-34-final.mjs 20270701 120 120 --randomized
node scripts/simulate-phase-34-final.mjs 4294967246 120 0 --randomized
node scripts/simulate-phase-34-final.mjs 4294967246 120 120 --randomized
node scripts/simulate-phase-34-reserved-specials.mjs 60 20270701 --randomized
```

| Cohort and start seed | Completed | Failed | Player wins | Rival wins | Draws | Base endings | Round-limit endings |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Fixed recipes · 20270701 | 100 | 0 | 2 | 98 | 0 | 100 | 0 |
| Fixed recipes · 4294967246 | 100 | 0 | 4 | 96 | 0 | 100 | 0 |
| Ordinary expansion · 20270701 | 240 | 0 | 8 | 232 | 0 | 240 | 0 |
| Ordinary expansion · 4294967246 | 240 | 0 | 4 | 236 | 0 | 240 | 0 |
| Reserved Rival Specials · 20270701 | 180 | 0 | 7 | 173 | 0 | 180 | 0 |
| **Total** | **860** | **0** | **25** | **835** | **0** | **860** | **0** |

| Participant | Spell phase | Casts | Passes | Extra casts included | Participant moves | Creature moves | Combats |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Player | First | 4,429 | 22,864 | 43 | 0 | 115 | 155 |
| Player | Second | 2,217 | 24,368 | 14 | 0 | 106 | 133 |
| Rival | First | 2,066 | 25,151 | 7 | 0 | 52 | 73 |
| Rival | Second | 598 | 25,617 | 2 | 0 | 23 | 20 |

The audits recorded 9,966 battles, 8,258 obligations and 3,542 liquidations. Bankruptcy shortened 275 Player turns before the second spell phase closed. All runs passed the action, settlement and state invariants with zero unresolved decision or continuation failures. The two additional double-Skip round-limit fixtures both drew after 100 complete rounds, with 100 passes in each phase per participant. Winner counts describe these seeded policies and recipes.

The established cohorts produced no participant relocations from spells. A supplemental set of 12 randomized games with transport-rich recipes observed 31 late Player relocations, 22 late Rival relocations, 43 late Player creature moves, 16 late Rival creature moves and 24 late combats. All 12 finished at Base and the scenario results reproduced exactly on a repeat run. Dedicated deterministic and production browser cases also cover late relocation, Exchange, toll, combat, and Base victory.

### Timing and test scope

The printed transportation instruction to skip the normal roll applies prospectively. Late transportation preserves the earlier roll and resolves the new arrival under the existing rules. A legal late enemy invasion can spend an unused allowance and can lead to its normal combat and Quick decisions. The established forced turn end after bankruptcy can occur before the second spell opportunity.

The Chromium runs used scripted and headless scenarios. Physical-device, audio listening and assistive-technology checks remain part of playtesting.

### Manual playtesting checklist

- Use ordinary match randomness for several full turns. Cast before and after movement, use and pass board actions, and confirm the phase names and next action remain clear without using the event log.
- Try late transportation into an enemy land and late remote combat. Complete equipment, any debt and **Continue**, then check that the expected spell or end control returns.
- Watch both colors of upgrade feedback through ordinary and fast Rival playback. Test back-to-back upgrades, open a mandatory dialog during a notice, and Rematch.
- On a physical small-screen device, select the seventh card during a required discard and read Wallet and Total Power at both supported orientations. Repeat with keyboard, reduced motion and screen-reader announcements where available.
