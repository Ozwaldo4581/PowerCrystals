# Increment 8 completion report

Prompt 33G adds **25 ordinary cards** to Power Crystals, bringing the catalog to **364**. The workspace was fast-forwarded to the merged Increment 7 baseline (`5376760`) before implementation. The original plan listed 23 candidates. Centaur Archer shipped in Increment 4, and Timed Bounty remains deferred. Four additional cards reuse the bounded mechanics in this release. [Exact activation roster](CARD_IMPLEMENTATION_STATUS.md#prompt-33g-activation) · [Machine-readable coverage](catalog/implementation-coverage.json)

| Catalog | Creatures | Items | Spells | Common | Uncommon | Rare | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Prompt 33F | 158 | 50 | 131 | 135 | 114 | 90 | 339 |
| Increment 8 additions | 17 | 4 | 4 | 11 | 5 | 9 | 25 |
| Prompt 33G | 175 | 54 | 135 | 146 | 119 | 99 | 364 |

| Roster | Cards |
| --- | --- |
| Planned creatures | Fire Demon (`card_61`), Summoner (`card_71`), Clay Golem (`card_81`), Gulp Whale (`card_110`), Mushroom (`card_120`), Gold Slime (`card_121`), Merman (`card_145`), Grove Warden (`card_168`), Poison Cap (`card_188`), Sapper (`card_210`), Doom Giant (`card_215`), Iron Eater (`card_222`), Temptress (`card_228`), Mist Stalker (`card_235`) |
| Planned items | Wither Needle (`card_270`), Drain Ring (`card_303`), Harvest Plow (`card_306`) |
| Planned spells | Hunger Curse (`card_337`), Growth Curse (`card_416`), Mass Poison (`card_422`), Death Sentence (`card_447`) |
| Additional releases | Dusk Wight (`card_63`), Blood Midge (`card_116`), Venom Troll (`card_166`), Doom Necklace (`card_268`) |

## Shared gameplay

- Each physical strike checks its own actual damage before applying an immediate Hit effect. Temptress changes the opposing creature's combat Attack. Drain Ring changes permanent Attack and removes its contribution from later strikes. Dusk Wight and Venom Troll apply statuses through the same combat status slot. Blood Midge uses the match's random hand destruction while the Rival estimates only from public state. [Combat](../combat.js) · [Hit and survivor effects](../combat-followups.js) · [Rival evaluator](../rival-evaluator.js)
- The hostile stage applies Poison to exposed B, using permanent Max Health and preserving S, T and L. It resolves eligible hostile effects as a batch before confirming their deaths and before regeneration. Surviving creatures resolve their ordinary effects before surviving equipment. Pre-existing Death Sentence is checked against the live status slot and follows ordinary effects. Wither Needle waits for the next battle, and Doom Giant's entry Status begins after successful placement. Doom Necklace uses the same late stage for its equipped wearer's destruction. [Hostile combat status rules](../combat-hostile-status.js) · [Normal entry](../entry-actions.js) · [GDD sequence](Power_Crystals_GDD_v1_2.md#after-combat-resolution)
- Stat mutations preserve persistent injury and use the actual capped Max Health gain. Lethal Clay Golem loss records one death. Merman and Iron Eater consult reveal facts. Returns honor the exact committed card and the item-specific hand destination before the general Centaur Archer deck destination. Hand destruction and equipment consumption do not count as creature destruction. [Combat](../combat.js) · [Permanent stats](../permanent-stats.js) · [Destruction](../destruction.js)
- The combat territory keeps its level through staged changes and uses the final survivors for ownership and vacancy. Level effects use the 1–5 limits and applicable land protections. Landing toll uses the actual final defender and territory. Movement invasion leaves the acting player's token in place and carries no landing toll. The combat result shows committed frames and remains open for manual dismissal. A draw can ask either participant to reduce its hand to six and resume the original continuation. [Combat](../combat.js) · [Rules](../rules.js) · [Combat view](../combat-view.js) · [Session](../session.js)
- The ordinary reward pool includes all 25 new IDs. A Player victory earns nine uniform draws with replacement. The version 1 profile, stable deck IDs, existing reward records, and both fixed 50-card recipes carry forward. [Catalog and profile tests](../scripts/expansion-catalog.test.mjs) · [Runtime catalog](../playable-catalog.js)

## Verification

`npm run test:expansion` passed **1,221 tests** with zero failures, 130 more passes than Prompt 33F. The focused fixtures cover both participants, physical-hit qualification and consecutive strikes, permanent versus combat-only changes, equipment identity and overflow, status ordering, lethal settlement, and the supported Rival paths. [Rival fixtures](../scripts/expansion-combat-followups-rival.test.mjs) · [Combat hand continuation](../scripts/expansion-combat-hand.test.mjs) · [Combat settlement](../scripts/expansion-combat-settlement.test.mjs)

Catalog validation passed for all 487 definitions, 367 indexed references, 364 ordinary registrations, and both fixed recipes. All 344 catalog and profile tests passed, including reward sampling and deck eligibility for each new ID and loading a saved Increment 7 profile. Vite 7.3.8 built 170 modules. [Catalog validation](../scripts/validate-catalog.mjs) · [Catalog and profile tests](../scripts/expansion-catalog.test.mjs)

### Chromium regression and production checks

| Production check | Merged Prompt 33F | Prompt 33G |
| --- | ---: | ---: |
| Regression runner, all 32 suites | 524 passed, 18 failed | 524 passed, same 18 failed |
| Layout | 23 passed, 3 failed | 23 passed, same 3 failed |
| Inspection, two desktop viewports | 68 passed | 68 passed |
| Deployment | 4 passed | 4 passed |
| Layered combat, desktop and mobile portrait | 12 passed | 22 passed |
| Reconstructed targeted production smoke, desktop and mobile portrait | 22 passed | 22 passed |

The layered suites ran five new checks per viewport for the committed result and follow-up breakdowns. The same temporary Playwright driver recreated the 11 documented Prompt 33F scenarios on both revisions at 1280×720 and 393×852. It seeded isolated fixtures and exercised the production controls for Roll 0, Waypoint Jump with checkpoint credit, Reverse Step, Bolt Tower, Lynx, Long March, Brass Owl with Anchor Stone, Raider decline, Tithe Stone with Free Summons and Snare Beetle, Stride Stone, and Bounty Stone overflow. Separate production smoke flows covered launch, pass, roll, cancel and confirm concession, rematch and profile retention at desktop and both mobile orientations. [Layered combat checks](../layered-combat-view-checks.html) · [Prompt 33F baseline](INCREMENT_7_COMPLETION.md#chromium-regression)

Chromium reported zero uncaught page errors. The 18 regression failures match the Prompt 33F cases involving a missing Rival overflow assertion helper, legacy summon assertions, command and debt economy, battle presentation, Creature assist preference, movement counters and token phase, collection, deck menu and audio. The layout failures concern seventh-card discard controls at two desktop sizes and the long turn prompt at 1920×1080. [Verification runner](../verification.html) · [Layout suite](../layout-checks.html)

### Fixed-deck comparison

The same legal-action Player policy faced the production Rival for 100 games from each starting seed in both builds. All 200 winners, ending reasons, round and action totals, power figures and operation counts matched over the two revisions. Normalizing generated match, card, landing and toll IDs and sorting object properties produced identical gameplay records, including battle and destruction histories, logs, territories, participants, and final match and toll state. The production Chromium runs agreed on reported per-match results. [Simulation policy](../match-simulation.js) · [Simulation audit](../simulation-audit.js)

| Start seed | Matches | Prompt 33F Player / Rival / draw | Prompt 33G Player / Rival / draw | Ending reasons |
| --- | ---: | ---: | ---: | --- |
| `20270701` | 100 | 2 / 98 / 0 | 2 / 98 / 0 | 100 Base in each revision |
| `4294967246` | 100 | 4 / 96 / 0 | 4 / 96 / 0 | 100 Base in each revision |

### Expansion simulations and focused coverage

Six test-only 50-card recipes each use 24 creatures, eight items and 18 spells. The batches rotate all 30 ordered recipe pairings eight times. The Player uses the exploratory policy and the Rival uses the production public-information evaluator. Every match passed the audit and ended at Base. [Expansion simulation](../scripts/simulate-expansion-g.mjs)

| Start seed | Matches | Player wins | Rival wins | Draws | Additions played by Player / Rival |
| --- | ---: | ---: | ---: | ---: | ---: |
| `20270701` | 240 | 2 | 238 | 0 | 25 / 25 |
| `4294967246` | 240 | 2 | 238 | 0 | 25 / 24 |

Across both batches each participant drew and played every new card, fought with all 17 new creatures and equipped all four new items. The Player activated both Summoner and Poison Cap. The Rival activated Summoner in both batches and cast Mass Poison in the first batch. Each batch recorded direct combat follow-ups from 17 distinct new cards for the Player and 18 for the Rival. Grove Warden's successful level increase appeared only for the Rival. Focused scenarios exercise Poison Cap's activation, Mass Poison and Grove Warden for both participants and cover every addition independently of autonomous choices. [Hostile statuses](../scripts/expansion-hostile-combat-status.test.mjs) · [Card follow-ups](../scripts/expansion-combat-followups.test.mjs) · [Live battle integration](../scripts/expansion-combat-followups-integration.test.mjs) · [Settlement](../scripts/expansion-combat-settlement.test.mjs)

The hostile effect counts record which side the effect reached.

| Start seed | Poison Player / Rival | Hunger Curse Player / Rival | Death Sentence Player / Rival |
| --- | ---: | ---: | ---: |
| `20270701` | 17 / 70 | 0 / 3 | 11 / 9 |
| `4294967246` | 19 / 70 | 2 / 8 | 10 / 9 |

## Local playtesting

From the repository root, run `npm ci` and `npm run dev`. Use the URL printed by Vite. For a production check, run `npm run build` and `npm run preview`. Choose **Play Match** for the original fixed matchup or select an owned saved deck to play with earned expansion cards. The seeded script uses temporary decks containing the entire expansion roster and needs no profile changes. [Local development](../README.md#local-development) · [Expansion simulation](../scripts/simulate-expansion-g.mjs)

## Remaining catalog

The audit covers all 487 master entries. **107 ordinary entries** remain outside the playable pool, alongside 11 Rival-only Special entries and five named generated forms. Coal Golem and Pyre Hound retain their existing source holds. Of the other 105 ordinary entries, Substitute and Solitude Stone have later source-review dependencies. The counts describe candidate unlocks after stated prerequisites and verification. All Special and generated availability paths stay separate. [Coverage JSON](catalog/implementation-coverage.json) · [Source decisions](CARD_EXPANSION_PLAN.md#source-decisions-to-resolve-before-activation)

| Recommended sequence | Remaining work and dependency | Ordinary candidates and examples |
| --- | --- | --- |
| 9. Obligations and cost lifecycle | Generalize the existing loss and liquidation paths for creditor and bank obligations, repeated or simultaneous uses and continuation through combat. Extend shared prices and automatic protection ordering so paid responses and area-loss effects can use them. | 0 immediate releases. Enables later Paid Shield, Phantom and other obligations and protection consumers. |
| 10. Ordered combat events | Extend Increment 8 hooks with terminal damage, atomic hit, defeat and victory checkpoints, anti-regeneration, attributable pre-strike defeats, and destruction-source payments. Then complete ordered defensive responses, status suppression, and equipment permissions and conflicts. These require the Increment 9 settlement and protection APIs. | 59 projected. The final required groups account for 29 ordered-event cards, nine defensive response cards, ten cross-phase status cards and 11 equipment conflict cards. Includes Timed Bounty, Spite Mask, Devourer, Blight Knife, Mirror Ward, Paid Shield, Stun Curse, Bare Knuckles, Priest and Thief's Glove. |
| 11. Forms and replacements | Track permanent and current forms and their separate stats through previous combat checkpoints. Add exact named creation and replacement destinations, equipment revival precedence, nonrecursive copy, reversion and bounded target pools. | 26 projected. Includes Copycat, Gorgon, Quake Beast, Thorn Lizard, Beast Form, Bone Brooch, Dragon Egg and Wall Shape. Five named form endpoints require separate registration. |
| 12. Hand, draw pile and spell continuations | Extend owner visibility, hidden-pile choices and cross-zone operations. Use prior death and form rules for returns and spell-driven battle and displacement. Compose these with the existing spell price and target quote. | 12 projected, including source review for Substitute. Examples include Foretell, Fate Cut, Void Horror, Seraph, Scatter Scroll, Cart Ride and Nudge. |
| 13. Global and cross-system rules | Reevaluate living deployed sources at event boundaries and apply documented suppression or targeting precedence. Requires the completed event, status and forced-action systems. | Four projected, including source review for Solitude Stone. The other three are Hush Stone, Sanctuary Stone and Renewal Stone. |
| 14. General creature pools | Build the legal ordinary creature cohort after preceding cards and their complete interactions are available. Resolve the source holds that affect completeness. | Four projected. Chaos Spawn, Skinwalker, Shifter Ring and Shapeshift. |

Timed Bounty (`card_394`, printed as Bounty) requires one 200 C award for an opposing creature destroyed by the beneficiary's combat source. Ordinary strike deaths and the newly recorded bounded end effects do not cover every qualifying source. In particular, lethal pre-strike Health suppression from Fever or Heavy Toll needs source-controller attribution. Keep it outside rewards and decks until attributed pre-strike defeats, later sources, and exactly-once payouts are verified. Death Bounty keeps its separate spell and activated-ability destruction trigger. [Destruction records](../destruction.js) · [GDD income rules](Power_Crystals_GDD_v1_2.md#card-specific-combat-rulings)

Quake Beast still requires its permanent evolution and the ordered defeat-stage territory effect. Devourer needs a surviving On victory checkpoint, and Blight Knife needs the anti-regeneration stage with eligible zero-heal regeneration. Their shared stat or level operations are available for Increment 8 cards. Reflection, general absorption and status-only scrolls need the ordered response pipeline. Special cards and generated forms follow their documented availability even when individual effects are reusable. [Expansion plan](CARD_EXPANSION_PLAN.md#10-extend-the-ordered-combat-event-pipeline) · [GDD availability](Power_Crystals_GDD_v1_2.md#b1-special-cards)
