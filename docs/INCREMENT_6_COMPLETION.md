# Increment 6 completion report

Power Crystals now has **315 ordinary playable cards**. Increment 6 adds **45** cards, including all 42 projected cards that were still pending. All Roll 1, Checkpoint Pass, Far Command and Quick Command shipped in Increment 5. Cutthroat, Storm Lord and Rune Mage joined this release after review of the remaining catalog. [Implementation status](CARD_IMPLEMENTATION_STATUS.md#prompt-33e-activation) · [Machine-readable coverage](catalog/implementation-coverage.json)

| Ordinary pool | Creatures | Items | Spells | Common | Uncommon | Rare | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Added in Increment 6 | 33 | 0 | 12 | 12 | 14 | 19 | 45 |
| Playable total | 136 | 50 | 129 | 127 | 102 | 86 | 315 |

## Activated roster

Each card is listed under its primary unlock. Sky Llama and Wind Steed also use the activated-ability engine. [Full card definitions](Power_Crystals_GDD_v1_2.md#addendum-c--complete-master-card-list)

| Mechanics | Added cards |
| --- | --- |
| Zero movement and transportation (8) | Vacant Jump (`card_363`), Earth Jump (`card_375`), Roll 0 (`card_388`), Water Jump (`card_403`), Fire Jump (`card_415`), Air Jump (`card_423`), Waypoint Jump (`card_463`), Base Recall (`card_480`) |
| Direction changes and forced stops (3) | Water Horse (`card_126`), Reverse Step (`card_332`), Snare (`card_429`) |
| Targeted activations and remote commands (26) | Iron Dragon (`card_2`), Market Doll (`card_12`), Land Wraith (`card_44`), Ember Shell (`card_66`), Door Spirit (`card_74`), Hearth Spirit (`card_75`), Ash Imp (`card_82`), Pyre King (`card_84`), Ember Fiend (`card_85`), Queen Bee (`card_86`), Cinder Drake (`card_92`), Storyteller (`card_98`), River Beast (`card_104`), Page Moth (`card_113`), Shaman (`card_134`), Swamp Hexer (`card_143`), Stone Dragon (`card_163`), Herbalist (`card_164`), **Cutthroat** (`card_194`), Cloud Tinker (`card_198`), Bolt Tower (`card_202`), Storm Dragon (`card_211`), **Storm Lord** (`card_212`), Hexer (`card_236`), Forge Giant (`card_243`), **Rune Mage** (`card_248`) |
| Creature movement ranges and swaps (8) | Lynx (`card_150`), Grove Nymph (`card_157`), Sky Llama (`card_207`), Wind Steed (`card_223`), Raven Monk (`card_231`), Sky Wyvern (`card_237`), Swap Allies (`card_437`), Long March (`card_457`) |

Cutthroat reuses explicit destruction and return-to-hand rules. Storm Lord reuses share-unit mandatory debt and the existing combat preparation engine. Rune Mage combines Spell Guard with deployed spell-target immunity and Scroll Critical Hit. [Activated ability definitions](../activated-abilities.js)

## Shared gameplay

- Rolled paths, zero results, jumps and forced relocation now use the same movement and arrival rules. Zero resolves the current space once. Own-turn transportation checks its destination and can collect a checkpoint, complete a qualified lap, win at Base or open the Exchange. Inactive relocation clears applicable until-Base status without granting its recipient an arrival benefit. Exchange remains landing-only.
- Movement keeps the die result, continuing direction and committed route distinct. Reverse Step is temporary. The direction picker previews each allowed route before commitment. Snare and an opposing Water Horse on Water can end a route early. The token animation follows the committed route to its resulting landing.
- Activation quotes apply the printed ability cost, ownership and command eligibility, target protections and stale-target checks. The same rule checks serve the Player, Rival and interface. Effects reuse existing board, status, hand and economy operations. Mandatory decisions resume through the normal debt, discard and combat paths. Remote command widens the eligible origin territories and spends the same normal board action.
- Creature moves apply the range, terrain, ownership and invasion rules before commitment. Special spaces count as circuit edges where the range permits traversal and can never be creature destinations. A move vacates and resets its origin, clears the applicable status and leaves both participant tokens in place. Movement invasions reuse combat settlement and create no landing toll.
- Victory rewards still draw exactly nine cards per Player win, uniformly and with replacement from the eligible ordinary pool. All 45 new cards participate in rewards and deckbuilding. The existing profile key, collections, selected decks, completed reward records and both fixed recipes carry forward. [Rules and overrides](RULES_OVERRIDES.md#movement-arrival-and-commands) · [Profile behavior](../README.md#persistent-storage)

## Deferred cards

| Cards or mechanic | Dependency |
| --- | --- |
| Coal Golem, Pyre Hound | Existing source holds |
| Timed Bounty | Source-controller attribution for qualifying pre-strike combat defeats |
| Brass Owl, Snare Beetle, Snake Witch | Scheduled normal-entry Quick action or Status dispatch, including cases where the movement effect itself now exists |
| Cart Ride, Nudge | Spell-caused movement combat and continuation to the correct spell phase |
| Priest, Oracle, Alchemist | Equipment-conflict protection, ordered on-defeat effects and the complete Paralysis lifecycle, respectively |
| Remaining later cards | Scheduled transformations, revival, private pile inspection, ordered combat and substantial global effects |

Special cards and generated forms retain their separate availability rules. Increment 7 is next. It covers entry actions, selected deployed-source gates and price rules. [Expansion plan](CARD_EXPANSION_PLAN.md#7-wire-entry-actions-global-gates-and-price-rules)

## Verification

| Check | Prompt 33D | Increment 6 |
| --- | ---: | ---: |
| Node deterministic expansion tests | 774 passed | 965 passed |
| Chromium production runner, 32 suites | 524 passed, 18 failed | 524 passed, same 18 failed |
| Separate production layout | 23 passed, 3 failed | 23 passed, same 3 failed |
| Separate production inspection | 68 passed | 68 passed |
| Separate production deployment | 4 passed | 4 passed |
| Layered combat view in desktop and portrait | 12 passed | 12 passed |

The deterministic suites cover every newly activated card through both participants, including both roles for movement arrivals and stops, shared command eligibility, status protections, combat settlement, reward eligibility and saved profiles. Session tests replay captured callbacks around transportation, Exchange, enemy landing and direction choice. Rival tests verify public-only forecasts and legal action quotes. [Movement and arrivals](../scripts/expansion-movement-arrival.test.mjs) · [Creature movement](../scripts/expansion-creature-movement.test.mjs) · [Activated abilities](../scripts/expansion-activated-abilities.test.mjs) · [Session continuations](../scripts/expansion-transport-session.test.mjs) · [Rival forecasts](../scripts/expansion-movement-rival.test.mjs) · [Catalog and profiles](../scripts/expansion-catalog.test.mjs)

Catalog validation checked all 487 GDD definitions, the playable and reward pools, handler registration and both 50-card recipes. Vite 7.3.8 built the production game and verification pages with 163 modules. `git diff --check` passed. Chromium 156 reported zero uncaught page errors.

Twelve targeted production smoke checks passed across desktop and mobile portrait. They exercised Roll 0, Waypoint ties and destination highlights, reverse wraparound, remote Bolt Tower targeting, extended Lynx movement and Long March. Four separate browser fixture runs passed for direction selection and a Base victory that awarded nine copies of a newly eligible card, retained the prior reward, and preserved the selected deck across reload. Launch, concession cancellation, concession and rematch passed on desktop, mobile portrait and mobile landscape. The independent manual checklists remain unexecuted.

The 18 named regression failures matched the clean Increment 5 checkout. They concern a missing assertion helper in the Rival overflow fixture, four legacy summon expectations, a command economy snapshot, one debt income expectation, three combat presentation controls, an assist tie expectation, a movement-status counter assertion, a token-movement phase expectation, two collection checks, a deck-selection menu expectation and two audio checks. The three known layout failures concern fitting the seventh hand slot and discard controls at 1280×720 and 1920×1080 and the long turn prompt at 1920×1080. [Verification runner](../verification.html) · [Prior regression notes](../PROJECT_NOTES.md#prompt-33d--shared-statuses-and-rule-gates)

## Seeded simulations

The fixed-recipe comparison used the seeded legal Player policy against the production Rival. Node and production Chromium agreed on all 200 current per-seed results. Comparing those results with clean Prompt 33D, all winners and ending reasons agreed and 194 of 200 complete per-seed records matched. The other six first diverged when the Rival evaluated Sprint or Drag under the extended route forecast. All matches ended at Base and passed the simulation audit.

| Fixed recipes | Matches | Player wins | Rival wins | Draws |
| --- | ---: | ---: | ---: | ---: |
| Seed `20270701` | 100 | 2 | 98 | 0 |
| Seed `4294967246` | 100 | 4 | 96 | 0 |

The expansion simulations used six temporary 50-card decks with 24 creatures, eight items and 18 spells per deck. Each carried five or six new creatures and two new spells. Each batch included all 30 ordered pairings of distinct recipes eight times, with the Player sampling legal options for coverage against the production Rival's public board, economic and combat evaluation. All 480 matches passed the simulation audit. [Player policy](../match-simulation.js) · [Increment 6 deck generator and telemetry](../scripts/simulate-expansion-e.mjs)

| Expansion seed | Matches | Player wins | Rival wins | Draws | New cards played, Player / Rival |
| --- | ---: | ---: | ---: | ---: | ---: |
| `20270701` | 240 | 3 | 237 | 0 | 45 / 45 |
| `4294967246` | 240 | 0 | 240 | 0 | 45 / 45 |

In both batches, each participant drew and played all 45 additions and fought with all 33 new creatures. Across the two batches, each moved 29 distinct new creatures through ordinary commands. The Player used 26 of the 28 new activated abilities and the Rival used 19. The Player did not activate Cutthroat or Storm Lord. The Rival did not activate Market Doll, Door Spirit, Hearth Spirit, Ash Imp, Cinder Drake, Shaman, Cutthroat, Cloud Tinker or Rune Mage. Deterministic scenarios exercised each of those abilities with both participants. [Focused ability tests](../scripts/expansion-activated-abilities.test.mjs)

The initial run drew Long March without the Rival casting it. The evaluator now values newly legal vacant destinations through the normal movement quote. It also accounts for the known Killer Bee that Queen Bee creates. The final batches observed both actions without changing the batch win totals.

### Increment 5 asymmetry

Clean reruns reproduced **4 Player wins and 236 Rival wins**, then **1 Player win and 239 Rival wins**. Each of six temporary 50-card recipes contained 24 creatures, eight items and 18 spells. Each included two newly available creatures and six newly available spells. Older definitions filled the other 42 copies. Every ordered pair of distinct recipes was used eight times per batch.

The exploratory Player policy casts a random legal spell on 75% of opportunities, attempts a random legal invasion on 72% of eligible enemy landings, and prioritizes a legal summon before sampling commands. The production Rival compares spending, payoff, defenses and combat outcomes. Across 200 fixed matches, the Player cast 1,629 spells, invaded 1,418 times, improved 626 territories and entered liquidation 613 times. The Rival cast 709 spells, invaded 865 times, improved 1,345 territories and liquidated 116 times.

| Clean Increment 5 control | Player wins | Rival wins | Draws |
| --- | ---: | ---: | ---: |
| Original fixed recipes | 6 | 194 | 0 |
| Original recipes swapped | 1 | 199 | 0 |
| Starter recipe on both sides | 1 | 199 | 0 |
| Rival recipe on both sides | 3 | 197 | 0 |

The skew persisted with identical recipes. These controls support the coverage-policy explanation and found no rules-audit failure linked to the asymmetry. The win rates measure these policies under the test conditions. [Investigation notes](../PROJECT_NOTES.md#increment-5-simulation-investigation)
