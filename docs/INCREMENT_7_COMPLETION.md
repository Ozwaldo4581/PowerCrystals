# Increment 7 completion report

Power Crystals now has **339 ordinary playable cards**. Increment 7 activates all 24 cards projected in the latest coverage report. The original 27 also included Mender, Goblin Chief and Watch Stone, which shipped in Increment 3. Review of the full 487-card catalog found no further ordinary cards whose complete rules became available in this increment. Development and comparisons started from merged Prompt 33E (`c3ba077`). [Implementation status](CARD_IMPLEMENTATION_STATUS.md#prompt-33f-activation) · [Machine-readable coverage](catalog/implementation-coverage.json)

| Ordinary pool | Creatures | Items | Spells | Common | Uncommon | Rare | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Added in Increment 7 | 22 | 0 | 2 | 8 | 12 | 4 | 24 |
| Playable total | 158 | 50 | 131 | 135 | 114 | 90 | 339 |

## Activated cards

Each card appears under its primary unlock. Tithe Stone uses the deployed-source census and the card-price quote. [Card definitions and activation routes](CARD_IMPLEMENTATION_STATUS.md#prompt-33f-activation)

| Mechanics group | Cards |
| --- | --- |
| Normal entry Status and Quick action (14) | Brass Owl (`card_10`), Raider (`card_62`), Spark Fairy (`card_77`), Land Broker (`card_101`), Snake Witch (`card_127`), Dreamkeeper (`card_130`), Salt Witch (`card_140`), Wayfarer (`card_165`), Sleepy Sloth (`card_167`), Healer Fungus (`card_169`), Shellback (`card_177`), Earth Shaper (`card_179`), Toll Badger (`card_192`), Snare Beetle (`card_200`) |
| Narrow deployed-source gates (7) | Bounty Stone (`card_8`), Ward Stone (`card_9`), Silence Stone (`card_15`), Gate Stone (`card_20`), Stride Stone (`card_25`), Bedrock Stone (`card_27`), Anchor Stone (`card_28`) |
| Card-cost modifiers (3) | Tithe Stone (`card_26`), Free Summons (`card_344`), Double Cost (`card_476`) |

## Shared gameplay

- Normal hand summon, hand exchange and a successful normal landing invasion use the same entry hook. Snake Witch applies Long March, Dreamkeeper applies Land Ward, Salt Witch applies Heavy Toll and Snare Beetle applies Snare. Each uses the occupied territory's normal status slot, clock and source attribution. A new entry first clears the outgoing status. Dreamkeeper separately checks the combat territory at preparation for its conditional Health bonus. [Entry actions](../entry-actions.js) · [Shared statuses](../shared-status.js) · [Combat preparation](../combat-preparation.js)
- Quick action offers one improvement, terrain change, creature move or activation from the newly occupied tile. The participant can decline. The command uses normal prices, gates and targets. Exchange Creature is excluded. The immediate allowance is consumed before resolving equipment, combat, bankruptcy, debt or overflow continuations. The normal placement continues to use the turn's one board action. Generated placement and ordinary creature movement use their existing paths. [Rules](../rules.js) · [Session](../session.js)
- The live census reads current occupied creatures and reports their spaces and controllers. Identical global sources yield one effect. Bounty Stone changes the normal turn-start draw, Ward Stone reduces eligible magical damage, and Gate, Silence, Anchor and Bedrock Stones supply distinct gates. Stride Stone provides the normal 4–6 roll distribution. Watch Stone and deployed combat stat modifiers use the preparation snapshot. The Inspector displays their active sources, and the Rival evaluates their benefits and restrictions from public state. [Deployed effects](../deployed-effects.js) · [Rule gates](../status-rule-gates.js) · [Rival evaluator](../rival-evaluator.js)
- All applicable hand-card uses begin with the printed crystal cost and use the same quote for previews, legality, Rival decisions and payment. Tithe Stone applies 1.5× to Uncommon and 2× to Rare or Special. Double Cost applies 2× to affected creature and item cards, including Creature assist. Distinct multipliers combine before rounding down. Free Summons applies last when a deployed creature of either controller has a strictly higher printed base cost. Base arrival ends both player statuses. Terrain and additional discard checks, activated prices and concealed equipment choices remain separate from crystal pricing. [Card costs](../card-costs.js) · [Equipment](../equipment.js) · [Price presentation](../card-price-view.js)
- Each Player victory still grants nine uniform draws with replacement from the ordinary pool. All new IDs can be earned and used in a saved deck. Version 1 storage, existing collection quantities, selected decks, reward history and both original fixed recipes carry forward. [Catalog and profile tests](../scripts/expansion-catalog.test.mjs)

## Deferred cards and next increment

| Cards or systems | Dependency |
| --- | --- |
| Coal Golem and Pyre Hound | Existing source holds |
| Timed Bounty | Source-controller attribution for pre-strike deaths, including hostile Health suppression |
| Web Spider, Phantom, Doom Giant and Sword Maiden | Paralysis, paid immunity, armed Death Sentence or evolution respectively |
| Sanctuary Stone | Complete instant target classification across direct and nested hand, share and creature selections |
| Solitude Stone | Source decision on exchange and non-summon placement |
| Hush Stone and Renewal Stone | Ordered event eligibility, suppression and regeneration |
| Cart Ride and Nudge | Spell-driven movement combat and spell-phase continuation |
| Transformations, revival, private pile inspection, Special and generated availability | Their documented later systems or separate eligibility |

Increment 8 is next for bounded combat follow-ups. It covers immediate Hit adjustments and survivor, territory, hand or end-status effects. Keep Timed Bounty gated on verified source attribution. [Increment 8 plan](CARD_EXPANSION_PLAN.md#8-complete-bounded-combat-follow-ups)

## Deterministic verification

`npm run test:expansion` passed **1,091 tests**, up from 965 in Prompt 33E. The new coverage includes 48 entry and Quick action scenarios, 14 card-specific activation and passive scenarios, 17 deployed-effect scenarios, 19 price scenarios, three Rival scenarios and 25 catalog and profile scenarios. The tests exercise every addition with both participants and cover source and status boundaries, legal and illegal continuations, modifiers and exactly-once commitments. [Entry actions](../scripts/expansion-entry-actions.test.mjs) · [Printed abilities](../scripts/expansion-entry-card-abilities.test.mjs) · [Global effects](../scripts/expansion-deployed-effects.test.mjs) · [Costs](../scripts/expansion-card-costs.test.mjs) · [Rival](../scripts/expansion-entry-rival.test.mjs) · [Catalog and profiles](../scripts/expansion-catalog.test.mjs)

Catalog validation checked all 487 master definitions, 367 indexed references, 339 enabled ordinary cards, printed costs and restrictions, handler registration and both fixed recipes. Vite 7.3.8 built the production game and fixture pages with 167 modules. `git diff --check` passed. The local production preview returned HTTP 200.

## Chromium regression

| Production check | Merged Prompt 33E | Prompt 33F |
| --- | ---: | ---: |
| Regression runner, 32 suites | 524 passed, 18 failed | 524 passed, same 18 failed |
| Standalone layout | 23 passed, 3 failed | 23 passed, same 3 failed |
| Standalone inspection | 68 passed | 68 passed |
| Standalone deployment | 4 passed | 4 passed |
| Layered combat, desktop and portrait | 12 passed | 12 passed |
| Carried-forward targeted production smoke | 12 passed | 12 passed |
| Increment 7 targeted production smoke | — | 10 passed |
| Direction-choice and reward/profile browser fixtures | 4 prior-increment cases passed | 4 Increment 7 cases passed |

Chromium 156.0.8078.79 reproduced the same named cases and failure assertions, accounting for generated instance IDs. It reported zero uncaught page errors. The 18 failures cover the Rival overflow fixture's missing assertion helper, four legacy summon assertions, command and debt economy assertions, three battle presentation cases, Creature assist preference, movement status counters, token-movement phase, two collection cases, deck-selection menu and two audio assertions. The three layout failures concern seventh-hand-slot fit and discard controls at 1280×720 and 1920×1080, and the long turn prompt at 1920×1080. Separate manual checklists were outside this run. [Verification runner](../verification.html) · [Prompt 33E report](INCREMENT_6_COMPLETION.md#verification)

The 12 carried-forward cases exercised Roll 0, tied Waypoint Jump and checkpoint credit, Reverse Step, remote Bolt Tower, Lynx movement and Long March. The 10 new cases exercised Brass Owl Quick action and Anchor Stone restrictions, Raider decline, combined Tithe Stone and Free Summons pricing with Snare Beetle's required discard and entry Status, Stride Stone rolls, and Bounty Stone overflow from eight cards to six. Each group ran on desktop and mobile portrait. The separate fixtures verified direction selection and Base victory rewards with nine duplicate Brass Owls, preservation of a saved selection and prior reward, and reload. The targeted checks prepared isolated browser fixture states and used the production interface and gameplay handlers. Play, pass, roll, cancel and confirm concession, and rematch passed at desktop and both mobile orientations.

## Fixed-deck comparison

The same legal-action Player policy played the production Rival on 100 seeds from each starting seed. The fixed recipes remained identical. The Node replay comparison matched all 200 winners, ending reasons, round and operation counts, action totals, final power and state, logs, combat records and destruction histories. A raw render-frame comparison found new source space IDs and property ordering in deployed combat snapshot records. Once those fields and generated match and instance IDs and run-relative landing identifiers were normalized, every render frame matched. The production Chromium runs agreed with both the browser baseline and the Node results on all reported per-match metrics. All 200 matches passed the audit and finished at Base. [Simulation policy](../match-simulation.js) · [Simulation audit](../simulation-audit.js)

| Start seed | Matches | Prompt 33E Player / Rival / draw | Prompt 33F Player / Rival / draw | Ending reasons |
| --- | ---: | ---: | ---: | --- |
| `20270701` | 100 | 2 / 98 / 0 | 2 / 98 / 0 | 100 Base in each revision |
| `4294967246` | 100 | 4 / 96 / 0 | 4 / 96 / 0 | 100 Base in each revision |

## Expansion simulations

Six temporary 50-card decks each use 24 creatures, eight items and 18 spells. Two copies of each new ID are distributed by kind across the recipes. Each batch uses all 30 directed pairings eight times. The exploratory Player policy samples legal actions and chooses a legal Quick command 80% of the time when one is available. The Rival uses the production public-information evaluator. All 480 matches passed the audit and ended at Base. [Expansion simulation](../scripts/simulate-expansion-f.mjs)

| Start seed | Matches | Player wins | Rival wins | Draws | Additions played by Player / Rival |
| --- | ---: | ---: | ---: | ---: | ---: |
| `20270701` | 240 | 0 | 240 | 0 | 24 / 23 |
| `4294967246` | 240 | 2 | 238 | 0 | 24 / 24 |

Both participants drew all 24 cards, fought with all 22 new creatures, applied all four entry statuses and deployed all eight new global sources in each batch. Both used and declined Quick action with each of its ten sources and moved 14 distinct additions. The Rival skipped Free Summons in the first batch and cast it in the second. Across both batches the Player used all nine new activated abilities and the Rival used seven. Deterministic scenarios exercised Snake Witch and Shellback activations for both participants. Global-source telemetry records observed deployment. Focused tests verify each actual rule effect and its scope. [Printed ability scenarios](../scripts/expansion-entry-card-abilities.test.mjs) · [Deployed-effect scenarios](../scripts/expansion-deployed-effects.test.mjs)
