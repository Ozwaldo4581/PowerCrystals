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

## Second review — C3

C3 starts from merged PR #16 on `main` at `9fe23b91bba6c46a054ce019066b648149eeb094`. Its first parent is merged B5 at `0326c3de72a01e43f43e174d278a2ba58da4acdc`, and its second parent is the C1–C2 development head at `cb579f668172edc0aeafd350fcef047637c59fe1`. [Merged PR #16](https://github.com/Ozwaldo4581/PowerCrystals/pull/16)

### C3 ordinary activation

| Card | Stable ID | Rarity | Named result and other printed requirements |
| --- | --- | --- | --- |
| Earth Golem | `card_23` | Uncommon | Fuses with Sky Golem into Twin Golem. Creature assist and immunity to numerical and status-only scrolls. Scroll equipment prohibited. |
| Sky Golem | `card_51` | Uncommon | Fuses with Earth Golem into Twin Golem. First strike and Creature assist. Scroll equipment prohibited. |
| Reaper | `card_73` | Rare | 50 C to Tomb Guard (`card_171`). One additional hand discard for ordinary deployment. Weapons prohibited. |
| Dragonling | `card_76` | Common | 120 C to Flame Dragon (`card_76_1`). Immunity to numerical and status-only scrolls. Scroll equipment prohibited. |
| Sea Horn | `card_107` | Common | 30 C to Mist Drake (`card_133`). Free physical immunity against Earth or Air. Scroll equipment prohibited. |
| Mist Drake | `card_133` | Common | 30 C to Sea Horn (`card_107`). Free physical immunity against Fire or Water. Scroll equipment prohibited. |
| Bone Guardian | `card_151` | Rare | 60 C to permanently transform a selected deployed Skeleton Guard (`card_50`) into Bone Guardian. Regenerates. Requires one owned Earth territory for ordinary deployment. Water terrain prohibited. |
| Root Soldiers | `card_152` | Rare | 50 C to Mud Golem (`card_170`). Gains 5 Attack per deployed Earth creature at preparation. |
| Quake Beast | `card_180` | Uncommon | 120 C to Moss Giant (`card_153`). Requires one owned Earth territory for ordinary deployment. Scroll equipment prohibited. On confirmed combat defeat, reduces the reserved territory's level by one within protections and level bounds. |
| Thorn Lizard | `card_181` | Common | 80 C to Quake Beast (`card_180`). Half physical reflection returns `floor(damage / 2)` as terminal damage and leaves the rest on the defender. Armor and Scroll equipment prohibited. |
| Bog Sprite | `card_227` | Common | 80 C to Marsh Troll (`card_123`). |
| Sword Maiden | `card_229` | Rare | 100 C to Sword Queen (`card_229_1`). First strike and Life Ward on normal entry. Requires one owned Air territory for ordinary deployment. |
| Wind Sprite | `card_230` | Common | 100 C to Thunderbird (`card_203`). Free physical immunity when the opponent's current form has at least 40 Max Health. |

The validated catalog contains **438 ordinary cards** with 225 creatures, 72 items and 141 spells. Rarities total 163 Common, 144 Uncommon and 131 Rare. Both original 50-card recipes, existing version 1 profiles, collection and saved decks remain compatible. The victory reward continues to draw nine ordinary IDs uniformly with replacement. [Ordinary definitions](../assets/power-crystals-expansion-n.json) · [Coverage](catalog/implementation-coverage.json) · [Price and reward rules](RULES_OVERRIDES.md)

### C3 named generated forms

| Definition | Verified creation route | Printed stats and requirements |
| --- | --- | --- |
| Twin Golem (`card_23_1`) | Earth Golem with Sky Golem assist, or Sky Golem with Earth Golem assist. | Neutral, 50 Attack and 50/50 Health. Costs 200 C or 400 C under Tithe Stone, with one additional discard on ordinary deployment. First strike, Creature assist, scroll immunity, prohibited Scroll equipment and the Beast Golem fusion route. |
| Titan Golem (`card_6_1`) | Twin Golem with Beast Golem (`card_6`) assist. | Neutral, 80 Attack and 80/80 Health. Costs 250 C or 500 C under Tithe Stone, with one additional discard on ordinary deployment. First strike, scroll immunity, prohibited Scroll equipment and creature targeting immunity against spells and activations. |
| Flame Dragon (`card_76_1`) | Dragonling's 120 C activation. | Fire, 70 Attack and 70/70 Health. Costs 250 C or 500 C under Tithe Stone and requires two owned Fire territories for ordinary deployment. First strike, an external +10 Attack modifier for other eligible deployed combatants with current-form base Attack at least 60, and a surviving After combat evolution to Dragonling. |
| Sword Queen (`card_229_1`) | Sword Maiden's 100 C activation. | Air, 40 Attack and 40/40 Health. Costs 250 C or 500 C under Tithe Stone and requires two owned Air territories for ordinary deployment. First strike, Creature assist and damage immunity against spells and activated abilities. Applicable effects can still select it. |
| Reed Stalker (`card_293_1`) | Shape Belt's final eligible equipment slot. | Temporary form carried from C1–C2. |

Named paths waive the result's printed deployment costs and prerequisites. A permanent generated copy that returns to hand retains its generated ID and uses its usual requirements when deployed from hand. The five generated definitions are match-only. Fire Lily (`card_240`) remains available for explicit Rival recipes. [Generated definitions](../assets/power-crystals-generated.json) · [Catalog availability](catalog/README.md) · [GDD named paths](Power_Crystals_GDD_v1_2.md#named-transformations-and-creation-paths)

### C3 lifecycle and presentation

All named evolutions use the shared command and permanent transformation rules. The same match copy stays on its land with the same controller, level and terrain. Transformation clears the old status and restores printed Attack and current and maximum Health. Each evolution uses one command and the source activation price. Sea Horn and Mist Drake can evolve again only on a later legal activation. Bone Guardian selects an eligible Skeleton Guard belonging to either participant, with shared creature targeting protections. The transformation generates no death record, ordinary entry status, Quick action or extra attack. [Activated abilities](../activated-abilities.js) · [Transformation operation](../creature-transformations.js)

Fusion resolves the host's conditional assist use after the four original equipment and creature conflict opportunities. The qualifying current assist is consumed once at its committed payment, and its ordinary temporary stat bonus is skipped. Destruction or displacement of the matching assist before fusion prevents the path. A legally transferred eligible assist can enable it. The resulting form supplies its current stats and abilities without restarting preparation. The recorded terrain qualification, Copycat's entering definitions and Ghoul's entering status check retain their snapshots. Later temporary forms preserve the fused identity and reconcile surviving persistent Health to it. [Ordered equipment and fusion](../combat-equipment-conflicts.js) · [Combat preparation](../combat-preparation.js)

Flame Dragon's reversion resolves at the surviving creature After combat boundary from the current combat form. Paralysis and effect-free combat suppress it as applicable. A death confirmed before that event keeps the permanent identity at the checkpoint. The reversion writes Dragonling's full printed persistent stats and clears the old status before final reconciliation. [After combat effects](../combat-followups.js) · [Combat settlement](../combat.js)

Player and Rival use the same sources, pricing, protection and settlement. The Rival scores the paid command and resulting permanent stats, status and abilities on an isolated public projection. Hypothetical fusion, equipment consumption and Flame Dragon reversion use the shared combat rules. The existing playback shows original commitments, fusion and the consumed copy, then any subsequent form and actual resulting stats. Combat results still wait for manual Continue. [Rival evaluator](../rival-evaluator.js) · [Combat view](../combat-view.js)

### C3 verification

#### Deterministic checks and production build

Catalog validation checked all 487 master definitions, 367 indexed references, both original recipes, each new activation's supported target IDs, the 438 ordinary registrations and the separate generated and Rival-only registries. Vite 7.3.8 built 177 modules. All **1,680** deterministic tests passed on the exact merged baseline and **1,799** passed on C3, including 119 added cases. [Catalog validator](../scripts/validate-catalog.mjs) · [Activation fixtures](../scripts/expansion-increment-11-c3-activations.test.mjs) · [Fusion and reversion fixtures](../scripts/expansion-increment-11-c3-fusion.test.mjs) · [Secondary combat fixtures](../scripts/expansion-increment-11-c3-secondary.test.mjs) · [Rival fixtures](../scripts/expansion-increment-11-c3-rival.test.mjs)

The initial package install failed because the default npm cache was outside the writable workspace. Installation succeeded with a writable cache. The first full C3 suite found six carried preparation fixtures whose lightweight equipment records had no card copy. Fusion now checks for an eligible assist before reading its copy, and all six original assertions pass. Focused fixture corrections also covered the single-affinity storage field, a live Tithe Stone source, a legal Cutthroat target and Twin Golem's new match-only availability. [Equipment conflicts](../combat-equipment-conflicts.js) · [Grey Cloak verification](../scripts/expansion-increment-11-c3-fusion.test.mjs)

#### Production Chromium

| Check | Merged C1–C2 | C3 |
| --- | --- | --- |
| Regression, all 32 suites | 524 passed, 18 known failures | 524 passed, same 18 known failures |
| Layout | 23 passed, three known failures | 23 passed, same three known failures |
| Inspection | 68 passed | 68 passed |
| Deployment | Four passed | Four passed |
| Layered combat at desktop and mobile portrait | 68 passed | 74 passed, including all 68 carried checks |

Chromium 156.0.8078.79 completed all suites with zero uncaught page errors. The 18 regression failures are `decks` 6, `summon` 10/11/12/14, `commands` K, `debt` I, `battle-presentation` L/N/P, `creature-assist` M, `movement-status` O, `token-movement` 7, `card-collection` 5/8, `deck-select` 8 and `audio` 1/20. The three layout failures are the seventh-slot discard controls at 1280×720 and 1920×1080 and the long turn prompt at 1920×1080. Unmodified production launch, Pass, Roll, concession cancellation and confirmation, Rematch and byte-for-byte profile retention passed at 1280×720, 393×852 and 852×393. [Regression runner](../verification.html) · [Layered combat checks](../layered-combat-view-checks.html)

Standalone production smoke used temporary seeded fixtures to drive the shipped controls at 1280×720 and 393×852. The original standalone driver was unavailable in the repository. Reconstructing its documented cases produced 104 individual passes on each revision across all 102 carried groups, with active and paralyzed Sea Monk counted separately at each size. All 24 new passes exercised named activations, both Twin Golem paths, Titan Golem, Flame Dragon reversion, a removed assist, legal generated hand use, generated hand return and a temporary form after fusion. The separate manual Play checklists were outside the automated runs. [Carried smoke scope](#production-chromium) · [New layered checks](../layered-combat-view-checks.js)

| Carried smoke group | Historical groups | Merged C1–C2 individual passes | C3 individual passes |
| --- | ---: | ---: | ---: |
| Increment 9 and earlier | 28 | 28 | 28 |
| B1 | 10 | 10 | 10 |
| B2–B3 | 22 | 24 | 24 |
| B4 | 20 | 20 | 20 |
| B5 | 8 | 8 | 8 |
| C1–C2 | 14 | 14 | 14 |

The first smoke runs exposed fixture issues with status expiry, prerequisite terrain and card pricing, disabled options and displayed labels, clipped damage, committed share field names, and navigation under concurrent Chromium runs. Isolated reruns with the documented placements, values and committed outcomes passed on C3. [Carried B5 smoke scope](INCREMENT_10_COMPLETION.md#b5-production-chromium) · [Earlier smoke scope](INCREMENT_9_COMPLETION.md#production-build-and-chromium-checks)

#### Fixed-recipe and obligation replays

All 200 fixed-recipe replays and 48 carried obligation and protection replays matched the actual merged C1–C2 revision in Node. The comparison kept complete committed gameplay records, winners, ending reasons, action metrics and terminal state after normalizing runtime match and copy identifiers. Every replay ended at Base, and all obligation queues finished empty. [Replay capture and exact comparison](../scripts/compare-increment-10-b4-replays.mjs) · [Obligation recipes](../scripts/simulation-obligations.mjs)

| Starting seed | Fixed matches | Player / Rival wins | Obligation matches | Player / Rival wins | Bank payments P / R | Guard cancellations P / R | Liquidations P / R | Bankruptcies P / R |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `20270701` | 100 | 2 / 98 | 24 | 0 / 24 | 36 / 82 | 18 / 0 | 127 / 31 | 14 / 0 |
| `4294967246` | 100 | 4 / 96 | 24 | 1 / 23 | 43 / 78 | 26 / 0 | 131 / 46 | 16 / 0 |

Production Chromium 156.0.8078.79 ran the same fixed recipes and matched all 200 rendered per-match rows and aggregate summaries across the two builds, with zero page errors. [Browser simulation runner](../verification.html)

#### Expansion simulations

The two 240-match batches cycled nine pairings of three ordinary-only, 50-card test recipes. Each participant drew and used all 13 new ordinary cards in both batches, through a territory placement, battle entry or committed support. The first batch audited 3,000 battles with 3 Player wins and 237 Rival wins. The second audited 3,216 battles with 6 Player wins and 234 Rival wins. All 480 matches ended at Base. These results reflect the exploratory policies and recipes used for effect coverage. [C3 simulation recipes and committed-event audit](../scripts/simulate-increment-11-c3.mjs)

The audit checks committed costs, retained match copy, controller and territory, exact resulting definition and printed stats, cleared status, original equipment conflicts, exactly-once assist disposition, preparation and reversion order, permanent destruction and Timed Bounty attribution, surviving Health, final ownership and level, toll settlement, and concealed equipment and draw-pile boundaries. The initial audit assumed every death event included a differing-form descriptor and that each Rival command rendered before ending its turn. The rerun used the stable fighter ID and the command log for those cases. The initial Flame Dragon reversion record also exposed a shared event field collision. A distinct permanent-stat field now preserves the printed reset alongside the combat frame. [Shared transformation event](../creature-transformations.js) · [Committed-event checks](../scripts/simulate-increment-11-c3.mjs)

| Committed activation | `20270701`, Player / Rival | `4294967246`, Player / Rival |
| --- | ---: | ---: |
| Reaper → Tomb Guard | 29 / 2 | 31 / 4 |
| Dragonling → Flame Dragon | 32 / 3 | 28 / 2 |
| Sea Horn → Mist Drake | 19 / 3 | 26 / 0 |
| Mist Drake → Sea Horn | 36 / 3 | 41 / 3 |
| Bone Guardian transforms Skeleton Guard | 28 / 4 | 21 / 4 |
| Root Soldiers → Mud Golem | 41 / 0 | 34 / 2 |
| Quake Beast → Moss Giant | 15 / 1 | 13 / 1 |
| Thorn Lizard → Quake Beast | 27 / 1 | 27 / 0 |
| Bog Sprite → Marsh Troll | 17 / 0 | 18 / 1 |
| Sword Maiden → Sword Queen | 9 / 0 | 17 / 0 |
| Wind Sprite → Thunderbird | 36 / 0 | 33 / 0 |

| Committed combat or board effect | `20270701`, Player / Rival | `4294967246`, Player / Rival |
| --- | ---: | ---: |
| Earth Golem + Sky Golem → Twin Golem | 7 / 21 | 19 / 16 |
| Sky Golem + Earth Golem → Twin Golem | 10 / 9 | 14 / 8 |
| Twin Golem + Beast Golem → Titan Golem | 1 / 0 | 0 / 0 |
| Fusion uses a transferred assist | 0 / 1 | 0 / 1 |
| Equipment conflict prevents fusion | 6 / 0 | 6 / 0 |
| Effect-free combat prevents fusion | 1 / 0 | 0 / 0 |
| Temporary form after fusion reverts to the new permanent identity | 0 / 0 | 2 / 0 |
| Flame Dragon → Dragonling After combat | 6 / 2 | 5 / 0 |
| Temporary form displaces Flame Dragon's After combat reversion | 2 / 1 | 0 / 0 |
| Flame Dragon's external Attack bonus | 4 / 6 | 7 / 5 |
| Sword Queen prevents damage from a committed area spell | 0 / 0 | 7 / 0 |
| Twin Golem returns to hand after combat | 2 / 0 | 8 / 0 |
| Twin Golem goes to spent after a combat return with a full hand | 0 / 0 | 1 / 0 |
| Returned Twin Golem copies subsequently used | 1 / 0 | 3 / 0 |
| Earth Golem blocks a numerical scroll attack | 0 / 2 | 0 / 3 |
| Earth Golem blocks a status-only scroll attack | 0 / 5 | 0 / 6 |
| Dragonling blocks a numerical scroll attack | 0 / 1 | 0 / 3 |
| Dragonling blocks a status-only scroll attack | 0 / 3 | 0 / 3 |
| Sea Horn physical immunity | 7 / 20 | 4 / 20 |
| Mist Drake physical immunity | 14 / 35 | 19 / 44 |
| Wind Sprite physical immunity | 70 / 73 | 69 / 69 |
| Thorn Lizard half reflection | 81 / 100 | 93 / 104 |
| Root Soldiers Earth census | 260 / 253 | 236 / 266 |
| Quake Beast level reduction on defeat | 7 / 14 | 10 / 14 |
| Timed Bounty for a generated creature's confirmed combat death | 1 / 1 | 0 / 1 |

Seeded play did not exercise Rival Sword Maiden or Wind Sprite activations, Rival Titan Golem creation, Titan Golem in a subsequent battle or protected target selection, Sword Queen as support, either generated Golem blocking a scroll, or a Rival generated card returning to hand. Only Twin Golem returned to hand. Paralysis and effect-free combat suppressing Flame Dragon's surviving reversion also lacked a committed seeded example. Focused deterministic checks cover both participants' exact activation paths, generated first strike and assist abilities, generated deploy and hand-return paths, targeting and damage protections, scroll handling, suppression, current-form boundaries and the reserved combat land. [Activation fixtures](../scripts/expansion-increment-11-c3-activations.test.mjs) · [Fusion and reversion fixtures](../scripts/expansion-increment-11-c3-fusion.test.mjs) · [Other combat fixtures](../scripts/expansion-increment-11-c3-secondary.test.mjs) · [Protection fixtures](../scripts/expansion-status-protections.test.mjs) · [Generated hand deployment fixtures](../scripts/expansion-prerequisites.test.mjs)

### C3 remaining dependencies

| Stage | Held cards | Required mechanics |
| --- | --- | --- |
| C4 | Gorgon (`card_132`), Basilisk (`card_155`), Elder Mimic (`card_136`), Statue Tome (`card_249`), Rat Charm (`card_302`), Petrify (`card_444`) | Ordered physical Hit transformations, a surviving equipment transformation, highest-current-permanent-Max-Health ties, and a board spell that checks permanent Max Health and pays its extra discard. |
| C5 | Ancient Bones (`card_22`), Rat Bones (`card_30`), Ashbird (`card_95`), Bone Brooch (`card_295`) | Confirmed defeat replacements and fresh hand return. Bone Brooch gets replacement priority, with one replacement per defeated creature. Ancient Bones and Rat Bones also require their occupied-land toll rules. |
| C6 | Dragon Egg (`card_14`), Wall Shape (`card_475`) | Exact five-dragon pool and fixed wall-by-affinity lookup, including a legal choice for dual-affinity targets. |

For C4, first wire a permanent transformation into the ordered Hit queue and prove that later predicates, death checkpoints and strike opportunities see the correct identities. Add Gorgon, Basilisk and Rat Charm against that contract, then add Statue Tome's surviving equipment timing. Implement Elder Mimic's mandatory tie selection through the existing choice mechanism and Petrify through the board spell quote and commit path. Verify the ordinary deployment and casting discards alongside each activation. The source holds above remain open for Coal Golem, Pyre Hound, Solitude Stone and Substitute. [Source holds](#source-holds-and-increment-12-dependencies) · [GDD transformation and replacement rulings](Power_Crystals_GDD_v1_2.md#transformation-state-and-timing)

## Third review — C4 permanent Hit and board transformations

C4 starts from merged PR #17 at `62e43d5c8aa208f15965b475ded01fbbe96db51c`. The merge parents are `9fe23b91bba6c46a054ce019066b648149eeb094` and `c57114d07595e218e106d012e9f6ede49ad53108`. The remote `main` ref matched the merge before development. [Merged PR #17](https://github.com/Ozwaldo4581/PowerCrystals/pull/17)

### C4 ordinary activation

| Card | Stable ID | Kind and rarity | Printed cost / Tithe | Requirements and effects |
| --- | --- | --- | ---: | --- |
| Gorgon | `card_132` | Water creature, Uncommon | 50 / 75 C | 30 Attack and 30/30 Health. Discard one other card for ordinary deployment. A physical Hit transforms its opponent into Stone Figure (`card_52`). |
| Elder Mimic | `card_136` | Water creature, Rare | 50 / 100 C | 20 Attack and 30/30 Health. Its 60 C activation copies a deployed definition from the highest current permanent Max Health group. |
| Basilisk | `card_155` | Earth creature, Uncommon | 60 / 90 C | 30 Attack and 40/40 Health. Requires one owned Earth territory for ordinary deployment. Cannot equip Scrolls. A physical Hit transforms its opponent into Stone Wall (`card_189`). |
| Statue Tome | `card_249` | Tool, Uncommon | 10 / 15 C | A physical Hit transforms its opponent into Stone Figure. The equipment After combat effect transforms its surviving current wearer into Stone Figure. |
| Rat Charm | `card_302` | Tool, Rare | 50 / 100 C | A physical Hit transforms its opponent into Rat (`card_18`). |
| Petrify | `card_444` | Multi-target instant spell, Rare | 150 / 300 C | Discard one other hand card. Eligible creatures on either side with current permanent Max Health at most 30 become Stone Figures. |

The **444 ordinary cards** comprise 228 creatures, 74 items and 142 spells. Rarities total 163 Common, 147 Uncommon and 134 Rare. The six additions follow the original rewards and deckbuilding rules. The five named generated forms remain match-only. Fire Lily remains available for explicit Rival recipes. Both original 50-card recipes and version 1 profiles remain compatible. [Runtime definitions](../assets/power-crystals-expansion-o.json) · [Catalog coverage](catalog/implementation-coverage.json) · [Catalog checks](../scripts/expansion-catalog.test.mjs)

### C4 transformation lifecycle

- The resolver reserves eligible creature and equipment Hit effects in printed order after identifying actual physical damage. It applies damage, reflection and Confusion recoil, then resolves the reserved effects, Instant Death and the death checkpoint. The replacement immediately changes later applicable predicates. A Basilisk hit supplies Stone Wall's Defensive property before Siege Horn checks it. Full prevention, numerical and status-only scrolls, terminal reflection and recoil create no transformation. A provisional zero from the hit can receive the printed reset before death confirmation. Explicit or confirmed destruction cannot. [Ordered Hit rules](Power_Crystals_GDD_v1_2.md#resolving-each-hit) · [Combat follow-ups](../combat-followups.js)
- The shared operation retains the match instance, controller, territory, terrain and level. The resulting permanent definition supplies printed Attack, current Health and Max Health. Combat Health replaces exposed B, discards the old suppressed S and carries forward any remaining temporary T and terrain L. Active temporary forms and affinity overlays retain their own timing. Form cleanup reconciles surviving persistent Health once against the updated permanent definition. Recorded preparation, equipment and strike ordering still govern the fight. A transformation grants no ordinary entry trigger, extra opportunity or destruction reward. Subsequent deaths record the resulting permanent identity and the defeated current affinity. [Permanent transformation](../creature-transformations.js) · [Combat settlement](../combat.js)
- Statue Tome checks the surviving current equipment slot after hostile statuses, regeneration, anti-regeneration and ordinary creature After combat effects. A legally stolen or gifted Tome follows its eligible current wearer. A removed or suppressed Tome cannot act. The reset clears the previous status before armed Death Sentence and returns. The event eligibility check can support later Hush Stone work. [After-combat rules](Power_Crystals_GDD_v1_2.md#after-combat-resolution) · [Combat follow-ups](../combat-followups.js)
- Elder Mimic allows any qualifying deployed instance from either side, including itself, and requires controller selection when tied. The board command shows each legal land and copy. It revalidates the reference group before paying 60 C and consuming the command. The chosen definition can come from an already legal Special or permanent generated creature. The selected reference keeps its injuries, training and status. Elder Mimic receives printed stats on its own match instance and clears its own previous status. Rival scores every legal tied reference using public state and breaks equal scores by lower board position. [Activation rules](../activated-abilities.js) · [Board commands](../rules.js) · [Rival evaluator](../rival-evaluator.js)
- Petrify quotes the entire map in board order using permanent Max Health, commits its spell and chosen discard once and applies the snapshot. An empty eligible set follows ordinary area casting. Its area scope bypasses creature selection restrictions and Spell Guard. A permanent identity reset applies printed stats directly, outside numerical damage and direct Health protection paths. Gorgon uses the normal summon, landing invasion and hand exchange discard. Basilisk uses the owned Earth and Scroll limits. Creature assist continues to use the shared assist permissions. [Board effects](../direct-board-effects.js) · [Card prices](../card-costs.js) · [Deployment verification](../scripts/expansion-prerequisites.test.mjs)
- Both participants use the same commitment paths. Rival combat and spell forecasts run on public projections and assess resulting forms, stats, abilities, statuses, position and equipment without live match RNG. Playback shows committed sources, old and new identities, Health and status clearing in chronological order. Earlier frames retain their original data and the result waits for manual Continue. [Rival evaluator](../rival-evaluator.js) · [Combat playback](../combat-view.js) · [Layered checks](../layered-combat-view-checks.js)

### C4 verification

#### Deterministic checks and production build

Catalog validation checked all 487 master definitions, 367 indexed references, both fixed recipes, the six C4 printed definitions and Tithe reference prices, and all runtime registrations and supported fixed transformation endpoints. Vite 7.3.8 built 190 modules. C4 passed **1,880 deterministic tests**, including all 1,799 carried tests from exact merged C3. The new tests exercise ordered and partially prevented Hits, later predicates, same-hit zero Health, status and equipment lifecycles, temporary cleanup, Statue Tome timing, both controllers, exact Mimic selection, Petrify eligibility and protection, forecast purity and final settlement. [Catalog validator](../scripts/validate-catalog.mjs) · [Combat fixtures](../scripts/expansion-increment-11-c4-combat.test.mjs) · [Mimic fixtures](../scripts/expansion-increment-11-c4-mimic.test.mjs) · [Petrify fixtures](../scripts/expansion-increment-11-c4-petrify.test.mjs) · [Settlement fixtures](../scripts/expansion-increment-11-c4-settlement.test.mjs)

The initial `npm ci` could not write the default cache. A writable cache completed the install. Initial focused tests exposed assumptions about Gift Imp's owned Air prerequisite, Beast Form's retained current affinity, the committed share price field, the Petrify fixture's printed card name and Rival's discard selection. The fixtures use the actual prerequisites, current-form definitions and committed fields. [Combat fixtures](../scripts/expansion-increment-11-c4-combat.test.mjs) · [Settlement fixtures](../scripts/expansion-increment-11-c4-settlement.test.mjs) · [Petrify fixtures](../scripts/expansion-increment-11-c4-petrify.test.mjs)

#### Production Chromium

| Check | Merged C3 | C4 |
| --- | --- | --- |
| All 32 regression suites | 524 passed, 18 known failures | 524 passed, same 18 known failures |
| Layout | 23 passed, three known failures | 23 passed, same three known failures |
| Inspection | 68 passed | 68 passed |
| Deployment | Four passed | Four passed |
| Layered combat at desktop and mobile portrait | 74 passed | 80 passed, including all 74 carried checks |
| Reconstructed historical production smoke | 126 groups, 128 individual passes | 126 groups, 128 individual passes |
| New targeted production smoke | — | Ten individual passes |

Chromium 156.0.8078.79 reported zero uncaught page errors. The same 18 regression failures are `decks/6`, `summon/10`, `summon/11`, `summon/12`, `summon/14`, `commands/K`, `debt/I`, `battle-presentation/L`, `battle-presentation/N`, `battle-presentation/P`, `creature-assist/M`, `movement-status/O`, `token-movement/7`, `card-collection/5`, `card-collection/8`, `deck-select/8`, `audio/1` and `audio/20`. The three layout failures are seventh-slot discard controls at 1280×720 and 1920×1080 and the long turn prompt at 1920×1080. The production launch, Pass spells, Roll, concession cancellation and confirmation, Rematch and byte-for-byte profile retention passed at desktop, mobile portrait and mobile landscape. The separate manual Play checklists were outside the automated runs. [Regression runner](../verification.html) · [Layout checks](../layout-checks.html) · [Layered combat checks](../layered-combat-view-checks.html)

The original temporary smoke driver was unavailable. The reconstructed fixtures use the production views and shared session and rule entry points, with seeded state and explicit commitments where a scenario requires them. Both revisions ran the same scenarios at 1280×720 and 393×852. Earlier fixture runs corrected spell-control refresh, target labels, deployment discards, forced equipment paths, draw order, obligation state and event assertions before the paired runs. [C4 production smoke](../increment-11-c4-smoke.html) · [Shared fixture](../production-smoke-fixture.js)

| Historical release | Groups | C3 individual passes | C4 individual passes | Reconstructed fixture |
| --- | ---: | ---: | ---: | --- |
| Increment 8 and earlier | 22 | 22 | 22 | [Early smoke](../production-early-smoke.html) |
| Increment 9 | 6 | 6 | 6 | [Obligations and protection](../increment-9-smoke.html) |
| B1 | 10 | 10 | 10 | [B1–B2 smoke](../increment-10-b1-b2-smoke.html) |
| B2–B3 | 22 | 24 | 24 | [B1–B2 smoke](../increment-10-b1-b2-smoke.html) · [B3–B5 smoke](../historical-b3-b5-smoke.html) |
| B4 | 20 | 20 | 20 | [B3–B5 smoke](../historical-b3-b5-smoke.html) |
| B5 | 8 | 8 | 8 | [B3–B5 smoke](../historical-b3-b5-smoke.html) |
| C1–C2 | 14 | 14 | 14 | [Carried transformation smoke](../increment-11-carried-smoke.html) |
| C3 | 24 | 24 | 24 | [Carried transformation smoke](../increment-11-carried-smoke.html) |
| **Total** | **126** | **128** | **128** | Active and paralyzed Sea Monk were exercised independently. |

Five new scenarios ran at each viewport. They drive Gorgon plus Rat Charm through two ordered transformations and toll settlement, Basilisk plus Siege Horn through a confirmed Stone Wall defeat, Statue Tome through its Hit and surviving wearer reset, Elder Mimic through an explicit tied choice, and Petrify through a chosen discard and a two-controller area cast. [New C4 smoke](../increment-11-c4-smoke.html)

#### Fixed-recipe and obligation replays

All 200 fixed-recipe and 48 obligation and protection replays matched exact merged C3 in Node. Comparisons include normalized committed gameplay records, winners, ending reasons, action metrics and terminal state. Existing normalization covers generated match and copy identifiers. The first comparison caught changed prose on legacy lethal strikes. The corrected rerun scopes the provisional-zero wording to C4 Hit reservations and matches without changing normalization. All 248 replays ended at Base with no unresolved obligations. [Exact replay tool](../scripts/compare-increment-10-b4-replays.mjs) · [Obligation recipes](../scripts/simulation-obligations.mjs)

Production Chromium also matched all 200 rendered per-match rows and both aggregate summaries across the two builds, with zero uncaught page errors. [Browser simulation runner](../verification.html)

| Starting seed | Fixed matches | Fixed Player / Rival wins | Obligation matches | Obligation Player / Rival wins | Bank payments P / R | Guard cancellations P / R | Liquidations P / R | Bankruptcies P / R |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `20270701` | 100 | 2 / 98 | 24 | 0 / 24 | 36 / 82 | 18 / 0 | 127 / 31 | 14 / 0 |
| `4294967246` | 100 | 4 / 96 | 24 | 1 / 23 | 43 / 78 | 26 / 0 | 131 / 46 | 16 / 0 |

#### Seeded expansion verification

Two exploratory 240-match batches used test-only 50-card recipes with all six C4 cards, relevant equipment and interactions for trained Max Health, permanent and temporary forms, area casts and tied choices. All **480 matches** and **4,274 battles** passed the committed-event audit and ended at Base. Seed `20270701` produced 3 Player and 237 Rival wins across 2,087 battles. Seed `4294967246` produced 5 Player and 235 Rival wins across 2,187 battles. These recipes and policies exercise interactions. [Recipes and committed-event audit](../scripts/simulate-increment-11-c4.mjs)

The audit verifies source attribution and committed cost, snapshot eligibility and board order, preserved instance and position, resulting definition and printed stats, status clearing, equipment retention and disposition, ordered phases and strike opportunities, permanent death and Bounty, Health reconciliation, final ownership and toll. Every addition was drawn and used by both participants across the two batches. The committed counts below record actual effects, separate from a draw, deployment or equipment commitment. [Expansion audit](../scripts/simulate-increment-11-c4.mjs)

| Committed effect | `20270701` Player / Rival | `4294967246` Player / Rival |
| --- | ---: | ---: |
| Gorgon Hit transformation | 208 / 54 | 195 / 64 |
| Basilisk Hit transformation | 160 / 76 | 161 / 114 |
| Rat Charm Hit transformation | 195 / 22 | 210 / 38 |
| Statue Tome Hit transformation | 215 / 111 | 227 / 122 |
| Statue Tome surviving wearer transformation | 199 / 153 | 208 / 175 |
| Elder Mimic permanent transformation | 55 / 4 | 52 / 5 |
| Elder Mimic resolves tied highest choices | 30 / 2 | 35 / 1 |
| Elder Mimic copies a permanent generated definition | 2 / 0 | 0 / 2 |
| Petrify committed cast | 506 / 1 | 531 / 0 |
| Basilisk enables Siege Horn against Stone Wall | 15 / 35 | 15 / 49 |
| Multiple permanent transformations on a Hit | 113 / 3 | 90 / 5 |
| Later affinity predicate changes | 5 / 4 | 7 / 4 |
| Temporary cleanup restores updated permanent form | 5 / 36 | 11 / 27 |
| Death ledger records the transformed definition | 90 / 50 | 128 / 54 |
| Statue Tome wearer transformation after gift | 3 / 4 | 6 / 3 |
| Statue Tome wearer transformation after steal | 2 / 4 | 9 / 1 |

Petrify transformed 1,632 occupants in the first batch and 1,657 in the second. The Player affected creatures on both sides in 282 and 290 casts. Rival's one cast transformed two friendly creatures. The autonomous runs did not observe a Rival Petrify cast in the second batch, a Rival Petrify affecting opposing occupants, a later Max Health predicate flip or Elder Mimic copying reserved Fire Lily. Focused deterministic fixtures cover those effect paths, including Rival applying Petrify to both sides. An initial recipe validation rejected the deferred Seraph and the finalized recipes use Lizard Guard. Additional exploratory runs were outside the two reported batches. [Expansion audit](../scripts/simulate-increment-11-c4.mjs) · [Mimic fixtures](../scripts/expansion-increment-11-c4-mimic.test.mjs) · [Petrify fixtures](../scripts/expansion-increment-11-c4-petrify.test.mjs) · [Combat fixtures](../scripts/expansion-increment-11-c4-combat.test.mjs)

### C4 remaining dependencies

| Stage | Remaining cards or mechanisms |
| --- | --- |
| C5 | Ancient Bones (`card_22`), Rat Bones (`card_30`), Ashbird (`card_95`) and Bone Brooch (`card_295`) require ordered defeat replacement or fresh hand return. Both Bones cards also require their occupied-land toll rules. |
| C6 | Dragon Egg (`card_14`) needs the exact five-dragon pool. Wall Shape (`card_475`) needs the finite affinity lookup and dual-affinity selection. |
| Source holds | Coal Golem, Pyre Hound, Solitude Stone and Substitute await their existing source decisions. |
| Increment 12 | Scatter Scroll displacement, private pile inspection, advanced cross-zone effects and spell-driven combat. |
| Increment 13 | Advanced global effects, including Hush Stone. |
| Increment 14 | The complete 244-creature general random pool and its dependent cards. |

For C5, establish the replacement slot at the confirmed-death checkpoint. Record the defeated permanent identity and resolve non-replacement defeat and surviving victory effects first. Then select one legal replacement per defeated side, with Bone Brooch before innate replacements. Verify full printed Health, fresh hand returns and overflow, the reserved land, no extra attack opportunities or entry triggers, and final ownership and toll. Finish the two Bones toll rules after the replacement path settles correctly. [Death and revival ordering](Power_Crystals_GDD_v1_2.md#death-victory-and-revival) · [Implementation sequence](CARD_EXPANSION_PLAN.md#11-implement-typed-forms-and-replacement)

## Fourth review — C5 ordered defeat replacement, revival and fresh hand return

C5 starts from `32ae2dbd9422be2f49b7212af1cf12ca61de1610`, the completed merge of PR #18 into `main`. GitHub reports the C4 development head as `6b9af495bbd3a0cfb4df1dcad1e53c9083ef859a`. [Merged C4 revision](https://github.com/Ozwaldo4581/PowerCrystals/commit/32ae2dbd9422be2f49b7212af1cf12ca61de1610) · [PR #18](https://github.com/Ozwaldo4581/PowerCrystals/pull/18)

### C5 ordinary activation

| Card | ID | Printed definition and combat effect |
| --- | --- | --- |
| Ancient Bones | `card_22` | Rare Neutral creature. 0 Attack, 50 Health and 50 Max Health, 60 C, 120 C Tithe reference. Discards one additional card on deployment. Defensive, with Weapons and Scrolls prohibited and zero occupied-land toll. Revives as Thunder Lizard (`card_56`). |
| Rat Bones | `card_30` | Common Neutral creature. 0 Attack, 30 Health and 30 Max Health, 40 C and 40 C Tithe reference. Defensive, with Weapons and Scrolls prohibited and zero occupied-land toll. Revives as Rat (`card_18`). |
| Ashbird | `card_95` | Common Fire creature. 30 Attack, 30 Health and 30 Max Health, 40 C and 40 C Tithe reference. Scrolls prohibited. Its defeat effect returns a fresh card to hand. |
| Bone Brooch | `card_295` | Uncommon Tool. 60 C and 90 C Tithe reference. Revives the eligible current wearer as Skeleton Guard (`card_50`) ahead of innate revival or return. |

| Catalog | Creatures | Items | Spells | Common | Uncommon | Rare | Ordinary total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Merged C4 | 228 | 74 | 142 | 163 | 147 | 134 | 444 |
| C5 | 231 | 75 | 142 | 165 | 148 | 135 | 448 |

The new ordinary cards use the existing deck eligibility and nine uniform victory draws with replacement. Both fixed 50-card recipes and version 1 profile compatibility carry forward. The five named generated forms remain match-only. Fire Lily remains reserved for explicit Rival recipes. [Master catalog](catalog/cards.json) · [Coverage](catalog/implementation-coverage.json) · [Playable catalog](../playable-catalog.js)

### C5 replacement lifecycle

- A confirmed death records the destroyed permanent definition and instance, controller, attribution and combat affinity before replacement. The ordered checkpoint confirms a simultaneous batch first. Non-replacement defeat effects resolve invader before defender and creature before equipment, followed by victory effects from living eligible opponents. Nested deaths resolve their immediate consequences before that batch's replacement step. Timed Bounty attaches to the qualifying confirmed death. A later eligible death of a replacement records its own distinct instance. [Combat checkpoints](../combat-events.js) · [Destruction records](../destruction.js)
- Each side has one replacement opportunity for the battle. The event checks the current eligible equipment and creature effect sources at defeat. Bone Brooch follows a legal transfer, uses its original committed payment, and consumes that copy once when selected. Its priority leaves ordinary non-replacement defeat effects in their normal sequence. Paralysis uses the distinct creature and equipment gates. Effect-free combat suppresses replacement effects. The eligibility boundary can support later Hush Stone integration. [Equipment](../equipment.js) · [GDD card-specific combat rulings](Power_Crystals_GDD_v1_2.md#card-specific-combat-rulings)
- Thunder Lizard enters at 50 Attack and 60 Health, Rat at 20 Attack and 10 Health, and Skeleton Guard at 30 Attack and 40 Health. Each has a fresh instance ID, printed Max Health, the original side and controller, a clear status, and an empty equipment slot. Its base Health starts full, independent of the defeated creature's exposed, suppressed, temporary and terrain Health. The fresh creature skips preparation, ordinary deployment costs and entry effects, and receives no attack opportunity. A surviving original creature's separately scheduled strike can still target the replacement. The completed strike and its effects stay committed. Later eligible combat-end effects use the current living participant. [Combat](../combat.js) · [Named outcomes](Power_Crystals_GDD_v1_2.md#named-transformations-and-creation-paths)
- Temporary combat forms supply their eligible innate abilities and retain the underlying permanent definition for destruction and hand returns. A permanent Hit transformation that resolves before a confirmed death supplies the updated permanent identity. Ordinary Ashbird defeat returns a fresh Ashbird. When a temporary form supplies that return, the fresh card uses the underlying permanent definition. The forced-return capacity rule automatically discards a fresh copy when the receiving hand is full. Oracle draw overflow and Gravestone's pile refill follow their own established rules. [Combat](../combat.js) · [GDD transformation state and timing](Power_Crystals_GDD_v1_2.md#transformation-state-and-timing)
- The contested territory stays reserved through all deaths and later effects. A revived defender retains the territory at the final combat level. A surviving invader with no living defender captures at that level. If both remain, the defender retains the territory and the invader returns as a fresh card of its final permanent definition. If neither remains, final settlement applies the vacancy reset. A failed landing invasion uses the final defender and level for toll. Remote invasions do not pay ordinary landing toll. Both Bones creatures contribute zero toll as permanent occupants. [Settlement](../rules.js) · [Toll calculation](../economy.js)
- Rakshasa and Tithe Pike choices resume at their ordered victory events with the confirmed defeated identity and affinity. Earlier payments, death records and effects stay committed. The obligation queue preserves frozen amounts while liquidation uses current values. Player and Rival share the resolver. Rival forecasts use isolated public states and account for the resulting occupant, returns and toll. Playback shows the recorded destruction, eligible effects and fresh replacement before settlement and manual Continue. [Session](../session.js) · [Rival evaluator](../rival-evaluator.js) · [Combat playback](../combat-view.js)

### C5 verification

#### Catalog, deterministic checks and production build

Catalog validation passed for all 487 master definitions, 367 indexed references, the four new printed definitions including Tithe prices, and the three supported named revival endpoints. Vite 7.3.8 built 193 modules. The full expansion suite passed **1,949 tests**, including all 1,880 carried tests and 69 additions. The additions comprise 47 combat lifecycle, eight Rival forecast, ten card-rule and four catalog acquisition tests. The focused fixtures cover both controllers, fresh identities, printed stats, continuing strikes, nested deaths, current-slot equipment conflicts and priority, status gates, permanent and temporary forms, forced returns, reserved territory, toll and forecasts. [Catalog validator](../scripts/validate-catalog.mjs) · [Replacement fixtures](../scripts/expansion-increment-11-c5-replacements.test.mjs) · [Card rule fixtures](../scripts/expansion-increment-11-c5-card-rules.test.mjs) · [Rival fixtures](../scripts/expansion-increment-11-c5-rival.test.mjs)

Initial runs exposed synthetic equipment without a nested instance, a stale card-creation call in False Summons, a missing test delimiter and a fixture that expected the original defender's separate strike to be skipped after reflection. The corrected rerun passed the full suite.

#### Production Chromium

Chromium 156.0.8078.79 ran the production build of exact merged C4 with zero page errors or timeouts. It passed 524 checks over all 32 regression suites, 23 layout checks, 68 inspection checks, four deployment checks and 80 layered combat checks. The carried smoke pages passed 136 historical scenario groups and 138 individual checks across 1280×720 and 393×852, including the ten C4 checks and both separate Sea Monk branches. [Regression runner](../verification.html) · [Layered checks](../layered-combat-view-checks.html) · [C4 smoke](../increment-11-c4-smoke.html)

The 18 baseline regression failures were `decks/6`, `summon/10`, `summon/11`, `summon/12`, `summon/14`, `commands/K`, `debt/I`, `battle-presentation/L`, `battle-presentation/N`, `battle-presentation/P`, `creature-assist/M`, `movement-status/O`, `token-movement/7`, `card-collection/5`, `card-collection/8`, `deck-select/8`, `audio/1` and `audio/20`. The three baseline layout failures were seventh-slot discard controls at 1280×720 and 1920×1080 and the long turn prompt at 1920×1080. [Layout checks](../layout-checks.html)

| Check | Merged C4 | C5 |
| --- | --- | --- |
| Regression across all 32 suites | 524 passes, 18 known failures | 524 passes, same 18 failures |
| Layout | 23 passes, three known failures | 23 passes, same three failures |
| Inspection | 68 passes | 68 passes |
| Deployment | Four passes | Four passes |
| Layered combat | 80 passes | All 80 carried passes |
| Carried targeted production smoke | 136 groups, 138 individual passes | 136 groups, 138 individual passes |
| New C5 targeted production smoke | — | 16 individual passes |

The eight new scenarios passed at 1280×720 and 393×852. They cover Ancient Bones and Rat Bones revival, Ashbird returns with room and at capacity, equipped revival overriding innate return, Rakshasa and Tithe Pike choices before equipped revival, Burst Balloon's nested deaths and two Rakshasa choices separated by revival and a later strike that destroys the fresh Rat. The fixtures also check the confirmed destruction frame before the revival frame, printed stats, final defender and toll, a fresh failed-invader return, the destruction cue and replay, and separate manual Continue. Launch, Pass spells, Roll, concession cancellation and confirmation, Rematch and byte-for-byte profile retention passed both builds at desktop, mobile portrait and mobile landscape. The separate manual Play checklists were outside the automated runs. [C5 smoke scenarios](../increment-11-c5-smoke.html) · [Production fixture](../production-smoke-fixture.js)

The first integrated C5 browser run exposed the same missing synthetic equipment instance in three defensive-ability assertions. Two smoke fixtures also expected incorrect owner wording and a Tithe Pike choice against a Neutral target. The corrected fixtures check the actual return destination and use a dual-affinity target with Bone Brooch for the sequential choices. The last scenario also required the shared fixture to forward its frame observer while waiting for the choices. The corrected production run restored the known failure set and passed all C5 smoke checks with zero page errors or fixture timeouts. Failure details matched after canonicalizing generated copy identifiers in `creature-assist/M` and `movement-status/O`. [Regression runner](../verification.html) · [C5 smoke fixture](../increment-11-c5-smoke.js)

#### Fixed-recipe and obligation replays

All 200 fixed-recipe matches and all 48 carried obligation and protection matches matched merged C4 in Node. The replay comparison covers normalized committed gameplay, winners, ending reasons, action metrics and terminal state. Normalization uses the existing generated identifier handling. All matches ended at Base with empty obligation queues. Production Chromium also matched the 200 rendered per-match rows and aggregate summaries, with zero page errors. [Replay comparison](../scripts/compare-increment-10-b4-replays.mjs) · [Obligation fixtures](../scripts/simulation-obligations.mjs) · [Browser simulation](../verification.html)

| Starting seed | Fixed matches | Fixed Player / Rival wins | Obligation matches | Obligation Player / Rival wins | Bank payments P / R | Guard cancellations P / R | Liquidations P / R | Bankruptcies P / R |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `20270701` | 100 | 2 / 98 | 24 | 0 / 24 | 36 / 82 | 18 / 0 | 127 / 31 | 14 / 0 |
| `4294967246` | 100 | 4 / 96 | 24 | 1 / 23 | 43 / 78 | 26 / 0 | 131 / 46 | 16 / 0 |

#### Seeded expansion verification

Two 240-match batches rotated nine directed pairings of three test-only 50-card recipes. Each used all four C5 cards plus transformation, status, defeat, share and equipment-conflict sources. The audit passed all 480 matches and 5,348 battles. Seed `20270701` audited 2,637 battles, with 8 Player and 232 Rival wins. Seed `4294967246` audited 2,711 battles, with 4 Player and 236 Rival wins. All matches ended at Base. Both participants used all four additions in both batches. These results measure interaction coverage. [Expansion runner and audit](../scripts/simulate-increment-11-c5.mjs)

The audit follows permanent destruction identities and sources, event-time replacement eligibility and priority, fresh statistics and IDs, exactly-once equipment disposition, side limits, hand capacity and automatic disposal, later destruction, owner and level, actual toll, Timed Bounty and obligation settlement. It also checks the public information boundary and distinguishes autonomous card usage from committed effects. [Expansion runner and audit](../scripts/simulate-increment-11-c5.mjs)

| Observed usage or committed effect | Seed `20270701` Player / Rival | Seed `4294967246` Player / Rival |
| --- | ---: | ---: |
| Autonomous Ancient Bones combat appearances | 59 / 48 | 30 / 52 |
| Autonomous Rat Bones combat appearances | 29 / 121 | 47 / 123 |
| Autonomous Ashbird combat appearances | 488 / 389 | 507 / 404 |
| Autonomous Bone Brooch commitments | 321 / 231 | 331 / 251 |
| Ancient Bones innate revivals | 7 / 15 | 2 / 13 |
| Rat Bones innate revivals | 10 / 71 | 22 / 74 |
| Ashbird returns to hand with room | 265 / 86 | 263 / 95 |
| Ashbird full-hand disposals | 30 / 27 | 36 / 26 |
| Off-turn fresh defeat returns | 177 / 95 | 181 / 95 |
| Bone Brooch revivals | 104 / 210 | 123 / 225 |
| Bone Brooch priority over Ancient Bones | 2 / 0 | 0 / 0 |
| Bone Brooch priority over Rat Bones | 2 / 3 | 3 / 3 |
| Bone Brooch priority over Ashbird | 34 / 62 | 40 / 65 |
| Bone Brooch destroyed in equipment conflict | 1 / 8 | 0 / 11 |
| Bone Brooch gifted in equipment conflict | 24 / 10 | 23 / 4 |
| Bone Brooch stolen in equipment conflict | 1 / 16 | 5 / 14 |
| Replacement used an acquired combat ability | 28 / 27 | 27 / 17 |
| Permanent transformation replaced a C5 definition | 40 / 52 | 39 / 66 |
| Replacement followed Burst Balloon destruction | 13 / 44 | 17 / 62 |
| Distinct destruction of a revived creature | 14 / 0 | 17 / 2 |
| Revived defender retained territory | 51 / 272 | 70 / 277 |
| Revived defender supplied the final landing toll | 39 / 202 | 49 / 212 |
| Revived invader returned as a fresh card | 60 / 2 | 71 / 3 |
| Revived invader captured territory | 7 / 22 | 5 / 32 |
| Bones prevented a failed-invasion toll | 46 / 53 | 31 / 43 |
| Bones revival restored a positive toll | 16 / 66 | 17 / 72 |
| Final vacancy after a replacement battle | 23 / 30 | 30 / 36 |
| Timed Bounty awarded for a confirmed death | 56 / 132 | 54 / 140 |
| Combat obligations in replacement battles | 1 / 0 | 1 / 6 |

Rival Bone Brooch priority over Ancient Bones, a Bone Brooch displacement outcome and mandatory victory choices before a replacement were absent from the seeded runs. Focused combat fixtures cover those paths and a Burst Balloon defeat cascade that destroys a replacement already in play. The browser also exercises Rakshasa and Tithe Pike choices before equipped revival and two victory choices separated by a first revival and the replacement's new destruction. The initial seed `20270922` audit exposed an innate Rat Bones effect incorrectly granted through Creature assist. The fix keeps creature and equipment ability sources distinct. The corrected seed and both complete batches passed. The final rerun added an event-time hand-capacity assertion and produced identical results. [Focused combat fixtures](../scripts/expansion-increment-11-c5-replacements.test.mjs) · [C5 browser smoke](../increment-11-c5-smoke.html)

### C5 remaining dependencies

| Stage | Remaining cards or mechanisms |
| --- | --- |
| C6 | Dragon Egg (`card_14`) needs the exact five-dragon evolution pool. Wall Shape (`card_475`) needs the exact affinity lookup and dual-affinity controller choice. |
| Source holds | Coal Golem (`card_70`), Pyre Hound (`card_83`), Solitude Stone (`card_38`) and Substitute (`card_438`) await their existing source decisions. |
| Increment 12 | Scatter Scroll displacement, private pile inspection, advanced cross-zone effects and spell-driven combat. |
| Increment 13 | Advanced global effects, including Hush Stone. |
| Increment 14 | The complete 244-creature general random pool and its dependent cards. |

C5 closes all 59 original Increment 10 candidates. Gravestone remains the separate early Increment 12 activation. [Final Increment 10 reconciliation](INCREMENT_10_COMPLETION.md#final-increment-10-reconciliation-after-c5)

For C6, verify the five supported Dragon Egg endpoints and implement the uniform selection through the existing permanent evolution action. Then verify the five Wall Shape endpoints and use the target's actual affinity or the caster's mandatory selection for dual affinity. Both paths can use the existing permanent transformation operation with the documented status clear, printed-stat reset and retained match instance, controller and land. [GDD finite lookups](Power_Crystals_GDD_v1_2.md#b3-transformations-copies-and-generated-cards) · [Increment 11 plan](CARD_EXPANSION_PLAN.md#11-implement-typed-forms-and-replacement)

## Fifth review — C6 exact dragon evolution and Wall Shape

C6 starts from the completed merge of PR #19 on `main` at `455463c69c7e7b830f0fdd62df25d7b196392463`. GitHub records `b22365e7d66b7d37df51e5b0de111ddb074c3c8f` as the PR head. [Merged PR #19](https://github.com/Ozwaldo4581/PowerCrystals/pull/19)

### C6 ordinary activation

| ID | Card | Printed rules |
| --- | --- | --- |
| `card_14` | Dragon Egg | Rare Neutral creature, 0 Attack, 30 Health and Max Health, 50 C deployment, 100 C Tithe reference. No additional deployment requirement. Weapon and Scroll prohibited. The 100 C activation evolves into a dragon. |
| `card_475` | Wall Shape | Uncommon single-target instant, 80 C, 120 C Tithe reference. Permanently transforms a creature into the Defensive creature for its affinity. |

| Dragon Egg result | Affinity | Attack / Health | Acquired abilities | Probability |
| --- | --- | ---: | --- | ---: |
| Iron Dragon (`card_2`) | Neutral | 60 / 60 | First strike, Neutral physical immunity, 70 C to deal 30 damage to a Neutral creature | 20% |
| Magma Dragon (`card_103`) | Fire | 60 / 50 | First strike, Fire physical immunity, intrinsic numerical scroll using base Attack with no item | 20% |
| Abyss Dragon (`card_117`) | Water | 50 / 60 | First strike, Water physical immunity, intrinsic numerical scroll using base Attack with no item | 20% |
| Stone Dragon (`card_163`) | Earth | 50 / 60 | First strike, Earth physical immunity, 80 C to deal 30 damage to a Fire or Air creature | 20% |
| Storm Dragon (`card_211`) | Air | 60 / 50 | First strike, Air physical immunity, 80 C to deal 30 damage to a Water or Earth creature | 20% |

| Actual target affinity | Wall Shape result | Attack / Health | Acquired abilities |
| --- | --- | ---: | --- |
| Neutral | Prism Wall (`card_57`) | 0 / 30 | Defensive and physical immunity against all four elemental affinities |
| Fire | Living Flame (`card_72`) | 30 / 50 | Defensive and 30 C activated movement to a legal neighboring land with its movement exception |
| Water | Ice Wall (`card_147`) | 0 / 40 | Defensive and +30 Health during combat |
| Earth | Stone Wall (`card_189`) | 0 / 60 | Defensive |
| Air | Whirlwind (`card_233`) | 20 / 50 | Defensive, First strike, +30 Attack and −10 Health during combat |

The master definitions and production registrations cover all ten endpoints, including their printed hand-use costs, prerequisites and equipment restrictions. Combat uses the existing typed physical immunity and intrinsic scroll rules. The C6 definitions and their Tithe references are validated against GDD v1.2. [Ordinary definitions](../assets/power-crystals-expansion-q.json) · [Catalog validator](../scripts/validate-catalog.mjs) · [GDD finite lookups](Power_Crystals_GDD_v1_2.md#b3-transformations-copies-and-generated-cards)

### C6 commitment and presentation

- Dragon Egg uses the occupied territory command and commits one 100 C payment and one RNG draw after legality and affordability checks. The five equal index ranges cover the authoritative RNG's unit interval. Bone Dragon, Dragonling, Flame Dragon, other creatures and Special entries are absent from the lookup. Collection ownership has no role in the outcome. Rival enumerates the same five public projections and weighs their expected board value, status removal, cost and abilities. The board and log display the one committed result. [Activation registration](../activated-abilities.js) · [Territory commands](../rules.js) · [Rival evaluator](../rival-evaluator.js)
- Wall Shape quotes legal friendly and opposing creatures using their permanent board definition. Terrain, Terrain Bond, Terrain Break and temporary combat forms leave that lookup alone. The spell dialog lists each legal constituent and resulting form for dual-affinity targets. Selecting one option precedes confirmation, and the commitment revalidates the spell, target instance, option and price. A successful cast spends one card and the committed crystals and follows the usual spell continuation. Rival uses the same choice and commitment with a stable table-order tie-break between equal affinity scores. [Direct board effects](../direct-board-effects.js) · [Spell dialog](../spell-view.js) · [Rival candidates](../rival-candidates.js)
- Titan Golem and Land Ward block creature selection. Sword Queen's damage immunity allows this transformation. Wall Shape's creature scope leaves player Spell Guard available for its next eligible player-targeted effect, which retains after-payment cancellation. Free Casting waives the spell crystal price and leaves the activation price intact. [Status protections](../status-protections.js) · [Pricing](../card-costs.js) · [GDD Spell Guard](Power_Crystals_GDD_v1_2.md#all-54-status-spell-entries)
- The permanent transformation replaces the definition on the existing match instance, keeps controller, territory, terrain and level, resets Attack, Health and Max Health to the printed result and clears the old territory status. Named results waive deployment price, terrain and ownership gates and summon-only discard requirements. The shared operation adds no ordinary entry, destruction, revival, Bounty or attack opportunity. It grants no persistent collection copy. Later legal actions use the resulting definition. [Permanent transformation](../creature-transformations.js) · [GDD transformation state and timing](Power_Crystals_GDD_v1_2.md#transformation-state-and-timing)

### C6 verification

#### Catalog, deterministic checks and production build

Catalog validation passed all 487 master definitions, 367 indexed references, both C6 registrations and Tithe references, the ten finite endpoints and both original 50-card recipes. Vite 7.3.8 built 195 modules. The full expansion suite passed **2,002 deterministic tests**, comprising the 1,949 carried cases, 30 Dragon Egg cases, 20 Wall Shape cases and three catalog and profile cases. [Catalog validator](../scripts/validate-catalog.mjs) · [Dragon Egg tests](../scripts/expansion-increment-11-c6-dragon-egg.test.mjs) · [Wall Shape tests](../scripts/expansion-increment-11-c6-wall-shape.test.mjs) · [Catalog and profile tests](../scripts/expansion-catalog.test.mjs)

The paired fixtures cover every printed endpoint, Dragon Egg's equal index boundaries and commit-only RNG, Wall Shape's exact options and cast lifecycle, acquired abilities in subsequent play, and public Rival forecasts. Later combat exercises Copycat's updated entering definition, temporary reversion, separate supporting equipment and exactly-once permanent Health settlement. The final review found that Snare expiry fields could be serialized in different order in live and public Dragon Egg quotes. Both now use the same ordered status fields, and the regression verifies a stale status change still rejects before payment or RNG. [Dragon Egg tests](../scripts/expansion-increment-11-c6-dragon-egg.test.mjs) · [Wall Shape tests](../scripts/expansion-increment-11-c6-wall-shape.test.mjs)

#### Production Chromium

| Check | Exact merged C5 | C6 |
| --- | ---: | ---: |
| Regression across all 32 suites | 524 passes, 18 known failures | 524 passes, same 18 failures |
| Layout | 23 passes, three known failures | 23 passes, same three failures |
| Inspection | 68 passes | 68 passes |
| Deployment | Four passes | Four passes |
| Layered combat | 80 passes | 80 passes |
| Carried targeted production smoke | 152 groups, 154 individual passes | 152 groups, 154 individual passes |
| New C6 targeted production smoke | — | Five scenarios, ten individual passes |

Chromium 156.0.8078.79 ran the matrix with zero page errors or fixture timeouts. All five C6 scenarios passed at 1280×720 and 393×852. They cover a canceled preview and single 100 C Magma Dragon commitment with stable result and printed statistics after repaint, an Earth creature on Air terrain with Terrain Bond and normal roll and turn continuation, choosing Fire on an opposing dual-affinity Blood Vine after canceling an Earth preview, Titan Golem and Land Ward selection protection with Sword Queen remaining eligible, and rejecting a stale choice after Land Ward appears before passing to movement. The carried checks retain both Sea Monk branches and the eligible player-targeted Spell Guard cancellation. C6 brings the future carried total to 162 groups and 164 individual checks. [C6 production smoke](../increment-11-c6-smoke.html) · [Shared smoke fixture](../production-smoke-fixture.js) · [Increment 9 protection smoke](../increment-9-smoke.html)

The initial C6 smoke fixture gave an Earth expectation to Neutral Earth Golem. The passing fixture uses Earth Bone Guardian. A visibility check also verified the fix for the hidden Affinity control on single-affinity casts. Both production builds passed fresh Play, pass, roll, concession cancellation and confirmation, Rematch and byte-for-byte version 1 profile retention at 1280×720, 393×852 and 852×393. The separate manual Play checklists were outside the automated runs.

The 18 known regression failures are `decks/6`, `summon/10`, `summon/11`, `summon/12`, `summon/14`, `commands/K`, `debt/I`, `battle-presentation/L`, `battle-presentation/N`, `battle-presentation/P`, `creature-assist/M`, `movement-status/O`, `token-movement/7`, `card-collection/5`, `card-collection/8`, `deck-select/8`, `audio/1` and `audio/20`. The three known layout failures are seventh-slot discard controls at 1280×720 and 1920×1080 and the long turn prompt at 1920×1080. Failure diagnostics match after normalizing generated copy namespaces in `creature-assist/M` and `movement-status/O`. [Regression runner](../verification.html) · [Layout checks](../layout-checks.html)

#### Fixed-recipe and obligation replays

All 200 fixed-recipe and 48 obligation and protection replays matched exact merged C5 in Node. The comparator checks committed gameplay, winners, ending reasons, action metrics and terminal state with the existing generated-identifier normalization. All 248 matches ended at Base and the obligation queues were empty at settlement. Production Chromium also matched all 200 rendered fixed-recipe rows and both aggregate reports, with zero page errors. Bank payment figures identify the debtor and Spell Guard figures identify the canceled caster. [Replay comparator](../scripts/compare-increment-10-b4-replays.mjs) · [Obligation fixtures](../scripts/simulation-obligations.mjs) · [Browser simulation](../verification.html)

| Starting seed | Fixed matches | Fixed Player / Rival wins | Obligation matches | Obligation Player / Rival wins | Bank payments P / R | Guard cancellations P / R | Liquidations P / R | Bankruptcies P / R |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `20270701` | 100 | 2 / 98 | 24 | 0 / 24 | 36 / 82 | 18 / 0 | 127 / 31 | 14 / 0 |
| `4294967246` | 100 | 4 / 96 | 24 | 1 / 23 | 43 / 78 | 26 / 0 | 131 / 46 | 16 / 0 |

#### Seeded expansion verification

The two 240-match batches rotated nine directed pairings of three ordinary-only, 50-card test recipes. The recipes deliberately include both C6 cards, dual affinities, targeting protections, status sources and earlier transformation and replacement sources. The production Rival evaluator and exploratory Player policy used their own decision paths. The audit passed **480 matches and 3,488 battles**. All matches ended at Base. The seed `20270701` batch audited 1,699 battles with 1 Player and 239 Rival wins. The seed `4294967246` batch audited 1,789 battles with 3 Player and 237 Rival wins. These runs measure interaction coverage. [Expansion recipes and audit](../scripts/simulate-increment-11-c6.mjs)

| Autonomous use or committed effect | `20270701` Player / Rival | `4294967246` Player / Rival |
| --- | ---: | ---: |
| Distinct Dragon Egg instances observed occupying land | 392 / 323 | 391 / 338 |
| Dragon Egg evolutions at 100 C | 52 / 19 | 56 / 26 |
| Iron Dragon outcomes | 9 / 8 | 13 / 3 |
| Magma Dragon outcomes | 12 / 5 | 10 / 4 |
| Abyss Dragon outcomes | 10 / 1 | 14 / 6 |
| Stone Dragon outcomes | 11 / 2 | 14 / 8 |
| Storm Dragon outcomes | 10 / 3 | 5 / 5 |
| Wall Shape casts | 550 / 13 | 565 / 12 |
| Wall Shape casts at 80 C | 413 / 11 | 438 / 12 |
| Wall Shape casts at 120 C | 137 / 2 | 127 / 0 |
| Wall Shape friendly targets | 200 / 13 | 208 / 12 |
| Wall Shape opposing targets | 350 / 0 | 357 / 0 |
| Dual choice of Fire | 38 / 1 | 37 / 1 |
| Dual choice of Water | 32 / 0 | 40 / 0 |
| Dual choice of Earth | 40 / 0 | 47 / 0 |
| Dual choice of Air | 37 / 4 | 48 / 6 |
| Wall Shape differs from occupied terrain | 422 / 6 | 409 / 6 |
| Either effect retains upgraded land | 144 / 32 | 149 / 38 |
| Either effect resets trained permanent stats | 68 / 5 | 70 / 5 |
| Either effect waives forbidden deployment terrain | 69 / 5 | 73 / 5 |

Both participants used both cards and chose dual-affinity outcomes in each batch. Both produced all five dragons in each batch. Uniform selection follows from the exact index algorithm and deterministic boundary cases. The audit also checks one committed payment and RNG draw for Dragon Egg, one card and payment with zero RNG draws for Wall Shape, exact IDs, legal options, printed-stat reset, retained permanent instances and controllers, status and land retention rules, deployment waivers, absent death and entry effects, and later combat settlement. Public forecast checks passed for both cards, with concealed equipment, pile order and future randomness outside the evaluator's data. [Expansion audit](../scripts/simulate-increment-11-c6.mjs) · [Public Rival state](../rival-public.js)

Rival's opposing Wall Shape casts and dual Fire, Water, Earth and Air eligibility are verified in focused fixtures. The autonomous runs observed Rival selecting Fire and Air. Focused fixtures also cover Titan Golem, Sword Queen, legal Special targets, Free Casting and exact behavior for every acquired form. [Wall Shape tests](../scripts/expansion-increment-11-c6-wall-shape.test.mjs) · [Dragon Egg tests](../scripts/expansion-increment-11-c6-dragon-egg.test.mjs)

### Final Increment 11 reconciliation

| Release | Ordinary additions | Named generated forms |
| --- | ---: | --- |
| C1–C2 | 4 | Reed Stalker (`card_293_1`) |
| C3 | 13 | Twin Golem (`card_23_1`), Titan Golem (`card_6_1`), Flame Dragon (`card_76_1`), Sword Queen (`card_229_1`) |
| C4 | 6 | 0 |
| C5 | 4 | 0 |
| C6 | 2 | 0 |
| **Since merged B5** | **29** | **5** |

C5 includes Ancient Bones, Rat Bones and Ashbird, the three carried Increment 10 candidates. All 59 original Increment 10 candidates and all 26 original Increment 11 candidates are active. [Increment 10 reconciliation](INCREMENT_10_COMPLETION.md#final-increment-10-reconciliation-after-c5) · [Machine-readable coverage](catalog/implementation-coverage.json)

| Roster | Creatures | Items | Spells | Common | Uncommon | Rare | Ordinary total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Merged C5 | 231 | 75 | 142 | 165 | 148 | 135 | 448 |
| C6 | 232 | 75 | 143 | 165 | 149 | 136 | 450 |

The match catalog holds 456 registrations, including the five named match-only forms through their existing paths and Fire Lily (`card_240`) for explicit Rival recipes. Both original 50-card recipes remain in use. Victory rewards draw nine times uniformly with replacement from the 450 ordinary IDs. Version 1 collections, saved decks, audio settings and reward records use the existing profile format. [Playable catalog](../playable-catalog.js) · [Profile](../profile.js) · [Card status](CARD_IMPLEMENTATION_STATUS.md#coverage-totals)

| Availability | Remaining definitions |
| --- | --- |
| Ordinary, Increment 12 (11) | Listed below by dependency, including Substitute on source hold |
| Ordinary, Increment 13 (4) | Hush Stone (`card_5`), Sanctuary Stone (`card_21`), Solitude Stone (`card_38`), Renewal Stone (`card_43`) |
| Ordinary, Increment 14 (4) | Chaos Spawn (`card_3`), Skinwalker (`card_48`), Shifter Ring (`card_301`), Shapeshift (`card_425`) |
| Ordinary, earlier source holds (2) | Coal Golem (`card_70`), Pyre Hound (`card_83`) |
| Reserved Special (10) | War Lion (`card_29`), Doomsayer (`card_41`), Rain Nymph (`card_241`), Chaos Blade (`card_256`), Emberquake (`card_334`), Storm Insight (`card_396`), Half Ransom (`card_442`), Ember Treasury (`card_446`), Storm Ruin (`card_466`), Seven Wishes (`card_482`) |

### Increment 12 dependencies

| Order | Ordinary cards still pending | Dependency |
| ---: | --- | --- |
| 1 | Foretell (`card_374`), Fate Cut (`card_424`) | Private inspection of up to six authorized pile instances, stable selection and untouched order of the other cards. Keep the effect's private observation scoped to its caster. |
| 2 | Bone Mage (`card_172`), Void Horror (`card_186`), Seraph (`card_197`) | Reuse permanent destruction identities and ordered combat events for a new copy, an exact hand-and-pile removal, and a relocation return with the existing hand capacity and temporary-form cleanup. Chaos Blade (`card_256`) is a reserved Special with an atomic hand discard and six-draw sequence. |
| 3 | Pollen Swarm (`card_221`), Scatter Scroll (`card_257`), Cart Ride (`card_341`), Ambush (`card_402`), Nudge (`card_462`) | Preserve origin and permanent identity in structural movement, then add reserved-land displacement and a shared spell-phase combat continuation. Cart Ride needs draw-pile return, Ambush needs remote invasion with legal entry costs, and Nudge needs separate caster and moving-creature controllers. |
| Source hold | Substitute (`card_438`) | Resolve who selects the incoming creature and its crystal, ownership and discard requirements before implementing the occupied-land exchange. |

Seven Wishes (`card_482`) is a reserved Special whose seven-option menu depends on shared spell choice, cost, targeting and composed-effect rules. Cutthroat (`card_194`) and False Summons (`card_340`) shipped earlier, and Gravestone (`card_319`) shipped early in B1. All three are outside the eleven pending ordinary cards. [Increment 12 plan](CARD_EXPANSION_PLAN.md#12-extend-hand-deck-and-conditional-action-systems) · [Machine-readable coverage](catalog/implementation-coverage.json)

Coal Golem (`card_70`) still needs the Fire territory controller and destruction payout snapshot. Pyre Hound (`card_83`) still needs the physical versus numerical scroll halving ruling. Solitude Stone (`card_38`) still needs the non-summon placement and exchange ruling. These and Substitute remain source decisions. Advanced globals stay scheduled for Increment 13. Chaos Spawn, Skinwalker, Shifter Ring and Shapeshift stay pending for Increment 14's full 244-ordinary-creature readiness gate. Pack opening and persistent metagame economy remain deferred until Phase 34 is complete. [Source decisions](CARD_EXPANSION_PLAN.md#source-decisions-to-resolve-before-activation) · [General-pool gate](CARD_EXPANSION_PLAN.md#14-release-complete-general-creature-pools)
