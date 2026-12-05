# Increment 14 completion

## Implementation

Gate C completes ordinary activation. Its four sources use the complete 244-ID ordinary creature pool. The authoritative rules exclude the current permanent definition and commit one uniform match RNG selection per resolving source. Catalog construction requires all four registrations together with the full creature cohort. Selection ignores collection ownership. [Pool manifest](../general-creature-pool.js) · [Catalog validation](../scripts/validate-catalog.mjs) · [GDD Addendum B3](Power_Crystals_GDD_v1_2.md#b3-transformations-copies-and-generated-cards)

| ID | Card | Rarity | Cost / Tithe | Shared rule |
| --- | --- | --- | ---: | --- |
| `card_3` | Chaos Spawn | Common | 10 / 10 C | A temporary transformation at the intrinsic combat layer. |
| `card_48` | Skinwalker | Rare | 10 / 20 C | Pay 50 C to activate a permanent evolution. |
| `card_301` | Shifter Ring | Common | 0 / 0 C | A temporary transformation from the surviving eligible equipment slot. |
| `card_425` | Shapeshift | Rare | 80 / 160 C | Permanently transform a selected creature and discard one other hand card as part of casting. |

Combat applies intrinsic, player and equipment forms in order. Temporary forms preserve the underlying identity and persistent Health accounting. Permanent evolution and transformation retain controller, instance and terrain, reset printed stats and clear territory status. The displayed combat and board effects read the committed records. Dragon Egg and Wall Shape keep their independent finite forms. [Combat preparation](../combat-preparation.js) · [Permanent transformations](../creature-transformations.js) · [Definitions](../assets/power-crystals-expansion-v.json)

Gate D registers War Lion, Doomsayer, Rain Nymph, Emberquake, Storm Insight, Half Ransom, Ember Treasury and Storm Ruin for explicit Rival recipes. The ordinary catalog stays at 471 and the match registry reaches 487. [Special definitions](../assets/power-crystals-rival-only.json) · [Final activation roster](PHASE_34_FINAL_COMPLETION.md#catalog-reconciliation)

## Verification

The catalog gate compares the runtime manifest and registered ordinary definitions with the exact GDD master set and checks each runtime definition and handler. Focused tests measure RNG mapping, transformed identities, current-slot equipment, permanent results, combat exits and forecast purity. Reserved fixtures cover legal pricing, casting conditions, exact repeated effects and deck eligibility. See the consolidated report for exact test counts, browser results and committed-effect coverage. [Final verification](PHASE_34_FINAL_COMPLETION.md#verification)
