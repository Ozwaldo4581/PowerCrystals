# Increment 10 completion report

The first part records B1. The [B2 section](#b2-defensive-responses) records the defensive response release and its comparison against the merged B1 baseline.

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

## B2 defensive responses

B2 starts from `9511aae1bdfc18ead412b9cc23c6a5f56e268a81`, the merge commit of PR #11 on `main`. The PR's development head was `26d8e3efcc5f365af5ca074aec85ce01086b26b4`. B2 compares against the merged revision. [Merged PR #11](https://github.com/Ozwaldo4581/PowerCrystals/pull/11)

### B2 activation

| Roster | Creatures | Items | Spells | Common | Uncommon | Rare | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Merged B1 ordinary playable | 194 | 61 | 135 | 152 | 128 | 110 | 390 |
| B2 additions | 4 | 3 | 3 | 1 | 2 | 7 | 10 |
| B2 ordinary playable | 198 | 64 | 138 | 153 | 130 | 117 | 400 |

| Card | Stable ID | Kind | Rarity | Effect |
| --- | --- | --- | --- | --- |
| Floating Mirror | `card_32` | Creature | Rare | Reflects scrolls as a fighter or as an Equipment creature with printed stats. |
| Ferryman | `card_115` | Creature | Rare | Prevents physical attacks for 2 C per prevented point. Hand deployment requires owned Water. |
| Phantom | `card_213` | Creature | Uncommon | Applies persistent Paid Shield on normal placement. |
| Ice Beast | `card_242` | Creature | Rare | Reflects physical Fire, Water, Earth and Air attacks. Hand deployment requires owned Water and Air. |
| Mirror Pendant | `card_265` | Item | Rare | Assigns Attack to 0 in the equipment layer and reflects physical attacks. |
| Sleep Scroll | `card_307` | Item | Common | Applies Sleep through a status-only scroll connection. |
| Thorn Shield | `card_312` | Item | Uncommon | Reflects the rounded-down half of physical damage and leaves the remainder to the wearer. |
| Mirror Ward | `card_432` | Spell | Rare | Applies persistent full physical reflection to the target creature. |
| Paid Shield | `card_450` | Spell | Rare | Applies persistent paid full physical immunity at 3 C per prevented point. |
| Bounty (Timed Bounty) | `card_394` | Spell | Rare | Gives the target player 200 C for each opposing creature destroyed by their combat sources for four rounds. |

Both original 50-card recipes, stable IDs, version 1 profiles and saved decks carry forward. Player victories still award nine uniform draws from the ordinary pool. Fire Lily retains its separate Rival recipe registration and the generated pool remains empty. [B2 definitions](../assets/power-crystals-expansion-i.json) · [Catalog coverage](catalog/implementation-coverage.json)

### B2 mechanics

1. Each strike evaluates the current fighter, equipment, status and attack predicates. Free full immunity comes first, followed by full reflection, conversion into Health, paid full immunity, half reflection, half reduction and ordinary damage. The first matching tier supplies the response, and repeated identical responses apply once. The project owner authorized Ferryman's 2 C per prevented point to take precedence when its response and Paid Shield's 3 C response both qualify. [Defensive response rules](RULES_OVERRIDES.md#defensive-responses)
2. Full reflection returns the payload to the original attacker. Half reflection returns floor(damage ÷ 2) and applies the remainder to the defender. Half reduction lets floor(damage ÷ 2) reach the defender. Numerical reflection is terminal, consumes T then B and bypasses every further defense, critical, ordinary Hit and Instant Death check. The strike records attempted, prevented, actual, reflected and excess damage independently. Positive physical damage to the defender can reserve ordinary Hit effects, including healing that rescues provisional zero Health before the shared death checkpoint. Explicit destruction remains final. [Combat](../combat.js) · [Checkpoints](../combat-events.js)
3. Flame Newt prevents eligible physical damage and converts the full amount to Health gain. It repairs persistent injury up to Max Health and puts the rest in temporary Health. Numerical scrolls use printed Attack and applicable scroll-specific criticals, immunity and reflection. Sleep Scroll connects without numerical damage. Immunity blocks the status and full scroll reflection applies it to the original attacker. Sleep sets the affected territory's toll to zero. [GDD combat rules](Power_Crystals_GDD_v1_2.md#physical-attacks-scrolls-and-defensive-responses) · [Shared statuses](../shared-status.js)
4. Paid immunity freezes the full amount against the protected creature's current controller when the strike resolves. The existing bank obligations queue preserves event order across multiple attacks. The battle resolves Health and destruction and determines final territory and toll before the queue runs. Atomic settlement applies available cash and can resolve automatic bankruptcy when the debtor has exhausted their assets. If liquidation remains pending, the session resumes it after the Player acknowledges the result. [Obligations](../obligations.js) · [Combat settlement](../rules.js) · [Session](../session.js)
5. Committed events carry defensive responses and confirmed destruction into combat review. Rival forecasts resolve the same public rule paths from legal hypothetical choices and bounded outcomes, keeping live randomness and sealed choices private. [Combat view](../combat-view.js) · [Rival evaluation](../rival-evaluator.js) · [Rival public state](../rival-public.js)

### Timed Bounty

At each confirmed checkpoint, the four-round Bounty status earns 200 C for an opposing creature death attributed to the beneficiary's combat source. The award uses the destroyed creature's permanent identity. Settlement pays the award only for a newly committed record in the existing ledger. The rule includes attributed Fever and Heavy Toll deaths before a strike, lethal reflections, both sides of simultaneous death and later deaths caused by defeat or victory effects. Lethal creature or equipment preparation modifiers identify their current controller and permanent creature. Confusion recoil identifies the recoiling creature as the source of self-damage and separately records who applied the status. [Preparation](../combat-preparation.js) · [Ordered checkpoints](../combat-events.js) · [Combat settlement](../combat.js) · [Destruction ledger](../destruction.js)

Hand destruction, equipment or assist consumption, retreat, return and transformation are outside the payout trigger. Death Bounty still uses its separate spell or activated-ability destruction rule. Bounty's deterministic cases cover actual casts on both player targets, shared expiry, Spell Guard, distinct opposing and self-inflicted deaths, and one committed award after off-turn hand overflow resumes the same fight. Confusion applications remain scheduled for B3. [Deterministic cases](../scripts/expansion-increment-10-defensive-responses.test.mjs) · [GDD statuses](Power_Crystals_GDD_v1_2.md#b4-status-definitions-and-all-status-spells)

### B2 verification

Catalog validation passed for all 487 master definitions, 367 indexed references, 400 ordinary registrations, the reserved Fire Lily registration and both original 50-card recipes. The deterministic expansion suite passed **1,443 tests**, up from 1,363 on exact merged B1. The additions include 60 focused defensive response and Bounty cases, four Rival forecast cases, six terrain requirement and Creature assist cases, and ten catalog eligibility cases. [Catalog validator](../scripts/validate-catalog.mjs) · [Defensive response and Bounty cases](../scripts/expansion-increment-10-defensive-responses.test.mjs) · [Rival forecasts](../scripts/expansion-combat-followups-rival.test.mjs) · [Deployment cases](../scripts/expansion-prerequisites.test.mjs)

#### B2 production Chromium

Vite 7.3.8 built both revisions, compiling 173 modules at merged B1 and 174 in B2. Chromium 156.0.8078.79 completed both builds' automated checks with zero uncaught page errors. The 18 regression failures and three layout failures reproduced the [known baseline cases](#known-baseline-failures). The messages matched after normalizing generated card instance IDs in two cases. [Regression runner](../verification.html) · [Layout checks](../layout-checks.html)

| Check | Exact merged B1 | B2 |
| --- | --- | --- |
| Regression runner | 524 passed, 18 failed across all 32 suites | 524 passed, same 18 failures |
| Layout | 23 passed, 3 failed | 23 passed, same three failures |
| Inspection at 1280×720 and 1920×1080 | 68 passed | 68 passed |
| Deployment | 4 passed | 4 passed |
| Layered combat | 28 passed | 48 passed, including all 28 carried cases |
| Carried-forward targeted production smoke | 38 passed | 38 passed |
| B2 targeted production smoke | — | 4 passed |

The 20 added layered checks cover lethal numerical reflection, reflected Sleep, scroll immunity priority, duplicate physical reflection, odd half reflection, absorption before paid immunity, consecutive Ferryman payments with Paid Shield present, free physical immunity before paid immunity, half reduction and confirmed Bounty playback. The same ten cases ran at 1280×720 and 393×852. The 38 carried-forward smoke cases were reconstructed from the B1 report and its earlier scenario descriptions. Launch, pass, roll, cancel and confirm concession, rematch and byte-for-byte profile retention passed in landscape desktop, portrait mobile and landscape mobile. The standalone manual Play checklists were outside this run. [Layered checks](../layered-combat-view-checks.html) · [Original targeted smoke scope](#production-chromium)

The four added live smoke checks exercised the shipped controls at 1280×720 and 393×852. Each viewport verified Ferryman's protection with an insufficient wallet, then Continue, liquidation and the frozen landing toll. Each also verified a Bounty cast followed by lethal Mirror Pendant reflection and a single 200 C award. [Combat view](../combat-view.js) · [Settlement](../rules.js)

#### Fixed-recipe and obligation comparisons

The 200 fixed-recipe replays use the original decks, seeded exploratory Player and production Rival policies. Node matched all per-match metrics and canonical terminal state, including game logs, destruction history and card zones. Comparison normalized generated match and card-copy identifiers and ignored only the additive response descriptions in committed event records. Production Chromium separately matched all 200 serialized replay results and their metrics. [Match simulation](../match-simulation.js) · [Simulation audit](../simulation-audit.js)

| Seed | Matches | Player wins | Rival wins | Draws | Ended at Base |
| ---: | ---: | ---: | ---: | ---: | ---: |
| `20270701` | 100 | 2 | 98 | 0 | 100 |
| `4294967246` | 100 | 4 | 96 | 0 | 100 |

All 48 carried-forward obligation and protection matches matched exact merged B1 and the documented Increment 9 outcomes. Every match ended at Base. Metrics count events, with bank payments assigned to the debtor and Spell Guard cancellations assigned to the caster whose spell was canceled. No combat obligation queue was observed with these recipes. The focused tests and expansion runs exercised the new combat payments. [Increment 9 metrics](INCREMENT_9_COMPLETION.md#seeded-obligation-and-protection-matches) · [Focused combat payments](../scripts/expansion-increment-10-defensive-responses.test.mjs)

| Seed | Player / Rival wins | Bank payments P / R | Guard cancellations P / R | Liquidations P / R | Bankruptcies P / R |
| ---: | ---: | ---: | ---: | ---: | ---: |
| `20270701` | 0 / 24 | 36 / 82 | 18 / 0 | 127 / 31 | 14 / 0 |
| `4294967246` | 1 / 23 | 43 / 78 | 26 / 0 | 131 / 46 | 16 / 0 |

#### Expansion simulations

All 480 expansion matches passed the gameplay and event audits. The runner uses three 50-card decks with four copies of each B2 addition and six directed deck pairings per batch. Each recipe has 24 creatures, eight items and 18 spells, with Water and Air territory prerequisites and numerical scroll combinations represented. Wins describe the exploratory Player and production Rival policies used for exercising the rules. [B2 simulation runner](../scripts/simulate-increment-10-b2.mjs) · [Gameplay audit](../simulation-audit.js)

| Seed | Matches | Player wins | Rival wins | Draws | Ended at Base |
| ---: | ---: | ---: | ---: | ---: | ---: |
| `20270701` | 240 | 4 | 236 | 0 | 240 |
| `4294967246` | 240 | 3 | 237 | 0 | 240 |

Both participants drew and used all ten additions in each batch. Each participant fought with all four new creatures and equipped all three new items and Floating Mirror. Committed effects across both batches are counted below. Mirror Ward produced two Player reflections in the second batch, and every other new card produced its audited effect for both participants in each batch. Focused deterministic cases separately verify the interactions and boundary cases. [Autonomous usage and effect audit](../scripts/simulate-increment-10-b2.mjs)

| Card | Committed effect | Player | Rival |
| --- | --- | ---: | ---: |
| Floating Mirror | Full scroll reflection | 10 | 64 |
| Ferryman | Paid immunity | 137 | 75 |
| Phantom | Paid immunity from entry status | 40 | 80 |
| Ice Beast | Full physical reflection | 75 | 113 |
| Mirror Pendant | Full physical reflection | 166 | 161 |
| Sleep Scroll | Direct Sleep application | 154 | 58 |
| Sleep Scroll | Reflected Sleep application, counted for the original user | 33 | 8 |
| Thorn Shield | Half physical reflection | 186 | 93 |
| Mirror Ward | Full physical reflection | 2 | 82 |
| Paid Shield | Paid immunity from spell status | 13 | 62 |
| Timed Bounty | 200 C award | 57 | 189 |

Each paid response observed in these runs created one ordered obligation for its frozen amount. The Bounty audit matched each payout to its immediately preceding qualifying confirmed death and checked uniqueness by permanent creature identity. The first batch earned 30 Player and 98 Rival Bounty payments. The second earned 27 Player and 91 Rival payments. [Event audit](../scripts/simulate-increment-10-b2.mjs)

### B2 remaining work

| Cards or stage | Dependency |
| --- | --- |
| Ancient Bones (`card_22`), Rat Bones (`card_30`), Ashbird (`card_95`) | Increment 11's replacement slot, equipped-revival priority, printed replacement stats or return and no new attack or entry trigger. The Bones cards also require zero toll for their occupied lands. |
| Rakshasa (`card_175`), Tithe Pike (`card_281`) | Resumable combat-time controller choices for tied most-numerous share elements and a defeated creature's dual affinities, respectively. |
| Coal Golem (`card_70`), Pyre Hound (`card_83`), Solitude Stone (`card_38`), Substitute (`card_438`) | The existing explicit source decisions. [Source decisions](CARD_EXPANSION_PLAN.md#source-decisions-to-resolve-before-activation) |
| Scatter Scroll (`card_257`) | Increment 12 relocation and retreat handling for a successful status-only scroll connection. |
| B3 cross-phase statuses | Paralysis timing and protection, status applications, Bare Knuckles and Sea Monk suppression and their placement, external aura and structural exceptions. |
| B4 equipment conflicts | Original-source ordering, live slot protection, destruction, theft, gifting and replacement before preparation. |

B3 should wire the remaining status sources and suppression checks through their documented phases and then rerun the strike, source-controller and settlement fixtures under those effects. The response resolver still needs the current combatant and status snapshots after suppression and before damage, and B1's reserved effects still need resolution before death confirmation. [Expansion sequence](CARD_EXPANSION_PLAN.md#10-extend-the-ordered-combat-event-pipeline) · [GDD combat sequence](Power_Crystals_GDD_v1_2.md#resolving-each-hit)

## B3 cross-phase statuses and combat suppression

B3 starts at `a84e0cf85aa26f74e3208e3eac7577023c72c86d`, the merged head of PR #12 on `main`. The B2 development head was `612e76b2415664835e126b9aef9b94dc1c9a335f`. The ordinary pool grows from 400 to **408 cards**. The rules retain both original 50-card recipes, the stable card and deck IDs, version 1 profiles, saved collections and decks, nine uniform victory draws, the 5,000 Total Power target, landing-only Exchange, current audio settings and manual combat dismissal. [Rules overrides](RULES_OVERRIDES.md) · [Coverage](catalog/implementation-coverage.json)

### B3 activation

| Card | Stable ID | Kind | Rarity | Released behavior |
| --- | --- | --- | --- | --- |
| Flying Claw | `card_31` | Creature | Uncommon | Applies Paralysis on an eligible physical Hit and transfers that effect and printed stats as an Equipment creature. |
| Web Spider | `card_54` | Creature | Uncommon | Applies Paralysis on an eligible physical Hit and gains Terrain Bond on normal placement. |
| Alchemist | `card_124` | Creature | Rare | Applies Paralysis with a 50 C ordinary activated ability. |
| Sea Monk | `card_139` | Creature | Rare | Defensive and suppresses applicable combat effects for both sides while eligible. |
| Winged Duelist | `card_218` | Creature | Uncommon | First strike and Paralysis on an eligible physical Hit. |
| Riddle Sphinx | `card_226` | Creature | Rare | Applies Confusion on an eligible physical Hit and grants other eligible deployed Earth combatants Health −10 in preparation. |
| Bare Knuckles | `card_371` | Spell | Uncommon | Applies persistent effect-free combat status and grants Extra cast. |
| Stun Curse | `card_418` | Spell | Uncommon | Applies persistent Paralysis and grants Extra cast. |

The pool contains 204 creatures, 64 items and 140 spells, with 153 Common, 135 Uncommon and 120 Rare cards. Headsman and Banshee remain the B1 releases. Timed Bounty remains the B2 release. Fire Lily retains its separate explicit Rival availability and stays outside the production Rival recipe and reward pool. [B3 definitions](../assets/power-crystals-expansion-j.json) · [Roster audit](CARD_IMPLEMENTATION_STATUS.md#prompt-34b3-activation)

### B3 mechanics

- The shared status slot handles application, replacement and persistence. Paralysis blocks ordinary equipment selection and activation. Combat checks it at preparation and at each remaining attack opportunity, including a consecutive strike. A double-striker can use both strikes when its Paralysis is replaced before its opportunity. Mid-battle Paralysis preserves the committed equipment and its benefits where eligible. Structural status immunity, normal-placement Status, Quick action, movement clearing and external global auras retain their individual rules. The deployed Earth modifier remains active when Riddle Sphinx itself is paralyzed, as an external aura for the other combatant. Sleep continues to disable toll. [Rule gates](../status-rule-gates.js) · [Combat preparation](../combat-preparation.js) · [Status applications](../status-spell-effects.js)
- A physical strike reserves eligible Hit effects after calculating damage and prevention. Damage, reflection and recoil resolve before the reserved effects, then Instant Death checks and confirmed deaths. Confusion recoil uses the actual physical or numerical scroll damage of each strike and consumes temporary Health before exposed base Health. A reserved healing effect can rescue a provisionally defeated source. The recoil death identifies its self-damage source separately from the status applier. Riddle Sphinx's lethal setup modifier uses the existing preparation source-controller record. Ferryman's 2 C per prevented point still takes precedence when Paid Shield also qualifies. [Combat resolver](../combat.js) · [Combat effects](../combat-followups.js) · [Combat checkpoints](../combat-events.js)
- Bare Knuckles and an eligible Sea Monk disable combat abilities, defensive responses, equipment benefits, combat statuses and combat-end effects. Paralysis can prevent Sea Monk from starting suppression. Combat can latch suppression for the rest of a battle when a later form supplies that effect. Permanent stats, ordinary terrain, adjacency and committed costs carry through the fight. The existing destruction ledger, Health cleanup, final owner, landing toll and mandatory continuations still settle. Timed Bounty remains exactly once per qualifying opposing death in ordinary combat. Its player combat-status payout is suppressed in effect-free combat. Paralysis alone leaves its payout rule eligible. [Rules detail](RULES_OVERRIDES.md#cross-phase-statuses-and-combat-suppression) · [Settlement](../rules.js) · [Destruction ledger](../destruction.js)
- Rival forecasts use the same combat and equipment gates, public status snapshots, legal spell and activation targets, and bounded outcome enumeration without sampling live RNG. The combat view shows the effect-free source, skipped attack opportunities, committed status applications and recoil. Equipment selection explains when Paralysis allows only Pass and when committed equipment benefits will be suppressed. [Rival forecast](../rival-evaluator.js) · [Combat playback](../combat-view.js)

### B3 verification

Catalog validation checked 487 master definitions, 367 references, all 408 ordinary registrations, reserved Fire Lily and both fixed recipes. All **1,517 deterministic tests** passed, including the 1,443 carried tests from the exact B2 checkout. The 74 additions exercise both controllers, including paid and automatic protections, ordered Hit reservations, terrain and adjacency, the late Sea Monk suppression latch, lethal recoil and preparation provenance, hand overflow, final toll, and Rival's public forecasts. [Combat fixtures](../scripts/expansion-increment-10-b3-combat.test.mjs) · [Status and command fixtures](../scripts/expansion-increment-10-status-commands.test.mjs) · [Settlement fixtures](../scripts/expansion-increment-10-b3-settlement.test.mjs) · [Rival fixtures](../scripts/expansion-increment-10-b3-rival.test.mjs)

#### Production build and Chromium

Vite 7.3.8 built 174 modules in B2 and B3. Chromium 156.0.8078.79 reproduced the exact 18 known regression failures and three layout failures, with zero uncaught page errors. The regression messages matched after normalizing generated card copy IDs in two cases. Launch, pass, roll, cancel and confirm concession, rematch and byte-for-byte profile retention passed on desktop, mobile portrait and mobile landscape. [Known failure identities](#known-baseline-failures) · [Regression runner](../verification.html) · [Layout checks](../layout-checks.html)

| Check | Exact merged B2 | B3 |
| --- | --- | --- |
| Regression runner, 32 suites | 524 passed, 18 known failures | 524 passed, same 18 failures |
| Layout | 23 passed, three known failures | 23 passed, same three failures |
| Inspection at two desktop sizes | 68 passed | 68 passed |
| Deployment | 4 passed | 4 passed |
| Layered combat | 48 passed | 48 passed |
| Carried targeted production smoke | 42 passed | 42 passed |
| New targeted production smoke | — | 18 passed |

The carried smoke scenarios were reconstructed from the B1 and B2 reports. An isolated browser fixture supplied initial state and drove the shipped controls at 1280×720 and 393×852. The nine new scenarios ran at both sizes and covered Winged Duelist's skipped counterattack, Stun Curse and Bare Knuckles Extra cast, spent equipment under suppression, Riddle Sphinx's visible Confusion and recoil, Alchemist's fee and activation gate, active and paralyzed Sea Monk, Web Spider's placement Status, Flying Claw's equipment transfer, and Stone Giant's resistance message. The separate manual Play checklists were outside these runs. [Carried smoke scope](#b2-production-chromium) · [Layered combat checks](../layered-combat-view-checks.html)

#### Fixed-recipe and obligation comparisons

All 200 Node fixed-recipe replays matched the exact merged B2 terminal gameplay records and per-match metrics, including winner, ending reason, turns, actions and power. The canonical comparison normalizes only generated match and card-copy identities. Production Chromium independently matched all 200 serialized replay results and metrics. Both 24-match obligation and protection batches matched B2's terminal records, per-match metrics and settlement summaries. The fixed recipes and the seeded coverage Player and production Rival policies carry forward. [Match simulation](../match-simulation.js) · [Obligation runner](../scripts/simulate-increment-9.mjs)

| Starting seed | Fixed replays | Player / Rival wins | Ending reason |
| ---: | ---: | ---: | --- |
| `20270701` | 100 | 2 / 98 | 100 Base |
| `4294967246` | 100 | 4 / 96 | 100 Base |

| Starting seed | Obligation matches | Player / Rival wins | Bank payments P / R | Guard cancellations P / R | Liquidations P / R | Bankruptcies P / R |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `20270701` | 24 | 0 / 24 | 36 / 82 | 18 / 0 | 127 / 31 | 14 / 0 |
| `4294967246` | 24 | 1 / 23 | 43 / 78 | 26 / 0 | 131 / 46 | 16 / 0 |

#### Seeded expansion simulations

Two 240-match batches used test-only 50-card recipes, the exploratory Player policy and the production Rival. All 480 matches passed gameplay and committed-event audits and ended at Base. Player and Rival wins were 7 / 233 from seed `20270701` and 2 / 238 from seed `4294967246`. The wins describe exploratory coverage with these recipes. Both participants drew and used all eight additions and fought with all six creatures in each batch. [B3 simulation runner](../scripts/simulate-increment-10-b3.mjs) · [Gameplay audit](../simulation-audit.js)

| Card | Committed effect across both batches | Player | Rival |
| --- | --- | ---: | ---: |
| Flying Claw | Paralysis Hit as fighter | 54 | 22 |
| Flying Claw | Paralysis Hit as equipment | 29 | 57 |
| Web Spider | Terrain Bond entry | 409 | 479 |
| Web Spider | Paralysis Hit | 131 | 164 |
| Alchemist | Paralysis from activation | 143 | 10 |
| Sea Monk | Effect-free combat as defender | 48 | 122 |
| Winged Duelist | Paralysis Hit | 89 | 103 |
| Riddle Sphinx | Confusion Hit | 61 | 96 |
| Bare Knuckles | Persistent status application | 464 | 35 |
| Bare Knuckles | Effect-free combat activation, by caster | 96 | 16 |
| Stun Curse | Paralysis from spell | 498 | 11 |

The two batches observed 45 Player and 261 Rival skipped strikes from Paralysis, including nine and 23 affected multi-strike opportunities. The audit recorded 19 and 16 status Hits after partial prevention, four and 21 physical recoil packets, and four and six confirmed recoil deaths. It also recorded 81 and 73 nonlethal Earth Health reductions received, 20 and 85 qualifying Timed Bounty awards, and 121 paid Player equipment uses in effect-free combat. The Rival passed on equipment in those battles. The ledger audit checked each Bounty award against its qualifying death and verified that self-inflicted recoil and effect-free combat produced no award. [Committed event audit](../scripts/simulate-increment-10-b3.mjs)

Numerical scroll recoil, consecutive recoil, recoil to temporary Health, lethal Riddle Sphinx preparation damage, and Sea Monk on the invader side were covered by focused fixtures. The seeded runs observed none of those cases. Sea Monk's Defensive restriction prevents ordinary hand invasion and movement. [GDD Defensive rule](Power_Crystals_GDD_v1_2.md#keyword-and-status-reference)

### B3 remaining work

| Card or stage | Dependency |
| --- | --- |
| Ancient Bones (`card_22`), Rat Bones (`card_30`), Ashbird (`card_95`) | Increment 11 replacement handling. |
| Rakshasa (`card_175`), Tithe Pike (`card_281`) | Resumable combat-time controller choices. |
| Coal Golem (`card_70`), Pyre Hound (`card_83`), Solitude Stone (`card_38`), Substitute (`card_438`) | The existing explicit source decisions. |
| Scatter Scroll (`card_257`) | Increment 12 displacement and continuation. |
| Unsupported generated forms and reserved Special cards | Supported named generation or explicit Rival recipe eligibility, as applicable. |

B4 depends on preserving the original revealed sources while the current equipment slots change. Run the four original-source stages in order, prevent a consumed source from acting again, and evaluate current-slot protections before destruction, transfer or replacement. Keep paid equipment tied to its committed copy through forecasts, combat playback and return or consumption. Retest effect-free preparation, Paralysis, the paid response queue and final settlement against each equipment conflict. [Equipment conflict rules](Power_Crystals_GDD_v1_2.md#before-combat-equipment-conflicts) · [Expansion sequence](CARD_EXPANSION_PLAN.md#10-extend-the-ordered-combat-event-pipeline)

## B4 ordered equipment conflicts

B4 starts at `b9ce8e3b69cccbb5c8f0a9f0d4debb0279257ab9`, the merged PR #13 commit on `main`. Its second parent is the B3 development head `89a6eed60584d47271496b3efb903f839ba3568d`. The verified baseline has 408 ordinary cards and 1,517 passing deterministic tests. [Merged B3 PR](https://github.com/Ozwaldo4581/PowerCrystals/pull/13)

### B4 activation

| Card | Stable ID | Kind | Rarity | Released behavior |
| --- | --- | --- | --- | --- |
| Priest | `card_1` | Creature | Rare | Protects its slot and cleanses a target creature's status with a 50 C activation. |
| Pickpocket | `card_53` | Creature | Common | Steals the opponent's current equipment into its own empty slot. |
| Scholar | `card_178` | Creature | Rare | Creature assist and equipment protection while fighting. |
| Scrap Imp | `card_204` | Creature | Uncommon | Destroys eligible unprotected equipment. Its normal scroll restriction applies during selection. |
| Gift Imp | `card_209` | Creature | Rare | Requires one owned Air territory for hand deployment and forcibly gifts its current equipment during combat. |
| Imp Claw | `card_282` | Item | Common | Destroys a weapon, scroll or tool. |
| Imp Fang | `card_283` | Item | Common | Destroys armor, a tool or a supporting creature. |
| Iron Dagger | `card_285` | Item | Uncommon | Attack +30 and equipment protection. |
| Halo Scroll | `card_317` | Item | Uncommon | Numerical scroll Attack 30, critical for a non-Neutral wearer, and equipment protection. |
| Thief's Glove | `card_318` | Item | Rare | Replaces and consumes itself with the opponent's equipment on a successful steal. |
| Battle Robe | `card_323` | Item | Uncommon | Health +30 and equipment protection. |

| Ordinary roster | Creatures | Items | Spells | Common | Uncommon | Rare | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Merged B3 | 204 | 64 | 140 | 153 | 135 | 120 | 408 |
| B4 additions | 5 | 6 | 0 | 3 | 4 | 4 | 11 |
| B4 | 209 | 70 | 140 | 156 | 139 | 124 | 419 |

Both original 50-card recipes, 5,000 Total Power victory threshold, landing-only Exchange, version 1 profiles and stable identities retain their established rules. Victory rewards draw nine times uniformly with replacement from the ordinary pool. Fire Lily (`card_240`) remains reserved for explicit Rival recipes. [B4 definitions](../assets/power-crystals-expansion-k.json) · [Machine-readable coverage](catalog/implementation-coverage.json) · [Fixed recipes](../Power_Crystals_Fixed_Decks.json) · [Rules overrides](RULES_OVERRIDES.md)

### B4 mechanics

- Both choices stay sealed until joint reveal. The live commit removes and pays for the original copies once. The invader creature's Before combat effects go first, followed by the defender creature, the invader's original equipment and the defender's original equipment. Creature and equipment effects retain their printed order within each source. A source that leaves its original slot forfeits its opportunity. Each committed record preserves both the revealed and the final equipment identities. [Equipment conflicts](../combat-equipment-conflicts.js) · [Reveal and settlement](../rules.js)
- Each operation reads the current slot and applies literal categories. Both ordinary assists and Equipment creatures count as supporting creatures. An eligible wearer or its current equipment can protect an occupied slot. A supporting Priest or Scholar contributes printed statistics. Equipment creatures also contribute their expressly transferable effects. Paralysis suppresses ordinary creature effects and effect-free combat suppresses the conflict phase along with equipment benefits. The existing Ferryman priority, Timed Bounty suppression and external Riddle Sphinx modifier carry through the same combat pipeline. [Equipment registration](../equipment.js) · [Equipment conflict rules](RULES_OVERRIDES.md#ordered-equipment-conflicts)
- Destruction clears the slot before statistics and removes that copy's remaining effects. Theft and gifting move the same copy and waive additional costs and recipient class restrictions. A forced transfer preserves printed stats and eligible later effects. Successful Glove theft consumes the displaced Glove. A protected opposing slot blocks gifting and retains both copies. Destroyed and displaced equipment go to spent exactly once, and later returns use the surviving current wearer, including item-specific hand return and full-hand disposal. Equipment consumption stays outside creature death accounting and Bounty payouts. [Combat resolution](../combat.js) · [Equipment conflict rulings](Power_Crystals_GDD_v1_2.md#before-combat-equipment-conflicts)
- The Blood Slime growth event uses the ordinary-assist eligibility already covered in B3 and the GDD's card-specific assist ruling. Growth uses the printed Max Health of the eligible copy present at that moment, increases current Health by the actual capped permanent gain, and persists if a later conflict removes the assist. At the 100 cap a surviving assist still contributes temporary stats. The preparation snapshot subtracts the original committed cards and discards, and applies the final slots for equipment-based stat and initiative effects. [Combat preparation](../combat-preparation.js) · [Card-specific rulings](Power_Crystals_GDD_v1_2.md#card-specific-combat-rulings)
- Rival enumerates legal hypothetical loadouts from the public projection through the same conflict stage, then evaluates the numerical and later combat outcomes using the final slots. Live RNG is sampled only for the jointly revealed choices. Playback renders committed records for choices, conflict outcomes, stat changes, return and consumption, and leaves manual Continue in control of acknowledgment. [Rival forecasts](../rival-evaluator.js) · [Public projection](../rival-public.js) · [Combat playback](../combat-view.js)

### B4 deterministic verification

Catalog validation passed for 487 master definitions, 367 indexed references, 419 ordinary registrations, reserved Fire Lily and both fixed recipes. The full expansion suite passed **1,586 tests**, comprising all 1,517 carried tests and 69 additional tests. Vite 7.3.8 built 175 modules. [Catalog validator](../scripts/validate-catalog.mjs)

The focused cases exercise both participants across exact category filters, same-definition copy identity, cancellation of displaced original effects, protection, successful and failed theft and gifting, forced class bypass, paid and free defenses, Blood Slime growth and cap, Halo Scroll strikes and Priest's activation. They also verify concealed choices, public forecasts, equipment spending and hand/deck returns, Bounty attribution, off-turn overflow, land ownership and toll. Carried B1–B3 fixtures cover status timing, external auras, reflection, absorption, Hit effects, death checkpoints and later settlement. The paid equipment response tier has a synthetic transferred-copy case for each controller. In normal play each self-protecting item blocks theft. Transferred initiative, defensive responses and return effects are covered with printed cards. [Equipment fixtures](../scripts/expansion-increment-10-b4-equipment.test.mjs) · [Card abilities](../scripts/expansion-increment-10-b4-card-abilities.test.mjs) · [Rival fixtures](../scripts/expansion-b4-rival.test.mjs) · [Paid response and continuation fixtures](../scripts/expansion-combat-obligations.test.mjs)

### B4 production Chromium

| Check | Exact merged B3 | B4 |
| --- | --- | --- |
| Regression runner, 32 suites | 524 passed, 18 known failures | 524 passed, same 18 failure identities |
| Layout | 23 passed, three known failures | 23 passed, same three failure identities |
| Inspection, two desktop sizes | 68 passed | 68 passed |
| Deployment | 4 passed | 4 passed |
| Layered combat, desktop and mobile portrait | 48 passed | 56 passed, including all 48 carried checks |
| Carried targeted production smoke, desktop and mobile portrait | 60 passed | 60 passed |
| New targeted production smoke, desktop and mobile portrait | — | 20 passed |

Chromium 156.0.8078.79 reproduced the known regression and layout cases. The four new layered scenarios at both sizes cover original-versus-current equipment playback, destruction and protection cues, forced transfer and later disposal. The legacy player-facing smoke scenarios were reconstructed from the completion reports and ran through shipped controls at 1280×720 and 393×852. The active and paralyzed Sea Monk branches ran as separate checks at each size. Launch, pass, roll, cancel and confirm concession, rematch and byte-for-byte stored-profile retention also passed at desktop, mobile portrait and mobile landscape. The standalone manual Play checklists were outside these runs. [Known failure identities](#known-baseline-failures) · [Regression runner](../verification.html) · [Layered checks](../layered-combat-view-checks.html)

The 20 new smoke checks use ten scenarios at both sizes. They cover dual Thief's Gloves, Scrap Imp removing an original source, Iron Dagger's protection and Attack, Pickpocket's transferred initiative and original payment, Gift Imp transferring Echo Scroll for return to the recipient, a protected Gift Imp destination, failed Glove theft, forced Halo Scroll use by a Neutral wearer, Priest cleansing with Spell Guard present, and Blood Slime growth completed before Imp Fang destroys the assist. When a smoke requires a particular Rival equipment choice, the isolated fixture supplies it to the shipped commitment path. Autonomous Rival decisions are covered in the public forecast fixtures and seeded simulations. [Combat playback](../combat-view.js) · [Rival fixtures](../scripts/expansion-b4-rival.test.mjs)

### B4 seeded verification

All 200 fixed-recipe replays matched merged B3 in winners, ending reasons, action metrics and normalized terminal gameplay, including board, economy, cards, logs, recorded combat and destruction history. The comparison canonicalizes generated IDs and excludes the additive equipment receipts and playback frames. Both 24-match obligation batches also matched per-match results and settlement metrics. These comparisons ran in Node with the carried Player coverage policy and production Rival policy. Production Chromium independently matched all 200 rendered fixed-recipe results, per-match metrics and aggregate summaries without runtime page errors. [Replay comparison runner](../scripts/compare-increment-10-b4-replays.mjs) · [Obligation audit](../scripts/simulation-obligations.mjs) · [Browser simulation runner](../verification.html)

| Starting seed | Fixed matches | Player / Rival wins | Obligation matches | Player / Rival wins | Bank payments P / R | Guard cancellations P / R | Liquidations P / R | Bankruptcies P / R |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `20270701` | 100 | 2 / 98 | 24 | 0 / 24 | 36 / 82 | 18 / 0 | 127 / 31 | 14 / 0 |
| `4294967246` | 100 | 4 / 96 | 24 | 1 / 23 | 43 / 78 | 26 / 0 | 131 / 46 | 16 / 0 |

Both 240-match expansion batches used test-only recipes, the exploratory Player policy and the production Rival. All 480 ended at Base and passed the gameplay and committed-event audits. The first batch produced 0 Player and 240 Rival wins. The second produced 2 Player and 238 Rival wins. These seeded runs measure interaction and card usage coverage. Both participants drew and used all eleven additions, fought with all five creatures, equipped all six items and activated Priest in each batch. [Expansion runner and audit](../scripts/simulate-increment-10-b4.mjs)

| Committed event across both batches | Player | Rival |
| --- | ---: | ---: |
| Scrap Imp destruction | 2 | 59 |
| Imp Claw destruction | 14 | 33 |
| Imp Fang destruction | 10 | 9 |
| Pickpocket theft | 8 | 83 |
| Thief's Glove theft | 22 | 20 |
| Gift Imp forced transfer | 106 | 11 |
| Blocked conflict attempts | 112 | 69 |
| Ineligible conflict attempts | 1,002 | 376 |
| Original payments committed | 2,338 | 1,457 |
| Crystal cost of commitments | 138,130 | 79,630 |
| Equipment copies destroyed | 101 | 26 |
| Equipment copies consumed by displacement | 30 | 21 |
| Transferred passive stat contribution | 15 | 83 |
| Transferred initiative contribution | 3 | 20 |
| Transferred consecutive attacks | 1 | 13 |
| Defensive responses from transferred equipment | 2 | 22 |
| Paid obligations in combat after transfer | 8 | 9 |
| Transferred equipment returned to hand / deck / spent on full hand | 5 / 1 / 0 | 27 / 6 / 16 |
| Forced use despite ordinary category restriction | 1 | 8 |
| Priest activations | 84 | 13 |
| Scholar ordinary assists | 48 | 42 |
| Halo Scroll elemental / Neutral wearer strikes | 46 / 15 | 68 / 5 |
| Blood Slime growth | 48 | 79 |

Both participants recorded successful protection from all five printed protection sources. The audited 250 transfers include one battle with two originally committed Thief's Gloves and one resolved theft. Five Timed Bounty awards after equipment transfer each matched a qualifying opposing creature death. The audit followed the actual copy through commitment, slot changes and final disposition and checked that transfer incurs no additional charge. [Expansion runner and audit](../scripts/simulate-increment-10-b4.mjs)

### B4 increment 10 reconciliation

| Original candidate group | Original count | Active through B4 | Remaining dependency |
| --- | ---: | ---: | --- |
| Ordered combat events, including Bounty | 29 | 24 | Ancient Bones, Rat Bones and Ashbird need replacement handling. Rakshasa and Tithe Pike need resumable combat-time controller choices. |
| Defensive responses | 9 | 9 | Complete. |
| Cross-phase statuses | 10 | 10 | Complete. Headsman and Banshee shipped in B1. |
| Equipment conflicts | 11 | 11 | Complete in B4. |
| **Original total** | **59** | **54** | **Five held.** |

Gravestone (`card_319`) shipped early from Increment 12 in B1. Increment 8 had already released Dusk Wight (`card_63`), Blood Midge (`card_116`), Venom Troll (`card_166`) and Doom Necklace (`card_268`), outside the original 59. [Original candidates](#starting-revision-and-roster) · [Coverage](catalog/implementation-coverage.json)

| Held card or group | Dependency |
| --- | --- |
| Ancient Bones (`card_22`), Rat Bones (`card_30`), Ashbird (`card_95`) | Increment 11 replacement timing, permanent identity and the reserved territory. |
| Rakshasa (`card_175`), Tithe Pike (`card_281`) | Resumable controller choice at the applicable combat event, with Player and Rival selection, revalidation, payment and settlement. |
| Coal Golem (`card_70`) | Which Fire territories count toward spell and activation destruction payouts, and at which snapshot. |
| Pyre Hound (`card_83`) | Whether the printed halving applies to numerical scroll damage as well as physical damage. |
| Solitude Stone (`card_38`) | Which placements count against its restriction and how exchange treats the departing creature. |
| Substitute (`card_438`) | Who selects the substitute and which costs and requirements apply. |
| Scatter Scroll (`card_257`) | Increment 12 displacement and continuation. |
| Doomsayer (`card_41`) and other unsupported Special cards | Their individual documented mechanics and verified availability. Doomsayer still needs its board-wide activated damage, self-destruction and surviving fee. |
| Twin Golem (`card_23_1`), Titan Golem (`card_6_1`), Reed Stalker (`card_293_1`), Flame Dragon (`card_76_1`), Sword Queen (`card_229_1`) | Verified named generation and transformation paths. |

Use a focused follow-up for Rakshasa and Tithe Pike's shared controller-choice continuation. Increment 11 can then establish entering, temporary and permanent forms, implement named endpoints and one replacement per defeated participant with item precedence, and finish exact named lookups and cleanup on every combat exit. [Pending source decisions](CARD_EXPANSION_PLAN.md#source-decisions-to-resolve-before-activation) · [Increment 11 plan](CARD_EXPANSION_PLAN.md#11-implement-typed-forms-and-replacement)

## B5 resumable combat-time controller choices

B5 starts from `374d4420725297d1880ef37cf6070e8f3661a65d`, the actual merged revision of PR #14 on `main`. [Merged B4](https://github.com/Ozwaldo4581/PowerCrystals/commit/374d4420725297d1880ef37cf6070e8f3661a65d)

### B5 activation

| Card | ID | Printed definition |
| --- | --- | --- |
| Rakshasa | `card_175` | Rare Earth creature. 50 Attack, 30 Health and 30 Max Health, 70 C, 140 C Tithe reference. Requires owning one Earth territory for from-hand deployment. |
| Tithe Pike | `card_281` | Uncommon Weapon. 40 C, 60 C Tithe reference, +20 Attack. |

| Catalog | Creatures | Items | Spells | Common | Uncommon | Rare | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Merged B4 | 209 | 70 | 140 | 156 | 139 | 124 | 419 |
| B5 | 210 | 71 | 140 | 156 | 140 | 125 | 421 |

The original 50-card recipes, version 1 profile, 5,000 Total Power threshold and landing-only Exchange carry forward. Player victory grants nine uniform draws with replacement from the ordinary pool. Fire Lily (`card_240`) remains available for explicit Rival recipes. [Runtime definitions](../assets/power-crystals-expansion-l.json) · [Coverage](catalog/implementation-coverage.json) · [Fixed recipes](../Power_Crystals_Fixed_Decks.json)

### B5 mechanics

- The ordered combat resolver suspends at the applicable victory effect. The decision carries the battle and event position, typed share effect, source copy, controller, confirmed defeated identity and affinity snapshot, legal elements and current quantities or prices. The continuation retains the fighters, committed equipment, battle territory, recorded damage and effects, destruction records, queued obligations and the remaining event order. The session checks the decision ID and entitled controller before the resolver revalidates the option against the suspended event. Earlier strikes, RNG samples, payments and effect records stay committed. [Combat resolver](../combat.js) · [Checkpoints](../combat-events.js) · [Session](../session.js)
- Rakshasa counts the opponent's units at its victory event. Every positive leading element is eligible, including a tie whose resulting destruction rounds to zero. One eligible type resolves directly, and no opposing shares produces no mutation. The selected type loses `floor(0.30 × units)` shares without compensation. Current prices carry forward. [Victory share effects](../combat-victory-shares.js) · [GDD B6 rulings](Power_Crystals_GDD_v1_2.md#b6-one-map-and-duel-interpretations)
- Tithe Pike checks its surviving current slot, so the eligible wearer after theft or forced gifting controls the effect. The confirmed defeated creature supplies the affinity snapshot. Neutral supplies no option, one eligible affinity resolves immediately, and two eligible affinities require one selection. The market stores the selected price at `max(1, floor(current price / 2))` through the existing structural adjustment, revaluing both holders. Effect-free combat suppresses both effects. Paralysis suppresses an affected Rakshasa's ordinary creature effect and preserves the eligible effects of already committed equipment. [Victory share effects](../combat-victory-shares.js) · [Market](../shares.js) · [Specific combat rulings](Power_Crystals_GDD_v1_2.md#card-specific-combat-rulings)
- Each decision follows the effect controller, including Player decisions on Rival's turn. The Player sees the source, source controller and the legal elements with the resulting unit loss or price. Creature victory resolves before item victory. When both require choices, the first resolution commits before the second prompt appears. Committed share effects enter the combat log and playback resumes from the next frame. Escape leaves a mandatory selection open. Final, manual Continue acknowledges the settled result. [Session](../session.js) · [Combat presentation](../combat-view.js)
- Rival decisions use the public legal options to score share valuations, dividends and projected obligations. Equal strategic scores use Fire, Water, Earth, Air order. Equipment forecasts enumerate reachable chance and choice branches on isolated hypothetical fights. Rival branches use the highest Rival score and Player branches use the lowest. The forecasts consume no live RNG and use public loadouts and pile counts. Exploration uses a separate simulation policy. [Rival evaluator](../rival-evaluator.js) · [Public projection](../rival-public.js) · [Simulation](../match-simulation.js)
- Combat finishes later checkpoints, Health cleanup, equipment settlement, territory ownership and the landing toll after the last choice. Later liquidation uses the current quantities and prices. Already recorded obligation amounts stay fixed. The choice and its share mutation do not create creature deaths or Timed Bounty payouts. [Settlement](../rules.js) · [Obligations](../obligations.js) · [Shares](../shares.js)

### B5 verification

Catalog validation passed for 487 master definitions, 367 indexed references, 421 ordinary registrations, reserved Fire Lily and both fixed recipes. The full expansion suite passed **1,630 deterministic tests**, including all 1,586 carried tests and 44 additions. All tests ran. The new cases comprise 36 combat and session tests, five Rival strategy tests and three catalog and profile tests. All 404 catalog and profile tests passed. [Catalog validator](../scripts/validate-catalog.mjs) · [Catalog fixtures](../scripts/expansion-catalog.test.mjs)

Focused fixtures cover both controller roles, base and Tithe prices, owned Earth deployment, legal options, rounding and current share valuation. They exercise consecutive mandatory choices, stale and duplicate submissions, sampled setup and Hit effects, opening death checkpoints and later reflection, Confusion recoil, Poison and armed destruction. Timing fixtures check a committed Crystal Guard grant before a Pike choice, a later Victory Coin grant after a Rakshasa choice and Harvest Plow's effect on price quotes for reserved territory. Other fixtures verify off-turn Oracle overflow, theft and gifting, equipment return and consumption, status gates, Timed Bounty, frozen debt, live liquidation and one toll. Rival fixtures check strategic evaluation, public loadouts and the order of choice and chance branches. [Combat continuation fixtures](../scripts/expansion-increment-10-b5-combat-choices.test.mjs) · [Rival fixtures](../scripts/expansion-increment-10-b5-rival.test.mjs)

#### B5 production Chromium

Vite 7.3.8 built 175 modules. Chromium 156.0.8078.79 reported zero uncaught page errors. Launch, pass, roll, cancel and confirm concession, rematch and byte-for-byte retention of the stored profile passed at 1280×720, 393×852 and 852×393. An initial concurrent run timed out waiting for seven fixture reports. The isolated rerun completed all 32 regression suites. [Production build](../README.md#production-build) · [Verification runner](../verification.html)

| Check | Merged B4 | B5 |
| --- | --- | --- |
| Regression, all 32 suites | 524 passed, 18 known failures | 524 passed, same 18 failures |
| Layout | 23 passed, three known failures | 23 passed, same three failures |
| Inspection, two desktop sizes | 68 passed | 68 passed |
| Deployment | 4 passed | 4 passed |
| Layered combat, desktop and mobile portrait | 56 passed | 62 passed, including all 56 carried checks |
| Carried targeted production smoke, desktop and mobile portrait | 80 passed | 80 passed |
| New targeted production smoke, desktop and mobile portrait | — | 8 passed |

The failing regression cases were `decks` 6, `summon` 10/11/12/14, `commands` K, `debt` I, `battle-presentation` L/N/P, `creature-assist` M, `movement-status` O, `token-movement` 7, `card-collection` 5/8, `deck-select` 8 and `audio` 1/20. The three layout failures were seventh-slot discard controls at 1280×720 and 1920×1080, and the long turn prompt at 1920×1080. Failure messages matched after canonicalizing generated card-copy identities in two cases. [Known baseline failures](#known-baseline-failures) · [Layout](../layout-checks.html)

The three new layered scenarios run at both desktop and mobile portrait sizes. They exercise four tied Rakshasa options, the subsequent Pike choice, Escape, viewport fit, playback from the first new frame, one strike cue and separate result acknowledgment. They also check Player defender choices on Rival's turn and fast Rival decisions that advance playback without exposing selection controls to the Player. [Layered combat](../layered-combat-view-checks.html)

Separate Playwright smoke ran the shipped controls with isolated fixtures at 1280×720 and 393×852. All 19 reconstructed B1 and earlier scenarios and all 21 B2–B4 scenarios passed at each size on both revisions. The four new scenarios also passed at each size. They exercise Player and autonomous Rival selection on each participant's turn, two consecutive decisions, the committed quantity and price changes and final Continue. The standalone manual Play checklists were outside the automated runs. [Carried B4 smoke](#b4-production-chromium) · [Combat presentation](../combat-view.js)

#### B5 fixed-recipe and obligation replays

All 200 Node fixed-recipe replays matched merged B4 in winners, ending reasons, action metrics, committed logs and terminal state. The 48 carried obligation and protection matches also matched per match and in the settlement totals below. The established capture runner canonicalized generated match and card-copy identifiers. The B5 comparison omitted the additive, null terminal `combatChoice` field. All runs used the established seeds and policies and ended at Base. Production Chromium separately matched all 200 rendered per-match results, metrics and aggregate summaries byte for byte. [Replay capture runner](../scripts/compare-increment-10-b4-replays.mjs) · [Obligation fixtures](../scripts/simulation-obligations.mjs) · [Browser simulation runner](../verification.html)

| Starting seed | Fixed matches | Player / Rival wins | Obligation matches | Player / Rival wins | Bank payments P / R | Guard cancellations P / R | Liquidations P / R | Bankruptcies P / R |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `20270701` | 100 | 2 / 98 | 24 | 0 / 24 | 36 / 82 | 18 / 0 | 127 / 31 | 14 / 0 |
| `4294967246` | 100 | 4 / 96 | 24 | 1 / 23 | 43 / 78 | 26 / 0 | 131 / 46 | 16 / 0 |

#### B5 seeded expansion matches

The two 240-match batches rotate nine directed pairings from three test-only 50-card recipes. Each recipe includes both B5 cards, share sources and dual-affinity creatures. The exploratory Player Exchange policy builds equal holdings and the Rival uses production strategy. Both participants fought with Rakshasa and committed Tithe Pike in each batch. All 480 matches passed the gameplay and committed-event audits. The audit follows the eligibility, committed unit and price changes, defeated creature and current equipment identities, applicable Bounty and final settlement. [B5 expansion runner and audit](../scripts/simulate-increment-10-b5.mjs)

| Committed result | Seed `20270701` Player / Rival | Seed `4294967246` Player / Rival |
| --- | ---: | ---: |
| Matches won, all ending at Base | 2 / 238 | 4 / 236 |
| Rakshasa tied-element selections | 2 / 3 | 4 / 9 |
| Rakshasa unique maximum resolutions | 47 / 80 | 50 / 73 |
| Share units destroyed | 204 / 193 | 206 / 182 |
| Zero-unit share losses | 2 / 6 | 5 / 6 |
| Tithe Pike dual-affinity selections | 27 / 83 | 39 / 75 |
| Tithe Pike single-affinity reductions | 45 / 51 | 62 / 37 |
| Price effects with holdings on both sides | 3 / 3 | 4 / 7 |
| Sequential mandatory choices in one battle | 1 / 0 | 0 / 1 |
| Creature-before-item share mutations in one battle | 8 / 2 | 6 / 4 |
| Pike effects after equipment transfer | 1 / 17 | 7 / 9 |
| Timed Bounty awards in audited battles | 11 / 26 | 23 / 31 |
| Victory share effects after terminal reflection | 4 / 6 | 5 / 4 |
| Frozen combat obligations in audited battles | 1 / 0 | 0 / 0 |
| Share liquidations after audited battles | 4 / 1 | 8 / 0 |

The autonomous runs observed a three-way Rakshasa tie, a Pike selection at the price floor and 21 off-turn Rival decisions, including two Rakshasa and 19 Pike choices. Four-way ties, off-turn Player choices, share effects triggered by a recoil death and off-turn hand overflow in a battle with a choice were absent from the simulations and passed in focused fixtures. The seeded results measure exercised interactions and card use. [B5 expansion runner and audit](../scripts/simulate-increment-10-b5.mjs) · [Combat continuation fixtures](../scripts/expansion-increment-10-b5-combat-choices.test.mjs)

### B5 increment 10 reconciliation

| Original candidate group | Original count | Active through B5 | Remaining dependency |
| --- | ---: | ---: | --- |
| Ordered combat events, including Bounty | 29 | 26 | Ancient Bones (`card_22`), Rat Bones (`card_30`) and Ashbird (`card_95`) require Increment 11 replacements. |
| Defensive responses | 9 | 9 | Complete. |
| Cross-phase statuses | 10 | 10 | Complete. |
| Equipment conflicts | 11 | 11 | Complete. |
| **Original total** | **59** | **56** | **Three require replacements.** |

Gravestone remains a separate early Increment 12 activation. Coal Golem's Fire territory payout, Pyre Hound's scroll halving, Solitude Stone's placement and exchange, and Substitute's selection and payment remain source decisions. Scatter Scroll retains its Increment 12 displacement dependency. Unsupported Special entries and named generated forms remain held. [Coverage](catalog/implementation-coverage.json) · [Source decisions](CARD_EXPANSION_PLAN.md#source-decisions-to-resolve-before-activation)

Increment 11 can reuse the typed event continuation for documented form and affinity selections. Preserve the entering, current and permanent identities separately and give each effect the snapshot specified by its ruling. Retain the ordered checkpoint, current-controller validation and one settlement path when adding replacement handling. [Increment 11 plan](CARD_EXPANSION_PLAN.md#11-implement-typed-forms-and-replacement) · [GDD transformations](Power_Crystals_GDD_v1_2.md#b3-transformations-copies-and-generated-cards)

## Final Increment 10 reconciliation after C5

Ancient Bones (`card_22`), Rat Bones (`card_30`) and Ashbird (`card_95`) activate in Increment 11 C5 with their confirmed-defeat effects and secondary rules. This closes all 59 original Increment 10 candidates. [C5 activation](INCREMENT_11_COMPLETION.md#c5-ordinary-activation) · [Coverage](catalog/implementation-coverage.json)

| Original candidate group | Original count | Active through C5 |
| --- | ---: | ---: |
| Ordered combat events, including Bounty | 29 | 29 |
| Defensive responses | 9 | 9 |
| Cross-phase statuses | 10 | 10 |
| Equipment conflicts | 11 | 11 |
| **Original total** | **59** | **59** |

Gravestone (`card_319`) remains the separate early Increment 12 activation from B1. Bone Brooch (`card_295`) is an original Increment 11 candidate. The existing source decisions and deferred Increment 12 interactions retain their scheduled reviews. [Source decisions](CARD_EXPANSION_PLAN.md#source-decisions-to-resolve-before-activation) · [Remaining work](INCREMENT_11_COMPLETION.md#c5-remaining-dependencies)
