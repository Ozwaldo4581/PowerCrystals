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

`implementation-coverage.json` records the engine audit for each stable ID, including existing support, missing requirements, availability, shared groups and the proposed release increment. Its initial projection preserves the original estimates. The remaining candidate counts use the current pending rows with the source holds counted separately. [Coverage JSON](implementation-coverage.json) · [Expansion plan](../CARD_EXPANSION_PLAN.md)

The v1.2 companion spreadsheet and name-conversion key mentioned in the Word document were unavailable. The complete GDD supplies the current definitions, names, rulings, and both recipes. The v1.1 workbook and alternate-name data remain available for historical comparisons. [Source record](../Power_Crystals_GDD_v1_2.md#source-record-and-version-notes) · [Historical design references](../historical/README.md)

## Playable definitions and eligibility

The browser loads the 32 approved foundation definitions and both original 50-card recipes. The expansions add 54 ordinary definitions in Prompt 33A, 70 in Prompt 33B, 66 in Prompt 33C, 48 in Prompt 33D, 45 in Prompt 33E, 24 in Prompt 33F, 25 in Prompt 33G, 26 in B1, ten in B2, eight in B3, eleven in B4, two in B5, four in C1–C2, thirteen in C3 and six in C4. Single-affinity runtime cards keep their `element` field. Dual-affinity runtime cards use the `affinities` array. The catalog validator checks the full master data and reference index. [Fixed definitions and recipes](../../Power_Crystals_Fixed_Decks.json) · [Prompt 33A definitions](../../assets/power-crystals-expansion-a.json) · [Prompt 33B definitions](../../assets/power-crystals-expansion-b.json) · [Prompt 33C definitions](../../assets/power-crystals-expansion-c.json) · [Prompt 33D definitions](../../assets/power-crystals-expansion-d.json) · [Prompt 33E definitions](../../assets/power-crystals-expansion-e.json) · [Prompt 33F definitions](../../assets/power-crystals-expansion-f.json) · [Prompt 33G definitions](../../assets/power-crystals-expansion-g.json) · [B1 ordinary definitions](../../assets/power-crystals-expansion-h.json) · [B2 ordinary definitions](../../assets/power-crystals-expansion-i.json) · [B3 ordinary definitions](../../assets/power-crystals-expansion-j.json) · [B4 ordinary definitions](../../assets/power-crystals-expansion-k.json) · [B5 ordinary definitions](../../assets/power-crystals-expansion-l.json) · [C1–C2 ordinary definitions](../../assets/power-crystals-expansion-m.json) · [C3 ordinary definitions](../../assets/power-crystals-expansion-n.json) · [C4 ordinary definitions](../../assets/power-crystals-expansion-o.json) · [Rival-only definitions](../../assets/power-crystals-rival-only.json) · [Generated definitions](../../assets/power-crystals-generated.json) · [Implementation status](../CARD_IMPLEMENTATION_STATUS.md)

| Runtime output | Use |
| --- | --- |
| `cardsById` | Definitions available to the match rules and presentation. |
| `deckCardsById` | Ordinary registered cards available for the collection and Player deckbuilding. The editor, selection dialog, and match start use this eligibility alongside ownership and deck size. |
| `rewardCardIds` | The 444 ordinary IDs, with the foundation IDs first. A Player victory samples nine times with replacement at equal odds. |
| `rivalOnlyCardIds` | Fire Lily is supported for explicit Rival recipe inclusion. Both original recipes remain as printed. |
| `generatedCardIds` | Reed Stalker is available through Shape Belt. Twin Golem, Titan Golem, Flame Dragon and Sword Queen have permanent named paths. Both original starting recipes exclude these match-only definitions. |

Named ordinary creation and bounded deck replacement only draw from the verified target IDs of the individual effects. The game has no general random generation or transformation pool. Future effects must construct eligibility from supported definitions and the source ruling for that effect. A Special entry needs an explicit Rival recipe or named generation path as defined in the GDD. The registry keeps both classes outside ordinary rewards and Player deckbuilding. [Playable registry](../../playable-catalog.js)

Profile storage continues to hold quantities and recipes by stable ID. Restoring a profile retains its records. A saved deck containing an unavailable card remains editable and is ineligible for a match until corrected. [Profile](../../profile.js) · [Match deck validation](../../match-deck.js)

## Registering a card after implementation

Use the master entry for printed presentation and restrictions. Resolve named targets to IDs with the reference index and apply the specific ruling in the GDD. Keep executable registrations in the rule modules. Existing equipment registrations supply structured attack, health, and scroll parameters, and movement statuses share roll and duration handlers. Extend those patterns by binding stable card IDs to a reusable handler and an explicit parameter record. [Equipment](../../equipment.js) · [Movement status](../../movement-status.js) · [Combat](../../combat.js) · [Spell rules](../../rules.js)

Once the complete behavior and referenced dependencies are verified, add the supported definition to the appropriate registration group in the playable loader. The groups allow eligible cards to enter their intended runtime pools without editing the fixed recipes. Run `npm run validate:catalog` and the applicable game regressions. [Agent workflow](../../AGENTS.md#expanding-playable-cards)
