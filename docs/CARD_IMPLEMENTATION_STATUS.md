# Card implementation status

This audit evaluates the full 487-card inventory against the shipped `foundation_v0_1` rules and the playable catalog through Prompt 33F. The repository establishes current behavior. GDD v1.2 supplies the expansion rules and specific rulings, including rules that govern combinations of cards. The tier measures the work needed before a card can be enabled. Availability separately determines how a supported card can enter play. [Design authority](../AGENTS.md#design-authority) · [GDD v1.2](Power_Crystals_GDD_v1_2.md) · [Rules overrides](RULES_OVERRIDES.md)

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
| Existing | 158 | 50 | 131 | 339 | 0 | 0 | 339 |
| Tier A | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Tier B | 0 | 0 | 2 | 0 | 2 | 0 | 2 |
| Tier C | 0 | 0 | 1 | 0 | 1 | 0 | 1 |
| Tier D | 21 | 3 | 7 | 24 | 4 | 3 | 31 |
| Tier E | 74 | 25 | 15 | 108 | 4 | 2 | 114 |
| **Total** | **253** | **78** | **156** | **471** | **11** | **5** | **487** |

**Prompt 33F enabled 24 ordinary cards**, bringing the active catalog to **339 cards** across 158 creatures, 50 items and 131 spells. The live rarity totals are 135 Common, 114 Uncommon and 90 Rare. Both original 50-card recipes remain in use. [Machine-readable coverage](catalog/implementation-coverage.json) · [Increment 7 completion report](INCREMENT_7_COMPLETION.md)

Coal Golem and Pyre Hound remain on source hold. Timed Bounty needs source attribution for qualifying pre-strike deaths, including Health suppression from hostile statuses. Cart Ride and Nudge require spell-driven combat and spell-phase continuation. Poison, Paralysis, Death Sentence, transformations, private deck inspection and ordered equipment and combat triggers retain their scheduled work. Special entries and generated forms retain separate availability. [Source decisions](CARD_EXPANSION_PLAN.md#source-decisions-to-resolve-before-activation) · [GDD availability](Power_Crystals_GDD_v1_2.md#b1-special-cards)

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
| Definition and loading | The validated fixed source supplies 32 definitions and two 50-card recipes. Six verified runtime assets add the ordinary expansions. The playable registry supplies the merged match, deck and reward data. | Validate an explicit master-to-runtime projection, including affinity sets, typed costs, restrictions, and any required handler registrations. Keep Addendum C text as presentation, with stable IDs joining to executable bindings. [Fixed source](../fixed-decks.js) · [Playable registry](../playable-catalog.js) |
| Deployment and invasion | Summon, landing invasion and hand exchange share crystal, owned-terrain, destination and chosen-discard validation. Landing invasion separately checks Defensive. Movement invasion and Creature assist use their own existing permissions. | Gate Stone waives documented non-crystal prerequisites. Free Summons can waive the crystal price based on the printed-cost predicate. Future deployment routes can reuse these quote and commit paths. [Pay and deploy](../rules.js) · [Rival candidates](../rival-candidates.js) |
| Combat preparation | Preparation applies layered stat assignments and bonuses to permanent values. Snapshots cover setup counts, equipment commitments, reserved terrain and deployed auras. Reusable predicates distinguish exact sets, any affinity, role and permanent stats. | Later status, equipment conflict and transformation work must preserve the recorded entry terrain and documented preparation order. [Combat](../combat.js) |
| Health pools | Combat distinguishes exposed base Health B, suppressed S, temporary T and terrain L. Persistent survivors retain B+S up to permanent Max Health. Physical attacks normally consume L, T then B. Numerical scrolls and terrain bypass skip L. | Later permanent Health changes and temporary forms must preserve the same pool accounting and written cleanup order. [Combat](../combat.js) · [GDD Health rules](Power_Crystals_GDD_v1_2.md#health-during-combat-and-afterward) |
| Initiative and strikes | First, ordinary and Last strike determine opportunity order. Equipment can override innate rank and Watch Stone can grant the final defending rank. Ties favor the invader. Attacks twice allows two independently resolved strikes in one opportunity. | Later Hit, status and defeat effects must resolve at their documented checkpoints before granting another strike. [Combat](../combat.js) |
| Damage and responses | Physical critical and immunity can use configured affinity or permanent Attack/Max Health thresholds. Equipment and creatures share one critical multiplier and one applicable damage response. Numeric scroll attacks and scroll critical use their own path. Free typed immunity, terrain bypass and Flame Newt absorption share the per-strike resolver. | Later responses add reflection, paid immunity and terminal packets. Preserve the order and provenance of the established damage types. [Combat](../combat.js) · [GDD defensive responses](Power_Crystals_GDD_v1_2.md#immunity-reflection-absorption-and-reduction) |
| Equipment and Creature assist | Equipment bonuses are registered by card ID. There is one concealed slot per combatant and a joint reveal/payment. Creature assist uses printed Attack and Max Health and shares the effective card-price quote. Its eligibility excludes summon requirements. Equipment creatures transfer only their authorized properties. | Equipment destruction, stealing, giving and absorption need the ordered original-source conflict phase. Preserve the frozen public hand and wallet and the concealed-choice boundary. [Equipment](../equipment.js) · [Reveal and commit](../rules.js) |
| Spells | Shared descriptors cover single targets and one-map batches, permanent board edits, economy and shares, hand and pile effects, named ordinary creation and explicit renewal. Quotes plan extra discards and effect choices. Overflow resumes the appropriate phase and Extra cast follows the registered effect. | Add remaining status applications, private observation and complex choice sequences at their scheduled increments. Keep preview and Rival inputs public. [Rules](../rules.js) · [Spell view](../spell-view.js) · [Card detail](../card-detail.js) |
| Movement | Rolled routes, zero results and direct transportation share arrival rules. The route planner resolves reversal, direction options and forced stops. Arrivals account for checkpoint clearance, qualified laps, ordinary landings and Exchange access at the final stop. | Brass Owl uses the direction-choice planner. Stride Stone changes the distribution of normal rolls. Spell-caused creature combat and structural relocation need their own continuation rules. [Participant movement](../participant-movement.js) · [Route rules](../rules.js) · [Rival forecast](../rival-evaluator.js) |
| Territory commands and activations | The shared command quotes cover improvements, terrain changes, exchanges, expanded creature moves and card-specific activation costs and targets. Remote command expands the reach of the normal board action. Quick action offers one eligible command at the newly occupied territory and resumes the original turn. Registered effects reuse targeting, status, Health, hand, shares and combat operations. | Transformations, advanced combat events and private choices retain their scheduled dependencies. [Activated abilities](../activated-abilities.js) · [Creature movement](../creature-movement.js) · [Territory view](../territory-view.js) |
| Economy, lap and death accounting | Landing tolls and direct compulsory spell losses use payable obligations. Direct market effects maintain per-element price adjustments across land changes. Lap recovery and growth use scoped creature hooks. Destruction records preserve permanent identity and provenance separately from the resettable counter. | Add combat debts, remaining revenue statuses and ordered death triggers when their consumers are ready. [Economy](../economy.js) · [Shares](../shares.js) · [Rules](../rules.js) |
| Player, territory and area status | Participants and territories each have a replaceable status slot. Area locks occupy a separate slot. Shared clocks support round and phase expiry, a participant's next complete turn, actual die rolls, Base arrival and one-shot events such as Snare. Normal hand entry applies printed territory statuses. | Add armed combat and end-turn triggers and their source attribution when the ordered event pipeline is ready. [State](../state.js) · [Shared status clock](../shared-status.js) · [GDD Addendum B4](Power_Crystals_GDD_v1_2.md#b4-status-definitions-and-all-status-spells) |
| Global effects and transformations | The active-source census supplies draw, damage, deployment, command, roll, protection and card-price gates. Combat stats and rank use the preparation snapshot. Match instances can be created for named, enabled ordinary cards. Current battle settlement uses two permanent creatures and their temporary combat adjustments. | Add later event-time global suppression and protection ordering when their consumers exist. Give transformations explicit legal states and separate permanent/current forms before any generic pool, copy, generation or replacement path enters play. [Combat](../combat.js) · [GDD Addendum B3](Power_Crystals_GDD_v1_2.md#b3-transformations-copies-and-generated-cards) |
| Rival decisions | The Rival reads an explicit public projection and uses the same legal spell, movement, command and equipment checks. It scores public direct effects, choices and shared combat outcomes. Deck effects use authorized options and counts without revealing hidden order. | Extend public projection only with public fields needed by each feature. Score new actions with shared quotes and outcome simulation. Evaluate small known random distributions independently of live RNG. Keep sealed commitments and hidden piles private, including when a spell authorizes a private choice. [Public projection](../rival-public.js) · [Rival evaluator](../rival-evaluator.js) |
| Collection, decks and rewards | The version 1 profile stores quantities and rewards by stable ID. Ordinary deck eligibility checks 50 owned copies and remaining availability. Nine uniform draws use the active ordinary IDs. | Register new ordinary IDs after full verification. Keep all 16 Special entries out of Player decks and rewards. Preserve stored progress and both original fixed recipes. The GDD's four-copy limit and 5/3/1 pack rule are separate reviewed changes. [Profile](../profile.js) · [Existing overrides](RULES_OVERRIDES.md) |
| Presentation, animation and replay | Current summon and spell presentation follows a validated commit plan. Combat records immutable setup, strike, regeneration, survival, settlement and toll frames. Status labels and modifiers contain foundation-specific text. | Render the same parameters and resolved events that the rules used. Show chosen discards, affinity sets, actual temporary pools, and precise timing. Preserve normal, fast Rival, reduced-motion and replay paths. Replaying a fight must leave state, RNG and stored rewards alone. [Summon view](../summon-view.js) · [Combat view](../combat-view.js) · [Board UI](../ui.js) |
