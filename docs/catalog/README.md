# Card catalogs

## Master definitions

`cards.json` is the v1.2 design inventory keyed by stable card ID. It contains 253 creatures, 78 items, and 156 spells. The rarity totals are 170 Common, 155 Uncommon, 146 Rare, and 16 Special. The Special entries comprise 11 reserved for explicit Rival use and five generated forms. [Master JSON](cards.json) · [GDD Addendum C](../Power_Crystals_GDD_v1_2.md#addendum-c--complete-master-card-list)

| Field | Meaning |
| --- | --- |
| `id`, `name` | Stable ID and v1.2 display name. A source decimal such as `23.1` becomes `card_23_1`. |
| `kind`, `category`, `rarity` | Gameplay kind, GDD grouping and rarity. Items and spells also carry their printed `itemType` or `spellType`. |
| `affinities` | One entry for a single-affinity creature, two for a Multi creature, and an empty list for items or spells. `Neutral` is its own affinity. |
| `costCrystals`, `titheCostCrystals` | Printed base cost and the GDD's Tithe reference cost. |
| `attack`, `health`, `maxHealth` | Printed creature stats. These fields apply to creatures. |
| `requirements` | Owned terrain prerequisites by element and count, plus the number of additional discards. |
| `forbiddenTerrains`, `forbiddenEquipment` | Printed restrictions as arrays of terrain or equipment categories. |
| `printedText` | Source ability text, including `None.` where the GDD marks an absent ability. |
| `sourceAvailability`, `sourceAvailabilityText` | Design classification (`ordinary`, `special`, or `generated`) and the source availability note for Special entries. |

`card-references.json` connects named mentions to stable IDs. Each entry gives the GDD section path and a locator, plus the source card ID for an ability entry when applicable. A locator can refer to a rule that includes or excludes a named card. Read the cited ruling to determine the effect. [Reference index](card-references.json) · [GDD Addendum B](../Power_Crystals_GDD_v1_2.md#addendum-b--catalog-interpretation-and-card-rulings)

`implementation-coverage.json` records the engine audit for each stable ID, including support, availability, shared groups and candidate release increments. It preserves the original projections and activation history, including source holds from earlier releases. The final summary records the resolved gates and exact general creature pool. [Coverage JSON](implementation-coverage.json) · [Expansion plan](../CARD_EXPANSION_PLAN.md)

The v1.2 companion spreadsheet and name-conversion key mentioned in the Word document were unavailable. The complete GDD supplies the current definitions, names, rulings, and both recipes. The v1.1 workbook and alternate-name data remain available for historical comparisons. [Source record](../Power_Crystals_GDD_v1_2.md#source-record-and-version-notes) · [Historical design references](../historical/README.md)

## Playable definitions and eligibility

The browser loads the 32 foundation definitions, both original 50-card recipes, 439 ordinary additions, five generated forms and eleven reserved Specials. Single-affinity runtime cards use `element`. Dual-affinity runtime cards use `affinities`. The catalog validator checks the complete master data, reference index, runtime availability and recipes. [Fixed definitions and recipes](../../Power_Crystals_Fixed_Decks.json) · [Playable registry](../../playable-catalog.js) · [Implementation status](../CARD_IMPLEMENTATION_STATUS.md)

| Runtime output | Use |
| --- | --- |
| `cardsById` | Definitions available to the match rules and presentation. |
| `deckCardsById` | Ordinary registered cards available for the collection and Player deckbuilding. The editor, selection dialog, and match start use this eligibility alongside ownership and deck size. |
| `rewardCardIds` | Inventory of the 471 ordinary IDs. Standard pack draws use the registered ordinary definitions in `deckCardsById`, grouped by rarity. |
| `rivalOnlyCardIds` | Eleven supported Specials for explicit Rival recipe inclusion. The original fixed recipes preserve their printed compositions. |
| `generatedCardIds` | Reed Stalker is available through Shape Belt. Twin Golem, Titan Golem, Flame Dragon and Sword Queen have permanent named paths. Both original starting recipes exclude these match-only definitions. |

Named ordinary creation and bounded deck replacement use the verified target IDs of the individual effects. The general transformation pool contains all 244 ordinary creature IDs and excludes the current permanent definition from each selection. The registry keeps the five named forms and eleven reserved Specials outside ordinary rewards and Player deckbuilding. [Playable registry](../../playable-catalog.js) · [General transformation pool](../../general-creature-pool.js)

Profile storage continues to hold quantities and recipes by stable ID. Restoring a profile retains its records. A saved deck containing an unavailable card remains editable and is ineligible for a match until corrected. [Profile](../../profile.js) · [Match deck validation](../../match-deck.js)

## Registering a card after implementation

Use the master entry for printed presentation and restrictions. Resolve named targets to IDs with the reference index and apply the specific ruling in the GDD. Keep executable registrations in the rule modules. Existing equipment registrations supply structured attack, health, and scroll parameters, and movement statuses share roll and duration handlers. Extend those patterns by binding stable card IDs to a reusable handler and an explicit parameter record. [Equipment](../../equipment.js) · [Movement status](../../movement-status.js) · [Combat](../../combat.js) · [Spell rules](../../rules.js)

Once the complete behavior and referenced dependencies are verified, add the supported definition to the appropriate registration group in the playable loader. The groups allow eligible cards to enter their intended runtime pools without editing the fixed recipes. Run `npm run validate:catalog` and the applicable game regressions. [Agent workflow](../../AGENTS.md#expanding-playable-cards)
