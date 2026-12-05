# Increment 11 completion report

## First review — C1–C2

C1–C2 covers the combat identity lifecycle and temporary transformations. The starting revision is merged PR #15 on `main`, `0326c3de72a01e43f43e174d278a2ba58da4acdc`. Its first parent is merged B4, `374d4420725297d1880ef37cf6070e8f3661a65d`, and its second parent is the B5 development revision, `3863d9b73b627f39b3452645dd4b826a47e35494`. C3–C6 follow this review. [Merged PR #15](https://github.com/Ozwaldo4581/PowerCrystals/pull/15) · [B5 baseline](INCREMENT_10_COMPLETION.md#b5-resumable-combat-time-controller-choices)

## Ordinary activation

| Card | Stable ID | Kind | Rarity | Behavior |
| --- | --- | --- | --- | --- |
| Copycat | `card_13` | Creature | Rare | Temporarily copies the opponent’s entering permanent definition. From-hand deployment requires one additional discard. |
| Ghoul | `card_176` | Creature | Common | Temporarily becomes Blood Noble when the combat territory starts with a status. Ghoul form inflicts Paralysis on a qualifying physical Hit. Air remains forbidden for deployment. |
| Shape Belt | `card_293` | Item | Rare | Gives its eligible wearer the temporary Reed Stalker form from the final equipment slot. |
| Beast Form | `card_413` | Spell | Uncommon | Applies a three-round player status that gives the affected participant’s fighting creature the temporary Thunder Lizard form. |

| Revision | Creatures | Items | Spells | Common | Uncommon | Rare | Ordinary total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Merged B5 | 210 | 71 | 140 | 156 | 140 | 125 | 421 |
| C1–C2 | 212 | 72 | 141 | 157 | 141 | 127 | 425 |

Both original 50-card recipes, version 1 profiles and saved decks remain compatible. The victory reward still grants nine uniform draws with replacement from the active ordinary pool. [Fixed recipes](../Power_Crystals_Fixed_Decks.json) · [Machine-readable coverage](catalog/implementation-coverage.json) · [Play and reward rules](RULES_OVERRIDES.md)

## Generated and Rival-only registrations

| Classification | Definition | Documented path |
| --- | --- | --- |
| Generated temporary form | Reed Stalker (`card_293_1`) | Current eligible Shape Belt at the equipment transformation layer. Neutral, printed 40 Attack and 40/40 Health, First strike and +10 Attack per opposing hand card after committed cards and equipment conflicts. Its printed deployment discard is waived on this named combat path. |
| Reserved Rival-only Special | Fire Lily (`card_240`) | Explicit Rival recipes. The fixed recipe has zero copies. A Copycat in combat may copy an already-legal opponent’s printed definition while keeping its own match identity. |

Reed Stalker is a match-only form. The ordinary rewards, collection, saved decks, both starting recipes and any future general random creature pool exclude generated forms. The other four generated identities depend on the named permanent paths below. [GDD availability and named forms](Power_Crystals_GDD_v1_2.md#b1-special-cards) · [Playable catalog](../playable-catalog.js)

## Identity, preparation and cleanup

Preparation captures each entering definition and the defender’s terrain qualification. It resolves the original Before combat sources and permanent pre-combat stat changes first. Intrinsic, player-status and equipment transformations then run in order. Copycat reads both entering definitions before either participant changes and copies once. Ghoul checks the status on the reserved combat territory. Shape Belt only applies from the current eligible slot after original-source conflicts. The final eligible form supplies printed starting combat stats and ordinary abilities. Creature status, player status and equipment remain independent sources. Grey Cloak applies Neutral to current combat affinity without changing the form’s printed affinity or the recorded terrain qualification. [Combat preparation](../combat-preparation.js) · [GDD preparation](Power_Crystals_GDD_v1_2.md#combat-preparation-and-initiative)

An eligible Sea Monk introduced by transformation makes combat effect-free for the remaining battle. The rule checks suppression before taking effect and preserves completed preparation effects, committed prices and equipment histories. Later stat and combat effects use the appropriate current or recorded identity at their existing checkpoints. [GDD combat suppression](Power_Crystals_GDD_v1_2.md#combat-without-abilities)

The temporary form supplies the starting combat Health target and its printed Max Health for current-form predicates. Persistent current Health belongs to the underlying match creature. Exposed B and suppressed S track that persistent Health, temporary T absorbs damage separately, and terrain L comes from the entering snapshot. Persistent healing and the final survivor write use the permanent maximum. Survivors reconcile to `min(permanent Max Health, B + S)` once. The underlying definition remains available for failed-invasion returns and destruction, and a defeated combatant remains destroyed when the temporary form expires. Returns use the existing fresh-card and full-hand disposal rules. Future forced relocation and replacement consumers use the same underlying identity and cleanup contract. [Combat settlement](../combat.js) · [GDD Health pools](Power_Crystals_GDD_v1_2.md#health-during-combat-and-afterward) · [GDD final settlement](Power_Crystals_GDD_v1_2.md#final-ownership-and-toll)

The permanent transformation operation keeps the match instance and the occupied land’s controller, position, terrain and level. It resets permanent Attack, Health and Max Health to the resulting printed values and clears the old territory status. The C3–C6 callers will supply their documented command, effect ordering and equipment consumption rules. Confirmed combat destruction stores the permanent definition while retaining the defeated combat affinity for Tithe Pike. [Permanent transformation operation](../creature-transformations.js) · [Destruction records](../destruction.js) · [GDD transformation state](Power_Crystals_GDD_v1_2.md#transformation-state-and-timing)

Rival combat forecasts use the shared preparation and combat rules on the public snapshot and an isolated simulation state. Committed form changes use the existing combat event and playback path, including identity reversion and the manual result acknowledgment. B5’s mandatory controller-choice continuation remains the route for future eligible form or affinity choices. [Rival evaluation](../rival-evaluator.js) · [Combat view](../combat-view.js) · [B5 controller choices](INCREMENT_10_COMPLETION.md#b5-mechanics)

## Verification

| Check | Merged B5 | C1–C2 |
| --- | --- | --- |
| Catalog validation and Vite production build | Passed | Passed |
| Deterministic expansion tests | 1,630 passed | 1,680 passed |
| Chromium regression across 32 suites | 524 passed, 18 known failures | 524 passed, same 18 failures |
| Layout | 23 passed, three known failures | 23 passed, same three failures |
| Inspection | 68 passed | 68 passed |
| Deployment | Four passed | Four passed |
| Layered combat | 62 passed | 68 passed, including all 62 carried checks |
| Carried desktop and mobile production smoke | 88 passed | 88 passed |
| New desktop and mobile production smoke | — | 14 passed |
| Fixed-recipe seeded replays | 200 matched merged B4 | All 200 matched merged B5 in Node and production Chromium |
| Obligation and protection matches | 48 matched merged B4 | All 48 matched merged B5 |
| Expansion simulations | 480 audited matches | 480 matches and 4,956 battles passed the committed-event audit |

### Deterministic checks

Catalog validation checked all 487 printed definitions and 367 references, the two original recipes, the ordinary pool and the separate Rival-only and generated registrations. Vite 7.3.8 built 177 modules. The full expansion suite passed all 1,630 tests on a clean checkout of merged B5 and all 1,680 tests on C1–C2, including 50 additions. An initial integration run found five public/live parity assertions failing because live snapshots exposed new definition metadata. Correcting the metadata boundary restored parity with the existing assertions intact. [Catalog validator](../scripts/validate-catalog.mjs) · [Catalog fixtures](../scripts/expansion-catalog.test.mjs)

The focused fixtures cover both participants, Copycat against Copycat and legal Fire Lily, nested transformations, existing status and equipment suppression, delayed Sea Monk, recorded terrain, and final-form setup randomness. They exercise summon, invasion and exchange discards, three-round Beast Form casting, Ghoul’s physical Hit, Shape Belt’s surviving equipment source, and the permanent stat reset. Settlement fixtures check one surviving Health write, underlying identity on fresh hand return and death, the defeated affinity used by Tithe Pike and the underlying creature’s normal-placement hooks. A defending Copycat exercising Rakshasa’s copied victory effect verifies off-turn controller choice, the permanent source instance, exactly-once continuation and reversion for both participants. [Preparation fixtures](../scripts/expansion-increment-11-preparation.test.mjs) · [Card entry fixtures](../scripts/expansion-increment-11-c2-card-entry.test.mjs) · [Deployment fixtures](../scripts/expansion-prerequisites.test.mjs) · [Permanent operation fixtures](../scripts/expansion-creature-transformations.test.mjs) · [Settlement fixtures](../scripts/expansion-increment-11-settlement.test.mjs)

### Production Chromium

Chromium 156.0.8078.79 ran all 32 regression suites on both revisions with zero page errors and zero fixture timeouts. The same cases failed on both revisions. They were `decks` 6, `summon` 10/11/12/14, `commands` K, `debt` I, `battle-presentation` L/N/P, `creature-assist` M, `movement-status` O, `token-movement` 7, `card-collection` 5/8, `deck-select` 8 and `audio` 1/20. Failure messages matched after canonicalizing the generated copy namespaces in `creature-assist` M and `movement-status` O. The layout failures were seventh-slot discard controls at 1280×720 and 1920×1080, and the long turn prompt at 1920×1080. [Regression runner](../verification.html) · [B5 browser evidence](INCREMENT_10_COMPLETION.md#b5-production-chromium)

All 34 layered combat checks passed at both 1280×720 and 393×852. They include 31 carried checks and three new checks at each size. Seven new standalone smoke scenarios passed at each size. They exercised Copycat’s chosen deployment discard and fresh return, two Copycats, Ghoul’s Paralysis and Blood Noble branches, nested Beast Form and Shape Belt, a destroyed Shape Belt, and late Sea Monk suppression. Two initial assertions expected the wrong printed Attack for Rat and the wrong suppression label. Both cases passed after correcting the fixture expectations. Launch, Pass, Roll, concession cancellation and confirmation, Rematch and byte-for-byte profile retention also passed at those sizes and at 852×393. [Layered combat checks](../layered-combat-view-checks.html)

All 88 carried standalone smoke checks passed on both revisions with zero uncaught page errors. The run reconstructs the Playwright scenarios from the B5 and earlier reports and drives the shipped controls at 1280×720 and 393×852. B2 and B3 include 26 individual branches across 22 historical grouped checks. Earlier fixtures initially assumed incorrect terrain absorption, healing, bankruptcy text or selection timing. Isolated reruns with the documented expectations passed on both revisions, including the Priest cleansing case. The separate manual Play checklists were outside these automated runs. [Carried scenarios](INCREMENT_10_COMPLETION.md#b5-production-chromium) · [Increment 9 smoke](INCREMENT_9_COMPLETION.md#production-build-and-chromium-checks)

| Carried smoke group | Merged B5 passes | C1–C2 passes |
| --- | ---: | ---: |
| B1 and earlier | 38 | 38 |
| B2 and B3 | 22 | 22 |
| B4 | 20 | 20 |
| B5 | 8 | 8 |

### Fixed-recipe and obligation replays

The Node replay comparison matched committed gameplay records, winners, ending reasons, action metrics and terminal state across both sets. The carried replay capture normalized match and card-copy identifiers. The comparison kept all gameplay and presentation fields. Every match ended at Base and every obligation queue finished empty. [Carried replay capture](../scripts/compare-increment-10-b4-replays.mjs) · [Obligation fixture recipes](../scripts/simulation-obligations.mjs)

| Starting seed | Fixed matches | Player / Rival wins | Obligation matches | Player / Rival wins | Bank payments P / R | Guard cancellations P / R | Liquidations P / R | Bankruptcies P / R |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `20270701` | 100 | 2 / 98 | 24 | 0 / 24 | 36 / 82 | 18 / 0 | 127 / 31 | 14 / 0 |
| `4294967246` | 100 | 4 / 96 | 24 | 1 / 23 | 43 / 78 | 26 / 0 | 131 / 46 | 16 / 0 |

Production Chromium also matched all 200 rendered per-match rows and aggregate summaries. The initial concurrent comparison stopped at the harness’s 30-second default timeout. After correcting the harness timeout argument, both seed batches completed on both revisions with zero page errors. [Browser simulation runner](../verification.html)

### Expansion simulations

Two 240-match batches cycled all pairings among three test-only recipes. Both participants drew and used Copycat, Ghoul, Shape Belt and Beast Form in each batch. With seed `20270701`, Player won four matches and Rival won 236, with 2,505 battles audited. With seed `4294967246`, Player won two and Rival won 238, with 2,451 battles audited. All matches ended at Base. These recipes exercise rules and event coverage. [Simulation and audits](../scripts/simulate-increment-11-c1-c2.mjs)

| Committed effect | `20270701`, Player / Rival | `4294967246`, Player / Rival |
| --- | ---: | ---: |
| Copycat transformations | 461 / 424 | 484 / 401 |
| Copycat copying Copycat | 78 / 73 | 101 / 100 |
| Ghoul transformations | 97 / 76 | 111 / 63 |
| Ghoul Paralysis hits | 152 / 76 | 123 / 58 |
| Beast Form casts | 636 / 466 | 625 / 471 |
| Beast Form transformations | 173 / 649 | 186 / 638 |
| Shape Belt transformations with Reed Stalker hand bonus and First strike | 318 / 346 | 333 / 351 |
| Shape Belt commitments suppressed or removed before transformation | 43 / 1 | 43 / 0 |
| Three temporary layers for one combatant | 9 / 5 | 5 / 12 |
| Grey Cloak affinity changes | 195 / 130 | 180 / 156 |
| Temporary form reverted on board | 312 / 1,086 | 281 / 1,070 |
| Temporary form reverted for fresh return | 213 / 32 | 254 / 10 |
| Temporary-form deaths with permanent destruction records | 380 / 135 | 419 / 133 |
| Timed Bounty payouts for opposing temporary-form deaths | 12 / 31 | 5 / 18 |
| Late Sea Monk suppression from a copied form | 0 / 0 | 1 / 0 |

The committed-event audit checks each form’s printed stats, entry terrain, preparation order, source instance, reversion and persistent Health. Each committed Shape Belt has one final disposition. The audit also checks exactly-once death attribution and Timed Bounty, final toll count, and the concealed equipment and draw-pile boundary. Late Sea Monk suppression occurred once for Player and zero times for Rival during autonomous runs. The focused fixtures cover both sides. Fire Lily’s reserved availability uses an explicit recipe, while the autonomous expansion batches use ordinary recipes. [Simulation audit](../scripts/simulate-increment-11-c1-c2.mjs) · [Preparation fixtures](../scripts/expansion-increment-11-preparation.test.mjs)

## Remaining Increment 11 work

The B5 audit lists 26 pending ordinary Increment 11 cards and three carried Increment 10 candidates. C1–C2 activates four. The other 25 cards are listed here by the first remaining mechanic that gates them. Full activation would bring the ordinary pool to 450 cards, with 232 creatures, 75 items and 143 spells. [Activation plan](CARD_EXPANSION_PLAN.md#11-implement-typed-forms-and-replacement) · [Coverage](catalog/implementation-coverage.json)

| Stage | Card | Remaining requirement |
| --- | --- | --- |
| C3 | Earth Golem (`card_23`) | Fuse with Sky Golem into Twin Golem during permanent preparation and implement scroll immunity. |
| C3 | Sky Golem (`card_51`) | Fuse with Earth Golem into Twin Golem during permanent preparation. |
| C3 | Reaper (`card_73`) | 50 C evolution to Tomb Guard and the deployment discard. |
| C3 | Dragonling (`card_76`) | 120 C evolution to Flame Dragon, surviving Flame Dragon reversion and Dragonling scroll immunity. |
| C3 | Sea Horn (`card_107`) | 30 C evolution to Mist Drake and physical immunity against Earth or Air. |
| C3 | Mist Drake (`card_133`) | 30 C evolution to Sea Horn and physical immunity against Fire or Water. |
| C3 | Bone Guardian (`card_151`) | 60 C transformation of a targeted Skeleton Guard and the Earth deployment prerequisite. |
| C3 | Root Soldiers (`card_152`) | 50 C evolution to Mud Golem and Attack scaling with deployed Earth creatures. |
| C3 | Quake Beast (`card_180`) | 120 C evolution to Moss Giant, Earth deployment prerequisite and reserved-land level reduction on defeat. |
| C3 | Thorn Lizard (`card_181`) | 80 C evolution to Quake Beast and half physical reflection. |
| C3 | Bog Sprite (`card_227`) | 80 C evolution to Marsh Troll. |
| C3 | Sword Maiden (`card_229`) | 100 C evolution to Sword Queen and the Air deployment prerequisite. |
| C3 | Wind Sprite (`card_230`) | 100 C evolution to Thunderbird and physical immunity against a current form with at least 40 Max Health. |
| C4 | Gorgon (`card_132`) | Ordered physical Hit transformation to Stone Figure and the deployment discard. |
| C4 | Basilisk (`card_155`) | Ordered physical Hit transformation to Stone Wall and the Earth deployment prerequisite. |
| C4 | Elder Mimic (`card_136`) | 60 C permanent copy of a deployed highest-Max-Health definition, including mandatory controller selection among ties. |
| C4 | Statue Tome (`card_249`) | Ordered physical Hit transformation of the opponent and a surviving equipment After combat transformation of the wearer, both to Stone Figure. |
| C4 | Rat Charm (`card_302`) | Ordered physical Hit transformation of the opponent to Rat. |
| C4 | Petrify (`card_444`) | Additional discard and board-order transformation of the eligible occupants with permanent Max Health at most 30 to Stone Figure. |
| C5 | Ancient Bones (`card_22`) | Confirmed defeat replacement with a fresh Thunder Lizard, zero occupied-land toll and the deployment discard. |
| C5 | Rat Bones (`card_30`) | Confirmed defeat replacement with a fresh Rat and zero occupied-land toll. |
| C5 | Ashbird (`card_95`) | Fresh-card return after confirmed defeat with automatic disposal for a full hand. |
| C5 | Bone Brooch (`card_295`) | Confirmed defeat replacement with a fresh Skeleton Guard, with priority over the innate replacement slot. |
| C6 | Dragon Egg (`card_14`) | 100 C evolution using one uniform draw from Iron Dragon, Magma Dragon, Abyss Dragon, Stone Dragon and Storm Dragon. |
| C6 | Wall Shape (`card_475`) | Permanent lookup by actual creature affinity, with a caster choice between eligible constituent affinities on dual-affinity targets. |

Earth Golem plus Sky Golem and Sky Golem plus Earth Golem both lead to Twin Golem (`card_23_1`). Twin Golem plus Beast Golem leads to Titan Golem (`card_6_1`). Fusion must consume the eligible surviving assist once and skip its ordinary stat bonus. Dragonling’s named evolution leads to Flame Dragon (`card_76_1`), which returns to Dragonling through its surviving After combat effect. Sword Maiden’s named evolution leads to Sword Queen (`card_229_1`). These four generated definitions require their complete printed abilities and named paths before registration. [GDD named creation](Power_Crystals_GDD_v1_2.md#named-transformations-and-creation-paths)

The Hit transformation callers must update the target before later reserved predicates. Elder Mimic and Wall Shape need legal controller choices using the existing selection and continuation rules where applicable. Wall Shape maps Neutral to Prism Wall, Fire to Living Flame, Water to Ice Wall, Earth to Stone Wall and Air to Whirlwind. Dragon Egg requires verification of the complete five-outcome pool and each endpoint. [GDD finite lookups](Power_Crystals_GDD_v1_2.md#b3-transformations-copies-and-generated-cards)

Defeat replacements must follow confirmed destruction and eligible non-replacement defeat effects. The one-replacement limit and Bone Brooch priority apply to each defeated participant. Fresh replacements use printed Health and clear status and equipment. Land stays reserved through later deaths, and final settlement uses the actual owner, occupant and level. Ancient Bones, Rat Bones and Ashbird account for the three outstanding original Increment 10 candidates, leaving its reconciliation at 56 of 59 at this review. Gravestone was an early activation from Increment 12. [B5 reconciliation](INCREMENT_10_COMPLETION.md#b5-increment-10-reconciliation) · [GDD defeat sequence](Power_Crystals_GDD_v1_2.md#death-victory-and-revival)

## Source holds and Increment 12 dependencies

| Card | Open source decision |
| --- | --- |
| Coal Golem (`card_70`) | Which controller’s Fire territories count for the spell or activation destruction payout, and at which snapshot. |
| Pyre Hound (`card_83`) | Whether the outgoing damage halving also covers numerical scrolls. |
| Solitude Stone (`card_38`) | Which non-summon placements and hand exchanges count for its duplicate-type restriction. |
| Substitute (`card_438`) | Who chooses the incoming creature and which crystal, ownership and discard requirements apply. |

Increment 12 still needs Scatter Scroll’s full displacement, advanced cross-zone returns and removals, private pile inspection and spell-driven combat. Bone Mage and Void Horror will use permanent destruction identities. General random transformation pools remain scheduled for Increment 14. [Source decisions and expansion sequence](CARD_EXPANSION_PLAN.md#source-decisions-to-resolve-before-activation)
