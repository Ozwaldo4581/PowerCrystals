# Phase 34 final completion

## Starting revision

The supplied checkout at `/workspace/PowerCrystals` was clean on branch `work` at `6230c95110469641a67a81f59b94d65da601ea03`, the merged Increment 11 C6 revision. Its `origin` is `https://github.com/Ozwaldo4581/PowerCrystals.git`. `git fetch origin main` and `git ls-remote origin refs/heads/main` confirmed `3a1ecf1920781ab94d86005a1f25fba6c8f62e4f` as canonical `main`. It is the PR #22 merge with parents `74e4bee8dac130ff7bc39146d2cc533a254589b0` and D3 implementation `e38e5a5a39bc420da1d8bc2c16233c40f7cfb99f`. Development used the separate `codex/phase-34-final` worktree. Baseline browser and replay comparisons used a detached worktree at the exact D3 merge. [Merged PR #22](https://github.com/Ozwaldo4581/PowerCrystals/pull/22) · [D3 completion and verification](INCREMENT_12_COMPLETION.md#d3-verification)

D3's machine-readable coverage and runtime agree on 460 ordinary cards, five named forms and two reserved Specials. The exact merge passed catalog validation and all 2,233 deterministic tests. Pollen Swarm, Scatter Scroll, Cart Ride, Ambush and Nudge were present with their shared movement and spell-combat continuation. Both fixed recipes, the GDD transcription, master catalog and reference index match the merged files byte for byte. [Machine-readable coverage](catalog/implementation-coverage.json) · [Fixed recipes](../Power_Crystals_Fixed_Decks.json)

## Authorized source decisions

| ID | Ruling |
| --- | --- |
| Coal Golem `card_70` | Add 10 Attack and Health per controller-owned ordinary Fire territory at combat preparation. For qualifying spell or activation destruction, pay 50 C per controller-owned ordinary Fire territory immediately before that death, including its own occupied land when Fire. Record and pay the award once. |
| Pyre Hound `card_83` | Halve outgoing physical damage against a Water-affinity opponent, including dual affinity. Distinct outgoing modifiers multiply before rounding. Repeated identical modifiers apply once. Numerical and status-only Scrolls follow their existing formulas. |
| Solitude Stone `card_38` | Active sources restrict both participants' hand summon, hand invasion, hand exchange, Ambush and Substitute by permanent definition ID. Exchange excludes its outgoing occupant. Existing duplicates stay deployed. Movement, relocation, Pollen Swarm copies, revival, named creation, evolution, temporary and permanent forms, and Creature assist remain eligible under their own rules. |
| Substitute `card_438` | The caster chooses either controller's deployed creature and the exact incoming card from its owner's hand. Pay the modified spell cost. Waive the incoming deployment price, ownership and discards. Enforce terrain, creature targeting protection and Solitude Stone. Preserve the land and owner, clear the status, install printed stats and return a fresh outgoing card after consuming the incoming copy. The spell incurs no command, entry action or death. |

[Rules overrides](RULES_OVERRIDES.md#phase-34-owner-rulings)

## Implementation gates

| Gate | Ordinary | Generated | Reserved | Total runtime | Activation |
| --- | ---: | ---: | ---: | ---: | --- |
| Exact D3 | 460 | 5 | 2 | 467 | Verified merged baseline |
| A | 461 | 5 | 3 | 469 | Substitute and Seven Wishes |
| B | 467 | 5 | 3 | 475 | Four Stones, Coal Golem and Pyre Hound |
| C | 471 | 5 | 3 | 479 | Chaos Spawn, Skinwalker, Shifter Ring and Shapeshift |
| D | 471 | 5 | 11 | 487 | Eight remaining reserved Specials |

Gate A binds the exact Substitute choice and the Seven Wishes option to normal spell commitment. Seven Wishes reuses shared board, economy and status operations. Its menu includes Market Collapse, Worldquake, Clean Slate, Standing Dividend, Full Recovery, Open Roads and Free Casting. Standing uses Total Power after payment. Only Open Roads and Free Casting replace the caster's player status for three rounds. [D4 implementation](INCREMENT_12_COMPLETION.md#d4-substitute-and-seven-wishes)

Gate B adds shared permanent-ID hand deployment validation, preselection targeting restrictions, and the Hush and Renewal combat event checks. Hush checks the currently eligible source when a new effect can become eligible. Renewal checks after Poison and death consequences, grants one regeneration and records qualifying full-Health events for Blight Knife. Sanctuary blocks targeted instant player effects before a choice or private pile disclosure. Spell Guard retains its own after-payment cancellation scope. [Increment 13 implementation](INCREMENT_13_COMPLETION.md#implementation)

Gate C requires the exact master ordinary creature set and atomic registration of the four sources. Each live source selects one uniformly distributed result from the full eligible set using the match RNG. Combat applies intrinsic, player and equipment forms in order and evaluates the intrinsic step once per combatant. Existing form exits retain the underlying permanent identity and Health. Permanent transforms retain the instance and land, restore printed stats and clear territory status. Dragon Egg and Wall Shape retain their finite endpoints. [Increment 14 implementation](INCREMENT_14_COMPLETION.md#implementation) · [General pool](../general-creature-pool.js)

Rival uses public choices and legal outcomes shared with the live resolver. Permanent transformations and single-source temporary form forecasts evaluate every eligible result. Multiple temporary sources use bounded deterministic stratification across the complete individual distributions. This estimates the combined forecast score while preserving exact individual weights before later source eligibility changes. Live form draws remain independent and uniform. Forecasts use scratch state and leave match randomness, private pile order and sealed opposing equipment untouched. [Forecast](../rival-evaluator.js) · [Combat form outcomes](../combat-preparation.js) · [Public projection](../rival-public.js)

Gate D implements War Lion's and Rain Nymph's combat assignments through the layered Health model, Doomsayer's separate chance and compulsory payment paths, and the five conditional or transfer spells through the shared operations. The four terrain thresholds govern resolution after legal commitment. [Reserved focused verification](../scripts/expansion-phase-34-reserved-specials.test.mjs)

## Catalog reconciliation

| Availability | Creatures | Items | Spells | Total |
| --- | ---: | ---: | ---: | ---: |
| Ordinary collectible | 244 | 77 | 150 | 471 |
| Named generated | 5 | 0 | 0 | 5 |
| Reserved Rival Special | 4 | 1 | 6 | 11 |
| **All supported definitions** | **253** | **78** | **156** | **487** |

Ordinary rarity counts are 170 Common, 155 Uncommon and 146 Rare. The master also contains 16 Special definitions. Catalog validation checks uniqueness, exact master-to-runtime equality, printed affinity, crystal cost, statistics, prerequisites, restrictions and ability text, executable registrations and the two original 50-card recipes. The final activations also pass the printed Tithe checks. All 471 ordinary IDs are in the saved-deck and reward pools. A Player victory retains nine independent uniform draws with replacement. All sixteen Special definitions are outside ordinary acquisition. [Catalog validator](../scripts/validate-catalog.mjs) · [Catalog and saved profile cases](../scripts/expansion-catalog.test.mjs)

The runtime ordinary creature pool is `card_1` through `card_248` with `card_29`, `card_41`, `card_240` and `card_241` excluded. The catalog verifier compares the manifest, coverage IDs and playable creature definitions with the exact 244-ID ordinary master set. A resolving source excludes its current permanent definition if it belongs to the pool, giving 243 eligible results, or 244 for a generated or reserved permanent definition. The deterministic suite maps the entire RNG interval partition and commits all 244 Shapeshift result IDs from an eligible Special target. There are zero unsupported master definitions. [Pool tests](../scripts/expansion-phase-34-general-transformations.test.mjs) · [Coverage](catalog/implementation-coverage.json)

| Gate | ID | Card | Availability | Printed cost / Tithe |
| --- | --- | --- | --- | ---: |
| A | `card_438` | Substitute | Rare spell | 120 / 240 C |
| A | `card_482` | Seven Wishes | Reserved spell | 100 / 200 C |
| B | `card_5` | Hush Stone | Uncommon creature | 50 / 75 C |
| B | `card_21` | Sanctuary Stone | Uncommon creature | 60 / 90 C |
| B | `card_38` | Solitude Stone | Uncommon creature | 70 / 105 C |
| B | `card_43` | Renewal Stone | Rare creature | 50 / 100 C |
| B | `card_70` | Coal Golem | Rare creature | 60 / 120 C |
| B | `card_83` | Pyre Hound | Common creature | 80 / 80 C |
| C | `card_3` | Chaos Spawn | Common creature | 10 / 10 C |
| C | `card_48` | Skinwalker | Rare creature | 10 / 20 C |
| C | `card_301` | Shifter Ring | Common item | 0 / 0 C |
| C | `card_425` | Shapeshift | Rare spell | 80 / 160 C |
| D | `card_29` | War Lion | Reserved creature | 100 / 200 C |
| D | `card_41` | Doomsayer | Reserved creature | 150 / 300 C |
| D | `card_241` | Rain Nymph | Reserved creature | 90 / 180 C |
| D | `card_334` | Emberquake | Reserved spell | 100 / 200 C |
| D | `card_396` | Storm Insight | Reserved spell | 100 / 200 C |
| D | `card_442` | Half Ransom | Reserved spell | 80 / 160 C |
| D | `card_446` | Ember Treasury | Reserved spell | 100 / 200 C |
| D | `card_466` | Storm Ruin | Reserved spell | 100 / 200 C |

The five named registrations are Twin Golem (`card_23_1`), Titan Golem (`card_6_1`), Reed Stalker (`card_293_1`), Flame Dragon (`card_76_1`) and Sword Queen (`card_229_1`). The eleven reserved registrations are Fire Lily (`card_240`), Chaos Blade (`card_256`), Seven Wishes, and the eight Gate D cards listed above. Only explicit Rival recipes include reserved cards. Both production recipes retain their original composition. [Named forms](../assets/power-crystals-generated.json) · [Reserved definitions](../assets/power-crystals-rival-only.json)

## Verification

### Catalog and deterministic checks

| Check | Result |
| --- | --- |
| Baseline D3 catalog and expansion suite | Catalog passes, 2,233 tests pass |
| Gate A focused cases | 163 passes, including 36 new cases |
| Gate B focused and catalog | 544 passes during activation. The final global suite has 35 cases and the Coal Golem and Pyre Hound suite has 19. |
| Gate C pool and focused cases | 22 passes against the verified active cohort |
| Gate D reserved cases | 33 passes against the actual registered Special definitions |
| Final catalog | All 487 definitions, 367 indexed references, six aliases and both fixed recipes verified |
| Final deterministic expansion | 2,398 passed. Exact test-name comparison retained all 2,233 carried cases, with 165 additions. |
| Final production build | Pass, Vite 7.3.8, 208 modules. D3 built 204 modules. |

The focused tests and smoke exercise both controllers, stale and duplicate submissions, prices and exact discards, ineligible sources, simultaneous and nested deaths, effects and status protection, ongoing combat continuations, overflow, survival and every applicable temporary exit, permanent identity changes, acquisition, profile restoration and public forecast isolation. [Gate A](../scripts/expansion-phase34-gate-a.test.mjs) · [Global cases](../scripts/expansion-phase34-globals.test.mjs) · [Damage cases](../scripts/expansion-phase-34-coal-golem-pyre-hound.test.mjs) · [General forms](../scripts/expansion-phase-34-general-transformations.test.mjs) · [Reserved Specials](../scripts/expansion-phase-34-reserved-specials.test.mjs)

Preflight checks exposed a general transformation forecast that could fail on a legal movement decision. The completed forecast evaluates branches from the entering encounter and scores permanent outcomes after projecting payment once. A dense preflight match with four copies of each general source in both decks completed in about 12 seconds on the verification machine. Early simulation fixtures also corrected their assumptions about the RNG record when a Rival roll immediately follows a cast, and the production smoke fixture uses World Storm's required discard. The final runs used the corrected checks.

### Production browser matrix

Chromium 156.0.8078.79 ran against the Vite build. Desktop smoke used 1280×720 and mobile portrait used 393×852.

| Check | Exact D3 | Phase 34 |
| --- | ---: | ---: |
| Regression, all 32 suites | 524 pass, 18 known failures | 524 pass, exact same 18 |
| Layout | 23 pass, three known failures | 23 pass, exact same three |
| Inspection | 68 pass | 68 pass |
| Deployment | Four pass | Four pass |
| Layered combat | 80 pass, 40 per viewport | 80 pass, 40 per viewport |
| Carried production smoke | 186 groups, 188 individual passes | 186 groups, 188 individual passes |
| D3 production smoke | 22 groups, 22 passes | 22 groups, 22 passes |
| Final production smoke | — | 24 groups, 24 passes |
| Live Play Match Foretell | Two pass | Two pass |
| Live Play Match Cart Ride | Two pass | Two pass |
| Live Play Match Substitute | — | Two pass |
| Live launch, concession cancellation and confirmation, Rematch and saved profile | Three pass | Three pass |

The historical runs cover the separately exercised active and paralyzed Sea Monk branches. The final route adds exact Substitute selection and return, Seven Wishes option control and autonomous Rival use, the four globals, Coal Golem's award, Pyre Hound's physical modifier, Shifter Ring and Shapeshift form presentation, and Doomsayer's activation. The matrix reported zero uncaught page errors. [Regression runner](../verification.html) · [Layout runner](../layout-checks.html) · [Layered combat](../layered-combat-view-checks.html) · [D3 smoke](../increment-12-d3-smoke.html) · [Final smoke](../phase-34-final-smoke.html)

| Carried smoke cohort | Groups per viewport | Individual passes per viewport |
| --- | ---: | ---: |
| Early production | 11 | 11 |
| Increment 9 | 3 | 3 |
| Increment 10 B1–B2 | 7 | 7 |
| Increment 10 B3–B5 | 23 | 24 |
| Increment 11 C1–C3 | 19 | 19 |
| Increment 11 C4 | 5 | 5 |
| Increment 11 C5 | 8 | 8 |
| Increment 11 C6 | 5 | 5 |
| Increment 12 D1 | 6 | 6 |
| Increment 12 D2 | 6 | 6 |

The longstanding regression failures are `decks/6`, `summon/10`, `summon/11`, `summon/12`, `summon/14`, `commands/K`, `debt/I`, `battle-presentation/L`, `battle-presentation/N`, `battle-presentation/P`, `creature-assist/M`, `movement-status/O`, `token-movement/7`, `card-collection/5`, `card-collection/8`, `deck-select/8`, `audio/1` and `audio/20`. The layout failures are seventh-slot discard controls at 1280×720 and 1920×1080, and the long turn prompt at 1920×1080. [D3 debt baseline](INCREMENT_12_COMPLETION.md#d3-verification)

Live saved-deck checks passed at desktop and mobile portrait. They exercise spell flights, Foretell's private choice and return to Roll, Cart Ride's remote combat and manual Continue through pile return, and Substitute's exact 120 C quote and board and hand updates. Launch, concession and rematch also passed at 852×393. Saved version 1 profile bytes matched on the live checks. [Production smoke driver](../production-smoke-fixture.js)

### Fixed-recipe and obligation replays

All 200 fixed-recipe and 48 obligation and protection Node replays matched exact D3. Strict comparison covered committed gameplay, winners, ending reasons, action and settlement metrics, and terminal state. The comparator normalized generated match and card identities. Chromium matched all 200 rendered fixed-recipe rows and both aggregate reports. Every match ended at Base. [Replay comparator](../scripts/compare-increment-10-b4-replays.mjs) · [Obligation recipes and observer](../scripts/simulation-obligations.mjs)

| Start seed | Fixed wins P / R | Obligation wins P / R | Bank payments P / R | Spell Guard cancellations P / R | Liquidations P / R | Bankruptcies P / R |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `20270701` | 2 / 98 | 0 / 24 | 36 / 82 | 18 / 0 | 127 / 31 | 14 / 0 |
| `4294967246` | 4 / 96 | 1 / 23 | 43 / 78 | 26 / 0 | 131 / 46 | 16 / 0 |

### Ordinary expansion simulations

Two 240-match batches used nine directed pairings of three ordinary-only 50-card recipes. Each recipe includes all eleven new ordinary cards. The seeded legal Player policy and production Rival finished all **480 matches and 5,606 battles**. Seed `20270701` produced 2,783 battles and seed `4294967246` produced 2,823. Every match ended at Base. Each batch had six Player and 234 Rival wins under its test policy. [Ordinary recipes and observer](../scripts/simulate-phase-34-final.mjs) · [Shared committed-state audit](../simulation-audit.js)

| Observed gameplay or eligibility | `20270701` Player / Rival | `4294967246` Player / Rival |
| --- | ---: | ---: |
| Substitute exchanged an allied creature | 112 / 21 | 134 / 18 |
| Substitute exchanged an enemy creature | 194 / 2 | 164 / 1 |
| Hush Stone prevented new effect eligibility | 126 / 74 | 111 / 87 |
| Sanctuary Stone blocked a Fate Cut candidate | 129 / 63 | 111 / 76 |
| Solitude Stone blocked a duplicate hand definition | 856 / 507 | 773 / 480 |
| Renewal Stone granted regeneration | 683 / 590 | 747 / 492 |
| Renewal Stone granted regeneration at full Health | 467 / 415 | 493 / 323 |
| Coal Golem prepared for combat | 122 / 179 | 138 / 216 |
| Coal Golem destruction without an award | 52 / 18 | 54 / 25 |
| Pyre Hound halved outgoing physical damage | 40 / 23 | 27 / 26 |
| Chaos Spawn transformed | 277 / 214 | 288 / 203 |
| Skinwalker evolved | 37 / 8 | 46 / 10 |
| Shifter Ring transformed | 255 / 289 | 246 / 303 |
| Shapeshift transformed | 323 / 15 | 321 / 19 |
| Recorded temporary form reversions | 529 / 498 | 528 / 504 |

The observer checked the exact Substitute copy movement, price and fresh return. It checked the permanent transformation RNG index, one cast discard and preserved board identity. Temporary transformation records established legal result IDs, printed stats and one transition per source. The audit compared final battle ownership and level, checked state-level toll and obligation invariants, and verified that the public projections omitted private piles and sealed equipment commitments. Sanctuary and Solitude counts measure rejected candidates queried in the live state. Coal Golem's qualifying payout and exact pre-destruction census were verified in focused tests for both controllers. [Coal Golem focused cases](../scripts/expansion-phase-34-coal-golem-pyre-hound.test.mjs)

Across both batches, Chaos Spawn showed 239 distinct result IDs, Skinwalker 81, Shifter Ring 241 and Shapeshift 230. Their union covers all **244** ordinary creature IDs. The focused suite checks the full interval mapping and commits every eligible Shapeshift result, plus nested temporary forms, source suppression and exits. The observed win counts describe the test policy and recipes. [General form cases](../scripts/expansion-phase-34-general-transformations.test.mjs)

### Reserved Special autonomous observations

Three explicit Rival-only test recipes ran 60 times each. All 180 matches and 2,257 battles passed the seeded state audit. Every match ended at Base, with 177 Rival wins and three Player wins under the test policies. [Reserved recipes and observer](../scripts/simulate-phase-34-reserved-specials.mjs)

| Special | Committed or observed outcome |
| --- | --- |
| War Lion | 234 deployments, 337 stat assignments across 213 invader and 124 defender appearances |
| Doomsayer | 236 deployments, 306 physical checks with 153 successes, 303 compulsory payment events with 24,799 C paid |
| Rain Nymph | 119 deployments, 114 Health assignments across 64 invader and 50 defender appearances, 11 activations training 86 creatures |
| Emberquake | 62 damaging effects |
| Storm Insight | 13 draws of six cards, 78 cards total |
| Half Ransom | 291 casts transferring 44,423 C |
| Ember Treasury | 63 grants |
| Storm Ruin | 17 territory resets |
| Seven Wishes | 372 committed choices, including 360 Standing Dividend, five Worldquake, three Market Collapse and four Full Recovery |

Focused cases cover the below-threshold resolutions, Doomsayer activation and Seven Wishes' Clean Slate, Open Roads and Free Casting. The deterministic Special fixtures exercise both participant roles. The isolated production smoke also commits Doomsayer's activation. The observed wins describe the scripted policies and recipes. [Reserved cases](../scripts/expansion-phase-34-reserved-specials.test.mjs) · [Seven Wishes cases](../scripts/expansion-phase34-gate-a.test.mjs)

## Remaining manual checks and transition

The separate manual Play checklists, including liquidation, Exchange and match endings, were outside the automated run. The independent external catalog upload requires the tester's original approved JSON and was outside this run. The machine-readable master comparison passed. The existing regression and layout issues listed above remain tracked. [Repository play checklists](../README.md)

The completed card engine and matched compatibility checks support personal and family-and-friends playtesting. Use this release and its nine-draw reward rule as the Phase 35 baseline after review. Phase 35 starts when authorized and covers pack opening, persistent metagame currency, the Pack Store and card destruction.
