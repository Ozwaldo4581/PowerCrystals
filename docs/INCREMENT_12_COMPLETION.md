# Increment 12 D1–D2 completion report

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
