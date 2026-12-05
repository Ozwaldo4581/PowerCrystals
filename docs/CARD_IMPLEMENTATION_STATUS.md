# Card implementation status

This audit evaluates the full 487-card inventory against the shipped `foundation_v0_1` rules and the playable catalog through Increment 12 D3. The repository establishes current behavior. GDD v1.2 supplies the expansion rules and specific rulings, including rules that govern combinations of cards. The tier measures the work needed before a card can be enabled. Availability determines how a supported card can enter play. [Design authority](../AGENTS.md#design-authority) · [GDD v1.2](Power_Crystals_GDD_v1_2.md) · [Rules overrides](RULES_OVERRIDES.md)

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
| Existing | 242 | 77 | 148 | 460 | 2 | 5 | 467 |
| Tier A | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Tier B | 0 | 0 | 2 | 0 | 2 | 0 | 2 |
| Tier C | 0 | 0 | 1 | 0 | 1 | 0 | 1 |
| Tier D | 4 | 0 | 2 | 2 | 4 | 0 | 6 |
| Tier E | 7 | 1 | 3 | 9 | 2 | 0 | 11 |
| **Total** | **253** | **78** | **156** | **471** | **11** | **5** | **487** |

The active ordinary catalog contains **460 cards** across 236 creatures, 76 items and 148 spells. The live rarity totals are 167 Common, 152 Uncommon and 141 Rare. The match catalog also provides five named generated forms and two reserved Specials, Fire Lily and Chaos Blade, for a total of 467 registrations. Both original 50-card recipes remain in use. [Machine-readable coverage](catalog/implementation-coverage.json) · [D3 completion](INCREMENT_12_COMPLETION.md#d3-structural-movement-and-spell-phase-combat)

Eleven ordinary cards and nine reserved Specials remain disabled. Substitute is the remaining ordinary Increment 12 candidate and requires a source ruling. Seven Wishes depends on D4's composed effects and Special menu. [Remaining work](INCREMENT_12_COMPLETION.md#d3-remaining-scope) · [Source decisions](CARD_EXPANSION_PLAN.md#source-decisions-to-resolve-before-activation) · [GDD availability](Power_Crystals_GDD_v1_2.md#b1-special-cards)

## Prompt 34D3 activation

Pollen Swarm (`card_221`) retains the original and moves a fresh copy with the original's permanent stats. Scatter Scroll (`card_257`) checks 50% on an unblocked connection and uniformly selects a legal vacant destination on success. Cart Ride (`card_341`) moves a caster-owned creature two spaces and returns the casting instance to the draw pile. Ambush (`card_402`) pays for a hand creature with no printed summoning conditions and invades a legal enemy territory. Nudge (`card_462`) moves a creature of either controller one space. The three spells share a combat continuation that preserves the active turn and uses the actual combatant controllers for equipment, choices and settlement. [D3 rules](RULES_OVERRIDES.md#structural-movement-displacement-and-spell-phase-combat) · [D3 ordinary definitions](../assets/power-crystals-expansion-s.json)

## Prompt 34D1–D2 activation

Foretell (`card_374`) takes one privately inspected instance from the caster’s pile. Fate Cut (`card_424`) destroys one privately inspected instance from the opposing pile and grants Extra cast. Bone Mage (`card_172`) has Scroll Critical Hit and copies the most recent qualifying destroyed creature for 30 C. Void Horror (`card_186`) has Last strike and 70% Instant Death. Its qualifying victory removes copies matching the defeated permanent definition from the opponent’s hand and remaining pile. Seraph (`card_197`) can force a fresh return on physical Hit against current-form Max Health of at least 50. Reserved Chaos Blade (`card_256`) replaces the opponent’s hand on physical Hit with up to six cards from the current pile. [D1–D2 mechanics](INCREMENT_12_COMPLETION.md#shared-mechanics)

## Prompt 34C6 activation

Dragon Egg (`card_14`) pays 100 C through its territory command and commits one uniform draw from the five named dragons. Wall Shape (`card_475`) is an 80 C creature-targeted instant with one fixed Defensive form per affinity. For dual-affinity creatures, the caster chooses one constituent before committing the spell. Both use the permanent transformation rules for identity, printed stats, status clearing and deployment prerequisite waivers. [C6 activation and endpoints](INCREMENT_11_COMPLETION.md#c6-ordinary-activation) · [Finite transformation rules](RULES_OVERRIDES.md#finite-permanent-transformations)

## Prompt 34C5 activation

Ancient Bones (`card_22`) and Rat Bones (`card_30`) revive as fresh Thunder Lizard and Rat instances after confirmed combat defeat. Both charge zero toll while occupying land. Ashbird (`card_95`) returns as a fresh hand card after confirmed combat defeat. Bone Brooch (`card_295`) revives its current wearer as Skeleton Guard and takes priority over innate revival or return. Ancient Bones uses the shared extra deployment discard. These activations complete all 59 original Increment 10 candidates. [C5 lifecycle](INCREMENT_11_COMPLETION.md#c5-replacement-lifecycle) · [Increment 10 reconciliation](INCREMENT_10_COMPLETION.md#final-increment-10-reconciliation-after-c5)

## Prompt 34C4 activation

Gorgon (`card_132`), Basilisk (`card_155`), Statue Tome (`card_249`) and Rat Charm (`card_302`) permanently transform opponents in the physical Hit queue. Statue Tome also transforms its surviving current wearer at the equipment After combat boundary. Elder Mimic (`card_136`) uses its command to copy a selected deployed definition with the highest current permanent Max Health. Petrify (`card_444`) transforms the board-order snapshot of creatures with current permanent Max Health up to 30. [C4 mechanics](INCREMENT_11_COMPLETION.md#c4-transformation-lifecycle)

## Prompt 34C C3 activation

Earth Golem and Sky Golem fuse into Twin Golem, which fuses with an eligible Beast Golem assist into Titan Golem. C3 adds ten named self evolutions and Bone Guardian's targeted transformation of Skeleton Guard. Flame Dragon can return to the underlying permanent Dragonling through its surviving After combat effect. Sword Maiden adds Life Ward on normal placement and creates Sword Queen through its named activation. The full release roster lists each candidate's stable ID, secondary abilities and printed deployment requirements. [C3 ordinary activation](INCREMENT_11_COMPLETION.md#c3-ordinary-activation) · [Permanent evolution and Golem fusion](RULES_OVERRIDES.md#permanent-evolution-and-golem-fusion)

## Prompt 34C C1–C2 activation

Copycat (`card_13`) copies the opponent’s entering permanent definition for combat. Ghoul (`card_176`) takes Blood Noble’s form on a combat territory with a status and applies Paralysis on a qualifying physical Hit when Ghoul is its current form. Beast Form (`card_413`) applies a three-round player status that gives the participating creature Thunder Lizard’s form. Shape Belt (`card_293`) uses the final eligible equipment slot to create the temporary Reed Stalker (`card_293_1`) form. Reed Stalker uses First strike and the opposing hand count after commitments and conflicts. Fire Lily (`card_240`) was the sole registered Rival-only Special at this stage. [Transformation rules](RULES_OVERRIDES.md#typed-combat-identities-and-temporary-forms) · [Generated and Special registrations](INCREMENT_11_COMPLETION.md#generated-and-rival-only-registrations)

## Prompt 34B5 activation

Rakshasa (`card_175`) destroys a rounded-down 30% of the opposing units of a most-numerous share type. Tithe Pike (`card_281`) contributes 20 Attack and halves a share price for one eligible affinity of the defeated creature. Both effects give the current controller the legal options when more than one qualifies. The ordered combat continuation finishes each choice before the next effect and final settlement. [B5 mechanics](INCREMENT_10_COMPLETION.md#b5-mechanics) · [B5 ordinary definitions](../assets/power-crystals-expansion-l.json)

## Prompt 34B4 activation

Priest (`card_1`), Pickpocket (`card_53`), Scholar (`card_178`), Scrap Imp (`card_204`), Gift Imp (`card_209`), Imp Claw (`card_282`), Imp Fang (`card_283`), Iron Dagger (`card_285`), Halo Scroll (`card_317`), Thief's Glove (`card_318`) and Battle Robe (`card_323`) use the ordered equipment phase. Shared rules resolve live-slot protection, typed removal and transfer, and final-stat and return effects. Priest also cleanses creature statuses through the existing 50 C activation. [B4 activation roster](INCREMENT_10_COMPLETION.md#b4-activation) · [Equipment conflict rules](RULES_OVERRIDES.md#ordered-equipment-conflicts)

## Prompt 34B3 activation

Flying Claw (`card_31`), Web Spider (`card_54`), Alchemist (`card_124`), Winged Duelist (`card_218`) and Stun Curse (`card_418`) apply Paralysis. Riddle Sphinx (`card_226`) applies Confusion and supplies an Earth Health modifier during preparation. Sea Monk (`card_139`) and Bare Knuckles (`card_371`) suppress combat effects for both sides. The shared status slot, attack boundaries and settlement handle both participants. [B3 ordinary definitions](../assets/power-crystals-expansion-j.json) · [Cross-phase rules](RULES_OVERRIDES.md#cross-phase-statuses-and-combat-suppression)

## Prompt 34B2 activation

Floating Mirror (`card_32`), Ferryman (`card_115`), Phantom (`card_213`), Ice Beast (`card_242`), Mirror Pendant (`card_265`), Sleep Scroll (`card_307`), Thorn Shield (`card_312`), Mirror Ward (`card_432`) and Paid Shield (`card_450`) use the shared defensive priority and ordered strike checkpoints. Ferryman's 2 C per point response takes precedence if Paid Shield also qualifies. Timed Bounty, printed Bounty (`card_394`), uses confirmed combat destruction and the permanent instance ledger for its once-per-death payout. Fire Lily retains its reserved Rival-only registration. [B2 ordinary definitions](../assets/power-crystals-expansion-i.json) · [Defensive response rules](RULES_OVERRIDES.md#defensive-responses) · [Bounty attribution](INCREMENT_10_COMPLETION.md#timed-bounty)

## Prompt 34B B1 activation

The 26 additions implement successful-hit drain and theft, explicit Instant Death, combat-only defeat and victory effects, base-only damage, retaliation, anti-regeneration and armed destruction. The roster includes Headsman and Banshee from the original status group because their card requirements are satisfied by these ordered combat events. Gravestone ships early from Increment 12 using the same combat defeat trigger and the ordinary current-pile draw operation. The other 34 original Increment 10 candidates still had dependencies at the B1 release. [Exact activation roster](INCREMENT_10_COMPLETION.md#ordinary-activation) · [Remaining work](INCREMENT_10_COMPLETION.md#b2-remaining-work)

Fire Lily (`card_240`) gained its reserved Rival-only runtime definition in B1. Its 10 Attack per owned Fire or Earth territory uses the setup snapshot, and its surviving After combat effect checks whether its actual outgoing strike damage was zero. The fixed Rival recipe carries no Fire Lily. [B1 Special and generated support](INCREMENT_10_COMPLETION.md#special-and-generated-support)

## Prompt 34A infrastructure

Storm Lord, Toll Share, Rune Mage and Spell Guard shipped in earlier increments. Generalized obligations, broader card-price waivers and shared protection timing prepare additional cards for future combat and multi-step spell work. Ferryman, Phantom and Paid Shield use the shared queue starting in B2. Priest and Sanctuary Stone depend on equipment conflicts or broader global precedence. Doomsayer and Seven Wishes remain under their separately documented Special availability. [Increment 9 audit](INCREMENT_9_COMPLETION.md#infrastructure-audit) · [Expansion plan](CARD_EXPANSION_PLAN.md#9-generalize-economy-obligations-and-the-card-cost-lifecycle)

## Prompt 33G activation

The original 23 candidates included Centaur Archer, which shipped in Increment 4, and Timed Bounty, which shipped in B2. Increment 8 activates the other 21 candidates and four additional cards. The additions include 17 creatures, four items and four spells, with 11 Common, five Uncommon and nine Rare.

| ID | Card | Kind | Rarity | Combat follow-up or dependency | Route |
| --- | --- | --- | --- | --- | --- |
| `card_61` | Fire Demon | Creature | Rare | After combat, destroy one random card from its controller's hand | Planned |
| `card_71` | Summoner | Creature | Rare | Choose a legal vacant territory for Fire Demon, then destroy Summoner | Planned |
| `card_81` | Clay Golem | Creature | Common | After combat, reduce its base Attack and persistent Health | Planned |
| `card_110` | Gulp Whale | Creature | Uncommon | After combat, destroy one random card from its controller's hand | Planned |
| `card_120` | Mushroom | Creature | Common | After combat, increase its Max Health and current Health by the capped increase | Planned |
| `card_121` | Gold Slime | Creature | Common | After combat, earn crystals based on actual non-scroll attack damage received | Planned |
| `card_145` | Merman | Creature | Common | After combat, draw if it used equipment at reveal | Planned |
| `card_168` | Grove Warden | Creature | Uncommon | After combat, raise the combat territory's level | Planned |
| `card_188` | Poison Cap | Creature | Uncommon | Activated area Poison, with Regenerates after combat when eligible | Planned |
| `card_210` | Sapper | Creature | Common | After combat, lower the combat territory's level except on Air land | Planned |
| `card_215` | Doom Giant | Creature | Uncommon | Apply Death Sentence on eligible normal entry | Planned |
| `card_222` | Iron Eater | Creature | Common | After combat, grow if its opponent used equipment at reveal | Planned |
| `card_228` | Temptress | Creature | Common | On a successful physical hit, set opposing combat Attack to zero | Planned |
| `card_235` | Mist Stalker | Creature | Common | After combat, apply Half Toll to a surviving defender when its equipment condition is met | Planned |
| `card_270` | Wither Needle | Item | Rare | After combat, apply Death Sentence armed for the next battle | Planned |
| `card_303` | Drain Ring | Item | Common | On a successful physical hit, set opposing base Attack to zero | Planned |
| `card_306` | Harvest Plow | Item | Rare | After combat, raise the combat territory's level | Planned |
| `card_337` | Hunger Curse | Spell | Rare | Apply a hostile combat-end status that destroys a random card from the affected hand | Planned |
| `card_416` | Growth Curse | Spell | Common | Increase permanent Max Health and current Health by the capped increase, then apply Poison | Planned |
| `card_422` | Mass Poison | Spell | Uncommon | Apply Poison to eligible creatures in the area | Planned |
| `card_447` | Death Sentence | Spell | Rare | Apply a status that destroys the creature after its next eligible battle | Planned |
| `card_63` | Dusk Wight | Creature | Rare | Apply Sleep on a successful physical hit | Additional |
| `card_116` | Blood Midge | Creature | Common | Destroy a random card in the opposing hand on a successful physical hit | Additional |
| `card_166` | Venom Troll | Creature | Rare | Apply Poison on a successful physical hit and reduce other deployed Air combatants' Attack | Additional |
| `card_268` | Doom Necklace | Item | Rare | Bypass terrain and destroy the wearer at the armed end stage | Additional |

## Prompt 33F activation

The original plan listed 27 candidates. Mender, Goblin Chief and Watch Stone shipped in Increment 3. The latest Increment 6 coverage report projected 24 remaining cards. The new roster contains 22 creatures and two spells, with eight Common, 12 Uncommon and four Rare.

| Shared mechanics group | New ordinary cards |
| --- | ---: |
| Normal entry Status and Quick action | 14 |
| Narrow deployed-source gates | 7 |
| Base-expiring price and narrow global cost modifiers | 3 |
| **Total** | **24** |

| ID | Card | Kind | Rarity | Shared mechanics group | Route |
| --- | --- | --- | --- | --- | --- |
| `card_8` | Bounty Stone | Creature | Uncommon | Narrow deployed-source gates | Planned |
| `card_9` | Ward Stone | Creature | Uncommon | Narrow deployed-source gates | Planned |
| `card_10` | Brass Owl | Creature | Common | Normal entry status and Quick action | Planned |
| `card_15` | Silence Stone | Creature | Uncommon | Narrow deployed-source gates | Planned |
| `card_20` | Gate Stone | Creature | Rare | Narrow deployed-source gates | Planned |
| `card_25` | Stride Stone | Creature | Uncommon | Narrow deployed-source gates | Planned |
| `card_26` | Tithe Stone | Creature | Uncommon | Base-expiring price and narrow global cost modifiers | Planned |
| `card_27` | Bedrock Stone | Creature | Uncommon | Narrow deployed-source gates | Planned |
| `card_28` | Anchor Stone | Creature | Uncommon | Narrow deployed-source gates | Planned |
| `card_62` | Raider | Creature | Common | Normal entry status and Quick action | Planned |
| `card_77` | Spark Fairy | Creature | Common | Normal entry status and Quick action | Planned |
| `card_101` | Land Broker | Creature | Common | Normal entry status and Quick action | Planned |
| `card_127` | Snake Witch | Creature | Common | Normal entry status and Quick action | Planned |
| `card_130` | Dreamkeeper | Creature | Uncommon | Normal entry status and Quick action | Planned |
| `card_140` | Salt Witch | Creature | Uncommon | Normal entry status and Quick action | Planned |
| `card_165` | Wayfarer | Creature | Common | Normal entry status and Quick action | Planned |
| `card_167` | Sleepy Sloth | Creature | Uncommon | Normal entry status and Quick action | Planned |
| `card_169` | Healer Fungus | Creature | Uncommon | Normal entry status and Quick action | Planned |
| `card_177` | Shellback | Creature | Common | Normal entry status and Quick action | Planned |
| `card_179` | Earth Shaper | Creature | Rare | Normal entry status and Quick action | Planned |
| `card_192` | Toll Badger | Creature | Common | Normal entry status and Quick action | Planned |
| `card_200` | Snare Beetle | Creature | Rare | Normal entry status and Quick action | Planned |
| `card_344` | Free Summons | Spell | Rare | Base-expiring price and narrow global cost modifiers | Planned |
| `card_476` | Double Cost | Spell | Uncommon | Base-expiring price and narrow global cost modifiers | Planned |

## Prompt 33E activation

The original Increment 6 projection covered 46 ordinary cards. All Roll 1 (`card_382`), Checkpoint Pass (`card_420`), Far Command (`card_439`), and Quick Command (`card_461`) shipped in Increment 5. This release enables all 42 remaining projected cards and Cutthroat (`card_194`), Storm Lord (`card_212`), and Rune Mage (`card_248`). The additions include 33 creatures and 12 spells, with 12 Common, 14 Uncommon and 19 Rare.

| Shared mechanics group | New ordinary cards |
| --- | ---: |
| Zero results and bounded transport | 8 |
| Direction changes and bounded stops | 3 |
| Targeted activations and remote commands | 26 |
| Bounded creature movement ranges | 8 |
| **Total** | **45** |

| ID | Card | Kind | Rarity | Shared mechanics group | Route |
| --- | --- | --- | --- | --- | --- |
| `card_2` | Iron Dragon | Creature | Rare | Targeted activations and remote commands | Planned |
| `card_12` | Market Doll | Creature | Uncommon | Targeted activations and remote commands | Planned |
| `card_44` | Land Wraith | Creature | Rare | Targeted activations and remote commands | Planned |
| `card_66` | Ember Shell | Creature | Rare | Targeted activations and remote commands | Planned |
| `card_74` | Door Spirit | Creature | Rare | Targeted activations and remote commands | Planned |
| `card_75` | Hearth Spirit | Creature | Rare | Targeted activations and remote commands | Planned |
| `card_82` | Ash Imp | Creature | Uncommon | Targeted activations and remote commands | Planned |
| `card_84` | Pyre King | Creature | Rare | Targeted activations and remote commands | Planned |
| `card_85` | Ember Fiend | Creature | Uncommon | Targeted activations and remote commands | Planned |
| `card_86` | Queen Bee | Creature | Rare | Targeted activations and remote commands | Planned |
| `card_92` | Cinder Drake | Creature | Rare | Targeted activations and remote commands | Planned |
| `card_98` | Storyteller | Creature | Uncommon | Targeted activations and remote commands | Planned |
| `card_104` | River Beast | Creature | Rare | Targeted activations and remote commands | Planned |
| `card_113` | Page Moth | Creature | Rare | Targeted activations and remote commands | Planned |
| `card_126` | Water Horse | Creature | Rare | Direction changes and bounded stops | Planned |
| `card_134` | Shaman | Creature | Uncommon | Targeted activations and remote commands | Planned |
| `card_143` | Swamp Hexer | Creature | Rare | Targeted activations and remote commands | Planned |
| `card_150` | Lynx | Creature | Common | Bounded creature movement ranges | Planned |
| `card_157` | Grove Nymph | Creature | Common | Bounded creature movement ranges | Planned |
| `card_163` | Stone Dragon | Creature | Rare | Targeted activations and remote commands | Planned |
| `card_164` | Herbalist | Creature | Uncommon | Targeted activations and remote commands | Planned |
| `card_194` | Cutthroat | Creature | Uncommon | Targeted activations and remote commands | Additional |
| `card_198` | Cloud Tinker | Creature | Common | Targeted activations and remote commands | Planned |
| `card_202` | Bolt Tower | Creature | Uncommon | Targeted activations and remote commands | Planned |
| `card_207` | Sky Llama | Creature | Common | Bounded creature movement ranges | Planned |
| `card_211` | Storm Dragon | Creature | Rare | Targeted activations and remote commands | Planned |
| `card_212` | Storm Lord | Creature | Rare | Targeted activations and remote commands | Additional |
| `card_223` | Wind Steed | Creature | Uncommon | Bounded creature movement ranges | Planned |
| `card_231` | Raven Monk | Creature | Uncommon | Bounded creature movement ranges | Planned |
| `card_236` | Hexer | Creature | Uncommon | Targeted activations and remote commands | Planned |
| `card_237` | Sky Wyvern | Creature | Uncommon | Bounded creature movement ranges | Planned |
| `card_243` | Forge Giant | Creature | Rare | Targeted activations and remote commands | Planned |
| `card_248` | Rune Mage | Creature | Rare | Targeted activations and remote commands | Additional |
| `card_332` | Reverse Step | Spell | Common | Direction changes and bounded stops | Planned |
| `card_363` | Vacant Jump | Spell | Common | Zero results and bounded transport | Planned |
| `card_375` | Earth Jump | Spell | Common | Zero results and bounded transport | Planned |
| `card_388` | Roll 0 | Spell | Uncommon | Zero results and bounded transport | Planned |
| `card_403` | Water Jump | Spell | Common | Zero results and bounded transport | Planned |
| `card_415` | Fire Jump | Spell | Common | Zero results and bounded transport | Planned |
| `card_423` | Air Jump | Spell | Common | Zero results and bounded transport | Planned |
| `card_429` | Snare | Spell | Rare | Direction changes and bounded stops | Planned |
| `card_437` | Swap Allies | Spell | Common | Bounded creature movement ranges | Planned |
| `card_457` | Long March | Spell | Uncommon | Bounded creature movement ranges | Planned |
| `card_463` | Waypoint Jump | Spell | Common | Zero results and bounded transport | Planned |
| `card_480` | Base Recall | Spell | Rare | Zero results and bounded transport | Planned |

## Prompt 33D activation

Prompt 33D enabled 48 ordinary cards, bringing the catalog at that release to 270. The 42 remaining projected cards and six additions joined the pool. Curse Tax (`card_443`) shipped in Increment 4.

| Shared mechanics group | New ordinary cards |
| --- | ---: |
| Scoped status slots and clocks | 19 |
| Target, Health, toll, level, invasion and action gates | 29 |
| **Total** | **48** |

| ID | Card | Kind | Rarity | Shared mechanics group | Route |
| --- | --- | --- | --- | --- | --- |
| `card_6` | Beast Golem | Creature | Rare | Target, Health, toll, level, invasion and action gates | Planned |
| `card_11` | Stone Giant | Creature | Rare | Target, Health, toll, level, invasion and action gates | Planned |
| `card_17` | Gem Golem | Creature | Common | Target, Health, toll, level, invasion and action gates | Planned |
| `card_65` | Toll Imp | Creature | Common | Target, Health, toll, level, invasion and action gates | Planned |
| `card_68` | Ember Cat | Creature | Uncommon | Target, Health, toll, level, invasion and action gates | Planned |
| `card_88` | Hex Cat | Creature | Common | Scoped status slots and clocks | Planned |
| `card_93` | Flame Sylph | Creature | Uncommon | Target, Health, toll, level, invasion and action gates | Planned |
| `card_160` | Rune Beast | Creature | Rare | Scoped status slots and clocks | Planned |
| `card_162` | Familiar | Creature | Uncommon | Target, Health, toll, level, invasion and action gates | Planned |
| `card_173` | Wicker Doll | Creature | Rare | Target, Health, toll, level, invasion and action gates | Planned |
| `card_220` | Winged Horse | Creature | Common | Target, Health, toll, level, invasion and action gates | Planned |
| `card_234` | Tangleweed | Creature | Uncommon | Target, Health, toll, level, invasion and action gates | Planned |
| `card_328` | Terrain Break | Spell | Uncommon | Target, Health, toll, level, invasion and action gates | Planned |
| `card_329` | Spell Guard | Spell | Uncommon | Target, Health, toll, level, invasion and action gates | Additional |
| `card_335` | Toll Lock | Spell | Uncommon | Target, Health, toll, level, invasion and action gates | Planned |
| `card_336` | War Chant | Spell | Common | Scoped status slots and clocks | Planned |
| `card_342` | Purge Curse | Spell | Common | Scoped status slots and clocks | Planned |
| `card_351` | Land Lock | Spell | Rare | Target, Health, toll, level, invasion and action gates | Planned |
| `card_355` | Lift Curse | Spell | Common | Scoped status slots and clocks | Planned |
| `card_357` | Toll Share | Spell | Common | Target, Health, toll, level, invasion and action gates | Additional |
| `card_358` | Land Freeze | Spell | Uncommon | Target, Health, toll, level, invasion and action gates | Planned |
| `card_364` | Dismiss | Spell | Rare | Scoped status slots and clocks | Planned |
| `card_365` | Hand Stipend | Spell | Common | Scoped status slots and clocks | Planned |
| `card_373` | Half Toll | Spell | Common | Target, Health, toll, level, invasion and action gates | Planned |
| `card_382` | All Roll 1 | Spell | Uncommon | Scoped status slots and clocks | Additional |
| `card_383` | Heavy Toll | Spell | Common | Target, Health, toll, level, invasion and action gates | Planned |
| `card_385` | Curse Ward | Spell | Uncommon | Target, Health, toll, level, invasion and action gates | Planned |
| `card_386` | Sanctum | Spell | Rare | Target, Health, toll, level, invasion and action gates | Planned |
| `card_395` | Battle Fervor | Spell | Common | Scoped status slots and clocks | Planned |
| `card_397` | Fever | Spell | Common | Scoped status slots and clocks | Planned |
| `card_400` | Truce | Spell | Common | Target, Health, toll, level, invasion and action gates | Planned |
| `card_405` | Land Ward | Spell | Common | Target, Health, toll, level, invasion and action gates | Planned |
| `card_406` | Wild Form | Spell | Common | Scoped status slots and clocks | Planned |
| `card_412` | Mass Life Ward | Spell | Rare | Target, Health, toll, level, invasion and action gates | Planned |
| `card_414` | Terrain Bond | Spell | Common | Target, Health, toll, level, invasion and action gates | Planned |
| `card_419` | Safe Haven | Spell | Uncommon | Target, Health, toll, level, invasion and action gates | Planned |
| `card_420` | Checkpoint Pass | Spell | Uncommon | Target, Health, toll, level, invasion and action gates | Additional |
| `card_421` | Life Ward | Spell | Uncommon | Target, Health, toll, level, invasion and action gates | Planned |
| `card_428` | Curse Fire | Spell | Rare | Scoped status slots and clocks | Planned |
| `card_439` | Far Command | Spell | Uncommon | Target, Health, toll, level, invasion and action gates | Additional |
| `card_441` | Stout Heart | Spell | Uncommon | Scoped status slots and clocks | Planned |
| `card_449` | Summon Ban | Spell | Uncommon | Target, Health, toll, level, invasion and action gates | Planned |
| `card_452` | Gentle Chant | Spell | Uncommon | Scoped status slots and clocks | Planned |
| `card_455` | Death Bounty | Spell | Uncommon | Scoped status slots and clocks | Planned |
| `card_461` | Quick Command | Spell | Common | Scoped status slots and clocks | Additional |
| `card_469` | Guard Chant | Spell | Common | Scoped status slots and clocks | Planned |
| `card_471` | Bonus Share | Spell | Rare | Scoped status slots and clocks | Planned |
| `card_472` | Lap Boost | Spell | Common | Scoped status slots and clocks | Planned |

Spell Guard intercepts a single eligible effect after payment. Toll Share credits actual toll settlement, including partial payments. All Roll 1 applies two independent next-roll statuses. Checkpoint Pass marks both clearances for the next qualifying Base arrival. Far Command and Quick Command extend the reach of the existing command. Quick Command lasts through the caster’s next complete turn and returns its copy to the draw pile. Death Bounty pays its original caster on qualifying spell or activated-ability destruction.

## Newly enabled cards

Prompt 33C enabled 66 ordinary cards, including 4 creatures, 2 items and 60 spells. Its 60 planned additions and six early releases brought the catalog to 222. Each card is counted once under its final mechanics group. [Prompt 33C verification](../PROJECT_NOTES.md#prompt-33c--direct-board-economy-and-hand-effects)

| Shared mechanics group | New ordinary cards |
| --- | ---: |
| Permanent board stats and ordinary land effects | 17 |
| Deterministic one-map batches | 17 |
| Bank income, compulsory losses and share operations | 10 |
| Public hand operations, returns and bounded pile edits | 13 |
| Card-effect draws and renewal | 6 |
| Named ordinary copies and placement | 2 |
| Shared destruction count and provenance | 1 |
| **Total** | **66** |

| ID | Card | Kind | Rarity | Shared mechanics group | Route |
| --- | --- | --- | --- | --- | --- |
| `card_52` | Stone Figure | Creature | Common | Bank income, compulsory losses and share operations | Planned |
| `card_69` | Lion Drake | Creature | Uncommon | Bank income, compulsory losses and share operations | Planned |
| `card_111` | Blood Slime | Creature | Uncommon | Permanent board stats and ordinary land effects | Planned |
| `card_258` | Returning Disc | Item | Uncommon | Public hand operations, returns and bounded pile edits | Planned |
| `card_310` | Echo Scroll | Item | Rare | Public hand operations, returns and bounded pile edits | Planned |
| `card_327` | Acid Storm | Spell | Common | Deterministic one-map batches | Planned |
| `card_330` | Market Boom | Spell | Uncommon | Bank income, compulsory losses and share operations | Planned |
| `card_331` | Rockslide | Spell | Rare | Deterministic one-map batches | Planned |
| `card_338` | Steam Storm | Spell | Rare | Deterministic one-map batches | Planned |
| `card_339` | Steal Gear | Spell | Uncommon | Public hand operations, returns and bounded pile edits | Planned |
| `card_343` | Meteor | Spell | Rare | Permanent board stats and ordinary land effects | Planned |
| `card_346` | Weaken | Spell | Uncommon | Deterministic one-map batches | Planned |
| `card_348` | Smash Gear | Spell | Uncommon | Public hand operations, returns and bounded pile edits | Planned |
| `card_350` | Sap Strength | Spell | Rare | Permanent board stats and ordinary land effects | Planned |
| `card_352` | Decay | Spell | Rare | Deterministic one-map batches | Planned |
| `card_353` | Giant Pox | Spell | Rare | Deterministic one-map batches | Planned |
| `card_360` | Terrain Curse | Spell | Uncommon | Deterministic one-map batches | Planned |
| `card_361` | Raise Land | Spell | Uncommon | Permanent board stats and ordinary land effects | Planned |
| `card_362` | Cull Copies | Spell | Uncommon | Public hand operations, returns and bounded pile edits | Planned |
| `card_367` | Bulk Up | Spell | Uncommon | Permanent board stats and ordinary land effects | Planned |
| `card_368` | Recall Weak | Spell | Rare | Public hand operations, returns and bounded pile edits | Planned |
| `card_369` | Land Harvest | Spell | Common | Bank income, compulsory losses and share operations | Planned |
| `card_370` | Cantrip | Spell | Common | Card-effect draws and renewal | Planned |
| `card_376` | Sell Shares | Spell | Rare | Bank income, compulsory losses and share operations | Planned |
| `card_377` | Blizzard | Spell | Rare | Deterministic one-map batches | Planned |
| `card_379` | Windfall | Spell | Common | Card-effect draws and renewal | Planned |
| `card_380` | Hidden Camp | Spell | Rare | Public hand operations, returns and bounded pile edits | Planned |
| `card_387` | Pale Fire | Spell | Uncommon | Deterministic one-map batches | Planned |
| `card_398` | Ash Tribute | Spell | Rare | Shared destruction count and provenance | Planned |
| `card_399` | Land Shift | Spell | Uncommon | Permanent board stats and ordinary land effects | Planned |
| `card_401` | Blood Flies | Spell | Uncommon | Deterministic one-map batches | Planned |
| `card_407` | Land Blight | Spell | Uncommon | Permanent board stats and ordinary land effects | Planned |
| `card_408` | Swap Stats | Spell | Rare | Permanent board stats and ordinary land effects | Planned |
| `card_411` | Vital Bloom | Spell | Rare | Deterministic one-map batches | Planned |
| `card_426` | Market Slump | Spell | Common | Bank income, compulsory losses and share operations | Planned |
| `card_427` | Seek Card | Spell | Rare | Card-effect draws and renewal | Planned |
| `card_430` | Blend Land | Spell | Rare | Permanent board stats and ordinary land effects | Planned |
| `card_431` | Luxury Ban | Spell | Uncommon | Public hand operations, returns and bounded pile edits | Planned |
| `card_433` | Mass Heal | Spell | Common | Deterministic one-map batches | Planned |
| `card_434` | Alms | Spell | Common | Named ordinary copies and placement | Planned |
| `card_435` | Redraw | Spell | Uncommon | Card-effect draws and renewal | Planned |
| `card_436` | Rally | Spell | Uncommon | Deterministic one-map batches | Planned |
| `card_440` | Deck Renewal | Spell | Common | Card-effect draws and renewal | Planned |
| `card_445` | Mage Bane | Spell | Rare | Deterministic one-map batches | Planned |
| `card_448` | Wither | Spell | Common | Permanent board stats and ordinary land effects | Planned |
| `card_451` | Water Rite | Spell | Rare | Permanent board stats and ordinary land effects | Planned |
| `card_454` | Speed Bane | Spell | Uncommon | Deterministic one-map batches | Planned |
| `card_456` | Raise Skeleton | Spell | Common | Named ordinary copies and placement | Planned |
| `card_458` | Buyout | Spell | Uncommon | Public hand operations, returns and bounded pile edits | Planned |
| `card_459` | Peakfall | Spell | Uncommon | Permanent board stats and ordinary land effects | Planned |
| `card_460` | Erase Spell | Spell | Rare | Public hand operations, returns and bounded pile edits | Planned |
| `card_464` | Measure Life | Spell | Uncommon | Permanent board stats and ordinary land effects | Planned |
| `card_465` | World Storm | Spell | Rare | Deterministic one-map batches | Planned |
| `card_467` | Steal Spell | Spell | Uncommon | Public hand operations, returns and bounded pile edits | Planned |
| `card_468` | Restore Stats | Spell | Uncommon | Deterministic one-map batches | Planned |
| `card_470` | Land Trade | Spell | Rare | Permanent board stats and ordinary land effects | Planned |
| `card_473` | Fire Rite | Spell | Rare | Permanent board stats and ordinary land effects | Planned |
| `card_477` | Air Rite | Spell | Rare | Permanent board stats and ordinary land effects | Planned |
| `card_478` | Earth Rite | Spell | Rare | Permanent board stats and ordinary land effects | Planned |
| `card_479` | Draw Two | Spell | Common | Card-effect draws and renewal | Planned |
| `card_196` | Centaur Archer | Creature | Common | Public hand operations, returns and bounded pile edits | Additional |
| `card_340` | False Summons | Spell | Rare | Public hand operations, returns and bounded pile edits | Additional |
| `card_345` | Share Tax | Spell | Rare | Bank income, compulsory losses and share operations | Additional |
| `card_354` | Market Tax | Spell | Rare | Bank income, compulsory losses and share operations | Additional |
| `card_417` | Crystal Curse | Spell | Common | Bank income, compulsory losses and share operations | Additional |
| `card_443` | Curse Tax | Spell | Uncommon | Bank income, compulsory losses and share operations | Additional |

## Prompt 33B activation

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
| Definition and loading | The validated fixed source supplies 32 definitions and two 50-card recipes. Verified runtime assets add the ordinary expansions. The playable registry supplies the merged match, deck and reward data. | Validate an explicit master-to-runtime projection, including affinity sets, typed costs, restrictions, and any required handler registrations. Keep Addendum C text as presentation, with stable IDs joining to executable bindings. [Fixed source](../fixed-decks.js) · [Playable registry](../playable-catalog.js) |
| Deployment and invasion | Summon, landing invasion and hand exchange share crystal, owned-terrain, destination and chosen-discard validation. Ambush uses the same hand-creature payment path and requires a creature with no printed summoning conditions. All invasion paths check their applicable site, creature and targeting restrictions. | Gate Stone waives documented non-crystal prerequisites. Free Summons can waive the crystal price based on the printed-cost predicate. Future deployment routes can reuse these quote and commit paths. [Pay and deploy](../creature-deployment.js) · [Structural spells](../structural-spells.js) |
| Combat preparation | Preparation captures entering definitions and terrain qualification, resolves ordered equipment changes and Blood Slime’s permanent Health increase, then applies intrinsic, player and equipment forms before layered stats. Snapshots cover setup counts, equipment commitments, reserved terrain and deployed auras. | Future preparation changes must preserve the captured identities, source order and one preparation pass. [Combat preparation](../combat-preparation.js) |
| Health pools | Combat distinguishes exposed base Health B, suppressed S, temporary T and terrain L. A temporary printed Health target uses the underlying persistent current Health to compute these components. Persistent survivors retain B+S up to permanent Max Health. Physical attacks normally consume L, T then B. Numerical scrolls and terrain bypass skip L. | Defeat replacement starts a fresh base Health pool with no inherited suppressed, temporary or terrain buffers. Later effects must preserve the new instance's pool accounting and writeback order. [Combat](../combat.js) · [GDD Health rules](Power_Crystals_GDD_v1_2.md#health-during-combat-and-afterward) |
| Initiative and strikes | First, ordinary and Last strike determine opportunity order. Equipment can override innate rank and Watch Stone can grant the final defending rank. Ties favor the invader. Attacks twice allows two independently resolved strikes in one opportunity. | Later Hit, status and defeat effects must resolve at their documented checkpoints before granting another strike. [Combat](../combat.js) |
| Damage and responses | The per-strike resolver checks current typed predicates and applies one prioritized defense. Reflection returns a terminal numerical, status or relocation payload. Paid immunity queues a compulsory payment. Sleep Scroll and Scatter Scroll resolve status-only connections. Numerical scrolls use printed Attack and applicable scroll critical. | Apply later suppression at the correct rule boundaries. [Combat](../combat.js) · [GDD defensive responses](Power_Crystals_GDD_v1_2.md#immunity-reflection-absorption-and-reduction) |
| Bounded combat follow-ups | Successful physical hits can alter Attack, apply a status or destroy a hand card. Ordered checkpoints confirm destruction, resolve defeat and victory effects and allow reserved healing after a terminal packet. Mandatory controller choices suspend at their victory event. Eligible revival or fresh hand return follows the defeat and victory queues. Land and ownership settle using the final survivors and combat level. | Reuse the choice continuation for later decision types. [Combat](../combat.js) · [GDD combat sequence](Power_Crystals_GDD_v1_2.md#after-combat-resolution) |
| Equipment and Creature assist | One concealed slot per combatant and a joint reveal/payment precede the original-source conflict phase. Each slot supports destruction, stealing, gifting, protection and replacement through typed operations. Creature assist supplies printed stats and can satisfy a named Golem fusion. Equipment creatures supply explicitly transferable effects. Shape Belt's form, Statue Tome's surviving effect and Bone Brooch's defeat replacement use the eligible current slot. | Preserve the frozen public hand and wallet and the concealed-choice boundary as later equipment behavior is added. [Equipment](../equipment.js) · [Reveal and commit](../rules.js) |
| Spells | Shared descriptors cover single targets and one-map batches, permanent board edits, economy and shares, hand and pile effects, named ordinary creation and explicit renewal. Quotes plan extra discards and effect choices. Overflow resumes the appropriate phase and Extra cast follows the registered effect. | Add remaining status applications, private observation and complex choice sequences at their scheduled increments. Keep preview and Rival inputs public. [Rules](../rules.js) · [Spell view](../spell-view.js) · [Card detail](../card-detail.js) |
| Movement | Participant routes handle rolled and zero results, direct transportation, reversal and forced stops. Creature movements share circuit endpoints and retain the original only where an applicable creature effect says so. Cart Ride and Nudge use that path for remote creature combat. | Brass Owl uses the direction-choice planner. Stride Stone changes the distribution of normal rolls. Future effects can reuse the shared creature move and spell combat continuations. [Participant movement](../participant-movement.js) · [Creature movement](../creature-movement.js) · [Rival forecast](../rival-evaluator.js) |
| Territory commands and activations | The shared command quotes cover improvements, terrain changes, exchanges, expanded creature moves and card-specific activation costs and targets. Remote command expands the reach of the normal board action. Quick action offers one eligible command at the newly occupied territory and resumes the original turn. Registered effects reuse targeting, status, Health, hand, shares and combat operations. | Transformations, advanced combat events and private choices retain their scheduled dependencies. [Activated abilities](../activated-abilities.js) · [Creature movement](../creature-movement.js) · [Territory view](../territory-view.js) |
| Economy, lap and death accounting | Compulsory obligations carry frozen amounts and explicit recipients. Combat queues paid protection with its other obligations until atomic combat and territory settlement finish. Share and territory liquidation use current valuations and existing bankruptcy recovery. Destruction provenance stays independent of the resettable count. | Extend consumers with the documented event and settlement timing. [Economy](../economy.js) · [Shares](../shares.js) · [Rules](../rules.js) |
| Card prices and automatic protection | Shared pricing applies printed crystal costs, distinct modifiers and the final eligible waiver. Costs commit through their action boundary. Spell Guard uses the shared automatic protection lifecycle after payment, with area and explicit cleansing exceptions. | Bind later Free Casting and advanced protection consumers when every associated effect is ready. [Card costs](../card-costs.js) · [Protections](../status-protections.js) |
| Player, territory and area status | Participants and territories each have a replaceable status slot. Area locks occupy a separate slot. Shared clocks support round and phase expiry, a participant's next complete turn, actual die rolls, Base arrival and one-shot events such as Snare. Normal hand entry applies printed territory statuses. Combat checks Paralysis, Confusion, effect-free combat, hostile end statuses and armed Death Sentence at their event boundaries. | Extend the remaining status-specific protections and global effect precedence. [State](../state.js) · [Shared status clock](../shared-status.js) · [GDD Addendum B4](Power_Crystals_GDD_v1_2.md#b4-status-definitions-and-all-status-spells) |
| Global effects and transformations | The active-source census supplies draw, damage, deployment, command, roll, protection and card-price gates. Combat tracks entering and permanent definitions, current forms, current affinities and status and equipment sources. A newly eligible Sea Monk makes the rest of the battle effect-free. A combat Hit, surviving effect, board command or spell can reset a permanent definition and its printed statistics. | Add bounded form lookups and later event-time suppression and protection. General pools depend on the full ordinary creature roster. [Combat](../combat.js) · [GDD Addendum B3](Power_Crystals_GDD_v1_2.md#b3-transformations-copies-and-generated-cards) |
| Rival decisions | The Rival reads an explicit public projection and uses the same legal spell, movement, command and equipment checks. It scores public direct effects, choices and shared combat outcomes. Deck effects use authorized options and counts without revealing hidden order. | Extend public projection only with public fields needed by each feature. Score new actions with shared quotes and outcome simulation. Evaluate small known random distributions independently of live RNG. Keep sealed commitments and hidden piles private, including when a spell authorizes a private choice. [Public projection](../rival-public.js) · [Rival evaluator](../rival-evaluator.js) |
| Collection, decks and rewards | The version 1 profile stores quantities and rewards by stable ID. Ordinary deck eligibility checks 50 owned copies and remaining availability. Nine uniform draws use the active ordinary IDs. | Register new ordinary IDs after full verification. Keep all 16 Special entries out of Player decks and rewards. Preserve stored progress and both original fixed recipes. The GDD's four-copy limit and 5/3/1 pack rule are separate reviewed changes. [Profile](../profile.js) · [Existing overrides](RULES_OVERRIDES.md) |
| Presentation, animation and replay | Summon and spell presentation follow a validated commit plan. Combat records setup, strikes, bounded follow-ups, confirmed destruction, revival or fresh return, regeneration, survival, settlement and toll. A completed combat result remains open until manually dismissed. A pending combat draw discard resumes the original continuation. | Preserve normal, fast Rival, reduced-motion and replay paths as events expand. Replaying a fight must leave state, RNG and stored rewards alone. [Summon view](../summon-view.js) · [Combat view](../combat-view.js) · [Board UI](../ui.js) |
