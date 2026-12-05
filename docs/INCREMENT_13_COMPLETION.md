# Increment 13 completion

## Implementation

Gate B adds six ordinary creatures after D4. The four Stones have Defensive. Coal Golem and Pyre Hound use the owner rulings recorded in the rules overrides. [Owner rulings](RULES_OVERRIDES.md#phase-34-owner-rulings) · [Definitions](../assets/power-crystals-expansion-u.json)

| ID | Card | Rarity | Cost / Tithe | Shared rule |
| --- | --- | --- | ---: | --- |
| `card_5` | Hush Stone | Uncommon | 50 / 75 C | Check active sources when a new After combat or On defeat effect becomes eligible. Preserve already eligible events and legal Hit and On victory effects. |
| `card_21` | Sanctuary Stone | Uncommon | 60 / 90 C | Prevent selection by targeted player instant effects before commitment or private disclosure. Apply the documented cleansing exceptions. Spell Guard retains its after-payment cancellation timing. |
| `card_38` | Solitude Stone | Uncommon | 70 / 105 C | Check permanent definition IDs for normal summon, invasion from hand, hand exchange, Ambush and Substitute. An exchange excludes its outgoing creature. |
| `card_43` | Renewal Stone | Rare | 50 / 100 C | After Poison and confirmed death consequences, grant one regeneration to each eligible survivor. Full-Health regeneration qualifies for Blight Knife. |
| `card_70` | Coal Golem | Rare | 60 / 120 C | Count owned Fire at combat preparation. Use a separate immediate pre-destruction Fire census for a spell or activation award. Requires one owned Fire territory and forbids Water placement. |
| `card_83` | Pyre Hound | Common | 80 / 80 C | Halve outgoing physical damage against Water affinity. Combine distinct modifiers before rounding. |

The global source census follows the board and the permanent identities of occupants, including eligible replacements and combat relocations. Temporary combat identities are used for combat abilities and predicates. [Deployed sources](../deployed-effects.js) · [Combat](../combat.js) · [Deployment](../creature-deployment.js) · [Destruction](../destruction.js)

## Verification

Gate B catalog validation passed at 467 ordinary definitions, with 242 creatures, 76 items and 149 spells. The focused gate run passed 544 cases, including Gate A, the new global and damage cases, catalog availability, both fixed recipes and profile checks. Both participants use the shared rule paths in these tests. The final replay, production and autonomous comparisons are in the consolidated report. [Global cases](../scripts/expansion-phase34-globals.test.mjs) · [Damage and destruction cases](../scripts/expansion-phase-34-coal-golem-pyre-hound.test.mjs) · [Final verification](PHASE_34_FINAL_COMPLETION.md#verification)
