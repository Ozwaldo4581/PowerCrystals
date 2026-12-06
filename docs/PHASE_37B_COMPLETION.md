# Phase 37B completion

## Starting and implementation revisions

GitHub `main` and the fetched `origin/main` agreed on `c8fab5ab19292fe63ce78839b0d7b8ade9fc6c2f`, the merge of Phase 37A PR #27. The supplied clean `work` branch was at the Phase 35 merge `275653fab4169a33fb27f4dbd0a165ca47d3aeac`. The branch `codex/phase-37b-multiple-participant-statuses` starts from the verified Phase 37A merge, which includes the Phase 37 checkpoint `d4878697049152368333401de4fd633459f23623`. [Phase 37A PR](https://github.com/Ozwaldo4581/PowerCrystals/pull/27) · [Starting verification baseline](PHASE_37A_COMPLETION.md)

The implementation revision is `845d7d05faece0dad242955c33f015200fc8f444`. [Implementation and changed files](https://github.com/Ozwaldo4581/PowerCrystals/commit/845d7d05faece0dad242955c33f015200fc8f444)

## Participant statuses

Player and Rival each have an authoritative `statuses` collection. Each immutable entry carries the status definition ID, source card, applying participant, target, application time, and expiration record. A successful application replaces an existing entry with the same canonical identity and keeps the new entry's source and deadline. Invalid and negated applications preserve the previous instance. Entries are ordered oldest to newest, with a successful replacement placed at the end. Occupied territories keep their original single slot, and Land Lock continues to occupy its area slot. The collection initializes with each fresh match. Persistent profile data has no match-status field to migrate. [Status definitions and lifecycle](../shared-status.js) · [Match state](../state.js) · [Profile data](../profile.js)

### Identity and polarity

Polarity describes each status's effect on the affected participant and is independent of the gameplay classification. Fixed rolls and forced movement ranges or reversals are situational because their value depends on the route and landing. Land Freeze blocks favorable and unfavorable level changes. Truce trades invasion for toll immunity. Beast Form can improve or diminish the participating creature's existing form. Direction choice adds an option while retaining the continuing direction. Spell Guard is protection even though an eligible beneficial effect can consume it. These assignments govern selective cleansing and are independent of Rival scoring. [GDD status and protection rulings](Power_Crystals_GDD_v1_2.md#b4-status-definitions-and-all-status-spells) · [Runtime definitions](../shared-status.js)

| Status | Canonical identity | Polarity | Sources | Duration or trigger |
| --- | --- | --- | --- | --- |
| Sprint | `sprint` | Neutral | `card_384` | 2 rounds, rolls 6–8 |
| Drag | `drag` | Neutral | `card_453` | 2 rounds, rolls 1–3 |
| Roll 0 | `roll-zero` | Neutral | `card_388`, Swamp Hexer `card_143` | Next roll |
| Roll 1 | `roll-one` | Neutral | `card_389`, All Roll 1 `card_382`, Sleepy Sloth `card_167` | Each recipient's next roll |
| Roll 2 | `roll-two` | Neutral | `card_390` | Next roll |
| Roll 3 | `roll-three` | Neutral | `card_391` | Next roll |
| Roll 5 | `roll-five` | Neutral | `card_372` | 2 rounds |
| Roll 6 | `roll-six` | Neutral | `card_392`, Sky Llama `card_207` | Next roll |
| Roll 8 | `roll-eight` | Neutral | `card_393` | Next roll |
| Reverse Step | `reverse-step` | Neutral | `card_332` | Next roll, reverse route |
| Direction choice | `direction-choice` | Positive | Brass Owl `card_10` | Next roll, either direction |
| Spell Guard | `spell-guard` | Positive | `card_329`, Rune Mage `card_248` | One eligible negation |
| Toll Lock | `toll-lock` | Negative | `card_335` | 2 rounds, prevents toll collection |
| War Chant | `war-chant` | Positive | `card_336` | 4 rounds, combat Attack +20 |
| Toll Share | `toll-share` | Positive | `card_357` | Until Base, bank copies half of opposing toll receipts |
| Land Freeze | `land-freeze` | Neutral | `card_358` | 3 rounds, prevents level changes |
| Hand Stipend | `hand-stipend` | Positive | `card_365` | Until Base, pays 10 C per hand card before turn draw |
| Bounty | `bounty` | Positive | `card_394` | 4 rounds, 200 C per qualifying opposing creature death |
| Curse Ward | `curse-ward` | Positive | `card_385` | 8 rounds, protects already status-bearing lands from targeted status applications |
| Truce | `truce` | Neutral | `card_400` | 2 rounds, toll immunity with invasion prohibition |
| Open Roads | `open-roads` | Positive | Seven Wishes `card_482` | 3 rounds, toll immunity |
| Summon Ban | `summon-ban` | Negative | `card_449` | 2 rounds, prevents creature card use and assists |
| Gentle Chant | `gentle-chant` | Negative | `card_452` | 3 rounds, halves outgoing combat damage |
| Remote command | `remote-command` | Positive | Far Command `card_439`, Quick Command `card_461`, Wayfarer `card_165` | Far Command lasts 2 rounds. Quick Command and Wayfarer expire after the recipient's next complete turn. |
| Guard Chant | `guard-chant` | Positive | `card_469` | 4 rounds, combat Health +20 |
| Beast Form | `beast-form` | Neutral | `card_413` | 3 rounds, temporary Thunder Lizard combat form |
| Bonus Share | `bonus-share` | Positive | `card_471` | 2 rounds, bank copies opposing qualifying Base bonus |
| Lap Boost | `lap-boost` | Positive | `card_472` | Next Base arrival, multiplies a qualifying lap payout by 1.5 |
| Free Summons | `free-summons` | Positive | `card_344` | Until Base, waives a summon price when a deployed creature has a higher printed price |
| Free Casting | `free-casting` | Positive | Seven Wishes `card_482` | 3 rounds, waives eligible card-use prices |
| Double Cost | `double-cost` | Negative | `card_476` | Until Base, doubles creature and item prices |

Far Command and Quick Command retain distinct definition IDs (`far-command` and `quick-command`) so the shared `remote-command` entry uses the timing of the new source. All other identities use the definition ID directly. The All Roll 1 mass spell, Roll 1 and Sleepy Sloth are equivalent on an individual recipient. The same equivalence applies to the printed spell and activated ability sources of Roll 0, Roll 6 and Spell Guard.

### Cleansing audit

The audit reviewed the complete card catalogue's status-removal language, the spell and activated ability registries, Seven Wishes' option handler, and automatic clearing and consumption paths. The printed singular of Lift Curse comes from the GDD's original single slot. Phase 37B interprets its unrestricted wording as clearing the selected participant's full collection. Storyteller already specifies all players and clears both collections. The current catalogue has no positive-only, negative-only or named participant clean effect. The shared engine supports each of those removal modes. Neutral statuses remain during positive or negative removal. [Catalogue](catalog/cards.json) · [Spell handlers](../status-spell-effects.js) · [Activated abilities](../activated-abilities.js) · [Seven Wishes](../composed-spells.js)

| Card or option | Cost | Eligible removal and disposition |
| --- | --- | --- |
| Lift Curse `card_355` | 10 C spell | Clears all statuses from one participant with an eligible status. Returns the exact spell copy to the draw pile. |
| Storyteller `card_98` | 30 C activation | Clears both participants' statuses. The area activation retains its legality when no status is present. |
| Priest `card_1` | 50 C activation | Clears the selected occupied territory's status. |
| Shaman `card_134` | 50 C activation | Clears every eligible occupied territory's status. |
| Purge Curse `card_342` | 20 C spell | Clears the selected occupied territory's status and grants its existing extra cast. |
| Seven Wishes `card_482`, Clean Slate | 100 C spell | Clears the caster's occupied territory statuses. Participant collections and area status stay active. |

The listed crystal amounts are the printed spell costs or activation fees. Spell Guard, Sanctuary Stone and Land Ward keep their cleansing exceptions. Removal quotes expose the actual affected status names and bind the quoted instances to the commitment. A changed eligible set or any replacement in that set requires a new quote. Curse Tax (`card_443`) uses presence of any participant status to select that participant once. Creature movement, transformation, return, destruction and vacancy continue to clear or preserve territory statuses under their existing rules. [Protections](../status-protections.js) · [Economic spells](../direct-economy-effects.js) · [Rules overrides](RULES_OVERRIDES.md#phase-37b-participant-statuses)

### Lifecycle and effect precedence

- Fixed-round statuses retain their scope and recorded phase and round. The first-spell and post-movement boundaries expire all qualifying entries once. The combined phase also keeps the established fallback for bankruptcy that skips the second-spell boundary. Next-complete-turn entries expire at the appropriate turn close. Successful replacement changes the expiration record for the replaced identity. [Shared clocks](../shared-status.js) · [Turn phases](../session.js)
- A die-result controller and a direction controller can affect the same roll. The latest eligible instance controls each of these outcomes independently. Normal rolls use Stride Stone's range where active and no die-result status controls the roll. Reverse Step uses the opposite continuing direction for that roll, and Brass Owl offers both directions. Both winning and suppressed next-roll instances expire on the committed roll. Fixed-round movement statuses retain their phase deadlines. Route previews share those rules, and the committed roll is the only path that samples the result and consumes roll statuses. [Movement planning](../movement-status.js) · [Commitments](../rules.js)
- Spell Guard consumes the exact instance that negated a qualifying effect, after payment. Other protections and the explicit cleansing exception keep their precedence. Turn-start Hand Stipend pays before the draw. Base resolves qualifying lap income, Lap Boost and the relevant share effects, then expires each applicable until-Base entry before victory settlement. Bonus Share copies the established base component, and Toll Share uses the opposing toll actually collected. Forced relocation retains its distinct Base behavior. Bankruptcy clears all statuses of the debtor during the existing reset. [Timing and arrival](../rules.js) · [Economy gates](../status-rule-gates.js)
- War Chant, Guard Chant, Beast Form, Gentle Chant and Bounty can contribute through their existing combat stages. Bounty still pays once per confirmed qualifying opposing death. Tithe and Double Cost use the existing multiplication and rounding order, Free Summons retains its qualifying waiver, and Free Casting is the final card-price override. Summon Ban and other restrictions remain active with any waiver. Truce prevents invasion even with Open Roads active. Remote command grants reach within the ordinary allowance, and Land Freeze and Curse Ward remain independent land restrictions. [Combat preparation](../combat-preparation.js) · [Combat resolution](../combat.js) · [Card prices](../card-costs.js) · [Rule gates](../status-rule-gates.js)

### Rival and interface

The Rival reads the public status collections and scores the projected state after an application, replacement or cleanse. Movement forecasts project each status's deadline and combine die result and direction through the shared selection rules. Price scoring uses the combined price delta, and concurrent Truce and Open Roads receive one toll-immunity value. The combat and protection forecasts use the shared effect and legality checks. Forecast changes use independent public state, preserving authoritative RNG and match state. The combined phase still allows one ordinary board action and one second spell in either order. Both participants reevaluate legality when statuses change. [Public projection](../rival-public.js) · [Rival evaluator](../rival-evaluator.js) · [Phase 37A action timing](PHASE_37A_COMPLETION.md#turn-sequence-and-action-allowances)

The fixed-height participant panels show a compact status count. **Details** lists all active effects with text polarity, source and deadline. Application, replacement, removal, expiration and consumption use committed outcomes. Central Turn Controls use **Roll**, **Summon**, **Cast Spell**, **Territory**, **Pass** and **End Turn**. **Territory** includes creature movement whenever it is legal, including when movement is the only command. The Inspector retains contextual movement and other action controls, and mandatory decisions retain their existing controls.

## Main source files

| Area | Files |
| --- | --- |
| Shared lifecycle, cleansing and protections | `state.js`, `shared-status.js`, `status-spell-effects.js`, `status-protections.js`, `activated-abilities.js` |
| Commitments and shared gameplay | `rules.js`, `session.js`, `movement-status.js`, `participant-movement.js`, `transportation-spells.js`, `status-rule-gates.js`, `card-costs.js`, `economy.js`, `direct-economy-effects.js`, combat preparation, forms, equipment conflicts, replacements and resolution |
| Presentation | `index.html`, `main.js`, `ui.js`, `match-layout.css`, `dice-roll-view.js`, `dice-roll-view.css`, `combat-view.js`, `gameplay-audio.js` |
| Rival and simulations | `rival-public.js`, `rival-evaluator.js`, `match-simulation.js`, `simulation-audit.js`, audit and replay scripts |
| Coverage | Phase 37B deterministic cases, migrated expansion and browser fixtures, the focused production workflow runner |
| Documentation | `README.md`, `PROJECT_NOTES.md`, `AGENTS.md`, `docs/RULES_OVERRIDES.md`, this report |

## Verification

### Phase 37A baseline

The merged Phase 37A report records 2,539 passing deterministic cases, a successful catalogue validation and production build, and 860 completed randomized matches. It verified 280 historical replay comparisons and 16 repeat Phase 37A games. [Phase 37A verification](PHASE_37A_COMPLETION.md#verification)

The detached `c8fab5a` build reproduced the carried Chromium and independent browser totals, with zero uncaught browser errors. The 13 carried failure IDs were `summon/10`, `summon/11`, `summon/12`, `summon/14`, `commands/K`, `debt/I`, `battle-presentation/L`, `battle-presentation/N`, `battle-presentation/P`, `creature-assist/M`, `movement-status/O`, `token-movement/7`, and `audio/1`. The standalone audio suite also reported `audio/1`.

### Toolchain and commands

The locked dependencies installed with Node.js 24.22.3 and npm 11.19.1. Catalogue validation passed for 471 ordinary collectible cards, five named generated forms, eleven reserved Rival Specials and both fixed 50-card recipes. All 2,557 expansion tests passed, including the 18 new Phase 37B cases. A separate Phase 35–37A run passed all 139 carried cases. The Vite 7.3.8 production build transformed 220 modules and passed.

```sh
npm ci --cache /tmp/power-crystals-phase37b-npm
npm run validate:catalog
npm run test:expansion
npm run build
npm run preview
```

```sh
PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs CHROMIUM_PATH=/usr/bin/chromium \
  node scripts/check-phase-36-browser.mjs PREVIEW_URL SUBDIRECTORY_URL
PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs CHROMIUM_PATH=/usr/bin/chromium \
  node scripts/check-phase-37-browser.mjs PREVIEW_URL
```

### Participant status coverage

The focused Phase 37B cases exercise overlapping application, replacement, selective and unrestricted removal, negated application, independent deadlines and the effects of status changes on legal actions. The carried cases below verify individual effects through their original production rule entry points. [Phase 37B status tests](../scripts/expansion-phase-37b-statuses.test.mjs)

| Statuses | Verification cases |
| --- | --- |
| Sprint, Drag, Roll 0, Roll 1, Roll 2, Roll 3, Roll 5, Roll 6, Roll 8 | Phase 37B checks precedence, suspended fixed-duration modifiers and next-roll consumption. Carried cases check fixed results, range rolls and clock boundaries. [Spell rules](../scripts/expansion-spells.test.mjs) · [Movement and arrival](../scripts/expansion-movement-arrival.test.mjs) · [Movement status browser cases](../stage6-status-checks.js) |
| Reverse Step, Direction choice | Phase 37B checks both application orders and interaction with fixed die results. Carried movement cases check reversal around Base, route choice and continuing direction. [Movement and arrival](../scripts/expansion-movement-arrival.test.mjs) |
| Spell Guard, Land Freeze, Curse Ward | Phase 37B checks exact guard consumption and replacement. Carried cases exercise level restrictions, status targeting, area exceptions, negation and cleansing. [Protection checks](../scripts/expansion-status-protections.test.mjs) · [Rule gates](../scripts/expansion-status-rule-gates.test.mjs) |
| War Chant, Guard Chant, Bounty, Gentle Chant, Beast Form | Phase 37B checks separate stat bonuses and the bounty award in one battle. Carried cases check damage rounding, scroll damage, transformation order and terrain qualification. [Combat status checks](../scripts/expansion-status-combat.test.mjs) · [Combat form preparation](../scripts/expansion-increment-11-preparation.test.mjs) |
| Toll Lock, Toll Share, Truce, Open Roads, Remote command | Phase 37B checks overlapping toll immunity and invasion restriction, Remote command with other statuses and both replacement durations. Carried cases check zero toll collection, payments and mandatory settlement. [Rule gates](../scripts/expansion-status-rule-gates.test.mjs) |
| Hand Stipend, Bonus Share, Lap Boost, Free Summons, Free Casting, Double Cost, Summon Ban | Phase 37B checks start and Base income, until-Base cleanup, price and prohibition interaction, and dynamic deployment legality. Carried cases check Free Summons qualification and remaining deployment costs and conditions. [Rule gates](../scripts/expansion-status-rule-gates.test.mjs) · [Card cost checks](../scripts/expansion-card-costs.test.mjs) |

### Production browser checks

Headless Chromium 156.0.8078.79 passed all 14 focused Phase 36 workflows, including production subdirectory deployment. This run also exercised the Phase 35 persistence paths for purchase, pack recovery, collection destruction, deck legality, Base victory credit and profile-identity isolation across desktop and portrait layouts. [Phase 36 production runner](../scripts/check-phase-36-browser.mjs)

The focused match scenarios use the production controls and rules. The seven Phase 37B flows cover immediate War Chant replacement with updated source and deadline, combined Roll 6 and Reverse Step under reduced motion, Lift Curse previews and restored Summon availability, Spell Guard consumption alongside independent expirations, and Territory and Inspector access to a move-only command. Two small-screen cases verify accessible keyboard scrolling through 12 statuses on each participant at 320×568 and 852×393 while the fixed Wallet and Total Power panels remain visible. The live catalogue scenarios exercise unrestricted cleansing. The deterministic suite runs selective removals through the shared quote and commit logic. [Phase 37 and 37B production runner](../scripts/check-phase-37-browser.mjs) · [Selective removal cases](../scripts/expansion-phase-37b-statuses.test.mjs)

| Browser suite | Phase 37A | Phase 37B |
| --- | ---: | ---: |
| Main Chromium regression, all 32 suites | 543 passed, 13 historical failures | 544 passed, 12 historical failures |
| Layout | 33 passed | 33 passed |
| Inspection | 68 passed | 68 passed |
| Deployment cost | 4 passed | 4 passed |
| Layered combat | 80 passed | 80 passed |
| Historical production smoke | 188 passed | 188 passed |
| D3 production smoke | 22 passed | 22 passed |
| Phase 34 FINAL production smoke | 24 passed | 24 passed |
| Standalone profile and reward | 13 and 9 passed | 13 and 9 passed |
| Standalone audio | 54 passed, 1 historical failure | 54 passed, 1 historical failure |
| Phase 36, including subdirectory | 14 passed | 14 passed |
| Phase 37, 37A and 37B focused production workflows | 15 passed | 22 passed |

The layered combat and production smoke totals include the 1280×720 and 1920×1080 runs. The full carried suite and independent route checks reported zero uncaught browser errors. `movement-status/O` now passes after adding the missing expected landing count to its existing exact assertion. The other twelve historical cases reproduced, including the standalone audio registry failure `audio/1`.

### Randomized simulation

The audit compares structured status events to each participant's live collection, checks canonical uniqueness and verifies that events have valid scope and ownership. The maximum is per participant. Applications include successful replacements. Cleansing counts a committed, nonempty removal per target, with statuses removed and bankruptcy clears counted separately. Combat entries distinguish concurrent statuses from applied stat, form, damage and Bounty effects. The audit also checks turn allowances, settlement and unresolved decisions. [Match audit](../simulation-audit.js)

```sh
node scripts/phase-36-audit.mjs 20270701 100
node scripts/phase-36-audit.mjs 4294967246 100
node scripts/simulate-phase-34-final.mjs 20270701 120 0 --randomized
node scripts/simulate-phase-34-final.mjs 20270701 120 120 --randomized
node scripts/simulate-phase-34-final.mjs 4294967246 120 0 --randomized
node scripts/simulate-phase-34-final.mjs 4294967246 120 120 --randomized
node scripts/simulate-phase-34-reserved-specials.mjs 60 20270701 --randomized
node scripts/simulate-phase-37b-statuses.mjs 20270701 12
```

| Cohort and start seed | Completed | Failed | Player wins | Rival wins | Base endings |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fixed recipes `20270701` | 100 | 0 | 0 | 100 | 100 |
| Fixed recipes `4294967246` | 100 | 0 | 2 | 98 | 100 |
| Ordinary expansion `20270701` | 240 | 0 | 5 | 235 | 240 |
| Ordinary expansion `4294967246` | 240 | 0 | 5 | 235 | 240 |
| Reserved Rival Specials `20270701` | 180 | 0 | 9 | 171 | 180 |
| **Total** | **860** | **0** | **21** | **839** | **860** |

There were zero invariant violations, zero unresolved decisions or continuations, and zero draws in the 860-match audit. It exercised 10,053 battles, 8,292 obligations, 3,719 liquidations and 313 bankruptcies. The Player used both optional actions in 793 board-first and 721 spell-first turns. The Rival did so in 349 board-first and 162 spell-first turns. The fixed-recipe audit also ran two separate double-Skip fixtures, both of which settled as draws after 100 complete rounds.

| Participant status metric | 860 established matches | 12 status-heavy matches |
| --- | ---: | ---: |
| Maximum simultaneous statuses on one participant | 3 | 4 |
| Applications | 2,389 | 271 |
| Identical replacements included in applications | 49 | 10 |
| Timed expirations | 1,195 | 70 |
| Consumptions | 1,030 | 109 |
| Consumptions by roll, Base arrival and protection | 1,030 / 0 / 0 | 71 / 31 / 7 |
| Unrestricted and selective cleanses | 0 / 0 | 46 / 0 |
| Statuses removed by cleansing | 0 | 66 |
| Bankruptcy clears and statuses removed | 19 / 19 | 2 / 3 |
| Die-result and direction conflicts | 60 / 0 | 4 / 0 |
| Rolls with a die-result and direction modifier | 0 | 6 |
| Battles with concurrent statuses on one participant | 12 | 39 |
| Battles with multiple participant status effects applied | 13 | 9 |
| Battles with multiple effects applied to one participant's side | 3 | 8 |

The supplemental status-heavy recipe completed all 12 games at Base with 12 Rival wins, zero invariant violations and zero unresolved decisions. A second run matched the complete summary with digest `7ea0e0c7e8ca0369d5161c6ed5511e7d6d80dadb9ad638840ede749748acd576`. The focused tests cover selective cleansing and direction conflicts. [Status-heavy recipe and runner](../scripts/simulate-phase-37b-statuses.mjs) · [Focused status tests](../scripts/expansion-phase-37b-statuses.test.mjs)

The production verification page also completed a one-match seeded run in Chromium and displayed the new status metrics with zero uncaught errors.

### Historical replays and reproducibility

The comparator normalizes additive status feedback, snapshot fields, landing sequence offsets and audit counters. It records the first distinct-status overlap and the first log divergence. Before the first overlap, the original and new committed flow can be compared directly through the normalized events. Phase 37B reproductions compare the full normalized logs, metrics, results, settlements and terminal state. [Replay comparator](../scripts/compare-increment-10-b4-replays.mjs)

| Comparison | Matches with identical normalized results | Differences attributable to distinct-status overlap |
| --- | ---: | ---: |
| Phase 36 historical fixed recipes | 159 of 200 | 41 |
| Phase 36 historical obligations | 48 of 48 | 0 |
| Phase 36 historical single-spell randomized | 10 of 16 | 6 |
| Phase 37 historical two-spell randomized | 12 of 16 | 4 |
| Phase 37A randomized fixed recipes | 13 of 16 | 3 |
| Phase 37B exact reproduction | 16 of 16 | 0 |

The first differences in the 54 historical captures with mismatches occurred when a distinct die-result status was applied while another was active. The original engine replaced the existing slot and new matches retain the previous status until its own deadline. All normalized events before those overlaps matched. The Phase 37B repeat covered eight matches at each of seeds `20270701` and `4294967246` and retained all status events for exact comparison.

Use `node scripts/compare-increment-10-b4-replays.mjs capture CHECKOUT PROFILE SEED COUNT OUTPUT.gz` for a capture. Add `randomized` for production setup, `--two-spell-phases` for historical Phase 37, or `--flexible-post-movement` for the combined phase. Use `compare-phase-37b BASELINE.gz CANDIDATE.gz` for historical normalization or `compare-exact BASELINE.gz CANDIDATE.gz` for repeat captures from one revision.

The updated historical simulation scripts passed spot runs for B5 (eight), C1/C2 (two), C5 (two), C6 (two) and D1/D2 (two). The C6 Wall Shape scenario explicitly selects the historical single-spell test flow. On the exact Phase 37A checkout, that scenario's timing assertion failed with the runner's newer default combined phase. Its original timing contract now runs under the matching test flow. [C6 simulation runner](../scripts/simulate-increment-11-c6.mjs)

### Verification limits

The browser checks used scripted Chromium runs. Physical touch hardware, audible playback and assistive technology remain manual checks. Seeded winner distributions describe the tested recipes and decision policies. The catalogue has unrestricted participant cleansers, so the focused deterministic cases supply direct verification of polarity-filtered and named-identity removal.

### Manual playtesting checklist

- In a normal match, cast two distinct participant buffs and one debuff on each side across multiple turns. Open each **Details** dialog and check the status text, polarity, source and deadline. Reapply an active status from another source and verify that only its displayed instance changes.
- Use Lift Curse and Storyteller on targets with multiple statuses, then use a territory cleanser with statuses active on both participants. Check the preview names and committed log against the affected scopes. Cast an eligible spell into Spell Guard while its recipient has unrelated statuses.
- Roll with a fixed result and Reverse Step, then roll again. Check the dice labels, route, continuing direction and independent expiration. Verify that a fixed-round roll modifier can resume after an overriding next-roll status expires.
- Reach Base with Lap Boost, Hand Stipend and a status with a phase deadline. Check lap credit, until-Base consumption and the unrelated deadline. In a bankruptcy scenario, inspect both participants after settlement.
- Use both action orders after movement, including clearing Summon Ban before summoning. Confirm **Territory** still opens when Move Creature is its only available command. Repeat using the Inspector. Check **Pass**, **End Turn**, mandatory discard, Quick actions and invasion continuations.
- At narrow portrait and short landscape sizes, inspect a large status collection for both panels. Check that Wallet and Total Power remain visible while the Details dialog scrolls. Repeat using keyboard navigation and reduced motion.
