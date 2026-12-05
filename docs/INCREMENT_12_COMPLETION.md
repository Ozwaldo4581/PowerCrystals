# Increment 12 completion report

## D1–D2 completion

Development started from the completed PR #20 merge on `main`, `6230c95110469641a67a81f59b94d65da601ea03`. Its parents are merged C5 (`455463c69c7e7b830f0fdd62df25d7b196392463`) and the C6 development head (`f327b93eee7a5f2f07fa9df9b83f1706c16ff3c6`). The supplied checkout was at merged PR #15, so development used a separate worktree from PR #20. [Merged PR #20](https://github.com/Ozwaldo4581/PowerCrystals/pull/20) · [Final C6 reconciliation](INCREMENT_11_COMPLETION.md#final-increment-11-reconciliation)

## Roster

| Card | Release | Kind and rarity | Printed cost | Tithe reference |
| --- | --- | --- | ---: | ---: |
| Foretell (`card_374`) | D1 | Common spell | 40 C | 40 C |
| Fate Cut (`card_424`) | D1 | Uncommon spell | 20 C | 30 C |
| Bone Mage (`card_172`) | D2 | Uncommon Earth creature | 50 C | 75 C |
| Void Horror (`card_186`) | D2 | Rare Earth creature | 20 C | 40 C |
| Seraph (`card_197`) | D2 | Rare Air creature | 30 C | 60 C |
| Chaos Blade (`card_256`) | D2 | Reserved Special Weapon | 80 C | 160 C |

| Catalog | Creatures | Items | Spells | Common | Uncommon | Rare | Ordinary | Generated | Reserved | Runtime |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Merged C6 | 232 | 75 | 143 | 165 | 149 | 136 | 450 | 5 | 1 | 456 |
| D1–D2 | 235 | 75 | 145 | 166 | 151 | 138 | 455 | 5 | 2 | 462 |

Reed Stalker (`card_293_1`), Twin Golem (`card_23_1`), Titan Golem (`card_6_1`), Flame Dragon (`card_76_1`) and Sword Queen (`card_229_1`) retain their named match-only paths. Fire Lily (`card_240`) and Chaos Blade require explicit Rival recipes. Both fixed 50-card recipes remain in use. The Player victory reward still makes nine uniform ordinary draws with replacement, and saved decks, collection quantities and audio settings retain version 1 compatibility. Gravestone, Cutthroat and False Summons entered play before D1–D2. [Ordinary definitions](../assets/power-crystals-expansion-r.json) · [Reserved definitions](../assets/power-crystals-rival-only.json) · [Coverage](catalog/implementation-coverage.json)

## Shared mechanics

### Controller-scoped private inspection

Spell quotation verifies the target and price using public information. Foretell and Fate Cut spend the casting copy and crystals once. An applicable Spell Guard cancels Fate Cut after payment and before inspection. After commitment an authorized observer receives only the first six remaining copies in draw order, or all remaining copies when the pile is shorter. An empty pile completes without a selection or refresh. [Spell rules](../rules.js) · [Hand effects](../direct-hand-effects.js)

The rules keep a pending private record in a match-keyed weak map. It binds the current match and turn, caster, cast instance, committed cost, operation, target owner, continuation, and exact ordered instances. The post-commit choice is mandatory. The rules revalidate the controller, record, source disposition and current inspected order. Duplicate definitions stay individually selectable by their stable match copy IDs. Resolving one choice consumes the record and preserves the relative order of every unselected copy. The Player dialog uses the shared card renderer. The Rival's resolving path scores only its own authorized choices, and general forecasts use counts and bounded estimates. The private options stay out of public logs, forecasts and opponent-facing playback. [Session](../session.js) · [Spell view](../spell-view.js) · [Public projection](../rival-public.js) · [Rival evaluator](../rival-evaluator.js)

Foretell takes the selected existing copy into the caster's hand after the spell has freed its own slot. The draw overflow path applies if a legal take needs an owner discard. Fate Cut moves one copy to spent and resumes the caster's spell phase for Extra cast. Public presentation reports the action and updated counts. Fate Cut's pile destruction leaves the shared creature death records and Bounty accounting intact. The private decision and mutation consume zero live random samples. [GDD pile rules](Power_Crystals_GDD_v1_2.md#b7-deck-hand-and-card-exceptions) · [D1 focused cases](../scripts/expansion-increment-12-private-piles.test.mjs)

### Destruction, removal and combat exit

- **Bone Mage.** The 30 C command uses the latest record from the shared creature death ledger, in combat checkpoint order or ascending space order for simultaneous board deaths. It creates a fresh copy of the permanent definition at death, including eligible generated forms and legally present reserved creatures. The command can be used with an available record and a full hand, which sends the fresh copy to spent. The original record persists across formula-count resets and replacements. Bone Mage has the single 1.5× numerical scroll critical. Rival previews the public recorded identity and places a value on the resulting hand change. [Destruction records](../destruction.js) · [Activated abilities](../activated-abilities.js) · [Bone Mage fixtures](../scripts/expansion-increment-12-bone-mage.test.mjs)
- **Void Horror.** Ordinary deployment enforces Earth ownership and an additional discard, and the fighter cannot use Weapons. It uses ranked Last strike and one 70% Instant Death check for an eligible physical Hit. At its surviving On victory event, the defeated creature's confirmed permanent identity determines every matching copy removed from the other participant's current hand and draw pile. Other copies retain their order, and other deployed creatures stay in play. The event precedes defeat replacement and preserves the original death and affinity for applicable victory events. Playback shows the hand removals and the pile count. The immutable renewal recipe can restore the definition in a later cycle. [Combat follow-ups](../combat-followups.js) · [Hand effects](../direct-hand-effects.js)
- **Seraph.** An owned Air territory satisfies its ordinary terrain prerequisite. Its reserved creature Hit checks 60% if actual physical damage reaches a target with current-form Max Health of at least 50. A provisional zero Health can still be resolved by the earlier reserved return. An explicit destruction or already confirmed death rules out the return. Success reverts any temporary form, ends the target's participation and creates one fresh permanent card under the receiving hand's capacity rule. The exit itself earns no defeat, victory, revival or Bounty. Later eligible effects and equipment cleanup resolve in order. Capture and landing toll use the actual surviving occupants and reserved land. [Combat](../combat.js) · [Combat sequence](Power_Crystals_GDD_v1_2.md#resolving-each-hit)
- **Chaos Blade.** The current weapon contributes 40 Attack and 40 Health. A qualifying physical Hit discards the opposing participant's entire current hand, then attempts six effect draws before another strike. An empty current pile ends the redraw, including when it starts empty. This follows the D2 instruction on bounded draws, with ordinary regeneration of the 50-card recipe occurring on the next normal turn-start draw when needed. Rival forecasts estimate the replacement hand from public hand values and remaining draw count. [Equipment](../equipment.js) · [Combat hand rules](../rules.js) · [Combat fixtures](../scripts/expansion-increment-12-d2-combat.test.mjs)

The live effects use shared rules for both participants. Oracle and Gravestone retain their current-pile draw and owner-choice overflow. If Void Horror's purge brings the receiving hand back to capacity before the queued discard opens, combat drops that resolved request and continues. Targeted tests also exercise Void Horror's purge before Tithe Pike suspends victory processing. After an accepted choice, settlement runs once with the committed removal, equipment and death records. Fresh creation and forced return use automatic disposal at capacity. Pile and hand removals leave the creature destruction count, Death Bounty, Timed Bounty and permanent recipe intact. Effect-free combat, Paralysis, temporary forms, equipment conflicts, revival and mandatory victory choices keep their established event gates. Committed combat playback displays the new effects and still requires manual Continue. [Rules](RULES_OVERRIDES.md#private-pile-choices-and-cross-zone-effects) · [Combat view](../combat-view.js)

## Verification

### Deterministic checks

The full deterministic suite passed **2,146 tests**, including all 2,002 carried tests. New focused suites passed 43 private-pile cases, 22 Bone Mage cases and 72 combat cases. They exercise both controllers, exact chance boundaries, printed requirements, nonqualifying damage, suppression, provisional Health and combat exit, current-slot equipment, immutable renewal, exact choices and resume behavior. Catalog checks cover ordinary reward and deck eligibility, Special recipe restrictions and loading a version 1 C6 profile. [Private pile tests](../scripts/expansion-increment-12-private-piles.test.mjs) · [Bone Mage tests](../scripts/expansion-increment-12-bone-mage.test.mjs) · [D2 combat tests](../scripts/expansion-increment-12-d2-combat.test.mjs) · [Catalog and profile tests](../scripts/expansion-catalog.test.mjs)

### Catalog and production browser

Catalog validation passed all 487 master definitions, 367 indexed references, printed costs and activation rules, both original recipes and all runtime availability pools. Vite 7.3.8 built 199 modules. The browser matrix used Chromium 156.0.8078.79 on exact merged C6 and D1–D2. [Catalog validator](../scripts/validate-catalog.mjs) · [Browser suites](../verification.html)

| Check | Merged C6 | D1–D2 |
| --- | ---: | ---: |
| Chromium regression, 32 suites | 524 pass, 18 known failures | 524 pass, same 18 failures |
| Layout | 23 pass, three known failures | 23 pass, same three failures |
| Inspection | 68 pass | 68 pass |
| Deployment | Four pass | Four pass |
| Layered combat | 80 pass | 80 pass |
| Historical production smoke | 162 groups, 164 individual pass | 162 groups, 164 individual pass |
| D1 production smoke | — | Six scenarios, 12 individual pass |
| D2 production smoke | — | Six scenarios, 12 individual pass |

Both runs retained the separately exercised active and paralyzed Sea Monk branches. Each viewport passed 11 early, three Increment 9, seven B1–B2, 24 B3–B5, 19 C1–C3, five C4, eight C5 and five C6 checks. New smoke scenarios ran at 1280×720 and 393×852. D1 covers sixth-position duplicate transfer, committed exact order, protected Fate Cut, Extra cast, both autonomous Rival decisions with hidden choices, and empty Foretell. D2 covers Bone Mage's generated record copy, Void Horror's exact removals, Seraph's reversion and fresh return with room and at capacity, a defending Seraph's settled toll, and a committed Chaos Blade redraw from an explicit Rival test recipe. [D1 smoke](../increment-12-d1-smoke.html) · [D2 smoke](../increment-12-d2-smoke.html) · [Shared production fixture](../production-smoke-fixture.js)

Production launch, Pass spells, Roll, concession cancellation and confirmation, Rematch and byte-for-byte version 1 profile retention passed at desktop, mobile portrait and mobile landscape. Two additional Play Match checks used a version 1 saved deck to verify production Foretell animation timing, private choice after the reveal, mandatory selection through Escape, hand and pile counts, Roll and byte-for-byte profile retention at desktop and mobile portrait. The browser runs reported zero uncaught page errors. Separate manual Play checklists were outside the automated run.

The 18 known regression failures are `decks/6`, `summon/10`, `summon/11`, `summon/12`, `summon/14`, `commands/K`, `debt/I`, `battle-presentation/L`, `battle-presentation/N`, `battle-presentation/P`, `creature-assist/M`, `movement-status/O`, `token-movement/7`, `card-collection/5`, `card-collection/8`, `deck-select/8`, `audio/1` and `audio/20`. The three known layout failures are seventh-slot discard controls at 1280×720 and 1920×1080 and the long turn prompt at 1920×1080. [Regression runner](../verification.html) · [Layout runner](../layout-checks.html)

The initial browser setup needed a writable npm cache. The candidate smoke rerun raised the Rival fixture wallet from 200 C to 300 C to exercise casting under the shipped policy, moved a deployed Rat out of adjacency range so Void Horror could strike, checked the final destruction record shape, and rebuilt after the Chaos Blade transcript change. Both sizes passed the corrected fixtures. The first exploratory audit exposed the spell metric matching the phrase “Extra cast available” in a resolution message. The metric now counts cast entries, and audit fixtures read a normal death's permanent identity from the combat ledger when its presentation frame omits detail. Focused fixture reruns also corrected equipment Attack, terrain and replacement assumptions.

### Fixed-recipe and obligation replays

All 200 fixed-recipe Node replays and all 48 Node obligation and protection replays matched merged C6. The exact comparator checks normalized committed events, winners, endings, action metrics and terminal state. The only normalization was for generated match and copy identifiers. Production Chromium also matched the 200 rendered per-match results and aggregate reports. All matches ended at Base and all obligation queues finished empty. [Replay comparator](../scripts/compare-increment-10-b4-replays.mjs) · [Obligation fixtures](../scripts/simulation-obligations.mjs)

| Start seed | Fixed matches | Fixed Player / Rival wins | Obligation matches | Obligation Player / Rival wins | Bank payments P / R | Spell Guard cancellations P / R | Liquidations P / R | Bankruptcies P / R |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `20270701` | 100 | 2 / 98 | 24 | 0 / 24 | 36 / 82 | 18 / 0 | 127 / 31 | 14 / 0 |
| `4294967246` | 100 | 4 / 96 | 24 | 1 / 23 | 43 / 78 | 26 / 0 | 131 / 46 | 16 / 0 |

Bank payments count the debtor. Spell Guard cancellations count the caster whose spell was canceled.

### Seeded expansion and committed events

Both 240-match batches used nine directed pairings of three ordinary-only 50-card recipes. They included all five ordinary additions, repeated definitions, cards that accelerate draw-pile depletion, and temporary forms, permanent transformations and replacements. The seeded legal Player policy and production Rival exercised every new ordinary card and committed its defining effects for both participants. The final audit passed **480 matches and 5,454 battles**. All matches ended at Base. Seed `20270701` had 2,742 battles and 5 Player / 235 Rival wins. Seed `4294967246` had 2,712 battles and 3 Player / 237 Rival wins. These recipes and policies exercise mechanics. [Seeded recipes and audit](../scripts/simulate-increment-12-d1-d2.mjs) · [Shared committed-state audit](../simulation-audit.js)

| Observed use or committed event | `20270701` Player / Rival | `4294967246` Player / Rival |
| --- | ---: | ---: |
| Foretell casts | 751 / 149 | 748 / 147 |
| Foretell selected copies | 744 / 149 | 734 / 147 |
| Fate Cut casts | 758 / 248 | 736 / 257 |
| Fate Cut selected copies | 709 / 248 | 695 / 257 |
| Protected Fate Cut casts | 42 / 0 | 34 / 0 |
| Short inspections | 78 / 4 | 76 / 3 |
| Empty inspections | 14 / 0 | 21 / 0 |
| Inspections with repeated definitions | 618 / 200 | 611 / 183 |
| Bone Mage deployments | 418 / 447 | 427 / 427 |
| Bone Mage creations to hand | 47 / 1 | 19 / 10 |
| Bone Mage creations spent at capacity | 37 / 0 | 38 / 0 |
| Void Horror battles | 317 / 190 | 328 / 203 |
| Void Horror successful Instant Death checks | 30 / 69 | 34 / 79 |
| Void Horror victory events | 41 / 98 | 43 / 108 |
| Void Horror events removing at least one hand copy | 12 / 24 | 14 / 24 |
| Void Horror events removing at least one pile copy | 27 / 55 | 24 / 65 |
| Seraph battles | 334 / 235 | 331 / 204 |
| Seraph returns to hand | 23 / 33 | 25 / 22 |
| Seraph returns spent at capacity | 10 / 2 | 7 / 2 |
| Seraph returns that reverted a temporary form | 5 / 5 | 4 / 3 |
| Temporary combat transformations | 328 / 379 | 291 / 356 |
| Permanent combat transformations | 110 / 185 | 121 / 172 |
| Fresh battle replacements | 81 / 115 | 94 / 118 |
| Subsequent deaths of fresh replacements | 11 / 8 | 15 / 12 |
| Card-effect overflow decisions | 69 / 0 | 80 / 0 |

The audit verified exact inspected bounds and transfer, all six choice positions, unselected order, scope of the observation, counted-only precommit forecasts, immutable recipes, correct spell payments and zero live RNG use for the inspection and choice. It also checked permanent death attribution, exact committed hand removals and surviving pile order, matching fresh-copy statistics, capacity, absence of later attacks by returned creatures, and final land owner and level. The shared replay audit verifies unique live copy identities, confirmed death accounting, compulsory payments, toll and final state.

The seeded runs did not observe Rival casting into an empty pile or protected opposing pile, Rival Bone Mage creation at capacity or Rival card-effect overflow. Focused fixtures cover those paths for the relevant controllers. Exact probability boundaries, zero-Health escape versus explicit destruction, Void Horror across a pending Tithe Pike choice, and the Oracle overflow removed by the victory purge were checked in deterministic fixtures. Chaos Blade was kept out of all ordinary batches and exercised through an explicit Rival production smoke recipe and both-controller isolated rules tests. [Focused private piles](../scripts/expansion-increment-12-private-piles.test.mjs) · [Focused combat and continuations](../scripts/expansion-increment-12-d2-combat.test.mjs) · [Reserved-recipe smoke](../increment-12-d2-smoke.html)

## Remaining scope

1. Start D3 with Pollen Swarm (`card_221`) and Cart Ride (`card_341`). Exercise copy and origin identity, then verify draw-pile return.
2. Extend the existing combat exit to Scatter Scroll (`card_257`). Verify legal vacancy selection, temporary form cleanup, reservation and toll before adding new spell entries into combat.
3. Add a spell-phase combat continuation for Ambush (`card_402`) and Nudge (`card_462`). Check remote entry requirements, caster and mover identity, mandatory choices, settlement and the original spell continuation.

Substitute (`card_438`) remains on hold for selection, cost, ownership and discard rulings. Coal Golem (`card_70`), Pyre Hound (`card_83`) and Solitude Stone (`card_38`) retain their source holds. Seven Wishes (`card_482`) remains for composed effects and Special menus. Advanced globals remain in Increment 13. Increment 14 retains the readiness gate for the complete 244-ordinary-creature transformation pool. [Expansion plan](CARD_EXPANSION_PLAN.md#12-extend-hand-deck-and-conditional-action-systems) · [Source decisions](CARD_EXPANSION_PLAN.md#source-decisions-to-resolve-before-activation)

## D3 structural movement and spell-phase combat

GitHub reported PR #21 merged to `main` at `74e4bee8dac130ff7bc39146d2cc533a254589b0`, and `git ls-remote` confirmed the same canonical `main` revision. The verified D1–D2 development head was `4d3573ad1e45366034b5ba5a97919af99ac16b6b`. The supplied checkout was clean on branch `work` at the merged PR #20 revision `6230c95110469641a67a81f59b94d65da601ea03`, with `origin` pointing to the canonical PowerCrystals repository. Development used the independent `PowerCrystals-D3` checkout on `codex/increment-12-d3`. Baseline verification used a detached worktree at the exact PR #21 merge. [Merged PR #21](https://github.com/Ozwaldo4581/PowerCrystals/pull/21)

### D3 roster

| Card | Kind and rarity | Printed cost | Tithe reference |
| --- | --- | ---: | ---: |
| Pollen Swarm (`card_221`) | Uncommon Air creature | 0 C | 0 C |
| Scatter Scroll (`card_257`) | Rare Scroll item | 70 C | 140 C |
| Cart Ride (`card_341`) | Common single-target instant spell | 50 C | 50 C |
| Ambush (`card_402`) | Rare single-target instant spell | 180 C | 360 C |
| Nudge (`card_462`) | Rare single-target instant spell | 100 C | 200 C |

| Catalog | Creatures | Items | Spells | Common | Uncommon | Rare | Ordinary | Generated | Reserved | Runtime |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Merged D1–D2 | 235 | 75 | 145 | 166 | 151 | 138 | 455 | 5 | 2 | 462 |
| D3 | 236 | 76 | 148 | 167 | 152 | 141 | 460 | 5 | 2 | 467 |

The five named match-only forms are Reed Stalker (`card_293_1`), Twin Golem (`card_23_1`), Titan Golem (`card_6_1`), Flame Dragon (`card_76_1`) and Sword Queen (`card_229_1`). Fire Lily (`card_240`) and Chaos Blade (`card_256`) remain available through explicit Rival recipes. Their availability stays outside ordinary Player collection and rewards. Both original 50-card recipes, the version 1 profile, nine uniform ordinary reward draws with replacement, the 5,000 Total Power threshold and landing-only Exchange access continue to use the established rules. [Ordinary definitions](../assets/power-crystals-expansion-s.json) · [Named forms](../assets/power-crystals-generated.json) · [Reserved definitions](../assets/power-crystals-rival-only.json) · [Coverage](catalog/implementation-coverage.json)

### D3 movement and combat exits

The shared movement operation plans and validates the origin, permanent instance, controller and destination before commitment. It uses circuit distance and the applicable terrain, Defensive, Safe Haven and invasion restrictions. A normal departing creature clears its old status and resets its vacant origin before combat preparation. Vacant movement uses the ordinary placement endpoint while retaining its identity. Entry Status and Quick action belong to qualifying normal deployment, exchange and landing capture. Creature movement itself leaves both tokens in place and uses the existing command allowance only when initiated by a qualifying command. [Creature movement](../creature-movement.js) · [Structural spells](../structural-spells.js) · [Entry actions](../entry-actions.js)

Pollen Swarm has printed Attack and Health of 1, no ordinary summoning requirements and a Scroll equipment restriction. On a legal move it creates a fresh match identity with the original's permanent Attack, current Health and Max Health. The original keeps its land, level, permanent stats and status, and remains in the board census, chains and adjacency checks. This structural copy applies through Paralysis. The moving copy has clear status and no equipment. It alone participates in an invasion. If it survives an unsuccessful invasion, the usual fresh-card return and automatic full-hand disposal follow. A confirmed destruction records only the destroyed copy. [Creature movement](../creature-movement.js) · [Combat settlement](../combat.js) · [Pollen Swarm ruling](Power_Crystals_GDD_v1_2.md#card-specific-combat-rulings)

Scatter Scroll uses the B2 defensive priority for a status-only connection. An eligible unblocked connection checks the 50% threshold once. Successful checks use one uniform selection over legal vacant ordinary destinations, excluding the reserved combat territory. With an empty pool the connection leaves the board as it stood. Full scroll reflection directs the terminal payload to the original attacker. The status-only strike deals zero numerical damage and leaves the physical Hit, Instant Death and numerical Scroll Critical Hit paths unused. [Combat](../combat.js) · [Scroll attacks](Power_Crystals_GDD_v1_2.md#scroll-attacks) · [Defensive responses](Power_Crystals_GDD_v1_2.md#immunity-reflection-absorption-and-reduction)

A displaced creature exits as its actual permanent instance with temporary forms reverted and surviving Health reconciled once. Completed permanent changes and committed equipment payments persist. The displaced creature loses its remaining attack opportunities and clears its creature status. It counts as deployed at its destination for subsequent combat effects, and final settlement places it there directly. Confirmed or explicit destruction retains priority, and the exit itself is outside the death, replacement and Bounty ledgers. The reserved combat land settles from its actual occupants and final level. A qualifying landing toll uses the final position. [Combat exit and settlement](../combat.js) · [GDD form cleanup](Power_Crystals_GDD_v1_2.md#after-combat-resolution)

### D3 spell-phase continuation and presentation

Cart Ride selects a creature controlled by its caster and an endpoint exactly two circuit edges away. Nudge selects a creature of either controller and a legal adjacent endpoint. Each move uses the actual mover's ownership and legal invasion relation. Both can multiply an eligible Pollen Swarm. Vacant moves finish directly and invasions go through the same combat operations as Ambush. Cart Ride returns the casting instance to its controller's current draw pile exactly once, after a vacant movement or after combat acknowledgement and compulsory settlement. The existing return operation chooses uniformly among `N + 1` positions, preserves the order of every other card and keeps insertion private. An empty pile offers one position without renewal or a random sample. [Structural spells](../structural-spells.js) · [Spell continuation](../rules.js) · [Return operation](../direct-hand-effects.js)

Ambush selects an eligible enemy territory and a specific hand creature with zero printed ownership and discard requirements. The shared quote checks the destination, targeting protections, Defensive, terrain and invasion rules. The spell and creature are priced and committed separately based on the total affordable payment. Tithe, surcharges and Free Casting follow the respective shared card-use rules. The hand copy becomes the actual invader. Ambush's capture follows spell placement. Normal entry Status and Quick action use their own eligibility, and a surviving retreat follows the common fresh return rule. [Deployment](../creature-deployment.js) · [Structural spells](../structural-spells.js) · [Card prices](../card-costs.js)

The rules bind the spell continuation to the match, current turn, caster, committed source and cost, and the authoritative encounter with its concrete combatants. The common equipment selection conceals both choices until joint reveal. The ordered resolver, pending hand overflow and shared obligation queue retain their original decision ownership and committed progress as the action pauses. An off-turn human takes entitled decisions, and Rival uses the same legal rules when it controls a combatant during the Player turn. Final manual Continue remains distinct from intermediate choices. The spell continuation waits for that acknowledgement and compulsory settlement before disposing of or returning the spell and restoring the proper turn phase. Remote combat has no token landing toll, and the caster can proceed to the normal roll and later board action when eligible. [Rules coordinator](../rules.js) · [Session](../session.js)

Rival forecasts use the real legal movement and combat operations on a public projection. They value retained origins, actual combat controllers, Ambush's combined payments, Cart Ride's known return using pile counts, and bounded Scatter Scroll chance and destination branches. Forecasts consume no live RNG and use only public hand and board data for equipment replies. The existing board and spell controls display the legal selections, and playback shows committed movement, displacement and its final outcome. Spell-return presentation gives the card and pile count. The original and moving Pollen Swarm identities remain separately recorded. [Public projection](../rival-public.js) · [Rival evaluator](../rival-evaluator.js) · [Spell controls](../spell-view.js) · [Combat playback](../combat-view.js)

### D3 verification

Catalog validation checked all 487 master definitions, 367 indexed references, the D3 printed costs and Tithe references, availability pools, and both original 50-card recipes. All **2,233 deterministic tests** passed, including the exact set of 2,146 carried test names and 87 new cases. Vite 7.3.8 built 204 modules. Focused cases cover both controllers, trained Pollen Swarm stats and fresh identities, Cart Ride's insertion boundaries and empty pile, Scatter Scroll reflection and temporary forms, Ambush prices and requirements, and Nudge's off-turn controller decisions. The continuation cases include sequential Rakshasa and Tithe Pike choices, Bone Brooch, off-turn Oracle overflow, frozen Ferryman payments, active-caster bankruptcy, duplicate submissions, and the subsequent normal roll. [Catalog validator](../scripts/validate-catalog.mjs) · [Movement cases](../scripts/expansion-d3-movement.test.mjs) · [Spell cases](../scripts/expansion-d3-spells.test.mjs) · [Scatter cases](../scripts/expansion-d3-scatter.test.mjs) · [Session cases](../scripts/expansion-increment-12-d3-session.test.mjs) · [Rival cases](../scripts/expansion-increment-12-d3-rival.test.mjs) · [Version 1 profile cases](../scripts/expansion-catalog.test.mjs)

| Production Chromium 156.0.8078.79 | Merged D1–D2 | D3 |
| --- | ---: | ---: |
| Regression, all 32 suites | 524 passed, 18 known failures | 524 passed, same 18 failures |
| Layout | 23 passed, three known failures | 23 passed, same three failures |
| Inspection | 68 passed | 68 passed |
| Deployment | Four passed | Four passed |
| Layered combat | 80 passed | 80 passed |
| Historical production smoke | 186 groups, 188 individual passes | 186 groups, 188 individual passes |
| D3 production smoke | — | 22 passes across 22 groups |
| Live Play Match Foretell | Two passed | Two passed |

All historical smoke routes ran at 1280×720 and 393×852, including the separately exercised active and paralyzed Sea Monk branches. Each viewport passed all 11 D3 scenarios. They cover a vacant Pollen Swarm move, retained-origin invasion, Cart Ride and its hidden return, direct and reflected Scatter, temporary-form reversion, a missed Scatter connection, Ambush selection through final Continue and Roll, Nudge of an opposing creature, the human's off-turn combat decision, and remote combat payment. Production launch, Pass spells, Roll, concession cancellation and confirmation, Rematch, and version 1 profile retention passed at desktop, mobile portrait and mobile landscape. The two live Foretell checks separately used a saved deck and verified spell animation, private selection and continuation. Two additional live Cart Ride Play Match checks at desktop and mobile portrait exercised the spell flight, remote battle, manual Continue, the restored pile count, normal Roll and byte-for-byte profile retention. These are separate from the two Foretell checks and from the fixture totals. The browser runs reported zero uncaught page errors. The separate manual Play checklists were outside the automated run. [D3 smoke](../increment-12-d3-smoke.html) · [Shared production driver](../production-smoke-fixture.js)

The known regression failures are `decks/6`, `summon/10`, `summon/11`, `summon/12`, `summon/14`, `commands/K`, `debt/I`, `battle-presentation/L`, `battle-presentation/N`, `battle-presentation/P`, `creature-assist/M`, `movement-status/O`, `token-movement/7`, `card-collection/5`, `card-collection/8`, `deck-select/8`, `audio/1` and `audio/20`. The known layout failures are seventh-slot discard controls at 1280×720 and 1920×1080 and the long turn prompt at 1920×1080. [Regression runner](../verification.html) · [Layout runner](../layout-checks.html)

The initial dependency install needed a writable npm cache. Early focused fixtures corrected the old deferred-Scatter catalog assumption, Wind Steed's printed fee, the surviving retreat outcome label, an equipment-dependent death expectation and temporary-form initiative assumptions. The first candidate browser run had one additional failure, `movement-combat/O`, after the movement preview lost the expected Level label. Restoring that label brought the full matrix back to the exact known set. Preliminary D3 production smoke corrected fixture selection, initial state and off-turn Rival choice setup before the final runs. The live Cart Ride driver switched from a missing hand-card data attribute to the card’s accessible control. The seeded audit's initial fixture corrections replaced a reserved creature in an ordinary recipe, scoped exact Cart Ride return to each individual cast, and compared relocation provenance and hidden IDs by value.

#### D3 fixed-recipe and obligation replays

All **200 fixed-recipe** and **48 obligation and protection** Node replays matched the exact merged D1–D2 revision on the original seeds and policies. The strict comparison covers committed gameplay records, winners, ending reasons, action metrics, settlement metrics and terminal state. It normalized generated match and card identifiers. Production Chromium also matched all 200 rendered fixed-match result rows and aggregate reports. Each match ended at Base. [Replay comparator](../scripts/compare-increment-10-b4-replays.mjs) · [Obligation fixtures](../scripts/simulation-obligations.mjs)

| Start seed | Fixed Player / Rival wins | Obligation Player / Rival wins | Bank payments P / R | Spell Guard cancellations P / R | Liquidations P / R | Bankruptcies P / R |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `20270701` | 2 / 98 | 0 / 24 | 36 / 82 | 18 / 0 | 127 / 31 | 14 / 0 |
| `4294967246` | 4 / 96 | 1 / 23 | 43 / 78 | 26 / 0 | 131 / 46 | 16 / 0 |

#### D3 seeded expansion and committed effects

Two 240-match batches exercised nine directed pairings of three ordinary-only 50-card recipes, using the seeded legal Player policy and shipped Rival. The shared audit passed **480 matches and 7,066 battles**. All matches ended at Base. Seed `20270701` had 3,617 battles and 1 Player / 239 Rival wins. Seed `4294967246` had 3,449 battles and 0 Player / 240 Rival wins. The recipes exercise mechanics and the wins describe these runs. [Seeded recipes and effect audit](../scripts/simulate-increment-12-d3.mjs) · [Shared committed-state audit](../simulation-audit.js)

| Observed use or committed event | `20270701` Player / Rival | `4294967246` Player / Rival |
| --- | ---: | ---: |
| Pollen Swarm deployed | 355 / 445 | 380 / 451 |
| Pollen Swarm multiplied | 563 / 841 | 509 / 886 |
| Pollen Swarm copy moved to vacancy | 238 / 661 | 216 / 693 |
| Pollen Swarm copy invaded | 325 / 180 | 293 / 193 |
| Scatter Scroll equipped | 226 / 55 | 235 / 52 |
| Scatter Scroll missed | 81 / 18 | 89 / 23 |
| Scatter Scroll relocated | 79 / 36 | 83 / 28 |
| Scatter Scroll reflected | 14 / 0 | 27 / 3 |
| Reflected Scatter Scroll relocated attacker | 4 / 0 | 15 / 2 |
| Scatter Scroll reverted temporary form | 9 / 0 | 15 / 5 |
| Cart Ride casts and committed moves | 863 / 387 | 814 / 394 |
| Cart Ride returned exact instance | 863 / 387 | 814 / 394 |
| Cart Ride remote combat | 467 / 105 | 437 / 106 |
| Ambush casts and remote combats | 288 / 50 | 255 / 64 |
| Nudge casts and committed moves | 536 / 191 | 508 / 204 |
| Nudge moved the other controller | 347 / 31 | 333 / 42 |
| Nudge remote combat | 166 / 72 | 145 / 96 |
| Off-turn spell combat choice | 229 / 921 | 267 / 837 |
| Spell combat opened obligations | 46 / 4 | 41 / 3 |
| Remote invader returned to hand | 321 / 25 | 362 / 31 |
| Remote invader returned to spent | 2 / 11 | 4 / 11 |
| Original caster resumed | 921 / 227 | 837 / 266 |
| Combat replacement | 90 / 218 | 98 / 235 |

The runs verified actual cast and creature payments, the original and moving identities, copied trained stats, retained and reset origins, legal endpoints, hidden insertion of the same returned Cart Ride copy, non-death relocation, reconciled permanent forms, actual combat and off-turn decision ownership, original turn continuation, final owner and level, and remote toll exclusion. Each card's defining effect was committed by both participants. Scatter's blocked and no-vacancy paths came from focused fixtures. The first batch's Rival had no reflected Scatter relocation or relocation with temporary-form reversion, and the second batch exercised both. Focused fixtures also cover exact chance and destination boundaries, a reflected move into the vacated origin, stale and duplicate submissions, and multi-choice continuations. The complete batches preceded a change that added round and turn fields to the generated continuation identifier. One match from each seed was rerun on the final identifier format and passed its uniqueness assertion. [Scatter cases](../scripts/expansion-d3-scatter.test.mjs) · [Spell cases](../scripts/expansion-d3-spells.test.mjs)

### D3 remaining scope

Substitute (`card_438`) is the only remaining ordinary Increment 12 candidate. Activation requires a source ruling for the incoming creature selector and the incoming crystal price, ownership prerequisites and discard requirements. Coal Golem (`card_70`), Pyre Hound (`card_83`) and Solitude Stone (`card_38`) retain their existing source holds. Advanced global effects remain in Increment 13. Increment 14 retains the full 244-ordinary-creature general transformation pool as its activation dependency. [Expansion plan](CARD_EXPANSION_PLAN.md) · [Pending source decisions](CARD_EXPANSION_PLAN.md#source-decisions-to-resolve-before-activation)

1. For D4, enumerate Seven Wishes (`card_482`) using the seven documented options, each option's scope and eligible targets, and the two player-status outcomes.
2. Compose the selected option through the shared spell payment, target protection, mandatory choice and settlement paths. Verify stale selections, one committed cost, and correct continuation in each option.
3. Exercise Rival forecasts, the legal menu presentation and each committed option. Verify the explicit Rival recipe gate and ordinary deck, collection and reward availability before registering the Special. [Seven Wishes rulings](Power_Crystals_GDD_v1_2.md#b5-seven-wishes) · [Special availability](Power_Crystals_GDD_v1_2.md#b1-special-cards)

## D4 Substitute and Seven Wishes

### Implementation

Gate A started from canonical `main` at `3a1ecf1920781ab94d86005a1f25fba6c8f62e4f`, the merge of PR #22. Substitute (`card_438`, Rare, 120 C, Tithe 240 C) uses a creature target and an exact hand-instance choice. The caster can select creatures of either controller. The exchange preserves the land and controller, charges the caster's modified spell price, replaces the creature at printed permanent stats with a clear status, and returns a fresh outgoing card to the owner. The placement keeps terrain and applicable protection checks. Gate B supplies the permanent-ID duplicate check for Solitude Stone. [Owner ruling](RULES_OVERRIDES.md#phase-34-owner-rulings) · [Structural spell rules](../structural-spells.js) · [Shared exchange](../creature-deployment.js)

Seven Wishes (`card_482`, Special, 100 C, Tithe 200 C) commits one payment and one of Market Collapse, Worldquake, Clean Slate, Standing Dividend, Full Recovery, Open Roads or Free Casting. Standing uses Total Power at resolution after payment. Only Open Roads and Free Casting replace the player status. All seven choices use public quotes and shared rule operations. [Composed spells](../composed-spells.js) · [Seven Wishes rules](Power_Crystals_GDD_v1_2.md#b5-seven-wishes)

### Verification

The initial focused run passed 163 cases including 36 new tests and carried D3, deployment, status, economy and entry checks. Catalog validation reported 461 ordinary cards, five generated forms and three reserved Specials. Gate B repeated Gate A tests after Solitude Stone joined the catalog. Browser and simulation results are in the consolidated report. [Focused cases](../scripts/expansion-phase34-gate-a.test.mjs) · [Phase 34 verification](PHASE_34_FINAL_COMPLETION.md#verification)
