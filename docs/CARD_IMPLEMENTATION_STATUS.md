# Card implementation status

This audit evaluates the full 487-card inventory against the shipped `foundation_v0_1` rules and the playable catalog through Prompt 33B. The repository establishes current behavior. GDD v1.2 supplies the expansion rules and specific rulings, including rules that govern combinations of cards. The tier measures the work needed before a card can be enabled. Availability separately determines how a supported card can enter play. [Design authority](../AGENTS.md#design-authority) · [GDD v1.2](Power_Crystals_GDD_v1_2.md) · [Rules overrides](RULES_OVERRIDES.md)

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
| Existing | 87 | 48 | 21 | 156 | 0 | 0 | 156 |
| Tier A | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Tier B | 0 | 0 | 2 | 0 | 2 | 0 | 2 |
| Tier C | 0 | 0 | 2 | 1 | 1 | 0 | 2 |
| Tier D | 89 | 5 | 110 | 197 | 4 | 3 | 204 |
| Tier E | 77 | 25 | 21 | 117 | 4 | 2 | 123 |
| **Total** | **253** | **78** | **156** | **471** | **11** | **5** | **487** |

**Prompt 33B enabled 70 ordinary cards**, bringing the live catalog to **156 cards**. It now contains 87 creatures, 48 items and 21 spells across 81 Common, 45 Uncommon and 30 Rare. The remaining initial increments and source holds account for 198 ordinary cards in the original forecast. [Machine-readable coverage](catalog/implementation-coverage.json) · [Expansion plan](CARD_EXPANSION_PLAN.md)

The five additional activations are Mender, Goblin Chief, Watch Stone, Grave Lily and Soul Eater. The first three use a deployed-source snapshot for stat or initiative grants. Grave Lily and Soul Eater read the existing destruction record during combat setup. Resetting the record and triggering new effects on destruction remain later work.

Pyre Hound and Coal Golem remain on source hold. Roll 0 still needs its later arrival and forecast work, and Deck Renewal needs the draw-pile path. Reserved Special cards require an explicit Rival recipe. Generated cards require their named creation paths. [Source decisions](CARD_EXPANSION_PLAN.md#source-decisions-to-resolve-before-activation) · [GDD availability](Power_Crystals_GDD_v1_2.md#b1-special-cards)

## Newly enabled cards

| ID | Card | Kind | Rarity | Route |
| --- | --- | --- | --- | --- |
| `card_24` | Chameleon | Creature | Common | Planned |
| `card_33` | Dancing Blade | Creature | Uncommon | Planned |
| `card_34` | Flying Scroll | Creature | Rare | Planned |
| `card_35` | Floating Shield | Creature | Common | Planned |
| `card_36` | Dancing Spear | Creature | Common | Planned |
| `card_39` | Iron Golem | Creature | Uncommon | Planned |
| `card_42` | Ogre Chief | Creature | Rare | Planned |
| `card_55` | Siege Horse | Creature | Uncommon | Planned |
| `card_59` | Warlord | Creature | Rare | Planned |
| `card_60` | Underdog | Creature | Uncommon | Planned |
| `card_64` | Berserker | Creature | Common | Planned |
| `card_67` | Cinder Titan | Creature | Uncommon | Planned |
| `card_87` | Killer Bee | Creature | Common | Planned |
| `card_89` | Magma Worm | Creature | Uncommon | Planned |
| `card_90` | Spell Lion | Creature | Uncommon | Planned |
| `card_97` | Flame Newt | Creature | Common | Planned |
| `card_99` | Fire Mage | Creature | Common | Planned |
| `card_102` | Coal Imp | Creature | Uncommon | Planned |
| `card_103` | Magma Dragon | Creature | Rare | Planned |
| `card_109` | Island Turtle | Creature | Uncommon | Planned |
| `card_114` | Bog Beast | Creature | Uncommon | Planned |
| `card_117` | Abyss Dragon | Creature | Rare | Planned |
| `card_118` | River Ooze | Creature | Uncommon | Planned |
| `card_128` | Huntress | Creature | Common | Planned |
| `card_131` | River Dragon | Creature | Rare | Planned |
| `card_135` | Tide King | Creature | Rare | Planned |
| `card_137` | Leviathan | Creature | Rare | Planned |
| `card_141` | Veteran Knight | Creature | Uncommon | Planned |
| `card_144` | Shell Drake | Creature | Common | Planned |
| `card_146` | Naiad | Creature | Common | Planned |
| `card_147` | Ice Wall | Creature | Common | Planned |
| `card_153` | Moss Giant | Creature | Rare | Planned |
| `card_154` | Gate Hound | Creature | Uncommon | Planned |
| `card_159` | Stone Sentinel | Creature | Uncommon | Planned |
| `card_170` | Mud Golem | Creature | Uncommon | Planned |
| `card_174` | Scaleback | Creature | Common | Planned |
| `card_185` | Burrow Worm | Creature | Uncommon | Planned |
| `card_191` | Tiger Shifter | Creature | Uncommon | Planned |
| `card_203` | Thunderbird | Creature | Rare | Planned |
| `card_214` | Moth Fiend | Creature | Common | Planned |
| `card_216` | Night Reaver | Creature | Rare | Planned |
| `card_217` | Hellsteed | Creature | Uncommon | Planned |
| `card_225` | Shade | Creature | Common | Planned |
| `card_232` | Twinblade Guard | Creature | Rare | Planned |
| `card_233` | Whirlwind | Creature | Common | Planned |
| `card_245` | Lava Spirit | Creature | Rare | Planned |
| `card_246` | Storm Spirit | Creature | Rare | Planned |
| `card_247` | Bronze Flock | Creature | Uncommon | Planned |
| `card_250` | Steam Ring | Item | Uncommon | Planned |
| `card_252` | Vital Blade | Item | Uncommon | Planned |
| `card_255` | Dust Ring | Item | Uncommon | Planned |
| `card_269` | Heavy Plate | Item | Rare | Planned |
| `card_275` | Guard Anklet | Item | Uncommon | Planned |
| `card_276` | Might Bracer | Item | Rare | Planned |
| `card_278` | Mist Potion | Item | Common | Planned |
| `card_290` | Lava Armor | Item | Rare | Planned |
| `card_296` | Grey Cloak | Item | Common | Planned |
| `card_298` | Stone Charm | Item | Common | Planned |
| `card_300` | Prism Staff | Item | Common | Planned |
| `card_305` | Dark Armor | Item | Uncommon | Planned |
| `card_309` | Smoke Lantern | Item | Common | Planned |
| `card_311` | Shade Robe | Item | Common | Planned |
| `card_313` | Squall Armor | Item | Rare | Planned |
| `card_314` | Rage Sword | Item | Rare | Planned |
| `card_320` | Twin Batons | Item | Rare | Planned |
| `card_7` | Mender | Creature | Uncommon | Additional |
| `card_45` | Goblin Chief | Creature | Uncommon | Additional |
| `card_49` | Watch Stone | Creature | Uncommon | Additional |
| `card_106` | Grave Lily | Creature | Uncommon | Additional |
| `card_224` | Soul Eater | Creature | Rare | Additional |

[Increment 1 and 2 activation list](CARD_EXPANSION_PLAN.md#complete-tier-ad-list)

## Engine audit

| Area | Implemented support | Changes needed for wider coverage |
| --- | --- | --- |
| Definition and loading | The validated fixed source supplies 32 definitions and two 50-card recipes. Two verified runtime assets add 124 ordinary definitions. The playable registry supplies the merged match, deck and reward data. | Validate an explicit master-to-runtime projection, including affinity sets, typed costs, restrictions, and any required handler registrations. Keep Addendum C text as presentation, with stable IDs joining to executable bindings. [Fixed source](../fixed-decks.js) · [Playable registry](../playable-catalog.js) |
| Deployment and invasion | Summon, landing invasion and hand exchange share crystal, owned-terrain, destination and chosen-discard validation. Landing invasion separately checks Defensive. Movement invasion and Creature assist use their own existing permissions. | Later card cost modifiers and deployment waivers can reuse the shared quote and commit paths. Keep movement and assist costs distinct from hand deployment. [Pay and deploy](../rules.js) · [Rival candidates](../rival-candidates.js) |
| Combat preparation | Preparation applies layered stat assignments and bonuses to permanent values. Snapshots cover setup counts, equipment commitments, reserved terrain and deployed auras. Reusable predicates distinguish exact sets, any affinity, role and permanent stats. | Later status, equipment conflict and transformation work must preserve the recorded entry terrain and documented preparation order. [Combat](../combat.js) |
| Health pools | Combat distinguishes exposed base Health B, suppressed S, temporary T and terrain L. Persistent survivors retain B+S up to permanent Max Health. Physical attacks normally consume L, T then B. Numerical scrolls and terrain bypass skip L. | Later permanent Health changes and temporary forms must preserve the same pool accounting and written cleanup order. [Combat](../combat.js) · [GDD Health rules](Power_Crystals_GDD_v1_2.md#health-during-combat-and-afterward) |
| Initiative and strikes | First, ordinary and Last strike determine opportunity order. Equipment can override innate rank and Watch Stone can grant the final defending rank. Ties favor the invader. Attacks twice allows two independently resolved strikes in one opportunity. | Later Hit, status and defeat effects must resolve at their documented checkpoints before granting another strike. [Combat](../combat.js) |
| Damage and responses | Physical critical and immunity can use configured affinity or permanent Attack/Max Health thresholds. Equipment and creatures share one critical multiplier and one applicable damage response. Numeric scroll attacks and scroll critical use their own path. Free typed immunity, terrain bypass and Flame Newt absorption share the per-strike resolver. | Later responses add reflection, paid immunity and terminal packets. Preserve the order and provenance of the established damage types. [Combat](../combat.js) · [GDD defensive responses](Power_Crystals_GDD_v1_2.md#immunity-reflection-absorption-and-reduction) |
| Equipment and Creature assist | Equipment bonuses are registered by card ID. There is one concealed slot per combatant and a joint reveal/payment. Creature assist uses printed Attack and Max Health with base cost, ignoring summon requirements. Equipment creatures transfer only their authorized properties. | Equipment destruction, stealing, giving and absorption need the ordered original-source conflict phase. Preserve the frozen public hand and wallet and the concealed-choice boundary. [Equipment](../equipment.js) · [Reveal and commit](../rules.js) |
| Spells | Shared single-target spell descriptors cover direct damage, healing and destruction, hand destruction, crystal formulas and positive roll statuses. Extra cast is an explicit property. Dynamic quotes drive the commit, Rival scoring and card labels. | Register target scope, effect parameters, cost, extra discard and Extra cast as separate data. Build deterministic public quotes from shared targets and effects, then recompute legality at commit. Batch, sequential, private and random effects need their applicable choice and result paths. [Rules](../rules.js) · [Spell view](../spell-view.js) · [Card detail](../card-detail.js) |
| Movement | Sprint, Drag and Rolls 1, 2, 3, 5, 6 and 8 share a result-distribution table. Route traversal consumes a positive result and moves clockwise. Movement settlement has a partial zero-path case. Rival forecasting also calls positive-only `traverse`. | Complete Roll 0 as one current-space resolution, including checkpoint or Base logic and applicable ordinary landing. Handle the documented foundation Exchange access and retain pass-through behavior. Reverse direction, a direction choice, early forced stops and teleports require separate route/arrival planning. [Movement status](../movement-status.js) · [Route rules](../rules.js) · [Rival forecast](../rival-evaluator.js) |
| Territory commands and activations | The one board action supports inspection, preview and commitment for improvement, terrain change, exchange, adjacent movement and Living Flame's 30 C adjacent movement. Both UI and Rival enumerate those literal choices. | Register activated costs, targets and effects through the existing command window. Obtain options from the legal command quote. Reuse the board effect for straightforward damage, healing and owned-land mutations. Leave extra action grants, remote choices and complex transform/relocation sequencing to their documented dependencies. [Rules](../rules.js) · [Territory view](../territory-view.js) |
| Economy, lap and death accounting | Toll, share valuation, Exchange trades, qualified lap income and universal 20% lap healing are implemented. Share adjustments are a fixed zero constant. Death records currently come from spell damage and combat settlement. | Add named creature recovery exclusions and simple payout adjustments at the qualified event. Distinguish bank income, bounded theft and compulsory debt. Later death-driven cash/share effects need a common, ordered destruction record and the correct pre-death identity. [Economy](../economy.js) · [Shares](../shares.js) · [Rules](../rules.js) |
| Player, territory and area status | There is a player movement slot with round/phase or next-roll expiry. Territory state and rendering lack a full shared status system. | Generalize status labels, source identity and the narrow expiry modes needed by each increment. Add the occupied-territory slot, slot replacement and cleanup paths before persistent territory statuses. Expand to protection, until-Base, armed end effects and area locks with their required consumers and phase tests. [State](../state.js) · [Status clock](../movement-status.js) · [GDD Addendum B4](Power_Crystals_GDD_v1_2.md#b4-status-definitions-and-all-status-spells) |
| Global effects and transformations | Bounded deployed sources grant combat stats or rank from the setup snapshot. Current battle settlement uses two permanent creatures and their temporary combat adjustments. | Start narrow shared board-source checks and snapshot-only modifiers by explicit source. Add event-time global suppression and cost modifiers when their consumers exist. Give transformations explicit legal states and separate permanent/current forms before any generic pool, copy, generation or replacement path enters play. [Combat](../combat.js) · [GDD Addendum B3](Power_Crystals_GDD_v1_2.md#b3-transformations-copies-and-generated-cards) |
| Rival decisions | The Rival reads an explicit public projection and uses the same legal spell, movement, command and equipment checks. It scores a small fixed set of effects and combat flags. | Extend public projection only with public fields needed by each feature. Score new actions with shared quotes and outcome simulation. Evaluate small known random distributions independently of live RNG. Keep sealed commitments and hidden piles private, including when a spell authorizes a private choice. [Public projection](../rival-public.js) · [Rival evaluator](../rival-evaluator.js) |
| Collection, decks and rewards | The version 1 profile stores quantities and rewards by stable ID. Ordinary deck eligibility checks 50 owned copies and remaining availability. Nine uniform draws use the active ordinary IDs. | Register new ordinary IDs after full verification. Keep all 16 Special entries out of Player decks and rewards. Preserve stored progress and both original fixed recipes. The GDD's four-copy limit and 5/3/1 pack rule are separate reviewed changes. [Profile](../profile.js) · [Existing overrides](RULES_OVERRIDES.md) |
| Presentation, animation and replay | Current summon and spell presentation follows a validated commit plan. Combat records immutable setup, strike, regeneration, survival, settlement and toll frames. Status labels and modifiers contain foundation-specific text. | Render the same parameters and resolved events that the rules used. Show chosen discards, affinity sets, actual temporary pools, and precise timing. Preserve normal, fast Rival, reduced-motion and replay paths. Replaying a fight must leave state, RNG and stored rewards alone. [Summon view](../summon-view.js) · [Combat view](../combat-view.js) · [Board UI](../ui.js) |
