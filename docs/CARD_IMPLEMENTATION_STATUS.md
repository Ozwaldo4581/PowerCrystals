# Card implementation status

This audit evaluates the full 487-card inventory against the shipped `foundation_v0_1` rules and the playable catalog through Prompt 33A. The repository establishes current behavior. GDD v1.2 supplies the expansion rules and specific rulings, including rules that govern combinations of cards. The tier measures the work needed before a card can be enabled. Availability separately determines how a supported card can enter play. [Design authority](../AGENTS.md#design-authority) · [GDD v1.2](Power_Crystals_GDD_v1_2.md) · [Rules overrides](RULES_OVERRIDES.md)

| Tier | Release criterion |
| --- | --- |
| Existing | Present in the enabled runtime catalog. |
| A | Integrate the definition and register it with an existing handler. Calculations and legal decisions stay the same. |
| B | Reuse an implemented mechanic with a new predicate or parameter. The resolution stage and action shape already exist. |
| C | Complete documented play prerequisites or their previews and commitments. A card can also need Tier B work. |
| D | Extend an established pipeline at a bounded set of points, such as ranked initiative, temporary Health, routed zero rolls or an existing command with a new target. Include every lower-tier dependency. |
| E | Introduce substantial new rules, event ordering, choices or dependencies. Record reusable pieces already supported by the foundation or the first wave. |

Simple numerical effects with explicit new timing are classified by that timing. For example, temporary Health adds use the combat preparation pipeline. A Health change that follows a successful hit, affects death eligibility and may alter ownership needs the later combat event pipeline. Similar-looking text is insufficient to qualify when a specific ruling adds a dependency.

## Coverage totals

| Tier | Creatures | Items | Spells | Ordinary | Rival-only Special | Generated | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Existing | 34 | 31 | 21 | 86 | 0 | 0 | 86 |
| Tier A | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Tier B | 0 | 0 | 2 | 0 | 2 | 0 | 2 |
| Tier C | 0 | 0 | 2 | 1 | 1 | 0 | 2 |
| Tier D | 142 | 22 | 110 | 267 | 4 | 3 | 274 |
| Tier E | 77 | 25 | 21 | 117 | 4 | 2 | 123 |
| **Total** | **253** | **78** | **156** | **471** | **11** | **5** | **487** |

**Prompt 33A enabled 54 ordinary cards**, for **86 playable cards** total. The live catalog has 34 creatures, 31 items and 21 spells, with 60 Common, 17 Uncommon and 9 Rare. The remaining initial increments project 268 more ordinary additions, putting the full estimate at 354, or 352 while the two initial source questions remain open. [Machine-readable coverage](catalog/implementation-coverage.json) · [Expansion plan](CARD_EXPANSION_PLAN.md)

The expansion passed 151 deterministic checks. Production browser checks added eight passes and reproduced the known regression and layout failures. Both sets of 200 seeded matches completed, with fixed-recipe results matching the earlier baseline. [Recorded verification](../PROJECT_NOTES.md#prompt-33a--playable-catalog-increments-1-and-2)

Seven Rival-only Special cards and three generated forms are still classified within the initial technical tiers. Each reserved card needs an explicit Rival recipe, and each generated card needs its named creation path. Special and generated entries sit outside the ordinary forecast. [GDD availability](Power_Crystals_GDD_v1_2.md#b1-special-cards)

All 54 projected ordinary cards are enabled. Re-evaluation found zero additional ordinary IDs whose complete behavior fit these two increments. Roll 0 remains scheduled for increment 6 because it requires current-space movement, normalized Rival forecasts and zero-roll presentation. Deck Renewal needs the later draw and deck effect path. Coal Golem and Pyre Hound remain on their existing source holds. [Scope and source decisions](CARD_EXPANSION_PLAN.md#source-decisions-to-resolve-before-activation)

## Newly enabled cards

| Increment | ID | Card | Kind | Rarity |
| ---: | --- | --- | --- | --- |
| 1 | `card_129` | Lizard Guard | Creature | Common |
| 1 | `card_156` | Bone Dragon | Creature | Common |
| 1 | `card_205` | Griffin | Creature | Common |
| 1 | `card_206` | Cliff Harpy | Creature | Common |
| 1 | `card_254` | War Axe | Item | Common |
| 1 | `card_260` | Trebuchet | Item | Uncommon |
| 1 | `card_262` | Greatsword | Item | Rare |
| 1 | `card_266` | Arbalest | Item | Uncommon |
| 1 | `card_271` | Swift Rapier | Item | Common |
| 1 | `card_277` | Frost Scroll | Item | Common |
| 1 | `card_280` | Spear | Item | Common |
| 1 | `card_287` | War Bow | Item | Common |
| 1 | `card_294` | Flail | Item | Common |
| 1 | `card_297` | Sunfire Scroll | Item | Rare |
| 1 | `card_299` | Plate Armor | Item | Rare |
| 1 | `card_304` | Scale Coat | Item | Common |
| 1 | `card_322` | Forked Spear | Item | Rare |
| 2 | `card_40` | Templar | Creature | Rare |
| 2 | `card_56` | Thunder Lizard | Creature | Common |
| 2 | `card_57` | Prism Wall | Creature | Rare |
| 2 | `card_78` | Flame Giant | Creature | Common |
| 2 | `card_80` | Duelist | Creature | Rare |
| 2 | `card_122` | Quicksand Slime | Creature | Common |
| 2 | `card_123` | Marsh Troll | Creature | Uncommon |
| 2 | `card_125` | Marsh Hydra | Creature | Uncommon |
| 2 | `card_142` | Tide Giant | Creature | Common |
| 2 | `card_190` | Boarfolk | Creature | Common |
| 2 | `card_208` | Giant Hunter | Creature | Common |
| 2 | `card_219` | Holy Knight | Creature | Rare |
| 2 | `card_259` | Dueling Shield | Item | Common |
| 2 | `card_272` | Stone Shield | Item | Uncommon |
| 2 | `card_273` | Flame Shield | Item | Uncommon |
| 2 | `card_284` | Giant Shield | Item | Common |
| 2 | `card_291` | Lava Shield | Item | Uncommon |
| 2 | `card_292` | Lava Hammer | Item | Common |
| 2 | `card_315` | Squall Shield | Item | Uncommon |
| 2 | `card_316` | Squall Spear | Item | Common |
| 2 | `card_321` | Heavy Shield | Item | Common |
| 2 | `card_324` | Giant Slayer | Item | Rare |
| 2 | `card_325` | Tide Shield | Item | Uncommon |
| 2 | `card_326` | Gale Shield | Item | Uncommon |
| 2 | `card_333` | Null Ray | Spell | Uncommon |
| 2 | `card_356` | Crystal Drain | Spell | Uncommon |
| 2 | `card_359` | Mirror Wealth | Spell | Uncommon |
| 2 | `card_366` | Land Bounty | Spell | Common |
| 2 | `card_372` | Roll 5 | Spell | Common |
| 2 | `card_378` | Ice Shard | Spell | Uncommon |
| 2 | `card_381` | Share Bounty | Spell | Common |
| 2 | `card_390` | Roll 2 | Spell | Common |
| 2 | `card_391` | Roll 3 | Spell | Common |
| 2 | `card_393` | Roll 8 | Spell | Uncommon |
| 2 | `card_404` | Land Levy | Spell | Uncommon |
| 2 | `card_474` | Scald | Spell | Uncommon |
| 2 | `card_481` | Spark | Spell | Common |

## Engine audit

| Area | Implemented support | Changes needed for wider coverage |
| --- | --- | --- |
| Definition and loading | The validated fixed source supplies 32 definitions and two 50-card recipes. A separate verified runtime asset adds 54 ordinary definitions. The playable registry supplies the merged match, deck and reward data. | Validate an explicit master-to-runtime projection, including affinity sets, typed costs, restrictions, and any required handler registrations. Keep Addendum C text as presentation, with stable IDs joining to executable bindings. [Fixed source](../fixed-decks.js) · [Playable registry](../playable-catalog.js) |
| Deployment and invasion | Summon, landing invasion and hand exchange share crystal, owned-terrain, destination and chosen-discard validation. Landing invasion separately checks Defensive. Movement invasion and Creature assist use their own existing permissions. | Later card cost modifiers and deployment waivers can reuse the shared quote and commit paths. Keep movement and assist costs distinct from hand deployment. [Pay and deploy](../rules.js) · [Rival candidates](../rival-candidates.js) |
| Combat preparation | The pure preparation path combines current stats, configured invasion bonuses, equipment, adjacency and a single-element defender terrain buffer. Reusable combat predicates test role, permanent stats and affinity. | Register role, affinity and stat predicates with explicit params and stable timing. Compute count-based stat additions or assignments from the appropriate setup snapshot. Preserve the point at which terrain qualification is recorded. [Combat](../combat.js) |
| Health pools | Combat tracks exposed persistent Health B, temporary Health T and terrain Health L. Physical damage normally consumes L, T, B, while scrolls skip L. Surviving cleanup writes back base Health. | Add the suppressed base pool S when negative or assigned combat Health is supported. Apply `B=min(C,H)`, `S=max(0,C−H)`, `T=max(0,H−C)` and positive B+T entry liveness. Persist `min(permanent Max Health,B+S)` for survivors. Keep temporary bonuses, suppression and terrain distinct in both previews and recorded results. [Combat](../combat.js) · [GDD Health rules](Power_Crystals_GDD_v1_2.md#health-during-combat-and-afterward) |
| Initiative and strikes | First strike is effectively a boolean. Invader wins equal initiative. The two fighters each get one ordinary strike if both are alive. | Use the −1/0/+1 ranks and documented intrinsic, status, equipment and deployed-source precedence. For a two-strike opportunity, process each strike before the next and stop unavailable attackers and targets. Keep timing for later Hit effects compatible with this loop. [Combat](../combat.js) |
| Damage and responses | Physical critical and immunity can use configured affinity or permanent Attack/Max Health thresholds. Equipment and creatures share one critical multiplier and one applicable damage response. Numeric scroll attacks and scroll critical use their own path. | Lift direction, kind, affinity, threshold and amount into reusable predicates. Apply distinct outgoing multipliers at the documented phase, round once, and carry damage type and bypass reason in the result. Later phases need prioritized immunity, reflection, absorption and debt, with terminal packets and per-hit accounting. [Combat](../combat.js) · [GDD defensive responses](Power_Crystals_GDD_v1_2.md#immunity-reflection-absorption-and-reduction) |
| Equipment and Creature assist | Equipment bonuses are registered by card ID. There is one concealed slot per combatant and a joint reveal/payment. Creature assist uses printed Attack and Max Health with base cost, ignoring summon requirements. | Reuse simple numerical and scroll parameters. Equipment creatures need explicit transferable effects and slot eligibility. Equipment destruction, stealing, giving and absorption need the ordered original-source conflict phase. Preserve the frozen public hand and wallet and the concealed-choice boundary. [Equipment](../equipment.js) · [Reveal and commit](../rules.js) |
| Spells | Shared single-target spell descriptors cover direct damage, healing and destruction, hand destruction, crystal formulas and positive roll statuses. Extra cast is an explicit property. Dynamic quotes drive the commit, Rival scoring and card labels. | Register target scope, effect parameters, cost, extra discard and Extra cast as separate data. Build deterministic public quotes from shared targets and effects, then recompute legality at commit. Batch, sequential, private and random effects need their applicable choice and result paths. [Rules](../rules.js) · [Spell view](../spell-view.js) · [Card detail](../card-detail.js) |
| Movement | Sprint, Drag and Rolls 1, 2, 3, 5, 6 and 8 share a result-distribution table. Route traversal consumes a positive result and moves clockwise. Movement settlement has a partial zero-path case. Rival forecasting also calls positive-only `traverse`. | Complete Roll 0 as one current-space resolution, including checkpoint or Base logic and applicable ordinary landing. Handle the documented foundation Exchange access and retain pass-through behavior. Reverse direction, a direction choice, early forced stops and teleports require separate route/arrival planning. [Movement status](../movement-status.js) · [Route rules](../rules.js) · [Rival forecast](../rival-evaluator.js) |
| Territory commands and activations | The one board action supports inspection, preview and commitment for improvement, terrain change, exchange, adjacent movement and Living Flame's 30 C adjacent movement. Both UI and Rival enumerate those literal choices. | Register activated costs, targets and effects through the existing command window. Obtain options from the legal command quote. Reuse the board effect for straightforward damage, healing and owned-land mutations. Leave extra action grants, remote choices and complex transform/relocation sequencing to their documented dependencies. [Rules](../rules.js) · [Territory view](../territory-view.js) |
| Economy, lap and death accounting | Toll, share valuation, Exchange trades, qualified lap income and universal 20% lap healing are implemented. Share adjustments are a fixed zero constant. Death records currently come from spell damage and combat settlement. | Add named creature recovery exclusions and simple payout adjustments at the qualified event. Distinguish bank income, bounded theft and compulsory debt. Later death-driven cash/share effects need a common, ordered destruction record and the correct pre-death identity. [Economy](../economy.js) · [Shares](../shares.js) · [Rules](../rules.js) |
| Player, territory and area status | There is a player movement slot with round/phase or next-roll expiry. Territory state and rendering lack a full shared status system. | Generalize status labels, source identity and the narrow expiry modes needed by each increment. Add the occupied-territory slot, slot replacement and cleanup paths before persistent territory statuses. Expand to protection, until-Base, armed end effects and area locks with their required consumers and phase tests. [State](../state.js) · [Status clock](../movement-status.js) · [GDD Addendum B4](Power_Crystals_GDD_v1_2.md#b4-status-definitions-and-all-status-spells) |
| Global effects and transformations | No active global auras or generated forms. Current battle settlement prepares final ownership from two ordinary permanent creatures. | Start narrow shared board-source checks and snapshot-only modifiers by explicit source. Add event-time global suppression and cost modifiers when their consumers exist. Give transformations explicit legal states and separate permanent/current forms before any generic pool, copy, generation or replacement path enters play. [Combat](../combat.js) · [GDD Addendum B3](Power_Crystals_GDD_v1_2.md#b3-transformations-copies-and-generated-cards) |
| Rival decisions | The Rival reads an explicit public projection and uses the same legal spell, movement, command and equipment checks. It scores a small fixed set of effects and combat flags. | Extend public projection only with public fields needed by each feature. Score new actions with shared quotes and outcome simulation. Evaluate small known random distributions independently of live RNG. Keep sealed commitments and hidden piles private, including when a spell authorizes a private choice. [Public projection](../rival-public.js) · [Rival evaluator](../rival-evaluator.js) |
| Collection, decks and rewards | The version 1 profile stores quantities and rewards by stable ID. Ordinary deck eligibility checks 50 owned copies and remaining availability. Nine uniform draws use the active ordinary IDs. | Register new ordinary IDs after full verification. Keep all 16 Special entries out of Player decks and rewards. Preserve stored progress and both original fixed recipes. The GDD's four-copy limit and 5/3/1 pack rule are separate reviewed changes. [Profile](../profile.js) · [Existing overrides](RULES_OVERRIDES.md) |
| Presentation, animation and replay | Current summon and spell presentation follows a validated commit plan. Combat records immutable setup, strike, regeneration, survival, settlement and toll frames. Status labels and modifiers contain foundation-specific text. | Render the same parameters and resolved events that the rules used. Show chosen discards, affinity sets, actual temporary pools, and precise timing. Preserve normal, fast Rival, reduced-motion and replay paths. Replaying a fight must leave state, RNG and stored rewards alone. [Summon view](../summon-view.js) · [Combat view](../combat-view.js) · [Board UI](../ui.js) |
