# Increment 10 completion report — B1 release

## Starting revision and roster

Prompt 34A / Increment 9 merged in PR #10 as `be50bf7eb52047ae51bc9ee989fd55b490a41aac`. The working branch starts at `4d823825e3c1408c1643cdcdf7d8deb35a95eda6` on `main`, its direct successor with a music-only change. Regression comparisons use the exact Prompt 34A merge. [Increment 9 report](INCREMENT_9_COMPLETION.md)

The machine-readable projection contains 59 distinct ordinary candidates, all disabled at the starting revision. They comprise 38 creatures, 16 items and five spells, with 11 Common, 21 Uncommon and 27 Rare entries. Activating all 59 would bring the ordinary pool from 364 to 423. [Implementation coverage](catalog/implementation-coverage.json)

| Coverage group | Candidates | Cards |
| --- | ---: | --- |
| Ordered combat events | 29 | Highwayman (`card_4`), Ancient Bones (`card_22`), Rat Bones (`card_30`), Mad Hare (`card_37`), Crystal Guard (`card_47`), Ashbird (`card_95`), Sulfur Wisp (`card_100`), River Raider (`card_105`), Oracle (`card_119`), Exorcist (`card_138`), Snow Beast (`card_148`), Mantrap (`card_149`), Tomb Guard (`card_171`), Rakshasa (`card_175`), Rootfolk (`card_182`), Devourer (`card_184`), Blood Noble (`card_187`), Dusk Hunter (`card_199`), Burst Balloon (`card_201`), Blood Vine (`card_239`), Pumpkin Head (`card_244`), Spite Mask (`card_251`), Siege Horn (`card_253`), Victory Coin (`card_263`), Blight Knife (`card_264`), Spite Rune (`card_267`), Doom Gem (`card_279`), Tithe Pike (`card_281`), Bounty (`card_394`) |
| Defensive responses | 9 | Floating Mirror (`card_32`), Ferryman (`card_115`), Phantom (`card_213`), Ice Beast (`card_242`), Mirror Pendant (`card_265`), Sleep Scroll (`card_307`), Thorn Shield (`card_312`), Mirror Ward (`card_432`), Paid Shield (`card_450`) |
| Cross-phase statuses | 10 | Flying Claw (`card_31`), Headsman (`card_46`), Web Spider (`card_54`), Banshee (`card_58`), Alchemist (`card_124`), Sea Monk (`card_139`), Winged Duelist (`card_218`), Riddle Sphinx (`card_226`), Bare Knuckles (`card_371`), Stun Curse (`card_418`) |
| Equipment conflicts | 11 | Priest (`card_1`), Pickpocket (`card_53`), Scholar (`card_178`), Scrap Imp (`card_204`), Gift Imp (`card_209`), Imp Claw (`card_282`), Imp Fang (`card_283`), Iron Dagger (`card_285`), Halo Scroll (`card_317`), Thief's Glove (`card_318`), Battle Robe (`card_323`) |

Increment 8 previously released Dusk Wight (`card_63`), Blood Midge (`card_116`), Venom Troll (`card_166`) and Doom Necklace (`card_268`), outside the 59-candidate projection. Doomsayer (`card_41`) and Fire Lily (`card_240`) are reserved Special candidates with explicit Rival-recipe availability. The five named generated forms are scheduled for later increments. [Special availability](Power_Crystals_GDD_v1_2.md#b1-special-cards)

## Ordinary activation

| Roster | Creatures | Items | Spells | Common | Uncommon | Rare | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Merged Prompt 34A | 175 | 54 | 135 | 146 | 119 | 99 | 364 |
| B1 additions | 19 | 7 | 0 | 6 | 9 | 11 | 26 |
| B1 ordinary playable | 194 | 61 | 135 | 152 | 128 | 110 | 390 |

B1 enables 25 original Increment 10 candidates and Gravestone from the original Increment 12 plan. Gravestone shares the ordered defeat and current-pile draw rules. Headsman and Banshee use ordered combat events and complete their card requirements within B1. The table records ordinary collection, deck and reward additions. [Ordinary definitions](../assets/power-crystals-expansion-h.json) · [Coverage](catalog/implementation-coverage.json)

| Card | Stable ID | Kind | Rarity |
| --- | --- | --- | --- |
| Highwayman | `card_4` | Creature | Common |
| Mad Hare | `card_37` | Creature | Rare |
| Headsman | `card_46` | Creature | Rare |
| Crystal Guard | `card_47` | Creature | Rare |
| Banshee | `card_58` | Creature | Uncommon |
| Sulfur Wisp | `card_100` | Creature | Uncommon |
| River Raider | `card_105` | Creature | Common |
| Oracle | `card_119` | Creature | Uncommon |
| Exorcist | `card_138` | Creature | Rare |
| Snow Beast | `card_148` | Creature | Rare |
| Mantrap | `card_149` | Creature | Common |
| Tomb Guard | `card_171` | Creature | Common |
| Rootfolk | `card_182` | Creature | Common |
| Devourer | `card_184` | Creature | Rare |
| Blood Noble | `card_187` | Creature | Rare |
| Dusk Hunter | `card_199` | Creature | Rare |
| Burst Balloon | `card_201` | Creature | Rare |
| Blood Vine | `card_239` | Creature | Uncommon |
| Pumpkin Head | `card_244` | Creature | Rare |
| Spite Mask | `card_251` | Item | Uncommon |
| Siege Horn | `card_253` | Item | Uncommon |
| Victory Coin | `card_263` | Item | Uncommon |
| Blight Knife | `card_264` | Item | Rare |
| Spite Rune | `card_267` | Item | Uncommon |
| Doom Gem | `card_279` | Item | Uncommon |
| Gravestone | `card_319` | Item | Common |

Both original 50-card production recipes remain in use. Player victories still grant nine uniform ordinary draws with replacement. Stable IDs, version 1 profiles, existing collections and saved decks carry forward. The rules retain the 5,000 Total Power victory threshold and landing-only Exchange. [Fixed recipes](../Power_Crystals_Fixed_Decks.json) · [Profile](../profile.js) · [Rules overrides](RULES_OVERRIDES.md)

## Special and generated support

Fire Lily (`card_240`) has one runtime registration for explicit Rival recipes. Its preparation counts the controller's owned Fire and Earth territories, and its surviving After combat effect uses its own locked actual outgoing strike damage, including numerical scroll damage. Fire Lily stays outside ordinary rewards, collection, player decks and the fixed production Rival recipe. Doomsayer (`card_41`) remains reserved pending its board-wide activated damage, separate self-destruction and surviving after-combat fee. [Rival-only definitions](../assets/power-crystals-rival-only.json) · [Runtime catalog](../playable-catalog.js) · [Special rules](Power_Crystals_GDD_v1_2.md#b1-special-cards)

The five named generated forms have zero runtime registrations. Twin Golem (`card_23_1`), Titan Golem (`card_6_1`), Reed Stalker (`card_293_1`), Flame Dragon (`card_76_1`) and Sword Queen (`card_229_1`) require the planned named transformation and generation paths. [Generated form rules](Power_Crystals_GDD_v1_2.md#b3-transformations-copies-and-generated-cards)

## Implemented mechanics

1. Combat preparation retains its terrain qualification, layered statistics and initiative snapshot. A lethal Health contribution can identify the controller and card responsible for a pre-strike death, including Fever and Heavy Toll. The death check uses exposed base and temporary Health. [Preparation](../combat-preparation.js)
2. Each strike distinguishes physical from numerical scroll damage. Attack records track attempted, prevented, actual and overkill values, with aggregate damage locked before combat-end effects. A physical strike that removes actual Health reserves creature effects before item effects. Instant Death checks distinct eligible sources against current predicates, and explicit destruction has priority over healing. Drain heals persistent injury with eligible excess in temporary Health. [Combat resolution](../combat.js) · [Hit effects](../combat-followups.js) · [Damage accounting](../combat-events.js)
3. Each checkpoint confirms the full death batch in invader-before-defender order. Non-replacement defeat effects resolve creature before item, followed by victory effects for an opponent still alive. New deaths open another checkpoint. The ledger records each permanent instance once with its controller, source and pre-death statistics. Hand destruction, equipment consumption and retreat leave the creature death count unchanged. [Death checkpoints](../combat-events.js) · [Destruction ledger](../destruction.js)
4. Combat end resolves hostile statuses, regeneration, anti-regeneration, surviving creature effects, surviving item effects and armed self-destruction. A full-Health creature can still satisfy Blight Knife's regeneration condition. Eligible equipment returns precede surviving Health cleanup and final settlement. The reserved territory holds its current level through these stages, checks applicable protections before level changes and resets only if left vacant. [After-combat resolution](../combat.js) · [Level and toll rules](../rules.js)
5. Oracle and Gravestone use shared draw operations. Oracle's ordinary defeat draw can suspend settlement for the affected hand owner's mandatory discard, including off-turn. Gravestone fills available hand slots from the current pile. The session resumes the committed fight following overflow. [Combat hand continuation](../rules.js) · [Session](../session.js)
6. Crystal theft is capped by spendable cash. Crystal and share changes use the committed outcomes. Increment 9 still freezes compulsory combat amounts and queues them at settlement with the final landing toll. The landing toll uses the final defender and territory, and a remote invasion carries no landing toll. Acknowledgment continues to precede mandatory financial decisions. [Combat settlement](../combat.js) · [Obligation queue](../rules.js) · [Victory share grants](../combat-victory-shares.js)

Rival forecasts branch over the actual reachable Instant Death checks, use legal hypothetical equipment choices and estimate projected board, hand, crystal and share outcomes from public data. Forecasting consumes no live match randomness. Playback shows committed destruction, defeat, victory and anti-regeneration frames. Destruction audio follows confirmation, and the result remains open until Continue. [Rival evaluation](../rival-evaluator.js) · [Combat view](../combat-view.js)

## Verification

Catalog validation passed all 487 master definitions, 367 indexed references, 390 ordinary registrations, the reserved Fire Lily registration and both fixed recipes. Vite 7.3.8 built 173 modules. The full deterministic expansion suite passed **1,363 tests**, 105 more than the merged 34A baseline. The suite covers each B1 addition for both participants and retains Increment 9's protections and settlement cases. Ordered combat tests cover zero and prevented hits, numerical scroll eligibility, same-hit reserves, explicit destruction, attribution during preparation, defeat cascades, regeneration at full Health, armed effects, simultaneous destruction, contested land and owner-choice overflow. [Catalog validator](../scripts/validate-catalog.mjs) · [B1 card fixtures](../scripts/expansion-increment-10-event-cards.test.mjs) · [Victory share fixtures](../scripts/expansion-combat-victory-shares.test.mjs) · [Obligation fixtures](../scripts/expansion-combat-obligations.test.mjs)

### Production Chromium

| Check | Exact merged Prompt 34A | B1 release |
| --- | --- | --- |
| Regression runner | 524 passed, 18 failed, all 32 suites | 524 passed, same 18 failures |
| Layout | 23 passed, 3 failed | 23 passed, same 3 failures |
| Inspection at two desktop sizes | 68 passed | 68 passed |
| Deployment costs | 4 passed | 4 passed |
| Layered combat at desktop and mobile portrait | 22 passed | 28 passed, including six new checks |
| Carried-forward targeted production smoke | 28 passed | 28 passed |
| New targeted production smoke | — | 10 passed |

Chromium 156.0.8078.79 reported zero uncaught page errors. Launch, pass, roll, cancel and confirm concession, rematch and byte-for-byte profile retention passed on desktop, mobile portrait and mobile landscape. The new layered checks cover ordered victory shares, revenge deaths and anti-regeneration with the production view. The separate targeted smoke runs exercised Blood Noble, Sulfur Wisp, Blight Knife, Oracle's off-turn overflow and Gravestone through the production controls at 1280×720 and 393×852. The carried fixtures cover the 11 documented Increment 8 scenarios and three Increment 9 scenarios on each viewport. The existing committed event sequence assertion now includes and checks the death confirmation frame. [Verification runner](../verification.html) · [Layered combat checks](../layered-combat-view-checks.html) · [Carried smoke scenarios](INCREMENT_9_COMPLETION.md#production-build-and-chromium-checks)

### Known baseline failures

| Suite | Cases |
| --- | --- |
| `decks` | `6` Rival overflow assertion helper |
| `summon` | `10` renewal timing, `11` checkpoint payout and lap healing, `12` summon commitment wallet, `14` lap wallet and power |
| `commands` | `K` terrain conversion preview fields |
| `debt` | `I` qualified lap checkpoint payout |
| `battle-presentation` | `L` Fast Rival result timing, `N` sword control, `P` Chainmail control |
| `creature-assist` | `M` Rival concealed assist preference |
| `movement-status` | `O` duplicate confirmation count |
| `token-movement` | `7` Rival enemy-landing phase |
| `card-collection` | `5` saved deck legality label, `8` title menu buttons |
| `deck-select` | `8` title menu buttons |
| `audio` | `1` registry prefixes, `20` modal cue sequence |

The three layout cases cover seventh-card discard controls at 1280×720 and 1920×1080, and the long turn prompt at 1920×1080. [Verification runner](../verification.html) · [Layout checks](../layout-checks.html)

### Fixed-recipe replays

The same established seeds, original 50-card recipes, exploratory Player policy and production Rival produced the following results against the exact merge. All 200 Node replay metrics and normalized terminal gameplay records matched, including game logs, destruction history, card zones and final state. The comparison normalized generated match and card-copy identities and projected the added attack totals and death confirmation playback frames. The production Chromium comparison separately matched all 200 per-match results and metrics. [Match simulation](../match-simulation.js) · [Simulation audit](../simulation-audit.js)

| Starting seed | Replays | Player / Rival / draw in each revision | Ending reasons |
| --- | ---: | ---: | --- |
| `20270701` | 100 | 2 / 98 / 0 | 100 Base |
| `4294967246` | 100 | 4 / 96 / 0 | 100 Base |

### Expansion replays and card usage

Six test-only recipes each used 24 creatures, eight items and 18 spells. Each batch exercised all 30 directed recipe pairings eight times, with the exploratory Player policy facing the production Rival. Every match passed the simulation audit and ended at Base. This policy exercises card usage across legal options. The results describe exploratory coverage. [Match simulation](../match-simulation.js) · [Simulation audit](../simulation-audit.js)

| Starting seed | Audited matches | Player / Rival / draw | New IDs drawn P / R | New IDs used P / R | New combat-effect source IDs P / R |
| --- | ---: | ---: | ---: | ---: | ---: |
| `20270701` | 240 | 4 / 236 / 0 | 26 / 26 | 26 / 26 | 25 / 25 |
| `4294967246` | 240 | 6 / 234 / 0 | 26 / 26 | 26 / 25 | 25 / 25 |

Across both batches both participants used all 26 ordinary additions. Blight Knife's anti-regeneration effect appeared in focused cases. The second batch's Rival skipped equipping Blight Knife. The Player activated Oracle and Rootfolk, and the Rival activated Rootfolk and resolved Oracle's defeat draw. Focused fixtures exercise Oracle's activation for the Rival and every newly released ordinary card for each role. Fire Lily's reserved definition was loaded for focused scenarios outside the autonomous expansion recipes. [Activation checks](../scripts/expansion-activated-abilities.test.mjs) · [B1 card fixtures](../scripts/expansion-increment-10-event-cards.test.mjs)

The two carried 24-match obligation and protection batches also passed the gameplay audit and finished at Base. They reproduced Increment 9's winners, bank-payment counts, Spell Guard cancellations, liquidations and bankruptcies. [Obligation simulation](../scripts/simulate-increment-9.mjs) · [Increment 9 comparison table](INCREMENT_9_COMPLETION.md#seeded-obligation-and-protection-matches)

The standalone manual browser checklists were outside this run. Verification of the deferred terminal response, cross-phase suppression, equipment conflict and replacement paths remains pending with their corresponding releases.

## Remaining work

| Cards or stage | Dependency |
| --- | --- |
| Rakshasa (`card_175`) | A combat-time controller choice among tied most-numerous opposing share elements before applying its 30% destruction. |
| Tithe Pike (`card_281`) | A combat-time controller choice of one defeated dual-affinity element before halving its market price. |
| Ancient Bones (`card_22`), Rat Bones (`card_30`), Ashbird (`card_95`) | Increment 11's ordered replacement slot, including equipped-revival priority, fresh printed stats or return, and absence of a new attack or placement trigger. The two Bones cards also need their occupied-land zero toll. |
| Timed Bounty, printed Bounty (`card_394`) | Pre-strike suppression provenance is implemented. Terminal reflection and recoil still need source-controller attribution, and the timed status needs its exactly-once 200 C award at every qualifying death checkpoint. Tests must distinguish opposing, self-inflicted and subsequent deaths. Death Bounty continues to use its separate spell and activation trigger. |
| B2, nine defensive response candidates | Full response priority, terminal reflection, half splits, scroll payload reflection and status-only Sleep Scroll, with paid immunity using Increment 9's queue. Check the priority tie between Ferryman's 2 C response and Paid Shield's 3 C response. Scatter Scroll also requires the displacement rules planned for Increment 12. |
| B3, eight remaining status candidates | Event-time Paralysis and Confusion, effect-free combat for Bare Knuckles and Sea Monk, and their structural, placement and external-aura exceptions. |
| B4, 11 equipment candidates | Original-source Before combat sequence, live slot protection and typed destruction, theft, gifting and replacement. Verify displaced originals and duplicate Thief's Gloves. Blood Slime must see the surviving assist. |

### Source decisions

| Card | Open decision |
| --- | --- |
| Coal Golem (`card_70`) | Whose Fire territories count for the spell or activation destruction payout, and at which snapshot. |
| Pyre Hound (`card_83`) | Whether its outgoing halving also applies to numerical scroll damage. |
| Solitude Stone (`card_38`) | Which non-summon placements and exchanges count for its duplicate-type restriction. |
| Substitute (`card_438`) | Who chooses the replacement and how its crystal, ownership and discard requirements apply. |

### Increment 11 sequence

Finish Increment 10's remaining combat stages before Increment 11. Establish permanent, current and entering form identities with explicit cleanup on every exit. Then implement and verify the named form endpoints and the one replacement slot per defeated participant, including item priority and the reserved territory through consecutive deaths. Finish the exact bounded form lookups and returns after that. Preserve cleared statuses, printed replacement Health, no new attack opportunity and the documented Sea Monk remainder-of-battle rule. [Forms and replacement plan](CARD_EXPANSION_PLAN.md#11-implement-typed-forms-and-replacement)
