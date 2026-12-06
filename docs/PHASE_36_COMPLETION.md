# Phase 36 completion

## Starting revision

The supplied `work` checkout of `Ozwaldo4581/PowerCrystals` was clean at `275653fab4169a33fb27f4dbd0a165ca47d3aeac`. Its `origin` was `https://github.com/Ozwaldo4581/PowerCrystals.git`, and `git ls-remote origin refs/heads/main` returned the same revision. This is the merged Phase 35 checkpoint. Development used `codex/phase-36-randomized-boards` from that commit. [Merged PR #24](https://github.com/Ozwaldo4581/PowerCrystals/pull/24) · [Phase 35 completion](PHASE_35_COMPLETION.md)

The verified implementation checkpoint is `3eb84d1ea41225b4d9b2209658b95f6abd39ea48`. The documentation commit records the results against that implementation.

## Setup lifecycle

Play Match and Rematch validate the currently selected Player recipe and create a fresh setup over the match board. Crystal Circuit retains its 24 clockwise positions, square geometry and adjacency. Base, Checkpoint A, Exchange and Checkpoint B occupy spaces 0, 6, 12 and 18. Twenty vacant, unowned level-1 territories each start with a base value of 100 C. Setup shuffles five Fire, five Water, five Earth and five Air elements across those territories. [Map and constants](../config.js) · [Rules overrides](RULES_OVERRIDES.md#phase-36-match-setup)

The match identity also identifies its setup. Setup lives in session memory and moves through `awaiting-coin`, `placing-tokens`, `ready` and `finalized`, with `cancelled` ending any pending stage. It retains immutable snapshots of the initial and final terrain assignments, the sampled coin-flip result, both placement entitlements and committed outcomes, any protected element and each starting wallet bonus. The coin-flip winner takes the first normal turn and places the second token. Normal gameplay, opening draws and Rival turn decisions wait for both token outcomes and final launch validation. [Authoritative setup](../prematch.js) · [Session transitions](../session.js)

| Token | First placer | Second placer | Committed effect |
| --- | --- | --- | --- |
| +1 Fire, +1 Water, +1 Earth, +1 Air | Available | Available | Uniformly convert one eligible ordinary territory to the selected element. |
| Skip | Available | Available | Add 50 C to the chooser's starting wallet. |
| Reroll Board | Unavailable | Available | Uniformly shuffle the current territory elements, preserving their counts and special spaces. |

An eligible conversion source differs from the chosen destination. When the first placer used an elemental token, the second conversion also excludes all territories currently matching that first element. Both participants can choose the same destination. If the first placer Skips, all nonmatching ordinary territories are eligible for the second elemental token. The result records the position and both elements. A reroll can return the same layout by chance and that result is accepted.

Finalization starts both wallets at 200 C and adds any Skip bonuses once. It derives opening share prices from the final board through `deriveShareMarket()`. At level 1 a count of three, four, five, six or seven gives a price of 13, 14, 15, 16 or 17 C respectively. The opening-deal mechanism stages both four-card hands together, and the committed winner starts round 1 with the usual turn draw. [Share market](../shares.js) · [Opening deal](../opening-deal.js)

Deployment, adjacency, terrain bonuses, board spells, transformations, economy, Rival evaluation and inspection use the live territories. Static map lookups provide geometry, movement distances and special-space checks. Randomized matches log the live terrain on arrival. Legacy replays keep their historical landing labels. [Rules](../rules.js) · [Board and inspection](../ui.js)

## Presentation

**Determine Turn Order** displays Player on the left and Rival on the right. A circular display alternates arrows on the dice-roll cadence and settles toward the participant whose result is already committed. It holds the readable result before placement begins. Reduced motion displays the result immediately. The coin uses registered tonal interface cues so animation audio leaves gameplay randomness untouched. Conversion uses the existing territory pulse and upgrade cue. [Setup view](../setup-view.js) · [Audio registry](../audio-registry.js)

The native token dialog shows the placement position, current counts and a preview of the selected token. If the first placer chose an element, the second sees the protection rule. The Player can change their selection until **Confirm Token** commits it. The Rival reveals its token automatically. Conversion feedback names the actual territory and highlights it. Reroll feedback shows the committed arrangement. Skip shows the 50 C bonus. After the final board and starting values are shown, the first turn begins automatically. [Setup view](../setup-view.js) · [Setup styling](../setup-view.css)

## Randomness and Rival strategy

Setup, gameplay, deck shuffle and persistent economy use separate randomness dependencies. In production, setup uses 32-bit Web Crypto samples. Fisher–Yates draws an unbiased index at each step, and conversion uses the same rejection sampler over its eligible positions. The coin flip splits the 32-bit range evenly. The deck shuffle has a separate injected source, and normal gameplay retains its existing random source. Selection, preview, animation and invalid commitments leave the setup stream untouched. The historical fixed-board initializer preserves the original gameplay coin flip and start sequence for fixtures and exact replay. [Setup sampler](../prematch.js) · [Session dependencies](../session.js) · [Production integration](../main.js)

The Rival compares each legal token by its change from the current board value, in crystal-equivalent units. The policy receives the public setup and its own immutable recipe. Opening chances come from recipe frequencies across the four-card deal and first turn draw. Scoring is deterministic. [Rival setup policy](../rival-setup.js)

| Factor | Weight and estimate |
| --- | --- |
| Deployment and affinity | Each territory contributes 75 times the fraction of recipe copies that can deploy there and 85 times the fraction that can deploy and match its terrain affinity. |
| Ownership prerequisites | Each required terrain contributes 120 times the qualifying recipe fraction, scaled by `territory count / (territory count + 2 × required territories)`. This gives diminishing returns as that terrain becomes more common. |
| Share access | Use the existing market price and a 100 C budget. Value each affordable share at 3 C of estimated upside, weighted by the recipe fraction that can deploy and matches the element. |
| Opening positions | Average the scores for the six first-roll endpoints. Weight the probability of an affordable eligible creature at 120 and of an affordable matching creature at 55. Apply a 0.75 multiplier when the actor takes the second normal turn. |
| Skip | Guaranteed 50 C. |

Conversion averages the score across every eligible source, including the effect of the first placement's protection. Reroll uses the current element frequencies to estimate each opening landing position's value. Its expected change comes from the positions because counts, deployment supply and share prices are preserved. Scores are compared to one millionth of a crystal. Ties use Skip, Fire, Water, Earth, Air, then Reroll in that order.

The original Rival recipe has six creatures of each ordinary affinity and twelve Neutral creatures. Its relatively even terrain value favors the guaranteed wallet bonus in sampled arrangements. Focused recipes exercise more asymmetric preferences, including conversion and reroll. All seven deterministic Rival setup tests passed. [Rival strategy tests](../scripts/expansion-phase-36-rival-setup.test.mjs)

## Profile and reward safeguards

Final launch re-reads the authoritative profile, checks that it belongs to the same identity and resolves the latest selected legal recipe. A changed profile identity, missing selection or illegal deck returns the Player to the menu or legal deck selection. If a previously readable saved profile becomes unavailable during setup, launch is rejected. Read-only practice remains available under the existing storage fallback. Persistent rewards require the confirmed profile identity from final launch. [Launch flow](../main.js) · [Match deck resolution](../match-deck.js) · [Profile store](../profile-store.js)

**Cancel Setup** invalidates pending setup work and returns to the title. The final summary remains cancellable while the IndexedDB recheck is in flight. Delayed title views and reset confirmations check menu eligibility before they open. Setup uses only in-match crystals. Canceling or rejecting launch records no result, changes no saved recipes or ownership and spends no Crystal Shards. The existing victory reward remains one unopened standard pack and 50 CS for the eligible launch profile. [Profile reset view](../profile-reset-view.js) · [Phase 35 reward and persistence rules](PHASE_35_COMPLETION.md#persistence)

## Verification

### Repeatable commands

```sh
npm ci --cache /tmp/power-crystals-npm
npm run validate:catalog
npm run test:expansion
npm run build
npm run preview
```

Use the preview’s `verification.html` for the carried suites. Layout, inspection, deployment, layered combat and historical smoke use the dedicated routes in the README. [Verification routes](../README.md#verification)

The workspace used Node.js 24.22.3 and npm 11.19.1. The npm install passed with the cache in `/tmp` after the default cache location reported a filesystem permission error.

### Deterministic and browser checks

Catalog validation passed for 487 definitions, including 471 ordinary collectibles, five named generated forms and eleven reserved Specials. Both original 50-card recipes passed validation. The 33 new deterministic cases comprise 26 setup, profile and reward cases and seven Rival cases. They cover board geometry and counts, bounded sampling, both orders, legal commitment, phase guards, exact-once finalization and reward identity. The focused carried deployed-effects suite passed all 17 cases. [Setup, profile and reward tests](../scripts/expansion-phase-36-prematch.test.mjs) · [Rival strategy tests](../scripts/expansion-phase-36-rival-setup.test.mjs)

| Check | Exact Phase 35 baseline | Phase 36 |
| --- | ---: | ---: |
| Catalog validation | Pass | Pass |
| Deterministic expansion suite | 2,416 passed | 2,449 passed |
| Production build, Vite 7.3.8 | 214 modules | 217 modules |
| Chromium regression, 32 suites | 543 passed, 13 failed | 543 passed, 13 failed |
| Layout | 23 passed, 3 failed | 23 passed, 3 failed |
| Inspection | 68 passed | 68 passed |
| Deployment cost | 4 passed | 4 passed |
| Layered combat | 80 passed | 80 passed |
| Historical production smoke | 186 groups, 188 checks passed | 186 groups, 188 checks passed |
| D3 production smoke | 22 passed | 22 passed |
| Phase 34 FINAL production smoke | 24 passed | 24 passed |
| Standalone profile and reward suites | 13 and 9 passed | 13 and 9 passed |
| Standalone audio suite | 54 passed, 1 failed | 54 passed, 1 failed |

Chromium 156.0.8078.79 reported all 32 suites and zero uncaught page errors. The profile fixture now resolves setup, concedes, uses Rematch and confirms the stored profile is identical. The layout fixture seeds setup and the opening draw separately to reach the historical assertions through current production controls. [Profile fixture](../profile-checks.js) · [Layout fixture](../layout-checks.js)

Independent production viewport checks passed at 1280×720, 1920×1080, 393×852 and 852×393. They exercised both arrow results, reverse placement, keyboard radio selection and preview switching, explicit confirmation, conversion highlighting, Escape focus restoration, and restored match controls after launch. The full board remained visible during selection and the final summary at 393×852. At 320×568 the controls stayed reachable while the dialog covered part of the board.

The focused Playwright runner passed all 14 production scenarios with zero uncaught errors. It covered both coin results, both placement positions, Rival reveal, conversion feedback, protected terrain, reroll, both participants using Skip, duplicate confirmation, cancellation, rapid Play and Rematch, stale deck and profile checks, read-only practice and the first normal turn. A focused protected-terrain case supplies a recipe of Fire creatures to the production setup ranker in the browser fixture. The subdirectory check at `/power-crystals/` loaded production assets and launched a match using normal browser randomness.

The desktop and portrait economy runs checked purchase cancellation and commitment, insufficient funds, individual reveal and reload recovery, 15 Common, nine Uncommon and three Rare acquisitions from three packs, collection sorting and filtering, protected-copy destruction and copied deck legality at 51 and 50 cards. A browser debugger fixture positioned the Player one move from Base with sufficient Total Power. Production movement, settlement and result controls awarded one receipt, 50 CS and one pack to the launch profile, and opening that pack succeeded. A separate run replaced the launch profile and verified that the old victory could not grant it a reward, including on retry. [Focused production browser runner](../scripts/check-phase-36-browser.mjs)

```sh
PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs CHROMIUM_PATH=/usr/bin/chromium \
  node scripts/check-phase-36-browser.mjs PREVIEW_URL SUBDIRECTORY_URL
```

### Exact legacy replays

All 200 fixed-recipe replays and 48 obligation and protection replays matched the exact merged Phase 35 checkout. The comparator checked committed events, results, settlements, metrics and terminal state after normalizing generated match and copy identifiers. All 248 matches ended at Base. The legacy initializer preserved the fixed terrain arrangement, opening deal and gameplay RNG sequence.

| Start seed | Fixed recipes matched | Fixed wins, Player / Rival | Obligation and protection matched | Obligation wins, Player / Rival |
| --- | ---: | ---: | ---: | ---: |
| `20270701` | 100 / 100 | 2 / 98 | 24 / 24 | 0 / 24 |
| `4294967246` | 100 / 100 | 4 / 96 | 24 / 24 | 1 / 23 |

Capture each batch using `node scripts/compare-increment-10-b4-replays.mjs capture CHECKOUT PROFILE SEED COUNT OUTPUT.gz`, where `PROFILE` is `fixed` or `obligations`. Run `node scripts/compare-increment-10-b4-replays.mjs compare-exact BASELINE.gz CANDIDATE.gz` on matching inputs. [Replay comparator](../scripts/compare-increment-10-b4-replays.mjs)

### Randomized-board simulation

The randomized driver uses the production session setup and Rival token policy. Its seeded Player token choices use their own stream, separate from setup outcomes and the Player’s normal gameplay policy. Two independent captures of eight randomized matches per start seed matched all 16 setup and gameplay trajectories using the exact comparator and its optional `randomized` capture argument. [Simulation driver](../match-simulation.js) · [Setup invariants](../simulation-audit.js)

```sh
node scripts/phase-36-audit.mjs 20270701 100
node scripts/phase-36-audit.mjs 4294967246 100
node scripts/simulate-phase-34-final.mjs 20270701 120 0 --randomized
node scripts/simulate-phase-34-final.mjs 20270701 120 120 --randomized
node scripts/simulate-phase-34-final.mjs 4294967246 120 0 --randomized
node scripts/simulate-phase-34-final.mjs 4294967246 120 120 --randomized
node scripts/simulate-phase-34-reserved-specials.mjs 60 20270701 --randomized
```

| Cohort and starting seed | Completed | Failures | Wins, Player / Rival | First turn, Player / Rival | Battles | Double Skip |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Fixed recipes `20270701` | 100 | 0 | 3 / 97 | 51 / 49 | 1,146 | 17 |
| Fixed recipes `4294967246` | 100 | 0 | 2 / 98 | 54 / 46 | 1,163 | 16 |
| Ordinary expansion `20270701` | 240 | 0 | 4 / 236 | 116 / 124 | 2,686 | 52 |
| Ordinary expansion `4294967246` | 240 | 0 | 4 / 236 | 121 / 119 | 2,795 | 42 |
| Reserved Specials `20270701` | 180 | 0 | 6 / 174 | 92 / 88 | 2,127 | 37 |
| **Total** | **860** | **0** | **19 / 841** | **434 / 426** | **9,917** | **164** |

All 860 audited matches ended at Base and passed the setup and gameplay invariants. Each run produced distinct initial and final layouts within its batch. Both fixed-recipe runs also passed a focused double-Skip game that reached an exact tie after 100 complete rounds and 200 turns. The winner counts describe the seeded Player and Rival policies used for coverage.

| Token | Player | Rival |
| --- | ---: | ---: |
| +1 Fire | 135 | 0 |
| +1 Water | 132 | 0 |
| +1 Earth | 189 | 0 |
| +1 Air | 167 | 0 |
| Skip | 164 | 860 |
| Reroll Board | 73 | 0 |

The Rival favored the 50 C bonus across these recipe pairings. Focused deterministic and browser cases exercised Rival conversion and protection, and a focused strategy case exercised Rival reroll.

| Coverage area | Observations |
| --- | --- |
| Movement and arrivals | 53,443 movement rolls, 15,743 checkpoint payments, 7,374 completed laps, 2,229 Exchange visits |
| Deployment and combat | 13,499 summons on terrain differing from its historical fixed-space element, 2,695 adjacent invasions, 6,544 battles with adjacency Attack and 1,652 with terrain Health bonuses |
| Board spells and transformations | 2,757 spell casts with observed board changes, 2,037 battles with temporary forms and 777 permanent transformations |
| Shares and obligations | 1,160 share trades, 8,262 observed obligations, 7,992 settled tolls, 3,719 liquidations and 266 bankruptcies |

Together the ordinary expansion batches observed all 244 eligible ordinary creature IDs through Chaos Spawn, Skinwalker, Shifter Ring and Shapeshift. Their individual distinct result counts were 239, 77, 243 and 232. The ordinary batches ran across nine established recipe pairings, and the reserved audit ran 60 matches per recipe across three explicit Rival recipes. [Ordinary audit](../scripts/simulate-phase-34-final.mjs) · [Reserved audit](../scripts/simulate-phase-34-reserved-specials.mjs)

### Known failures and limitations

The 13 regression failures match exact Phase 35 by case identifier. The affected cases are `summon/10`, `summon/11`, `summon/12`, `summon/14`, `commands/K`, `debt/I`, `battle-presentation/L`, `battle-presentation/N`, `battle-presentation/P`, `creature-assist/M`, `movement-status/O`, `token-movement/7` and `audio/1`.

The three carried layout failures are the seventh-slot discard controls at 1280×720 and 1920×1080, and the long turn prompt at 1920×1080. [Phase 35 comparison](PHASE_35_COMPLETION.md#deterministic-and-carried-browser-checks)

## Files changed

| Area | Paths |
| --- | --- |
| Setup, opening and match rules | `prematch.js`, `rules.js`, `session.js`, `opening-deal.js` |
| Rival setup evaluation | `rival-setup.js` |
| Profile and launch integration | `main.js`, `match-deck.js`, `profile-reset-view.js` |
| Presentation and in-game rules | `setup-view.js`, `setup-view.css`, `dice-roll-view.js`, `game.css`, `index.html` |
| Deterministic tests | `scripts/expansion-phase-36-prematch.test.mjs`, `scripts/expansion-phase-36-rival-setup.test.mjs` |
| Browser verification | `scripts/check-phase-36-browser.mjs`, `layout-checks.js`, `profile-checks.js` |
| Seeded audits and replay comparison | `match-simulation.js`, `simulation-audit.js`, `scripts/phase-36-audit.mjs`, `scripts/compare-increment-10-b4-replays.mjs`, `scripts/simulate-phase-34-final.mjs`, `scripts/simulate-phase-34-reserved-specials.mjs` |
| Documentation | `README.md`, `PROJECT_NOTES.md`, `AGENTS.md`, `docs/RULES_OVERRIDES.md`, `docs/PHASE_36_COMPLETION.md` |

## Manual playtest checklist

- Start Play Match at 1280×720 or 1920×1080, then on mobile portrait and landscape. Check that the board remains visible around the dialogs and the placement controls fit or scroll into view. Use Tab, arrow keys on token options, Space and Escape to check navigation and focus.
- Play through both coin-flip outcomes. Check that the arrow and result text agree, then confirm that the coin-flip winner places second and takes the first normal turn. Repeat with reduced motion enabled.
- Change token selections before confirming. Check that the board, counts and wallets stay as shown until commitment. Confirm an elemental token and check the updated counts and highlighted territory. Use the focused browser fixture to exercise the protected element against a conversion-oriented Rival recipe.
- Choose Skip and verify 250 C for the chooser. When placing second, choose Reroll Board and check the preserved counts and the four fixed special positions. Verify the final elemental share prices and check that the normal first-turn draw occurs once.
- Cancel during the coin flip and again during token selection. Check the title balances and saved selection, then start a fresh setup. Complete a match or concede, choose Rematch and check that setup starts fresh.
- In a disposable browser profile or origin, invalidate the selected recipe during setup from a second tab and check that the title offers deck selection. Repeat with a profile replacement and check that setup ends. If the second tab selects a different legal deck under the same profile, check that the match uses that deck. After a later valid launch, verify one saved reward after a victory and no reward for a concession.
