# Power Crystals

Game Design Document

Version 1.2<br>Naming and fixed decks revision, 3 December 2026

Complete rules for one human-versus-Rival duel on Crystal Circuit, with the repeatable nine-card victory-pack loop and the full 487-card master addendum.

Both 50-card deck lists are defined. See Addendum A for the player starter and Addendum D for the Rival.

## Contents

[Design authority and scope](#design-authority-and-scope)

[Experience and boundaries](#experience-and-boundaries)

[Complete game loop](#complete-game-loop)

[Rules at a glance](#rules-at-a-glance)

[Collection, packs and deckbuilding](#collection-packs-and-deckbuilding)

[Crystal Circuit, the only map](#crystal-circuit-the-only-map)

[Match setup and public information](#match-setup-and-public-information)

[Card zones, use and costs](#card-zones-use-and-costs)

[The complete turn](#the-complete-turn)

[Movement, arrival and laps](#movement-arrival-and-laps)

[Crystals, Total Power and income](#crystals-total-power-and-income)

[Territory ownership, chains and tolls](#territory-ownership-chains-and-tolls)

[Territory commands](#territory-commands)

[Deck lifecycle and hand capacity](#deck-lifecycle-and-hand-capacity)

[Elemental shares and the exchange](#elemental-shares-and-the-exchange)

[Shortage, liquidation and bankruptcy](#shortage-liquidation-and-bankruptcy)

[Combat rules](#combat-rules)

[Status timing and card interpretation](#status-timing-and-card-interpretation)

[Victory, loss and match termination](#victory-loss-and-match-termination)

[Rival behavior and fairness](#rival-behavior-and-fairness)

[Screens, feedback and usability](#screens-feedback-and-usability)

[Presentation and content direction](#presentation-and-content-direction)

[Persistence, randomness and recovery](#persistence-randomness-and-recovery)

[Resolution conventions and edge handling](#resolution-conventions-and-edge-handling)

[Balance targets and acceptance criteria](#balance-targets-and-acceptance-criteria)

[Addendum A — Player starter deck](#addendum-a--player-starter-deck)

[Addendum B — Catalog interpretation and card rulings](#addendum-b--catalog-interpretation-and-card-rulings)

[Addendum C — Complete master card list](#addendum-c--complete-master-card-list)

[Addendum D — Fixed Rival deck](#addendum-d--fixed-rival-deck)

[Source record and version notes](#source-record-and-version-notes)

## Design authority and scope

Power Crystals is a single-player collectible-card board game. One human player competes against one recurring computer-controlled Rival on one square circuit. Players summon creatures to claim territories, collect tolls, improve their holdings, use spells to change the board, and fight over valuable land. Winning grants new cards that expand the player's deckbuilding choices for the next match.

This document defines the complete v1 rules and content interpretation. It is independent of any development platform. The user's fixed requirements are one map, one enemy NPC, the accepted player starter deck, the fixed Rival deck, the complete renamed card catalog, and a victory pack containing exactly five Common, three Uncommon and one Rare card. A loss grants no reward.

All other numerical settings and ambiguity resolutions in this document are adopted Power Crystals v1 design decisions. They are usable defaults, subject to later playtesting and revision. Both starting decks contain exactly 50 cards.

The reference is Culdcept Saga's combination of board movement, territory ownership, card-based battles and deck construction. The [publisher's gameplay manual](https://www.culdcept.com/wp-content/themes/culdcept0.0.8/saga/manual/CuldceptSAGA_TU_02.pdf), [US instruction-manual scans](https://www.culdceptcentral.com/culdcept-saga/culdcept-saga-gallery/culdcept-saga-gallery-manual), and [original in-game help screens](https://www.culdceptcentral.com/culdcept-media/culdcept-gallery/culdcept-saga-gallery/culdcept-saga-gallery-in-game-help) establish the reference structure. The wording, map, progression, terminology and explicit completion rules here define Power Crystals.

Rule precedence is: a card-specific ruling in Addendum B; an explicit exception in that card's master entry; the general rules in this document; and then the ordinary meaning of a defined term. A rule that says an action cannot occur overrides an ordinary permission unless a card explicitly bypasses that restriction. A data typo never creates a new mechanic. The catalog uses v1.2 display names with the baseline IDs, printed values and costs; Addendum B resolves abbreviated or incomplete wording.

## Experience and boundaries

The intended experience is a readable tactical duel with meaningful economic choices. A player should be able to understand a prospective toll, see why a creature can or cannot be played, estimate a battle from public information, and identify how a newly earned card might improve the next deck.

The three central choices are which territories to defend and improve, when to spend crystals on cards instead of land, and which cards to include in a limited deck. The single fixed map keeps learning focused. The fixed Rival makes improvement visible through the player's decisions and collection, rather than through an expanding campaign.

The v1 scope includes all 487 master entries and their defined interactions, one board, one Rival, one active player deck, a collection, repeatable matches, reward opening, saving and resuming, and a rules reference. It excludes multiplayer, additional maps, additional opponents, a campaign, paid packs, trading, crafting, card selling, equipment for the player avatar, separate experience levels, daily rewards and a second reward currency. The development platform is intentionally undecided.

## Complete game loop

1.  On a new profile, grant the 50 starter cards listed in Addendum A and make that exact list the active deck. This is a one-time grant.

2.  Enter the collection and deck screen. The player may inspect owned cards, review the Rival and map, edit a legal deck, or start a match.

3.  Play one complete match against the same Rival on Crystal Circuit. Every match begins with fresh board, crystals, shares, hands and shuffled decks.

4.  If the human wins, generate and grant one nine-card victory pack: five Common, three Uncommon, one Rare. Reveal those cards and show new owned quantities.

5.  If the human loses, concedes, abandons a match or draws, grant no cards and no other reward.

6.  Return to deck editing with the persistent collection intact. Start the next match when the deck is legal.

A match is the entire contest ending in a result. A turn is one participant's action sequence. A round consists of both participants completing one turn in the established match order. Rewards are never granted for an individual turn or round.

## Rules at a glance

| **Setting** | **Power Crystals v1 rule** |
| --- | --- |
| Participants | One human and one fixed Rival NPC |
| Board | Crystal Circuit, 24 spaces, one area, one square perimeter |
| Starting deck | Exact 50-card list in Addendum A |
| Legal deck size | Exactly 50 cards for both participants |
| Copy limit | At most four copies of a card ID in a starting deck |
| Opening hand | Four cards, then the first normal turn draws one |
| Hand limit | Six, with the overflow rules below |
| Starting crystals | 200 C per participant |
| Normal movement | One fair six-sided die, results 1–6 |
| Starting direction | Clockwise for both participants |
| Starting location | Base, space 0 |
| Initial land | Twenty empty level-1 territories, base value 100 C each |
| Checkpoints | Spaces 6 and 18, each pays 50 C on the first qualifying visit per lap |
| Exchange | Space 12, one share transaction on passage or arrival |
| Normal spell allowance | One spell; Extra cast may enable another spell in the same spell phase |
| Normal board action | One summon/invasion or one territory command after movement |
| Normal win | Reach or pass the base on your own turn with Total Power of at least 7,000 |
| Match limit | 100 complete rounds; higher Total Power wins, exact tie is a draw |
| Victory reward | Nine cards, exactly 5 Common + 3 Uncommon + 1 Rare |
| Loss or draw reward | None |

The opening hand, 50-card deck, fixed board, die range, economic constants, match cap and pack structure are explicit v1 choices. A card that fixes movement to 8 or a range of 6–8 overrides the ordinary six-sided die; it is not clamped to six.

## Collection, packs and deckbuilding

### Persistent ownership

The player owns quantities of card IDs. A saved deck is a selection of those quantities, not a separate purchase. The active deck must contain exactly 50 cards, must not use more copies of an ID than the collection owns, and must contain no more than four copies of an ID. There is no minimum creature, item, spell, element or rarity quota.

Deck editing may temporarily produce an incomplete or oversized list, but Start Match remains unavailable until every condition is met. The screen shows the exact missing or excess count and identifies copy-limit or ownership violations. The player may restore the accepted starter composition if all of its copies remain available; resetting a deck never resets the collection.

The first profile owns only its starter's 50 copies. Consequently, its first additional deckbuilding choices arrive after the first victory. A loss never removes owned cards. Cards discarded, destroyed, stolen, transformed, generated or consumed during a match never change persistent ownership.

### Exact reward algorithm

The reward pools are the 170 Common IDs, 155 Uncommon IDs and 146 Rare IDs in the master list. For each winning match, independently select five IDs uniformly from the Common pool, three uniformly from the Uncommon pool and one uniformly from the Rare pool. Sampling is with replacement. Every card of the same rarity has the same probability in its slot, regardless of type or element.

Duplicates within a pack and duplicates already owned are valid. There is no duplicate protection, pity rule, rarity upgrade, reroll, choice of pack type or conversion into currency. Owned quantities may exceed four; four is a starting-deck limit, not a collection cap. All 16 Special entries are excluded from packs.

The pack is granted exactly once when the winning match result is committed. Its nine IDs and resulting ownership quantities are saved before the reveal animation. Closing and reopening the game resumes that same reveal; it does not generate another pack. After W wins and no profile reset, the collection contains exactly 50 + 9W card copies. Losses do not change that total.

### Special entries and the Rival

Five decimal-number entries are generated forms and cannot be placed in either starting deck. The other eleven Special entries remain fully documented and have no player acquisition path in v1. They are eligible for a Rival deck only through explicit inclusion. The fixed recipe in Addendum D uses only Common cards. Addendum B lists every Special entry and every generation path.

The Rival has one fixed 50-card deck in Addendum D, obeys the four-copy limit, and uses the same in-match rules. It does not build from the player's collection, unlock cards, receive packs or change its deck after a loss. The content record is named Rival.

## Crystal Circuit, the only map

Crystal Circuit is the perimeter of a 7-by-7 square grid. It has 24 connected spaces with no branches, interior playable spaces, cross-board shortcuts or secondary areas. Increasing space IDs is clockwise; after 23 comes 0. Decreasing IDs is counterclockwise. Ordinary adjacency follows these edges, not visual proximity across the empty center.

Crystal Circuit. Move clockwise through increasing space IDs unless a card changes that move.

| **00**<br>Base | **01**<br>Fire | **02**<br>Water | **03**<br>Earth | **04**<br>Air | **05**<br>Fire | **06**<br>Checkpt.<br>A |
| --- | --- | --- | --- | --- | --- | --- |
| **23**<br>Air | CRYSTAL CIRCUIT<br>One area<br>20 territories, 4 special spaces<br>No interior routes |  |  |  |  | **07**<br>Water |
| **22**<br>Earth |  |  |  |  |  | **08**<br>Earth |
| **21**<br>Water |  |  |  |  |  | **09**<br>Air |
| **20**<br>Fire |  |  |  |  |  | **10**<br>Fire |
| **19**<br>Air |  |  |  |  |  | **11**<br>Water |
| **18**<br>Checkpt.<br>B | **17**<br>Earth | **16**<br>Water | **15**<br>Fire | **14**<br>Air | **13**<br>Earth | **12**<br>Exchange |

The map has a base at 0, checkpoint A at 6, an exchange at 12 and checkpoint B at 18. The other twenty spaces begin as five Fire, five Water, five Earth and five Air territories. Every territory starts unowned at level 1 with base value 100 C. Special spaces can never be owned, occupied by creatures, leveled or changed by a terrain effect.

### Space reference

| **Space** | **Type** | **Space** | **Type** |
| --- | --- | --- | --- |
| 0 | Base | 12 | Exchange |
| 1 | Fire | 13 | Earth |
| 2 | Water | 14 | Air |
| 3 | Earth | 15 | Fire |
| 4 | Air | 16 | Water |
| 5 | Fire | 17 | Earth |
| 6 | Checkpoint A | 18 | Checkpoint B |
| 7 | Water | 19 | Air |
| 8 | Earth | 20 | Fire |
| 9 | Air | 21 | Water |
| 10 | Fire | 22 | Earth |
| 11 | Water | 23 | Air |

The board has one area, also named Crystal Circuit. An effect referring to an area automatically uses this area. An effect referring to all players uses the human and Rival. Other players, an enemy player and a random opponent all refer to the single opposing participant unless the card expressly allows the caster to target themselves.

Cards may change a normal territory into Neutral or multi-element terrain. These are supported states on the same board, not additional maps. Neutral terrain grants no ordinary terrain bonus and forms no chain. Multi-element terrain grants the bonus to any non-Neutral creature, forms no chain and counts as none of the four ordinary elements for prerequisites or shares. Its base value remains 100 C. No card may create a new board space.

## Match setup and public information

At match start, validate both 50-card recipes. Copy each recipe into an immutable match template, independently shuffle its draw pile, and deal four cards. Reset crystals to 200 C, shares to zero, completed laps to zero, checkpoint markers to unvisited, creature-destruction counters to zero, all market adjustments to zero and all statuses to absent. Put both player tokens at the base facing clockwise. Starting at the base does not pay a lap bonus.

Use an unbiased coin flip to choose the first participant. That order stays fixed for the entire match. Begin at round 1. A round ends after the second participant's turn, whichever participant that is. The first participant takes the first normal draw. Neither participant receives a special opening compensation.

Both hands, all board creatures, permanent stats, statuses, crystals, Total Power, shares, share prices, draw-pile sizes, completed laps and checkpoint markers are public. Draw-pile order is hidden. A card that permits inspecting the top cards reveals them only to its controller. The NPC gets the same limited observation when it uses that effect.

Committed combat items are concealed until both participants have committed. During this window, the public hand and wallet display remain at their pre-commit snapshot, so an item cannot be identified from a disappearing card or a visible cost deduction. A preview must not expose hidden selections or future random outcomes.

## Card zones, use and costs

Cards have three kinds: creature, item and spell. Creature affinity is Neutral, one of the four ordinary elements, or the pair of ordinary elements assigned to that dual-affinity creature in Addendum B. There are ten dual-affinity creature entries. Item categories are Weapon, Armor, Tool and Scroll. Spell classifications identify single-target or multi-target, instant or status effects; the written target still governs.

The match has a draw pile, a hand, deployed creature instances, committed combat equipment and a spent-card record. The spent record supports the log but is not a resource players can target unless a card explicitly names a matching record. The persistent collection and the immutable starting recipe are separate from these match zones.

To voluntarily play a card, select legal targets and choices, verify affordability and all prerequisites, then commit its crystal payment and required discard. Ownership requirements mean currently owning at least the stated number of territories of each named ordinary terrain; they do not consume those territories. A two-Fire requirement is two different owned Fire territories. A multi-element territory satisfies none of these requirements.

An additional discard is another hand card, not the card being played. Terrain restrictions are forbidden destinations; equipment restrictions are forbidden item categories. They are not ownership requirements. A creature's affinity does not restrict its placement unless its Terrain Restrictions explicitly do so.

Crystal cost starts with the printed base price. Apply distinct active cost multipliers and explicit adjustments, round down once, clamp at zero, and finally apply an explicit free-card rule. Repeated copies of the same named global modifier do not multiply it again. Tithe Stone makes Uncommon cards cost 1.5 times base and Rare or Special cards twice base; Common cards remain at base cost. The displayed Tithe Cost is a reference calculation, not an additional fee. Double Cost doubles affected creature and item costs while active. Requirements and discards never multiply with the crystal price.

A card or effect that creates, copies, returns or transforms a creature does not pay that resulting card's normal cost unless the text says to summon or exchange it for its cost. An effect may expressly waive summoning requirements. Such a waiver does not waive forbidden terrain, invasion restrictions or an unrelated equipment restriction.

Targets are checked before commitment. A single-target action with no legal target cannot be chosen. An area effect may be used on the legal area even when its affected subset is empty. After commitment, resolve as much of the effect as remains legal; costs are not refunded if a later part cannot occur. There is no general spell-response window; only printed automatic protections and triggered effects intervene.

## The complete turn

1.  **Start:** advance the turn marker, expire effects scheduled for this start, resolve start-of-turn income and mandatory consequences, and settle any debt. If the player is unable to act, apply that status's stated skip rule and proceed to end-of-turn processing.

2.  **Draw:** if the draw pile is empty, rebuild and shuffle the immutable starting recipe. Draw one card, or the replacement quantity from an active draw rule. Resolve the draw fully, then choose discards down to six.

3.  **Spell phase:** cast one legal spell or pass. A resolving Extra cast spell grants permission to cast one more spell in this same phase. Another Extra cast can continue the chain; the keyword is not a two-spell cap. A spell without Extra cast ends the spell phase. Passing ends it permanently for the turn.

4.  **Movement:** if a spell has already resolved a teleport and instructed the active player not to roll, do not move or process that destination a second time. Otherwise roll the die with its active modifiers, choose any permitted direction and traverse the resulting route. Process each reached space in order. Stop early if a forced-stop effect applies.

5.  **Landing and board action:** on enemy territory, choose an invasion before any toll payment, or decline and pay the toll. A landing invasion settles its toll only after combat. On other destinations, resolve their applicable landing effects. Spend the one normal action on a legal summon/invasion, an eligible territory command, or pass. Declining invasion and paying a toll leaves that action available; performing an invasion consumes it even if it fails. An explicit Quick action can grant its defined immediate exception.

6.  **End:** resolve end-of-turn triggers, debt, creature destruction, hand overflow and scheduled expiries. After the first participant, advance to the second. After the second participant's cleanup, if the current round is 100, determine the match-cap result; otherwise increment the round and begin the first participant's next turn.

Every phase is considered visited even when skipped, which gives timed effects a reliable expiry clock. A spell that prevents rolling skips the roll and intermediate path, not the rest of the turn unless it expressly says so. A failed invasion does not grant a second territory command.

## Movement, arrival and laps

Normal movement is the die result in the token's current direction. Both tokens may share a space and may pass through one another; player tokens never fight each other. Passing an ordinary enemy territory does not pay a toll. Only the final landing creates the ordinary toll or invasion decision.

Roll-changing statuses replace the stated roll or range. A random interval uses every integer in that interval with equal probability. An effect specifying two dice uses two independent ordinary dice and sums them, unless it specifies another procedure. If a fixed roll and a multi-die effect compete, the fixed final-result status controls the final movement total. A one-roll effect is consumed by an actual roll event, including a forced result of zero; a teleport that skips rolling does not consume it.

Reversed movement and a direction-choice ability use the same circuit. Reverse Step and Brass Owl affect the next actual move only; afterward restore the token's prior continuing direction. A forced stop consumes remaining movement and then resolves landing normally. Distance-based searches count circuit edges; tied nearest destinations are chosen by the effect's controller. An effect that transports to a different destination excludes the current space.

When a token reaches an unvisited checkpoint during its own movement, mark it visited and award 50 C. Passing and stopping both qualify. Revisiting a marked checkpoint before completing a lap does not pay again. Completing both checkpoints in either order qualifies the next own-turn base arrival for a lap. Direction changes do not erase checkpoint markers.

On an own-turn base passage or landing, first process any qualified lap, then test the victory condition. Completing a lap increments that player's completed-lap count, pays its lap income, heals each of its deployed creatures by floor(20% of permanent Max Health), capped at Max Health, and clears both checkpoint markers for the next lap. An ordinary visit without both markers grants no lap income or healing.

Teleport spells move their target during the spell's resolution, process the destination's special-space arrival event once, and record any instruction to skip the caster's normal roll. The movement phase never repeats that teleport, checkpoint income, exchange visit or base event. An own-turn teleport processes only its destination; it never visits skipped checkpoints or passed territories. Its final ordinary-land summon, invasion or command choice still occurs in the normal landing phase, not as an extra action during casting. Teleporting oneself to the base can pay a lap if qualified and can win. Forced relocation of the other participant during the caster's turn pays that recipient no checkpoint or lap income, grants no exchange trade or board action, creates no ordinary landing toll, and cannot win the match for them. It still clears any status whose duration ends upon reaching the base. Simply starting a later turn at the base is not an arrival event.

A zero-result normal movement still resolves its current space once. At the base, that own-turn resolution is an eligible victory check. Reaching the goal by upgrading while already standing at the base does not cause an extra victory check; the next eligible own-turn base resolution is required. This explicit arrival rule prevents contradictory mid-command wins.

## Crystals, Total Power and income

Crystals, abbreviated C, are the spendable match currency. Total Power is a score measured in crystal-equivalent value: spendable crystals plus current value of owned territories plus current market value of held elemental shares. Cards in hand, deck and collection have no Total Power value. Spending crystals on a territory often converts cash into assets rather than simply destroying score.

Total Power = crystals + sum of owned territory values + sum of share quantity × current share price.

The initial wallet is 200 C. Each newly visited checkpoint in a lap pays 50 C. On completed lap k, where the first completed lap is k = 1, normal lap income is:

Lap income = 200 + 20 × (k − 1) + 20 × owned territory count + qualified share dividend.

The first two terms are the base bonus. The territory term counts every owned normal territory, including Neutral and multi-element. For each ordinary element where the arriving player holds strictly more shares than the opponent, its qualified dividend is floor(10% of that player's holding value in that element). Equal quantities earn neither participant a dividend for that element. Add the qualifying elemental dividends.

Base-bonus effects refer only to the base-bonus component, not the entire lap payout. Lap-bonus multipliers apply to the whole computed lap payout. A replacement or prevention effect on lap healing is applied at the lap-healing event. Completed-lap counters start at zero; cards referring to lap number use that completed count. Income paid from the bank does not remove crystals from the opponent unless the card explicitly says steal or transfer.

All currency is integral. Percentage amounts round down after the defined calculation. Multipliers within one toll or cost calculation combine before its final rounding. Unpaid mandatory obligations enter shortage resolution; voluntary spending cannot create a debt.

## Territory ownership, chains and tolls

A territory is owned exactly while a creature occupies it. Claiming a vacant territory requires a legal creature from hand and its cost. No separate land-purchase price is paid. The creature enters at its printed Health and Max Health. Ownership immediately contributes the territory's current value to Total Power and its ordinary terrain to the owner's chain count.

The level of a territory is 1–5. A captured territory retains its level and terrain. A territory that becomes empty after destruction, departure or release resets to level 1, retains its current terrain, clears its status and has no owner. A direct replacement or exchange that keeps the territory continuously occupied does not reset its level. During combat, reserve the contested territory until final settlement: a defender's interim death does not reset its level before an invader captures it or a replacement revives. Apply the vacancy reset only if final settlement leaves the territory empty. Vacancy reset is a baseline ownership rule and occurs even when a level-change status would have blocked an ordinary level-changing effect.

Ordinary terrains form owner-specific chains across the whole single area. The chain count is the number of territories that player owns of that terrain, regardless of the occupying creatures' affinities or adjacency. Count is capped at five for the multiplier; owning more still counts for other card formulas. Neutral and multi-element territories use the one-territory multiplier and do not chain with anything.

| **Owned same-element territories** | **1** | **2** | **3** | **4** | **5 or more** |
| --- | --- | --- | --- | --- | --- |
| Chain multiplier | 1.0 | 1.5 | 1.8 | 2.0 | 2.2 |

Territory value = floor(100 × 2^(level − 1) × chain multiplier).

Normal toll = floor(territory value × level toll rate × applicable distinct toll multipliers).

| **Level** | **Unchained value** | **Toll rate** | **Unchained toll** | **Matching terrain Health** |
| --- | --- | --- | --- | --- |
| 1 | 100 C | 20% | 20 C | +10 |
| 2 | 200 C | 30% | 60 C | +20 |
| 3 | 400 C | 40% | 160 C | +30 |
| 4 | 800 C | 60% | 480 C | +40 |
| 5 | 1,600 C | 80% | 1,280 C | +50 |

These mathematical relationships are informed by the reference's [land-value and toll tables](https://www.culdceptcentral.com/culdcept-saga/culdcept-saga-guides/culdcept-saga-land-value-and-toll-chart). The base value of 100 C is this map's chosen parameter. For example, a level-5 territory in a five-territory chain is worth 3,520 C and charges 2,816 C before card modifiers.

A token landing on enemy land may invade with one legal creature or decline and pay the toll. If an invasion leaves an enemy occupant controlling the territory, charge the resulting toll after combat effects settle. If the invader captures the land, no toll is paid. If neither side remains, the land is vacant and no toll is paid. A zero-toll or protected territory still resolves its applicable arrival effects.

If the player declines invasion and pays the toll, it may then spend its still-unused normal action on one eligible territory command. A movement-command invasion on a different space does not charge a toll, because the player's token did not land there. Sleep, an explicit no-toll creature and other toll-prevention effects set the final toll to zero.

## Territory commands

Normal movement marks each owned territory traversed, including an owned landing space, as eligible for this turn's command. On a zero move or a skipped roll that leaves the active token in place, an owned current territory is eligible. An own-turn teleport makes its owned destination eligible, but no intermediate territory. Being stopped on the base or a checkpoint at the board-action phase makes every owned territory eligible, including after a skipped roll. Merely passing a base or checkpoint does not grant this global access. Remote command also makes every owned territory eligible, without granting a second command.

The player may issue one of the following commands to one eligible territory. Commands are alternatives to the normal summon or invasion action. An explicit status lock or ability can make a command unavailable.

| **Command** | **Rule and cost** |
| --- | --- |
| Improve territory | Choose a higher level up to 5. Pay 100 × (2^(new level − 1) − 2^(old level − 1)) C. Chain multipliers never increase this payment. |
| Change terrain | Choose Fire, Water, Earth or Air. From ordinary elemental terrain pay 100 × current level + 200 C. From Neutral or multi-element terrain pay 100 × current level C. Same-terrain changes are unavailable. |
| Move creature | Move to a legal adjacent normal land. Empty destination claims it; enemy destination begins combat. Friendly-occupied or special destinations are illegal. Ordinary Defensive creatures cannot use this command. |
| Exchange creature | Pay the incoming hand creature's normal cost and requirements, put it on the same land at printed stats, and return the outgoing creature to hand at printed stats. Clear the old status. Level and terrain stay. |
| Activated ability | Pay the printed activation cost and resolve that creature's selected ability. Use its legal targets and normal spell-like protections. This is not a spell card and does not use or grant the spell-phase allowance. |

Terrain change does not evict a creature already on that land merely because its new terrain would be a forbidden deployment destination. That restriction is checked on a new deployment, movement, exchange or persistent replacement, unless an explicit transformation disregards placement restrictions. The changed creature may lose its terrain bonus.

A normal movement command vacates the origin immediately, resetting that land before combat calculations. A surviving unsuccessful moving invader returns to its owner's hand; it does not restore the origin. This is an explicit v1 resolution for the movement-return ambiguity. If the destination is vacant, movement is not a fresh summon and pays no card cost. Named range extensions alter legal endpoints, not the number of commands or ownership costs.

Quick action grants one immediate command for the creature's new territory after a normal hand deployment, successful normal invasion or hand exchange places it. It cannot choose Exchange Creature, cannot grant another normal action elsewhere, and cannot chain another Quick action from its own movement. It does not trigger from spell-created placement, forced relocation or an evolution. Costs and locks still apply.

## Deck lifecycle and hand capacity

The initial recipe remains unchanged throughout the match. When the draw pile is empty before a normal turn-start draw, rebuild and shuffle all 50 cards from that recipe, even if copies of those IDs are already in hand or on the board. The refresh is not a shuffle of the spent-card record. Existing creatures, hands and statuses remain. This preserves the reference's recurring-deck structure.

During a card effect, drawing stops at an empty pile. It does not recursively start a fresh cycle. The next normal turn-start draw performs the refill. Deck Renewal is the explicit exception that immediately replaces the remaining draw pile with a freshly shuffled full recipe. Draw-pile destruction and replacement affect only the current cycle, never the persistent collection or immutable recipe.

Resolve a normal draw effect's stated number, then let the owner choose discards until its hand is six. A card automatically created or returned to an already-full hand is discarded instead of displacing an existing card. A simultaneous return or creation batch is processed in the defined event order. The player can deliberately free a slot before choosing an optional effect. A hand exchange consumes the incoming card before returning the outgoing one, so its freed slot is available.

Returns to deck inserts that instance uniformly into one of the current pile's N + 1 positions and keeps the order of other cards. Its position is hidden. Returns to hand resets a creature's permanent statistics and status to its card values. A temporary combat form restores its underlying permanent identity when it leaves combat; a permanent generated form remains that generated form during the match.

## Elemental shares and the exchange

There are four share types: Fire, Water, Earth and Air, all in the single area. Shares are match assets, not cards or spendable crystals. Their market value contributes to Total Power. They start at zero units for both participants and disappear when the match ends.

On passing or landing at the exchange during one's own movement, the active player may make one transaction in one element: buy 0–50 whole shares that it can afford, or sell any whole quantity it owns. No fee applies. Continuing onto and stopping on the same exchange counts as one visit. Transactions do not consume the normal board action. An external relocation on the other player's turn grants no transaction. Forced liquidation during debt is allowed anywhere and is not an exchange visit.

For an ordinary element e, define its structural price as 10 + floor(sum of the unchained values of all current terrain-e spaces / 100). Include owned and unowned spaces and use their actual levels. Exclude Neutral, multi-element and special spaces. All four initial prices are therefore 15 C because each element starts with five level-1 spaces worth 100 C each.

Current share price = max(1, structural price + persistent market adjustment for that element).

The market adjustment starts at zero. A card that changes price by a percentage computes the new price from the current price, rounds down and clamps it to at least 1 C, then sets the adjustment to new price minus current structural price. Later board-level or terrain changes alter the structural component without erasing the card's adjustment. Buying or selling does not change the price. This exact price formula is a Power Crystals adaptation chosen to make all share cards deterministic; it is not presented as an exact reconstruction of the reference formula.

A card that gains or destroys shares changes unit count, not price, unless it explicitly says value. A card using the number of shares reads units; one using their total value reads units times current price. Price changes immediately revalue both players' holdings. A multi-element or Neutral territory has no corresponding share type. For a dual-affinity creature's reward that needs one element, the effect's controller chooses one of its affinities.

## Shortage, liquidation and bankruptcy

Voluntary actions require enough spendable crystals at commitment. Mandatory tolls, fixed loss effects and paid-immunity costs can create an obligation larger than the wallet. Ordinary theft is capped at the victim's available crystals and does not force liquidation unless a card explicitly creates a payable obligation. Resolve an obligation before the next decision or victory check; a debt created inside an atomic combat is settled after that combat. Freeze the amount owed when the obligation is created. The debtor uses available crystals and may then sell shares or release owned territories until it can pay, or has no liquidatable assets. Later chain and price changes never reprice that already-created toll or debt.

Shares sell in any positive whole quantity owned, at the current price immediately before each selected sale. Releasing a territory pays its current chain-adjusted value immediately before release, removes its creature without treating the release as creature destruction, clears its status, resets its level to 1 and recalculates chains and prices. Other remaining assets may lose value after this release. Every sale is individually previewed; the player chooses the liquidation order. The NPC uses the same sequence and valuations.

Transfer the amount actually paid to the creditor, if any. Cash raised beyond the frozen obligation remains in the debtor's wallet. If all assets are exhausted and a shortfall remains, forgive the remainder and declare bankruptcy. Bankruptcy does not eliminate a participant or count as a match loss. Reset that player's wallet to 200 C from the bank, move its token to the base, restore clockwise direction, clear checkpoint markers and player status. If it is the active participant, cancel remaining optional actions, finish the committed effect's mandatory consequences and run ordinary end-of-turn cleanup. If it is inactive, the active participant continues normally and the rescue does not consume the debtor's next turn. Its hand and current draw pile remain. The rescue arrival pays no bonus, clears no other player's effects, and cannot trigger victory.

A compulsory loss without a creditor removes payments from the game. Releasing land for debt does not activate On defeat or increment the creature-destruction counter. If a card explicitly destroys a creature while paying its cost, that is a destruction event and follows the card's own death rules instead.

## Combat rules

### Combat terms and limits

These rules define combat in Power Crystals. The cited reference help establishes the underlying concepts; the explicit priorities, Health accounting and edge-case decisions below govern this version whenever the source material leaves an interaction unspecified.

| **Term** | **Meaning during combat** |
| --- | --- |
| Invader / defender | The creature entering an occupied enemy territory / the creature defending it. The invader's player need not be standing on that territory when a movement or spell causes the invasion. |
| Base Attack | The current form's permanent Attack before temporary combat modifiers. |
| Current Health | The creature's persistent Health, including injuries, before temporary combat bonuses. |
| Max Health | The current form's base Health maximum for combat predicates. Persistent healing and cleanup use the underlying permanent creature's Max Health, even during a temporary transformation. Combat Health can temporarily exceed either value. |
| Combat Health | Exposed base Health, temporary bonus Health and qualifying terrain Health combined. Suppressed Health is tracked separately and cannot absorb damage. |
| Remaining base Health | Exposed base Health B, excluding temporary bonus T, terrain L and suppressed reserve S. |
| User / opponent | The effect's controller / the opposing combatant or its controller, as the wording requires. These terms do not mean “the player whose turn it is.” |
| In play | Occupying a territory. The defending creature remains included during combat. An invader from hand is not included; a moved invader has vacated its origin. An equipped creature is an item, not an additional deployed creature. |
| Damage dealt / received | Actual Health removed during attacks, capped at the available applicable Health. Overkill does not count. Physical, scroll and reflected damage are distinguished. These totals are fixed when attacks finish and exclude later end-of-combat damage. |
| Destroyed | A confirmed creature death. Transformation, return, exchange, retreat and equipment consumption are not creature deaths. A newly summoned invader killed in combat does count. |

Attack and Max Health thresholds use base values before item, adjacency and terrain modifiers; temporary combat Health may exceed Max Health. These distinctions follow the reference [ability help](https://www.culdceptcentral.com/images/ingamehelp/cs360/ingamehelp075.jpg) and [Health glossary](https://www.culdceptcentral.com/images/ingamehelp/cs360/ingamehelp134.jpg).

An element predicate matches either constituent of a dual-element creature. A comparison asking whether two creatures have the same element compares their complete element sets: Fire differs from Fire/Earth. Neutral is its own element. Count a creature only once within a single “Fire or Earth” expression, even if it has both elements.

All quantities are integers. Attack cannot fall below zero. Apply the catalog's stated permanent caps; do not impose an additional cap on an uncapped formula. Fractions round down at the end of each individual effect. Do not add an unstated minimum of one. Max Health at or below zero destroys the creature. Surviving persistent Health cannot exceed Max Health.

### Entering combat and reserving the territory

A landing invasion, movement invasion and explicit spell invasion use the same combat rules. Before costs are committed, check invasion prohibitions, Defensive, terrain restrictions and any printed exception. An ability that extends movement range does not remove a destination's invasion prohibition. Creatures cannot occupy special spaces.

A moving creature vacates its origin and loses its creature status before board counts, chains and adjacency are evaluated. If it survives an unsuccessful invasion, it returns to its owner's hand. Pollen Swarm leaves an original copy behind; only its new copy moves and fights. The reference explicitly establishes that movement empties the origin, while this version expressly chooses hand return for an unsuccessful surviving ordinary mover. See [movement help](https://www.culdceptcentral.com/images/ingamehelp/cs360/ingamehelp044.jpg).

**The combat destination remains reserved until final settlement.** Killing or moving away the defender does not immediately reset that territory's level, erase its land properties or treat it as an ordinary vacant space. Death accounting can remove a creature from the deployed-creature count while the land remains reserved for this battle. Land-level effects, revival and capture all resolve against this reserved territory. Only final settlement applies the normal reset for a territory that actually ends vacant.

A toll is an obligation caused by the player's token landing on enemy territory. A creature movement or spell invasion with the token elsewhere does not create a toll. A landing invasion's toll is calculated after every combat effect, using the final owner, creature, status and land level.

### Equipment choice and concealed commitment

The invader chooses one legal item or Pass, then the defender chooses one legal item or Pass. Both choices remain concealed until both players commit, as in the reference [equipment-selection help](https://www.culdceptcentral.com/images/ingamehelp/cs360/ingamehelp073.jpg).

Public hands remain visible, but their displayed contents, card counts and displayed wallets are frozen throughout this decision window. Removing a selected card or deducting its price early would reveal the choice. Reveal both selections and apply their payments and hand changes together. The CPU cannot inspect the human's pending choice. A defending human makes this decision even during the CPU's turn.

Each creature has one equipment slot. It may hold one normal item, one ordinary creature used through Creature assist, or one Equipment creature. It cannot hold an item and an assist together.

- Normal equipment restrictions apply when choosing an item.

- Creature assist allows a creature card to occupy the equipment slot. It adds that card's printed Attack and Max Health; it does not transfer ordinary abilities.

- An Equipment creature can occupy another creature's equipment slot unless an explicit rule prevents creature-card use. It adds its printed stats and its transferable ability.

- Assist use pays the card's crystal cost and applicable card-use surcharge. It ignores territory prerequisites, terrain restrictions and summon-only discard requirements.

- A committed card is consumed even if it is destroyed before contributing or the wearer later dies. Costs are paid once; no refund is issued.

- Stolen or forcibly given equipment costs nothing additional. Forced use ignores the recipient's normal equipment-class restriction.

- Pass remains available whenever equipment use is optional. A paralyzed creature cannot choose equipment.

The supporting creature's temporary contribution and its consumption are established in the reference [Creature assist help](https://www.culdceptcentral.com/images/ingamehelp/cs360/ingamehelp078.jpg). The rules above explicitly settle this version's cost and forced-transfer treatment.

### Before-combat equipment conflicts

After both choices reveal, resolve original sources in this order:

1.  Invader creature's Before combat effects, in printed order.

2.  Defender creature's Before combat effects, in printed order.

3.  Invader's originally selected item effects.

4.  Defender's originally selected item effects.

A source must still exist in the required form and equipment slot when its effect resolves. An item removed beforehand loses its opportunity. Newly stolen or given equipment supplies passive stats, defense, initiative and later effects, but it does not start another Before combat effect. No source repeats its Before combat effect within the same battle.

Destroying an item clears its slot and removes its remaining effects. Category filters are literal: an ordinary assist or Equipment creature is a supporting creature, rather than a weapon, armor, tool or scroll. Protection against Destroy Item and Steal Item applies before item stats are added; the current item can protect itself.

A successful steal moves the opponent's current item into the thief's slot. If the stealing item occupied that slot, consume it when it is replaced. Pickpocket requires an empty slot when its effect resolves. Thief's Glove replaces itself on success; a failed attempt leaves it equipped without further benefit.

Gift Imp gives its current item and replaces an unprotected opposing item. The displaced item is consumed. A protected opposing slot cannot be displaced: the transfer fails and the giver retains its item. An empty giving slot produces no effect.

**Two Thief's Gloves do not steal indefinitely.** The invader's glove resolves first and steals the defender's original glove. The defender's original item is now absent from its slot, so its pending effect cannot resolve. The newly acquired glove does not receive another Before combat effect.

Scrap Imp can therefore destroy an unprotected opposing item before that item's effect occurs. If the item is protected, the destruction fails and the item can still act at its normal time.

### Combat preparation and initiative

Prepare the battle in the following order. Values that depend on hand sizes or board counts use the position after committed cards and discards are removed and equipment conflicts are resolved. They do not change again merely because a later attack discards cards.

1.  **Terrain qualification.** Check the entering defender's element, status and combat territory. A qualifying defender receives 10 Health per land level; an invader receives none. Neutral receives no ordinary terrain bonus. Terrain Bond explicitly grants qualification and Terrain Break denies it. Record this qualification before temporary transformations; a later combat form does not add or remove the recorded terrain bonus. The reference supports both the [terrain bonus](https://www.culdceptcentral.com/images/guides/cs360/manual/14-p26-p27.jpg) and [pre-transformation qualification](https://www.culdceptcentral.com/images/ingamehelp/cs360/ingamehelp081.jpg).

2.  **Before combat.** Resolve equipment conflicts and permanent pre-combat changes. Blood Slime can absorb only an assist still present when its absorption resolves.

3.  **Temporary form.** Apply intrinsic transformation, then a player transformation such as Beast Form, then an equipment transformation. The final form supplies the creature's ordinary combat abilities; status, player effect and equipment remain separate. Copy the opponent's entering definition once, without recursively copying subsequent temporary forms.

4.  **Stats.** Start from permanent Attack and current Health. Apply creature During combat assignments and additions; creature status; player combat status; equipment or assist; other deployed creatures' Combat modifiers; then adjacency Attack. At each stage, an assignment replaces the accumulated value and additions follow it.

5.  **Health components.** Convert the final non-terrain Health target into B, S and T as described under “Health during combat and afterward.” Add recorded terrain Health L. Resolve pre-strike deaths before any attack.

6.  **Initiative.** Determine who attacks first using the priority below.

Both fighters gain **+10 Attack per adjacent territory owned by their player**. This adjacency bonus is separate from Creature assist and does not contribute to scroll damage. See [adjacency help](https://www.culdceptcentral.com/images/ingamehelp/cs360/ingamehelp086.jpg). A Combat modifier affects other matching deployed creatures, never its own source.

First strike has rank +1, ordinary initiative 0, and Last strike −1. The higher rank acts first. Equal ranks favor the invader, including both First strike and both Last strike, consistent with [initiative help](https://www.culdceptcentral.com/images/ingamehelp/cs360/ingamehelp077.jpg).

If a creature receives conflicting initiative properties, the last applicable stage wins: intrinsic ability → creature status → player status → equipment → global defending initiative. Heavy Plate therefore overrides innate First strike with Last strike; Watch Stone's defending First strike overrides that equipment result. Repeated identical initiative properties do not stack.

Each living, eligible participant receives one attack opportunity. Attacks twice expands that opportunity into two consecutive strikes, with all hit and death effects resolved between them. A dead, escaped or paralyzed creature loses any outstanding strike. The other participant then takes its opportunity if still eligible. Duplicate double-attack abilities do not grant four attacks.

Combat stat bonuses from deployed sources are determined during preparation. Do not rebuild every stat after every hit. Later effects change only the stat they expressly name. Global rules governing whether an effect can occur, such as Hush Stone or Renewal Stone, check their active sources when that effect becomes eligible.

### Combat without abilities

Bare Knuckles or an unsuppressed Sea Monk disables combat effects for both sides: no equipment benefits, creature abilities, player or global combat abilities, hit effects, defeat effects, victory effects, end abilities or combat-status effects. Permanent stats, ordinary terrain and adjacency remain. Previously committed costs remain spent.

If a transformation introduces Sea Monk, combat stays effect-free for the rest of that battle. Completed effects are not undone and preparation does not restart. Paralysis can suppress Sea Monk's own ability before this restriction takes effect. Bare Knuckles and Paralysis cannot coexist in the same creature-status slot.

### Health during combat and afterward

Power Crystals uses separate Health components so temporary bonuses do not heal an injured defender and temporary penalties do not become permanent damage merely by expiring.

Let **C** be the underlying permanent creature's persistent current Health at combat preparation, and **H** the final non-terrain combat Health target, with H at least zero. During a temporary transformation, the temporary form supplies the starting combat stats used to calculate H; it does not replace C or the underlying permanent Max Health. Its printed maximum is used for current-form combat predicates only. Persistent healing, permanent Max Health changes and surviving cleanup refer to the underlying permanent creature.

| **Component** | **Calculation** | **Meaning** |
| --- | --- | --- |
| B | min(C, H) | Exposed base Health. |
| S | C − B | Suppressed persistent Health. It returns after a surviving battle but cannot absorb damage or prevent death during battle. |
| T | max(0, H − C) | Temporary bonus Health. |
| L | 10 × qualifying land level, otherwise 0 | Terrain Health reserved for ordinary physical damage. |

Displayed combat Health is **B + T + L**. S is excluded.

| **Damage kind** | **Consumption order** | **Lethal condition caused by that damage** |
| --- | --- | --- |
| Ordinary physical attack | L, then T, then B | L + T + B reaches 0. |
| Terrain-bypass physical attack or numeric scroll | T, then B; preserve L | T + B reaches 0, even if L remains. |
| Explicit base-Health damage | B only; preserve L, T and S | B reaches 0. |
| Reflected damage or Confusion recoil | T, then B | T + B reaches 0. |

A creature entering the attack stage with B+T at zero is already dying, even if it qualifies for terrain Health. Negative Health values do not accumulate as damage debt: every component stops at zero.

Check death after all reserved effects belonging to the same hit resolve. A reserved Health gain may rescue a creature temporarily reduced to zero by reflection or recoil. Ordinary healing cannot cancel explicit destruction or Instant Death. If a bypass or base-damage effect caused the lethal condition, healing must restore that relevant pool; an untouched terrain buffer cannot save it.

At surviving cleanup, persistent current Health becomes **min(underlying permanent Max Health, B+S)**. Write this value once: no separate subtraction of damage occurs when a temporary form reverts. Remove T and L. Restoring S does not resurrect a creature already confirmed dead.

#### Healing and Max Health changes

A combat Health gain first repairs persistent injury: increase B by up to Max Health − (B+S). If the effect permits an uncapped combat gain, its remaining amount becomes T. A full recovery or Regenerates restores B+S to Max Health. Regenerates is considered to have occurred even when it restores zero Health; this matters for Blight Knife.

A **Max Health increase raises current Health by the actual increase after caps**. If Max Health rises from 95 to its cap of 100, current Health rises by 5. Apply a pre-combat increase before recording C; an after-combat increase adds its actual delta to B.

A **Max Health decrease only clamps current Health to the new maximum**. It does not separately subtract the cap reduction as damage. A creature at current Health 20 and Max Health 50 remains at Health 20 when Max Health becomes 30. A creature at current Health 40 is clamped to 30. A Max Health value at or below zero is lethal.

A permanent Health-only reduction does not change Max Health. Ordinary recovery outside combat cannot exceed Max Health. Temporary Health modifiers use the component rules and do not directly change persistent Health.

#### Health examples

| **Situation** | **Result** |
| --- | --- |
| Injured creature at Health 20/50 equips Health +30 and takes no damage | B20/T30. It returns to persistent Health 20. |
| Same creature takes ordinary damage 40 without terrain | T30 absorbs first; B falls to 10. Persistent Health becomes 10. |
| Health 50 receives a temporary Health −30 modifier and takes no damage | B20/S30. It survives at persistent Health 50 afterward. |
| Same weakened creature takes 10 damage | B10/S30. Persistent Health becomes 40. |
| Same weakened creature takes 20 damage | B reaches 0. It dies; S cannot save it. |
| Health 40 is temporarily assigned Health 20, then takes 10 damage | B20/S20 becomes B10/S20; persistent Health becomes 30. |
| B30/T10/L40 receives terrain-bypass damage 25 | T becomes 0, B becomes 15, L remains 40. A later ordinary hit consumes that remaining L first. |
| B30/T10/L40 receives scroll damage 40 | B and T reach 0; it dies despite L40. |

The special hit-healing order is supported by the [official Saga FAQ](https://www.culdcept.com/saga/saga_faq/), whose reflection example allows reserved drain to restore a creature after its Health reaches zero. The B/S/T/L arithmetic above is the explicit Power Crystals rule.

### Physical attacks, scrolls and defensive responses

#### Physical damage

Start with current combat Attack. Apply one matching Critical Hit multiplier of 1.5. Apply any distinct outgoing half-damage effects multiplicatively: Pyre Hound attacking Water while affected by Gentle Chant deals one quarter before any critical multiplier. Round down after these outgoing factors. Repeated identical critical or half-damage abilities do not multiply again. The reference defines the [critical, regeneration and terrain-bypass concepts](https://www.culdceptcentral.com/images/ingamehelp/cs360/ingamehelp079.jpg); the priority rules here settle their combined use.

Attack zero deals zero damage and cannot trigger a physical Hit effect or Instant Death. Terrain bypass applies only when its condition matches the opponent's current form. A scroll does not count as a Terrain bypass attack merely because it ignores terrain.

#### Scroll attacks

An equipped scroll replaces each ordinary strike in the creature's attack opportunity with its printed payload. Numeric scroll damage uses the scroll's printed Attack, ignoring creature Attack, weapon bonuses and adjacency. Apply at most one matching Scroll Critical Hit multiplier of 1.5. Ordinary Critical Hit does not apply. Numeric scroll damage bypasses terrain but still encounters temporary non-terrain Health. The reference describes [scroll damage and duplicate scroll critical](https://www.culdceptcentral.com/images/ingamehelp/cs360/ingamehelp137.jpg).

A legal double attacker using a scroll makes two separately resolved scroll attempts. It pays for and consumes the equipped card once. **Scrolls never trigger the creature's physical Hit effects or innate Instant Death.**

Sleep Scroll and Scatter Scroll are status-only scrolls. Sleep Scroll applies Sleep on an unblocked connection; Scatter Scroll makes its 50% relocation check on an unblocked connection. They deal no numerical damage and receive no benefit from Scroll Critical Hit.

An intrinsic scroll attack is available only when its printed equipment condition permits it. Flying Scroll is a specific exception when used as equipment: it grants its wearer a 20-damage scroll attack despite occupying the slot itself. Its “no item” condition applies when Flying Scroll is the fielded creature. An actual scroll takes precedence over an intrinsic scroll source.

#### Immunity, reflection, absorption and reduction

Immunity or reflection qualified by an opponent's element, Attack or Max Health applies to physical attacks unless it explicitly names scrolls. “All non-scroll attacks” does not include spells, Poison, explicit base-Health effects or direct destruction. Terrain-bypass immunity blocks the whole qualifying physical attack. Scroll immunity blocks both numerical and status-only scroll payloads.

Use one matching response to an incoming attack, in this order:

1.  Free full immunity.

2.  Full reflection.

3.  Damage converted to Health.

4.  Paid full immunity.

5.  Half reflection.

6.  Half damage reduction.

7.  Ordinary damage.

Repeated copies of the same response do not stack. Full immunity prevents damage and physical Hit effects. Full reflection prevents the defender's payload and returns it to the attacker. Half reflection returns floor(damage/2) and leaves the remainder to the defender, so odd damage is not lost. Damage that remains can activate the original attacker's physical Hit effects. Half reduction leaves floor(damage/2); two half-reduction sources still reduce by half, not by three quarters.

Flame Newt converts a qualifying physical attack into equal Health gain, receives no damage, and allows no successful-hit trigger. Ferryman and Paid Shield prevent the entire qualifying attack and charge 2 C or 3 C per prevented point respectively. Insufficient cash does not partially disable that protection: the resulting debt is handled through the normal insolvency rules after the atomic battle resolution. Free immunity takes priority so a player is not charged for damage already prevented without cost.

A reflected payload is terminal. It cannot reflect again, gain another critical multiplier, or trigger an attack, Hit effect or Instant Death. Reflected numeric damage bypasses the recipient's further immunity, reduction and absorption and consumes T before B. A reflected status or relocation payload targets the original attacker. This finite rule governs reflection against reflection.

### Resolving each hit

A physical attack resolves as one sequence before any next strike:

1.  Calculate outgoing damage, the matching defensive response and actual damage that reaches the target.

2.  If at least one physical damage reaches the target, reserve eligible creature Hit effects, then item Hit effects, each in printed order. The reference explicitly requires [at least one damage for a successful-hit effect](https://www.culdceptcentral.com/images/ingamehelp/cs360/ingamehelp123.jpg).

3.  Apply target damage, reflection and any Confusion recoil. **Confusion applies per hit**, including each strike of a double attack. It deals floor(30% × actual physical or numerical scroll damage dealt) back to the confused creature, consuming T then B. Recoil is not an attack and cannot recursively trigger reflection or Hit effects.

4.  Resolve reserved effects even if their source is provisionally at zero from this same hit. Reserved healing may restore Health before death confirmation; explicit destruction cannot be healed away.

5.  Earlier Hit effects can change conditions for later ones. A Basilisk transformation can give its opponent Defensive before Siege Horn checks that property. Threshold checks use the current form's base stats.

6.  Resolve eligible innate Instant Death checks as physical Hit effects. Each distinct source gets one check until the target is explicitly destroyed; identical repeated sources collapse to one.

7.  Confirm deaths and resolve their immediate consequences before the next strike.

Crystal theft is always capped at the victim's available cash. It never forces the victim into debt. Empty-hand random destruction completes without effect. An effect that discards a hand and draws six uses the normal draw and deck-refresh rules.

### Death, victory and revival

Confirm all lethal combatants from one hit together. Count each destroyed creature once and record the most recently destroyed creature using invader-before-defender order if both die simultaneously. Remove dead creatures from the deployed-creature census, but keep the combat destination reserved at its current level until final settlement.

On defeat and On victory are combat-only labels. Outside combat, a spell or activated ability's kill uses only explicit outside-combat death clauses, applicable statuses and general death accounting.

At each death checkpoint, resolve these consequences immediately, before another strike or later end phase:

1.  Death accounting and non-replacement On defeat effects, invader before defender; creature effects precede item effects for the same participant.

2.  On victory for an opposing combatant that is still alive when its effect resolves. Victory here means an opponent's confirmed combat destruction, not simply capturing a territory. Reflection can produce such a victory; retreat, return and transformation cannot. Mutual death gives neither creature a surviving On victory effect.

3.  Any new deaths caused by those effects, with their own immediate consequences. Burst Balloon can consequently destroy itself upon victory and leave the territory empty.

4.  One death replacement for each defeated participant. An equipped revival item takes priority over an innate revival or return. Other non-replacement death effects still occur.

A revival creates the replacement creature at full printed Health with cleared status and no equipment. It receives no new summon hook, Quick action or attack opportunity. It occupies that side's combat position and can prevent the opponent from taking the land. A return-to-hand replacement instead creates a fresh card in its owner's hand. A revived participant cannot revive again during the same battle. The reference confirms that [death accounting precedes revival](https://www.culdcept.com/saga/saga_faq/).

Hush Stone prevents After combat and On defeat effects from becoming eligible while it is active. It does not cancel an effect already made eligible, and it does not block On victory. Destroying Hush Stone ends its global restriction before later effects become eligible. Ordinary After combat effects require their source to survive until its turn to resolve, consistent with the [after-combat help](https://www.culdceptcentral.com/images/ingamehelp/cs360/ingamehelp124.jpg).

### After-combat resolution

End the attack stage when both attack opportunities finish or fewer than two participants remain. Fix the attack-stage damage totals, then resolve these phases in order. Confirm deaths and their immediate defeat/victory consequences after each atomic effect or simultaneous batch. A source killed earlier cannot use an ordinary After combat effect later.

1.  **Existing hostile end statuses.** Poison deals floor(30% of underlying permanent Max Health) to exposed base Health B, preserving S, T and L; reaching B=0 is lethal under the base-damage rule. Hunger Curse destroys the appropriate hand card. Apply both participants' eligible status effects before confirming deaths from this phase. Poison therefore acts before Regenerates.

2.  **Regeneration.** Each surviving eligible creature recovers persistent Health fully. Check conditional land requirements and active Renewal Stones now. Regeneration cannot revive a creature that died from Poison.

3.  **Anti-regeneration.** A surviving Blight Knife wearer destroys an opponent that regenerated during this battle, including regeneration that restored zero Health.

4.  **Ordinary creature After combat effects.** Invader first, then defender, in printed order. These include stat changes, draws, discards, payments, land-level changes and conditional destruction.

5.  **Ordinary equipment After combat effects.** Invader first, then defender, in printed order. These include Spite Mask, Doom Gem, transformations, level changes and newly applied curses.

6.  **Armed self-destruction.** Resolve a pre-existing Death Sentence and applicable self-destruction from Banshee, Doom Necklace or another explicit source. Wither Needle's newly applied Death Sentence waits for the next battle; it does not retroactively join the current phase. A replaced or removed status no longer acts.

7.  **Returning equipment.** A surviving eligible wearer returns equipment to its permitted destination. An item's own hand return overrides Centaur Archer's general deck return. Destroyed, displaced or consumed equipment cannot also return. Returned equipment belongs to its current controller. Consume everything remaining in equipment slots.

8.  **Form and Health cleanup.** Revert temporary forms on every exit, including forced relocation and hand return. Preserve permanent transformations. Apply the surviving Health cleanup, then settle the territory.

Poison, Sleep, Paralysis and Confusion follow the reference [status definitions](https://www.culdceptcentral.com/images/ingamehelp/cs360/ingamehelp061.jpg), with the explicit phase and per-hit ordering above. Sleep disables toll only: it does not prevent attacks, equipment, movement or activated abilities. A status does not create a battle by itself; after-combat effects require an actual combat.

### Final ownership and toll

Determine the result from the creatures that remain after all deaths, revival, escape, end effects and cleanup. An early kill does not by itself settle ownership. The reference likewise distinguishes [survival, capture and mutual destruction](https://www.culdceptcentral.com/images/guides/cs360/manual/13-p24-p25.jpg).

| **Final position** | **Result** |
| --- | --- |
| Living invader, no living defender | Invader takes the reserved territory at its final combat level. No landing toll. |
| Living defender, invader dead, escaped or returned | Defender retains the territory. A landing invasion pays the current applicable toll; a remote movement/spell invasion does not. |
| Both participants alive | Defender retains the territory. Invader returns to hand. A landing invasion pays the current applicable toll. |
| Neither participant remains | Territory becomes vacant. Apply the normal vacant-land reset now, and charge no toll. |
| Defender revived | Treat the replacement as the living defender; destruction of its previous form did not by itself capture the territory. |
| Defender forcibly relocated, invader alive | Invader takes the reserved territory. Escape grants no kill or On victory. |

Successful capture uses normal eligible placement hooks, including Quick action once for an eligible hand placement, hand exchange or successful normal invasion/capture. A hand exchange can trigger Quick action, but Exchange Creature cannot be selected as its granted immediate command. Revival, spell placement, ordinary movement and forced relocation do not create Quick action. The immediate-command restriction follows [placement ability help](https://www.culdceptcentral.com/images/ingamehelp/cs360/ingamehelp084.jpg).

A failed invasion returns the reverted or current permanent creature definition as a fresh card. Injuries and trained instance stats do not travel with that returned card into its next summon. A forced return into a full hand discards the returned card under the hand-cap rule; it does not pause the completed battle for a new optional choice.

### Keyword and status reference

| **Label** | **Rule** |
| --- | --- |
| First strike / Last strike | Initiative rank and layered override under “Combat preparation and initiative.” Equal ranks favor the invader. |
| Attacks twice | Two consecutive resolved strikes in one opportunity; duplicates do not stack. |
| Defensive | Cannot invade from hand or use normal Move. A printed special movement action can override the normal movement restriction. |
| Creature assist | One creature card in the equipment slot, contributing stats only unless an explicit absorption, fusion or Equipment creature clause applies. |
| Equipment creature | Adds printed stats and its transferable ability while serving as equipment. It is not counted as a deployed creature. |
| Quick action | One immediate eligible territory command after a hand placement, hand exchange or qualifying capture; the granted command cannot be Exchange Creature. No trigger on spell placement, revival or forced relocation. |
| Before combat | Original-source effects after equipment reveal, ordered under “Before-combat equipment conflicts.” |
| During combat | Temporary assignment, bonus or transformation, removed at exit unless explicitly permanent. |
| Hit effect | Requires actual physical damage; scrolls do not activate it. |
| After combat | Source must survive to its scheduled effect. |
| On defeat / On victory | Immediate combat-death consequences under “Death, victory and revival.” |
| Critical Hit / Scroll Critical Hit | One 1.5 multiplier for physical damage / numerical scroll damage respectively. |
| Terrain bypass | Physical damage ignores L while leaving that buffer available for a later ordinary attack. |
| Damage immunity / Damage reduction / Reflects | The matching defensive response under “Physical attacks, scrolls and defensive responses.” |
| Instant Death | Successful physical hit, matching condition and successful probability check cause explicit destruction. |
| Regenerates | Full persistent recovery for a surviving creature during the regeneration phase. |
| Combat modifier | Stat contribution from another deployed source during preparation; the source does not affect itself. |
| Global effect | Applies while its source is deployed; event permission checks active sources when the effect becomes eligible. |
| Activated ability | A territory action with the printed cost and legal target. Protection and global restrictions apply normally. |
| Status | One creature/territory status slot. Applying a new status replaces the old one. |
| Poison | End-status damage to B equal to floor(30% of underlying permanent Max Health), before Regenerates. |
| Paralysis | Prevents attacks, equipment choice and ordinary creature combat abilities. Explicit placement and movement-cleared exceptions remain; Stone Giant retains its innate status-targeting protection. |
| Confusion | Per-hit recoil equal to 30% of actual damage dealt, with no recursive attack effects. |
| Sleep | Toll becomes zero; no additional restriction. |
| Terrain Bond / Terrain Break | Grants / prevents terrain qualification at combat entry. |
| Battle Fervor / Fever | Temporary Attack and Health +30 / −20; no direct permanent stat change. |
| Wild Form | One shared random assignment to Attack and Health, uniformly chosen from 10, 20, 30, 40, 50, 60 or 70. |
| Bare Knuckles | Disables combat effects as specified under “Combat without abilities.” |
| Death Sentence | Armed end-of-combat destruction; a newly applied post-combat curse waits for the next battle. |
| Paid Shield / Mirror Ward | Paid full physical immunity / full physical reflection. |
| Life Ward / Sanctum | Blocks direct Health and Max Health changes from spells or activated abilities, including healing; does not prevent combat-modifying statuses. Sanctum also blocks lowering the land level. |
| Land Ward / untargetability | Prevents single-target spell/activated selection, subject to printed dispel exceptions. Does not block mass effects, attacks or expanded creature movement. |
| Heavy Toll | Toll ×1.5 and temporary Health −10, using suppressed Health S. |
| Half Toll / Safe Haven | Half toll / no invasion and zero toll, without unstated combat-stat changes. |
| Remote command | Removes command-distance restrictions; grants no additional action. |
| War Chant / Guard Chant | Player-layer temporary Attack +20 / Health +20 while active. |
| Beast Form | Player-layer temporary transformation of fighting creatures into Thunder Lizard, not a transformation of the player token. |
| Gentle Chant | Outgoing numerical attack damage ×0.5. Applies to physical and numerical scroll damage. |
| Bounty | 200 C per opposing deployed or summoned creature confirmed destroyed by that player's combat source, once per death. No reward for consuming an assist, hand destruction or retreat. |

Status duration and one-shot expiry use the central turn-and-round rules. Random creature and dragon pools, temporary transformation persistence and other catalog-wide special rules use Addendum B; no creature-name substring determines pool membership.

### Card-specific combat rulings

The catalog values remain authoritative. The following rulings resolve interactions and ambiguous timing while preserving the printed values.

| **Card or group** | **Required ruling** |
| --- | --- |
| Blood Slime | Use the surviving assist's printed Max Health, capped at 100. Add the actual permanent increase to current Health before recording C. Normal temporary assist stats still apply at the cap. No absorption if the assist was destroyed before the ability resolved. |
| Guard Anklet / Might Bracer; Spell Lion; Huntress; Reed Stalker | Count cards after reveal and equipment conflicts. Exclude committed cards; do not use the frozen selection display or recalculate after a later Hit discard. |
| Lava Armor / Squall Armor and creature-count formulas | Count the deployed board position during preparation. Dual elements can contribute to separate counts; a single OR count includes each creature once. |
| Spite Mask | Use fixed attack-stage actual damage received, including physical, scroll and reflected damage, excluding later Poison/end effects. Deal that amount to the living opponent's exposed base Health. |
| Gold Slime | Use the same received-damage total excluding scroll-tagged damage; multiply by 5. Prevented damage produces no income. |
| Pumpkin Head | Read its own exposed remaining B at Hit resolution, after reflection/recoil and before unrelated later healing. Exclude T, L and S. Theft cannot exceed the victim's cash. |
| Spite Rune | Deal floor(50% of the opponent's exposed B) at its defeat effect. Do not halve the opponent's full combat Health display. |
| Sulfur Wisp | On defeat deals 30 base-Health damage, bypassing ordinary attack immunity and terrain. |
| Doom Gem | Check current B+T+L ≤20 during its end phase. If true, destroy both remaining participants. S is excluded. |
| Fire Lily | Check its own fixed actual outgoing damage total. Zero damage lets a surviving Fire Lily destroy its living opponent. Its numerical scroll damage counts; unrelated reflected damage is not its own strike damage. |
| Drain Ring | Set permanent base Attack to zero. Remove the old base contribution from combat Attack while retaining other surviving modifiers. |
| Temptress | Its wording omits “base”; set current combat Attack to zero without a permanent Attack change. |
| Clay Golem | Permanently reduce base Attack and persistent Health by 10. Do not reduce Max Health. The Health loss can kill it. |
| Mad Hare / Swap Stats (cards 37 and 408) | Read old permanent Attack and old persistent current Health (B+S while combat is still resolving). New Attack equals old current Health; both new current Health and new Max Health equal old Attack. Do not preserve a larger old Max Health. Old Attack zero produces Health and Max Health zero and death. |
| Mushroom, Devourer, Iron Eater | A Max Health increase raises current Health by its actual capped delta. Iron Eater checks whether its opponent equipped a card at reveal, including an assist; later destruction does not erase that fact. |
| Merman | Uses its own equipment-used fact at reveal. It must survive until its After combat effect. |
| Blight Knife | Checks whether regeneration occurred, not whether current Health happens to equal Max Health. |
| Wither Needle | Its new Death Sentence is armed for the next fight. |
| Doom Necklace / Banshee / pre-existing Death Sentence | Self-destruction follows ordinary after-effects and precedes settlement. An apparent capture can become a vacant territory. |
| Burst Balloon | Immediate victory self-destruction may leave both participants dead. Its resulting On defeat can destroy an opposing replacement that remains. A dead invader cannot capture. |
| Statue Tome, Gorgon / Basilisk, Rat Charm | Their Hit effects require successful physical damage and permanently transform the opponent. Statue Tome's wearer transformation requires survival until its After combat effect. |
| Siege Horn | Check Defensive after any preceding creature Hit transformation. |
| Scatter Scroll | A status-only scroll with a 50% check. Uniformly choose a legal vacant destination. With no destination, resolve without effect. It never starts another battle at the destination. |
| Seraph | Physical Hit; check 60% only against a current form with Max Health at least 50. Force a fresh-card return after reverting any temporary form. |
| Returning Disc/Echo Scroll with Centaur Archer | Item-specific return to hand takes precedence over generic return to deck. The wearer must survive. |
| Bone Brooch with innate revival or return | Resolve one replacement; the equipped Bone Brooch takes precedence. Other eligible non-replacement defeat effects still occur. |
| Hush Stone | Prevents new After combat and On defeat effects from becoming eligible, but not Hit or On victory effects. |
| Renewal Stone | Grants regeneration during its phase only while the global source remains active. It does not resurrect. |
| Watch Stone | Its defender First strike grant uses the final initiative layer. Repeated grants do not stack. |
| Pollen Swarm | Create its moving copy before movement and preserve the original copy. The copies are separate creatures. Movement clears status; permanent trained stats are copied. An unsuccessful surviving new copy returns to hand. |
| Stone Giant | Receives no lap recovery. Its innate immunity to status targeting persists through Paralysis. |
| Toll Imp, Coal Golem, Death Bounty | Use the expressly stated spell/activated-destruction conditions. Ordinary combat death does not satisfy those clauses. |
| Soul Eater / Grave Lily / Pyre King | Share one global creature-destruction count. Pyre King reads and resets it once. Destroying cards in hand and consuming equipment do not count. |
| Void Horror | Match the defeated creature's permanent definition at death. Remove every matching card from the opposing hand and deck, not unrelated forms or deployed creatures. |
| Crystal Guard / Victory Coin | Award shares of the combat tile's element. A tile without one associated tradable element awards none. |
| Tithe Pike | Apply its share-price reduction once to one affinity. If the defeated creature has two affinities, the effect's controller chooses one of them; do not reduce both. Neutral supplies no eligible affinity. |
| Grove Warden / Harvest Plow / Quake Beast / Sapper | Respect level protection and the level 1–5 limits. Resolve sequential changes on the reserved combat territory without resetting it on a defender's intermediate death. Toll uses the final level. |
| Flying Claw / Floating Mirror / Dancing Blade / Flying Scroll | Transfer Paralysis Hit / scroll reflection / First strike / scroll Attack 20 respectively, plus printed stats. Floating Shield and Dancing Spear contribute stats only. |
| Twinblade Guard using a scroll | Two scroll payloads, neither activating creature Hit effects. Gate Hound cannot choose a scroll because its equipment restriction still applies. |
| Shade / Shade Robe / Wild Form | A jointly stated random Attack-and-Health value uses one shared roll from the seven equally likely tens, 10 through 70. Assignment and addition remain distinct. |

## Status timing and card interpretation

Addendum B is normative and supplies the complete status table, ten dual-affinity pairs, transformation lookups, seven-option spell menu and individual ambiguity rulings. The master text is deliberately compact; the game must use these shared definitions consistently rather than infer a different rule from each sentence.

A player has one player-status slot. An occupied territory has one creature/territory-status slot; these are the same slot. A new status replaces its predecessor, including a beneficial one. Global effects supplied by living board creatures are a separate system, and permanent stat changes do not consume a status slot. Land Lock is the one explicit area-status lock and does not overwrite every territory's individual status.

For a printed N-round duration, expire immediately before the same acting-player phase N rounds after application. Turns and phases continue to advance even when an action is skipped. This gives a fixed full-cycle lifetime and avoids removing a fresh effect at an arbitrary end-of-turn boundary. The stored expiry stays absolute if ownership changes. A status with no duration persists until it is replaced, cleared, or its named consumption condition occurs.

Until next round is a named exception: it persists through the recipient's next complete turn, then expires. Until base expires at the next actual arrival or passage through the base, after any associated income modifier has been applied. A next-roll status is consumed by the actual roll, not by a teleport. Every round income occurs at the recipient's turn start before drawing, with no immediate payment merely for applying the status.

Creature movement, hand exchange, destruction and persistent transformation clear the old territory status. Ownership transfer alone preserves it. A printed entry Status applies on normal hand placement or hand exchange, including a successful normal invasion; it does not automatically refresh each turn. Spell placement, forced relocation and persistent transformations do not trigger entry Status unless the card-specific ruling expressly says they do.

An unqualified reference to current Health means permanent current Health outside combat and the relevant combat Health quantity inside combat. Max Health is a distinct permanent cap. A printed equals sign replaces a value; a plus or minus changes it. Numeric counts are nonnegative integers. Except for printed caps and the stated cost/price floors, no arbitrary 100 ceiling is imposed on combat-derived counts or values.

## Victory, loss and match termination

At an eligible own-turn base passage, landing or zero-movement resolution, finish any lap payout and mandatory consequences, then check Total Power. A solvent player with at least 7,000 wins immediately. Both checkpoint markers are required for the lap payout but are not required for victory. Reaching 7,000 elsewhere displays the return-to-base objective; it does not itself end the match.

There is no mid-opponent-turn victory from price changes, toll income, copied income or external teleport. There is no extra victory check after a territory command merely because the token is already at the base. If the active player wins during movement, stop remaining movement and all optional decisions; commit the result before reward processing.

At the end of round 100, after all scheduled cleanup and debt resolution, compare Total Power. The higher score wins without needing another base arrival. An exact tie is a draw. A human match-cap win grants the same nine-card pack as a normal win. A draw grants nothing. Concede or explicitly abandon records a human loss and grants nothing; closing the application without abandoning preserves a resumable match.

After committing a result, match assets and generated cards are discarded. The persistent collection, active deck recipe, settings and win/loss/draw history remain. No result can be committed twice. A resumed completed match returns to the already-recorded result or pending pack reveal.

## Rival behavior and fairness

The Rival is one recurring opponent with the fixed deck in Addendum D. Its goal is the same 7,000 Total Power return-to-base victory, with the same round-cap rule. It follows the same costs, six-card hand limit, 50-card recipe, command eligibility, timing, statuses, information visibility and random distributions as the human.

The Rival may use public board and hand information, known played cards, its own hand, and the limited private observations granted by cards. It may not read unseen draw order, future die results, future reward packs, unrevealed human item selections or a hidden random outcome. No catch-up income, concealed stat bonus or altered odds are granted when it falls behind.

Its decision order is: take a legal immediate win; avoid a known immediately losing obligation where possible; preserve a legal action and sufficient defensive resources; evaluate expansion, invasion, improvements, spells and shares by their expected effect on Total Power and survival; then break equivalent choices by the match's random stream. It evaluates both participants' possible public combat equipment without assuming which hidden selection was committed.

For each spell, territory command or invasion candidate, account for the complete cost, ownership changes, chain changes, likely combat outcomes, remaining wallet, destination toll exposure and distance to a winning base arrival. It must understand the special lookups and status restrictions in Addendum B rather than treat unknown cards as no-ops. It may pass when every legal optional action is worse than saving resources.

For hand discards, keep enough affordable creatures to claim or invade, useful movement control, necessary defensive equipment and immediately useful economic or removal spells. Discard redundant or currently unusable cards first. For debt liquidation, prefer the sequence with the lowest lost strategic and chain value that clears the obligation. These priorities define behavior; weights are tuning parameters, not additional game rules or permissions to cheat.

## Screens, feedback and usability

The product has a title/resume screen, collection and deck screen, one match board, a combat view, a match result, a pack reveal, settings and a rules/card reference. Starting a fresh match always leads to the same board and Rival. Returning from results always makes deck editing available before the next match.

The deck screen shows total cards out of 50, owned and used quantities, copy violations, creature/item/spell totals, rarity and element filters, costs and full card rules. Newly earned cards are marked until inspected. A Special form is labeled as a generated or reserved reference entry, not presented as a pack reward the player can obtain.

The board shows both wallets and Total Power separately, the 7,000 target, round out of 100, completed laps, checkpoint markers, public hand sizes, share holdings and prices, creature current/max Health, territory level, chain, current toll and active status. An inspect panel explains each derived value and its modifiers. Eligible territories and legal cards are highlighted; an unavailable action gives a concrete reason.

Before spending on a territory, preview its cost, new value, new toll and effects on the owner's chain and Total Power. Before a summon or invasion, show the full crystal and discard cost. Before passing an exchange decision, show the price and resulting holdings. Before releasing land, show the immediate cash and resulting chain changes. A voluntary action can be cancelled until commitment; revealed randomness, committed battle choices and resolved card effects cannot be undone.

Combat presents the permanent card statistics, adjacency Attack, terrain Health, item contribution, statuses, initiative and conditional effects separately. It indicates which parts of an outcome remain uncertain because equipment is hidden or a percentage effect will roll. It never displays a guaranteed victory when a legal opponent item or random effect can change it.

The event log records card use, targets, costs, die results, movement stops, share transactions, combat modifiers, damage, status changes, deaths, income, bankruptcy and win checks in resolution order. The player can inspect a step explanation and skip or speed animations without changing the result. Prompts never rely on color alone: elements also have names and distinct symbols. Text size, contrast, reduced motion, music/effect volume and keyboard/controller-friendly focus navigation are supported design requirements.

## Presentation and content direction

Power Crystals uses an original crystal-and-element fantasy setting. The board should read as a single compact arena, with clear Fire, Water, Earth and Air territory markers, two checkpoints, a base and an exchange. Card art and the Rival's appearance are newly created assets, consistent with the renamed identities. The rules never require recognizable characters, logos, portraits, music or map artwork from the reference title.

The human and Rival each need one readable token and one ownership color. Each creature needs a recognizable board marker and a card image or placeholder that preserves the card's name, affinity and statistics. The current full master list is the content source; visual asset production does not alter its IDs or rules. The Rival may remain descriptively named Rival until its final presentation is chosen, without changing any rules.

Audio distinguishes rolling, drawing, committing a spell, summoning, striking, blocking, territory capture, toll payment, lap income, pack reveal and match result. Important outcomes also have visual and textual feedback. Long animations, ambient effects and pack flourishes are skippable. None of these presentation choices depend on a particular engine or service.

## Persistence, randomness and recovery

The profile stores owned card quantities, the active 50-card deck, one-time starter-grant status, match history, settings and any pending reward reveal. A resumable match stores both fixed recipes, current draw-pile orders, hands, board instances and permanent modifications, temporary states, wallets, shares and price adjustments, player positions/directions, checkpoints/laps, turn/phase/round, event counters and committed-but-unfinished choices.

Save at completed decision boundaries and before a committed random outcome is revealed. Resuming continues the recorded state and random stream; it never rerolls a die, repicks a transformation, resets an opponent item or produces another reward. Reward generation uses a separate stream from in-match randomness so match previews cannot consume reward outcomes. This is a behavioral requirement, not a platform implementation prescription.

If interrupted during combat, resume the same committed selections and unresolved events. If interrupted during reward reveal, resume the already-granted nine cards. If a save references an invalid card ID or an impossible state, do not silently delete owned cards or grant compensation; preserve the record and explain that it cannot be resumed until corrected. New rules versions must identify their version in saves and validate compatibility before resuming.

## Resolution conventions and edge handling

Resolve one committed action fully before accepting another. Within a simultaneous non-combat effect, snapshot its targets first, then process board creatures in ascending space ID and players in match turn order. A later-created creature is not re-targeted by the same original area effect. Ties requiring a single selection are chosen by the controlling player unless the card expressly says random. Random choices use uniform eligible candidates and the recorded match random stream.

Recompute ownership, chains, tolls, share prices, Total Power and applicable continuous board effects after each atomic state change, before the next decision. Combat setup values use the explicit snapshots and timing in the combat section. A creature removed from the relevant zone cannot subsequently use a queued optional ability from that zone. Once-per-event triggers fire at most once for the same source instance and triggering event.

An exact repeating automatic state with no changed resource, candidate set or unresolved random result is a loop. Suppress the earliest repeated trigger that recreates that state, log the suppression and continue settlement. A player-controlled optional sequence can always be ended by passing at its next decision. The Rival must not select an identical no-benefit action repeatedly in the same unchanged state.

Any formula that refers to a nonexistent eligible creature, territory or card has an empty result: no selection and no invented substitute. An effect which was legally committed may resolve only its remaining legal portions. Newly generated cards and creatures may exceed four in-match copies, but can never enter the persistent collection through that route.

## Balance targets and acceptance criteria

The balance target is a meaningful early contest for affordable territories, a middle game of chain building and disruption, and a clear race back to base once either player approaches the goal. A reasonable initial playtest target is 30–60 minutes per match at normal animation speed. This is a tuning target, not a measured result. The 100-round limit guarantees a defined endpoint.

The starter should have a viable win route before any reward is earned. The fixed Rival deck must be evaluated against it before release; a complete rules document alone does not establish that balance. Rewards should create useful alternatives without making every new Rare automatically better than every Common. Keep rarity, cost, requirements and card role distinct.

| **Acceptance case** | **Required result** |
| --- | --- |
| New profile | Exactly 50 owned starter copies across 26 IDs; no initial victory pack |
| Human victory | Exactly nine rewards with 5/3/1 rarities; collection count rises by nine once |
| Loss, concession or draw | No reward and no loss of owned cards |
| Resume pack reveal | Same nine IDs and no second ownership increment |
| Deck validation | Reject 49 or 51 cards, a fifth copy, an unowned copy or a generated starting form |
| Board coverage | Exactly 24 spaces, twenty initial territories and four special spaces; no second map |
| Turn action | Normal summon/invasion and normal territory command cannot both be taken |
| Quick action | Only its permitted immediate command occurs; no unlimited action chain |
| Checkpoints and victory | Checkpoints gate lap income; an own-turn base arrival can win without them |
| Goal while away from base | Match continues and return-to-base objective is shown |
| Round 100 | Compare settled Total Power; exact tie is a draw without reward |
| Cost and land math | Level 1→5 costs 1,500 C; five-chain level 5 value is 3,520 C and base toll 2,816 C |
| Share effects | Price changes persist through later board changes; quantity-based cards do not read value |
| Empty draw pile | Refresh the full original recipe at normal turn-start draw; mid-effect draws stop |
| Public versus private | NPC sees public hands but cannot see a committed hidden item or future deck order |
| Full catalog | All 487 IDs, 54 status-spell rows, ten dual affinities, five generated forms and all named references resolve |
| Health and combat | Buffer damage, bypass, reflection, regeneration, status damage and mutual death match the worked cases |
| Bankruptcy | Pays available assets, forgives residual shortfall, resets debtor to 200 C at base, and continues the match |

Completion of this document does not claim that a playable game has been built or that all card handlers have been tested. Before implementation is accepted, verify complete card coverage, run the stated interaction cases, and playtest the supplied starter against the fixed Rival deck. Platform selection follows this design work.

## Addendum A — Player starter deck

The 50-card player starter contains 28 creatures, nine items and thirteen spells across 26 distinct IDs. The creatures are eight Neutral, ten Fire and ten Earth. A new profile receives this list once, and it becomes the initial active deck.

| **Copies** | **Power Crystals card** | **Kind / element** | **Card ID** |
| --- | --- | --- | --- |
| 2 | Mercenary | Creature / Neutral | card_16 |
| 2 | Rat | Creature / Neutral | card_18 |
| 2 | Briar Goblin | Creature / Neutral | card_19 |
| 2 | Skeleton Guard | Creature / Neutral | card_50 |
| 2 | Living Flame | Creature / Fire | card_72 |
| 2 | Smoke Elemental | Creature / Fire | card_79 |
| 2 | Minotaur Guard | Creature / Fire | card_91 |
| 2 | Fire Wisp | Creature / Fire | card_94 |
| 2 | Fire Ogre | Creature / Fire | card_96 |
| 2 | Dwarf Guard | Creature / Earth | card_158 |
| 2 | Earth Ogre | Creature / Earth | card_161 |
| 2 | Squirrel | Creature / Earth | card_183 |
| 2 | Stone Wall | Creature / Earth | card_189 |
| 2 | Treefolk | Creature / Earth | card_193 |
| 2 | Chainmail | Item | card_261 |
| 1 | Fire Scroll | Item | card_274 |
| 2 | Leather Vest | Item | card_286 |
| 2 | Sword | Item | card_288 |
| 2 | Iron Mace | Item | card_289 |
| 2 | Shatter | Spell | card_347 |
| 2 | Heal | Spell | card_349 |
| 1 | Sprint | Spell | card_384 |
| 2 | Roll 1 | Spell | card_389 |
| 2 | Roll 6 | Spell | card_392 |
| 2 | Force Bolt | Spell | card_409 |
| 2 | Lap Bonus | Spell | card_410 |
| 50 | Total | 28 creatures, 9 items, 13 spells | 26 distinct IDs |

## Addendum B — Catalog interpretation and card rulings

The following rules complete the compact master text. They are normative Power Crystals v1 decisions. Research citations identify reference evidence where available; they do not delegate resolution to an external site. For a conflict with a general rule, the specific ruling below governs only the named card or interaction.

These rulings complete the abbreviated card descriptions in the master list. The main rules govern costs, combat sequence, status clocks, movement, shares, hand capacity and deck renewal unless a card-specific ruling below states an exception. The v1.2 names and stable IDs identify the master entries.

### B1. Special cards

All 16 Special entries are excluded from the player collection, victory packs and player deckbuilding. The five generated forms cannot appear in either starting deck. The remaining eleven are eligible for a Rival recipe only through explicit inclusion. The fixed recipe in Addendum D contains no Special cards.

| **Card** | **Kind / category** | **Availability** |
| --- | --- | --- |
| War Lion (card_29) | Creature / Neutral | Reserved for explicit Rival deck inclusion. The fixed Rival deck contains no copies. No player acquisition or named generation path. |
| Doomsayer (card_41) | Creature / Neutral | Reserved for explicit Rival deck inclusion. The fixed Rival deck contains no copies. No player acquisition or named generation path. |
| Twin Golem (card_23_1) | Creature / Neutral | Generated permanent form: Earth Golem (card_23) assisted by Sky Golem (card_51), or Sky Golem (card_51) assisted by Earth Golem (card_23). |
| Titan Golem (card_6_1) | Creature / Neutral | Generated permanent form: Twin Golem (card_23_1) assisted by Beast Golem (card_6). |
| Reed Stalker (card_293_1) | Creature / Neutral | Generated temporary combat form from Shape Belt (card_293). Reverts on every combat exit. |
| Flame Dragon (card_76_1) | Creature / Fire | Generated permanent form: activated evolution of Dragonling (card_76). Its after-combat ability restores that named form. |
| Sword Queen (card_229_1) | Creature / Air | Generated permanent form: activated evolution of Sword Maiden (card_229). |
| Fire Lily (card_240) | Creature / Multi | Reserved for explicit Rival deck inclusion. The fixed Rival deck contains no copies. No player acquisition or named generation path. |
| Rain Nymph (card_241) | Creature / Multi | Reserved for explicit Rival deck inclusion. The fixed Rival deck contains no copies. No player acquisition or named generation path. |
| Chaos Blade (card_256) | Item / Items | Reserved for explicit Rival deck inclusion. The fixed Rival deck contains no copies. No player acquisition or named generation path. |
| Emberquake (card_334) | Spell / Spells | Reserved for explicit Rival deck inclusion. The fixed Rival deck contains no copies. No player acquisition or named generation path. |
| Storm Insight (card_396) | Spell / Spells | Reserved for explicit Rival deck inclusion. The fixed Rival deck contains no copies. No player acquisition or named generation path. |
| Half Ransom (card_442) | Spell / Spells | Reserved for explicit Rival deck inclusion. The fixed Rival deck contains no copies. No player acquisition or named generation path. |
| Ember Treasury (card_446) | Spell / Spells | Reserved for explicit Rival deck inclusion. The fixed Rival deck contains no copies. No player acquisition or named generation path. |
| Storm Ruin (card_466) | Spell / Spells | Reserved for explicit Rival deck inclusion. The fixed Rival deck contains no copies. No player acquisition or named generation path. |
| Seven Wishes (card_482) | Spell / Spells | Reserved for explicit Rival deck inclusion. The fixed Rival deck contains no copies. No player acquisition or named generation path. |

General random-creature effects cannot produce any Special card. Named transformations can create the five generated forms. An explicit copy of a board creature can copy a Special creature already legally present, and a return-to-hand effect can return its permanent match form. Neither action grants permanent collection ownership. Temporary forms always restore their underlying permanent identity before a return, relocation or other combat exit.

### B2. Affinities and element predicates

The Multi category consists of these ten dual-affinity creatures. Affinity and territory-ownership requirements are separate: a card may have two affinities without requiring any owned territory.

| **Card** | **Affinities** |
| --- | --- |
| Blood Vine (card_239) | Fire + Earth |
| Fire Lily (card_240) | Fire + Earth |
| Rain Nymph (card_241) | Water + Air |
| Ice Beast (card_242) | Water + Air |
| Forge Giant (card_243) | Earth + Air |
| Pumpkin Head (card_244) | Fire + Earth |
| Lava Spirit (card_245) | Fire + Earth |
| Storm Spirit (card_246) | Water + Air |
| Bronze Flock (card_247) | Water + Air |
| Rune Mage (card_248) | Fire + Water |

A creature matches an element when that element is one of its affinities. An effect selecting Fire or Earth affects a Fire/Earth creature once. A formula that separately adds Fire-creature count and Earth-creature count includes that creature in both counts. A combined OR set counts each creature once.

An exact same-element or different-element comparison compares the complete affinity sets. Matching terrain instead asks whether the creature has the territory's ordinary element among its affinities. Neutral is a separate identity and does not match Fire, Water, Earth or Air.

A multi-element territory created by Blend Land grants the terrain Health bonus to every non-Neutral creature. It forms no chain, supplies no ordinary-element ownership requirement, contributes to no elemental-share price and has no share color. It counts once in total-territory formulas and zero times in Fire, Water, Earth or Air territory counts. Ordinary terrain conversion can subsequently change it to a single element. Terrain Bond grants terrain compatibility without changing a creature's actual affinity set.

### B3. Transformations, copies and generated cards

#### Random pools

The general random-creature pool contains all **244 Common, Uncommon and Rare creature IDs**. Selection is uniform across eligible IDs. A random different creature excludes the current permanent definition; all Special creatures are excluded. Collection ownership does not restrict this pool.

| **Source** | **Result and duration** |
| --- | --- |
| Chaos Spawn (card_3) | One general-pool result; temporary for the current combat. Exclude the current definition to prevent self-transformation. |
| Shifter Ring (card_301) | One different general-pool result; temporary for the current combat. |
| Skinwalker (card_48) | One different general-pool result; persistent transformation. |
| Shapeshift (card_425) | One different general-pool result; persistent transformation. |
| Dragon Egg (card_14) | One result from the five-card dragon pool below; persistent transformation. |

Dragon Egg uses exactly this five-card pool, with equal probability for each result.

| **Result** |
| --- |
| Iron Dragon (card_2) |
| Magma Dragon (card_103) |
| Abyss Dragon (card_117) |
| Stone Dragon (card_163) |
| Storm Dragon (card_211) |

Bone Dragon, Dragonling and Flame Dragon are not in this pool.

#### Wall Shape

| **Target affinity** | **Result** |
| --- | --- |
| Neutral | Prism Wall (card_57) |
| Fire | Living Flame (card_72) |
| Water | Ice Wall (card_147) |
| Earth | Stone Wall (card_189) |
| Air | Whirlwind (card_233) |

For a dual-affinity target, the caster chooses either affinity and receives that affinity's listed result. Use the target's actual affinity, not its occupied terrain or a terrain-compatibility status.

#### Named transformations and creation paths

| **Source** | **Trigger** | **Result** | **Resolution** |
| --- | --- | --- | --- |
| Ancient Bones (card_22) | Combat defeat | Thunder Lizard (card_56) | Fresh replacement in the same territory. |
| Rat Bones (card_30) | Combat defeat | Rat (card_18) | Fresh replacement in the same territory. |
| Earth Golem (card_23) | Assist with Sky Golem | Twin Golem (card_23_1) | Permanent fusion; consume the assist. |
| Sky Golem (card_51) | Assist with Earth Golem | Twin Golem (card_23_1) | Permanent fusion; consume the assist. |
| Twin Golem (card_23_1) | Assist with Beast Golem | Titan Golem (card_6_1) | Permanent fusion; consume the assist. |
| Summoner (card_71) | Activated ability, 80 C | Fire Demon (card_61) | Place on a chosen legal vacant territory, then destroy Summoner. |
| Reaper (card_73) | Activated ability, 50 C | Tomb Guard (card_171) | Permanent evolution. |
| Dragonling (card_76) | Activated ability, 120 C | Flame Dragon (card_76_1) | Permanent evolution. |
| Flame Dragon (card_76_1) | After combat | Dragonling (card_76) | Permanent reversion to the named hatchling. |
| Queen Bee (card_86) | Activated ability, 20 C | Killer Bee (card_87) | Create a card in the controller's hand. |
| Sea Horn (card_107) | Activated ability, 30 C | Mist Drake (card_133) | Permanent evolution. |
| Mist Drake (card_133) | Activated ability, 30 C | Sea Horn (card_107) | Permanent evolution. |
| Gorgon (card_132) | Successful physical hit | Stone Figure (card_52) | Permanently transform the opponent. |
| Bone Guardian (card_151) | Activated ability, 60 C | Bone Guardian (card_151) | Permanently transform a targeted Skeleton Guard into Bone Guardian. |
| Root Soldiers (card_152) | Activated ability, 50 C | Mud Golem (card_170) | Permanent evolution. |
| Basilisk (card_155) | Successful physical hit | Stone Wall (card_189) | Permanently transform the opponent. |
| Ghoul (card_176) | Combat begins on a territory with a status | Blood Noble (card_187) | Temporary combat form. |
| Quake Beast (card_180) | Activated ability, 120 C | Moss Giant (card_153) | Permanent evolution. |
| Thorn Lizard (card_181) | Activated ability, 80 C | Quake Beast (card_180) | Permanent evolution. |
| Bog Sprite (card_227) | Activated ability, 80 C | Marsh Troll (card_123) | Permanent evolution. |
| Sword Maiden (card_229) | Activated ability, 100 C | Sword Queen (card_229_1) | Permanent evolution. |
| Wind Sprite (card_230) | Activated ability, 100 C | Thunderbird (card_203) | Permanent evolution. |
| Statue Tome (card_249) | Successful physical hit, and own After combat | Stone Figure (card_52) | Permanently transform the hit opponent; later transform the surviving equipped creature. |
| Shape Belt (card_293) | Equipped for combat | Reed Stalker (card_293_1) | Temporary combat form. |
| Bone Brooch (card_295) | Combat defeat | Skeleton Guard (card_50) | Fresh replacement in the same territory. |
| Rat Charm (card_302) | Successful physical hit | Rat (card_18) | Permanently transform the opponent. |
| False Summons (card_340) | Spell resolution | Briar Goblin (card_19) | Replace up to two randomly selected distinct remaining draw-pile positions; no hand or board change. |
| Cantrip (card_370) | Spell resolution | Cantrip (card_370) | After drawing, add one same-ID card to the caster's hand. |
| Hidden Camp (card_380) | Spell resolution | Briar Goblin (card_19) | Place on the caster's current land only if that land is a legal vacant territory; then add one Hidden Camp card to hand. |
| Beast Form (card_413) | Affected player's combat during its status | Thunder Lizard (card_56) | Temporary form for that player's participating creature. |
| Alms (card_434) | Spell resolution | Alms (card_434) | After granting the printed crystals, add one same-ID card to the caster's hand. |
| Petrify (card_444) | Spell resolution | Stone Figure (card_52) | Permanently transform each eligible board creature with permanent Max Health at most 30. |
| Raise Skeleton (card_456) | Spell resolution | Skeleton Guard (card_50) | Place on one uniformly selected legal vacant territory. |

| **Card** | **Copy or identity rule** |
| --- | --- |
| Copycat (card_13) | Copy the opposing creature's permanent card definition at combat entry. Do not copy its item, injuries, statuses, trained stats or temporary form. Snapshot both entry definitions before either changes. Two Copycats copy once without recursive transformation. |
| Elder Mimic (card_136) | The caster chooses among board creatures tied for highest current permanent Max Health, including itself. Copy the chosen card definition at printed starting stats. An already legal Special creature may be copied. This is a persistent transformation. |
| Pollen Swarm (card_221) | When it moves, leave the original in place and move a separate copy with the same permanent stats. Moving clears the copy's status. A surviving unsuccessful moving invader returns to hand under the normal movement rule. |
| Grey Cloak (card_296) | During combat, the equipped creature becomes Neutral. Its underlying identity returns on every exit. A terrain buffer already qualified at combat entry remains qualified. |
| Bone Mage (card_172) | Create a fresh hand card of the last destroyed board creature's permanent identity, using the destruction record described below. |

#### Transformation state and timing

A persistent transformation replaces the creature's permanent identity and sets permanent Attack, Max Health and current Health to the new definition's printed values. It retains controller, occupied territory, level and terrain, clears the old territory status, and retains committed equipment unless the transforming effect consumes it. Permanent transformation and evolution ignore the resulting form's ordinary deployment-terrain restrictions, crystal cost, territory prerequisites and summon-only discard requirements; this expressly permits every outcome in the stated random pools. They do not move a creature onto a special space or initiate a prohibited invasion. Transformation is not destruction and grants no entry Status, Quick action, fresh Before combat event or additional attack opportunity.

A temporary combat form retains its underlying permanent identity and injury. Use the temporary definition's printed stats and abilities to construct the combat Health target H, while C remains the underlying persistent current Health. Track injury through the combat B/S/T/L rules. On every combat exit—including forced relocation and return to hand—restore the permanent identity and write surviving Health as min(underlying permanent Max Health, B+S) exactly once, without a second damage subtraction. A subsequent return to hand resets the returned card under the ordinary return rule. The temporary form's printed maximum serves combat predicates; permanent healing and cleanup use the underlying permanent maximum. Temporary bonus absorption is not base injury. Death of the temporary creature is death of the underlying creature; reversion never resurrects it. A new self-transformation ability acquired during this transformation does not repeat the same combat-construction step.

Golem fusion consumes its named assist and replaces the host with the named result. It does not also add the consumed assist's ordinary temporary stat bonus. A single committed assist causes at most one fusion.

A combat-defeat replacement records the death before creating its replacement. The replacement remains under the defeated creature's controller, receives no further attack or defeat event from the completed attack, and follows the combat rules' single-replacement limit. Bone Brooch takes priority over an innate defeat replacement or return; other non-replacement defeat effects still resolve.

Generated cards and creatures exist only in the current match and may exceed the starting-deck copy limit. Creation, spell placement and defeat replacement do not trigger entry Status or Quick action. Only normal hand placement, hand exchange and successful normal invasion/capture apply those entry rules.

### B4. Status definitions and all status spells

Status slots, replacement, removal and expiry use the main rules. A printed duration is measured by that central clock. Persistent means the status remains until replaced, cleared or consumed by its stated trigger. Permanent stat alterations do not occupy a status slot. Land Lock is the single area-status lock.

| **Status** | **Effect** | **Consumption or duration** |
| --- | --- | --- |
| Poison | After the attack sequence, deal floor(0.30 × underlying permanent Max Health) to exposed base Health B, preserving S, T and L. Reaching B=0 is lethal. Resolve before Regenerates; a creature killed here cannot regenerate. | Persistent; each combat repeats the damage. |
| Paralysis | No normal or scroll attack, equipment choice, activated ability or creature combat ability. Structural targeting protections, normal placement Status and Quick action retain their stated exceptions. External global auras still apply. | Persistent. |
| Sleep | The territory collects no toll. The creature may otherwise defend, attack and use legal equipment or abilities. | Persistent. |
| Confusion | After each damaging hit, recoil for floor(0.30 × actual damage inflicted by that hit). Recoil is a terminal self-damage packet and can kill before the next hit. Prevented damage contributes zero. | Persistent; check separately for every hit. |
| Remote command | Permit the normal territory command to target any owned territory. It grants no additional command and does not bypass costs or prohibitions. | The applying card's 2-round duration or until-next-round exception. |
| Terrain Bond | Grant terrain Health compatibility with every element without changing affinity, ownership requirements or element-based damage predicates. | Persistent. |
| Long March | Extend a legal creature-movement command to any legal vacant land in Crystal Circuit. It grants no free command. | Persistent. |

#### All 54 status-spell entries

Player effects apply to that player's participating creatures during combat. The host column identifies the slot receiving the effect; an area or each-target effect uses the scope shown.

| **Card** | **Host** | **Duration** | **Effect** |
| --- | --- | --- | --- |
| Terrain Break (card_328) | Territory | Persistent | Deny the target creature its terrain Health bonus. |
| Spell Guard (card_329) | Player | Until one eligible targeted effect is negated | Negate the next eligible single-target spell or activated ability targeting the player, including a beneficial effect. Explicit status cleansing is exempt. |
| Reverse Step (card_332) | Player | Next die roll | Reverse the direction of the next rolled movement. |
| Toll Lock (card_335) | Player | 2 rounds | The enemy player cannot collect tolls. |
| War Chant (card_336) | Player | 4 rounds | The affected player's creatures gain 20 Attack during combat. |
| Hunger Curse (card_337) | Territory | Persistent | After combat, destroy one random card from the affected creature owner's hand. Extra cast. |
| Free Summons (card_344) | Player | Until base | A creature costs 0 crystals to summon if any already-deployed creature has a strictly higher printed crystal cost. Other requirements remain. |
| Land Lock (card_351) | Area | 2 rounds | No territory in the area may increase or decrease level. |
| Toll Share (card_357) | Player | Until base | The caster receives an additional bank payment equal to floor(50% of the other player's actually collected toll). The collector keeps its payment. |
| Land Freeze (card_358) | Player | 3 rounds | Levels of the affected player's territories cannot increase or decrease. |
| Hand Stipend (card_365) | Player | Until base; payout at owner turn start | At recipient turn start before drawing, grant 10 C per card then in that player's hand. |
| Bare Knuckles (card_371) | Territory | Persistent | Apply the effect-free combat rule on this territory. Extra cast. |
| Roll 5 (card_372) | Player | 2 rounds | Replace the final die result with 5. |
| Half Toll (card_373) | Territory | Persistent | Multiply this territory's toll by 0.5. |
| All Roll 1 (card_382) | Each player | Next die roll, individually | Replace each player's next die result with 1. |
| Heavy Toll (card_383) | Territory | Persistent | Multiply this territory's toll by 1.5; its creature suffers temporary Health−10 during combat. |
| Sprint (card_384) | Player | 2 rounds | Replace each ordinary roll with an equal-probability result of 6,7 or 8. |
| Curse Ward (card_385) | Player | 8 rounds | An already status-bearing territory of the player cannot be selected by a spell or activated ability that applies a status. Cleansing and multi-target application remain legal. |
| Sanctum (card_386) | Territory | Persistent | Spells and activated abilities cannot change the creature's Health or Max Health, including healing. The territory's level cannot decrease. |
| Roll 0 (card_388) | Player | Next die roll | Replace the next final die result with 0. |
| Roll 1 (card_389) | Player | Next die roll | Replace the next final die result with 1. |
| Roll 2 (card_390) | Player | Next die roll | Replace the next final die result with 2. |
| Roll 3 (card_391) | Player | Next die roll | Replace the next final die result with 3. |
| Roll 6 (card_392) | Player | Next die roll | Replace the next final die result with 6. |
| Roll 8 (card_393) | Player | Next die roll | Replace the next final die result with 8. |
| Bounty (card_394) | Player | 4 rounds | Grant 200 C for each opposing creature destroyed by that player's combat source, once per death event. |
| Battle Fervor (card_395) | Territory | Persistent | The creature gains temporary Attack+30 and Health+30 during combat. Extra cast. |
| Fever (card_397) | Territory | Persistent | The creature suffers temporary Attack−20 and Health−20 during combat. Extra cast. |
| Truce (card_400) | Player | 2 rounds | The player pays no tolls and cannot invade enemy territories. |
| Land Ward (card_405) | Territory | Persistent | Prevent single-target selection of the territory or creature by spells and activated abilities, except explicit status cleansing. |
| Wild Form (card_406) | Territory | Persistent | During each combat, set Attack and Health to one shared random value from 10,20,30,40,50,60,70 before later modifiers. |
| Mass Life Ward (card_412) | Each territory | Persistent | Apply Life Ward individually to every eligible creature in the area. |
| Beast Form (card_413) | Player | 3 rounds | The affected player's participating creature temporarily becomes Thunder Lizard during combat. |
| Terrain Bond (card_414) | Territory | Persistent | Grant terrain Health compatibility with every element. Extra cast. |
| Growth Curse (card_416) | Territory | Persistent | Immediately increase permanent Max Health by 20, capped at 100; increase current Health by the actual increase. Apply Poison in the territory-status slot. |
| Stun Curse (card_418) | Territory | Persistent | Apply Paralysis. Extra cast. |
| Safe Haven (card_419) | Territory | Persistent | Prevent every invasion of the territory and set its toll to 0. |
| Life Ward (card_421) | Territory | Persistent | Spells and activated abilities cannot change Health or Max Health, including healing. Combat damage and temporary combat-stat effects remain legal. |
| Mass Poison (card_422) | Each territory | Persistent | Apply Poison individually to every eligible creature in the area. |
| Snare (card_429) | Territory | First stop trigger or 2 rounds | The first moving player to enter must stop. Consume the status when it causes that stop. |
| Mirror Ward (card_432) | Territory | Persistent | Reflect all non-scroll attack damage; reflected packets cannot reflect again. |
| Far Command (card_439) | Player | 2 rounds | Apply Remote command to the caster. |
| Death Sentence (card_447) | Territory | End of next combat for which armed | Destroy the creature in the combat-end phase when the status was armed before that combat. A new post-combat application waits for its next combat. |
| Summon Ban (card_449) | Player | 2 rounds | Prevent the player from using creature cards, including summons and creature assists. |
| Paid Shield (card_450) | Territory | Persistent | Negate all non-scroll attack damage. The protected creature's controller must pay 3 C per point prevented; insufficient cash enters normal debt resolution. |
| Gentle Chant (card_452) | Player | 3 rounds | Multiply outgoing combat damage from the affected player's creatures by 0.5. |
| Drag (card_453) | Player | 2 rounds | Replace each ordinary roll with an equal-probability result of 1,2 or 3. |
| Death Bounty (card_455) | Territory | Until qualifying death or removal | If a spell or activated ability destroys the creature, its recorded caster gains 5 C per point of the creature's permanent Max Health immediately before death. |
| Long March (card_457) | Territory | Persistent | Extend a creature-movement command to any legal vacant land in the area. |
| Quick Command (card_461) | Player | Through recipient's next complete turn | Apply Remote command to the caster. Return this spell to the draw pile after resolution. |
| Guard Chant (card_469) | Player | 4 rounds | The affected player's creatures gain temporary Health+20 during combat. |
| Bonus Share (card_471) | Player | 2 rounds | The caster receives an additional bank copy of the other player's qualifying base bonus. The other player keeps its bonus. |
| Lap Boost (card_472) | Player | Next base arrival; modify lap only if qualified | Multiply the caster's next qualifying lap bonus by 1.5. Reaching base without a qualified lap still consumes the status. |
| Double Cost (card_476) | Player | Until base | Double the affected player's creature and item crystal costs. Do not double ownership or discard requirements. |

#### Protection and status collisions

Spell Guard does not trigger on an area effect. Land Ward blocks selection rather than the effect of an area spell. Health protection prevents direct spell and activated-ability changes to Health and Max Health, including healing, but does not prevent Attack changes, combat damage or temporary combat-stat status effects. Explicit destruction is not Health damage.

Curse Ward does not prevent cleansing, instant damage or multi-target application. Safe Haven forbids normal and spell-caused invasion. Land Freeze and Land Lock prevent increases as well as decreases; Sanctum blocks only decreases. Removing Poison from Growth Curse does not remove its already-applied permanent Max Health increase.

Hunger Curse repeats after each qualifying combat while its status remains. A creature that leaves combat before its after-combat event cannot trigger it. Paid Shield charges the creature's current controller; Death Bounty records the spell caster as beneficiary. Player income statuses occupy the same single player-status slot and replace one another.

### B5. Seven Wishes

Seven Wishes (card_482) resolves exactly one selected option. The card's normal cost is paid once. Open Roads and Free Casting occupy the caster's player-status slot; the other options are instant effects and leave an unrelated player status intact.

| **Option** | **Effect** |
| --- | --- |
| Market Collapse | Halve all four elemental-share prices, rounding down and respecting the main market's minimum price. |
| Worldquake | Deal 20 Health damage to every board creature; apply ordinary spell-damage protections. |
| Clean Slate | Remove statuses from all caster-owned territories. Do not remove the caster's player status or the area lock. |
| Standing Dividend | Gain standing ×200 C. Standing is 1 when tied for highest Total Power; otherwise it is 2 in this duel. |
| Full Recovery | Heal all caster-owned creatures to permanent Max Health, respecting Health-change protection. |
| Open Roads | The caster pays no tolls for 3 rounds. Invasion remains permitted. |
| Free Casting | The caster's card crystal costs become 0 for 3 rounds, applied after other card-cost modifiers. Ownership requirements, additional discards and activated-ability prices remain. |

### B6. One-map and duel interpretations

| **Wording or case** | **Ruling** |
| --- | --- |
| Any area / chosen area / within the area | Use Crystal Circuit, the only area. No additional area selection is required. |
| All players / other players / random opponent | All players means human and Rival. Other or random opponent means the one opposing participant. |
| Nearest destination | Measure circuit-edge distance, exclude the current space when a different destination is required, and let the effect controller choose among equal nearest legal destinations. |
| Waypoint Jump (card_463) | Choose among the nearest legal base, checkpoint or exchange destinations: spaces 0,6,12,18. |
| Teleports that prevent a die roll | Resolve only the destination and skip intermediate spaces. Apply the main rules' distinction between own-turn arrival and forced relocation of the other participant. |
| Brass Owl (card_10) | Permit its target to choose clockwise or counterclockwise for the next movement roll. This is meaningful on the single circuit and creates no branch. |
| Move a creature one or two spaces | Count board edges, including special spaces in the distance. The endpoint must be legal land. Board adjacency never crosses the empty center. |
| Movement to any vacant or enemy-owned matching land | Use the entire one area. Existing permissions, restrictions, costs and combat rules still apply. |
| Land Shift (card_399) | Count ordinary terrain types owned by the target territory's controller. The effect controller chooses among tied leading elements. If no ordinary terrain is owned, choose one ordinary element. |
| Most numerous shares / highest level / lowest Max Health | When a single result is required, the effect controller chooses among equal qualifying candidates unless the card explicitly says random. |
| No summoning conditions | No territory-ownership prerequisite and no additional card discard. A printed crystal cost may remain; only an explicit cost waiver removes it. |
| Cost-based card filters | Use printed base crystal cost, not a temporary multiplier, the Tithe reference cost or additional ownership/discard requirements. |
| Tithe Pike (card_281) | After a qualifying victory against a dual-affinity creature, choose one of its two affinities and halve that share price. Neutral has no eligible share type. |
| Crystal Guard (card_47) / Victory Coin (card_263) | Grant shares of the ordinary combat territory's element. A Neutral or multi-element territory grants no shares. |
| Sell Shares (card_376) | Liquidate all target-held units of the chosen element in the one area at current price, granting crystals to that holder. |
| Share Bounty (card_381) | Grant the caster floor(15% of the target's complete current share value). The target retains all shares. |
| Ash Imp (card_82) / Rakshasa (card_175) | Destroy the printed percentage of one most-numerous share type, rounded down. Do not pay compensation. |
| Share Tax (card_345) / Market Tax (card_354) / Storm Lord (card_212) | Calculate crystal loss from share units, not their market value. |
| River Dragon (card_131) | Combat Attack and Health equal the number of Water share units. No implicit multiplier or 100 cap applies. |

### B7. Deck, hand and card exceptions

The main rules govern full-template renewal, the six-card hand limit and automatic returns to a full hand. The following cases identify which cards or quantities those rules use.

| **Card or case** | **Ruling** |
| --- | --- |
| Deck Renewal (card_440) | Immediately replace the target's remaining draw pile with a freshly shuffled full starting recipe. Preserve its hand, board, wallet, statuses and collection. This reverses draw-pile substitutions or destruction only for the new cycle. |
| Bounty Stone (card_8) | Replace the normal turn-start one-card draw with two. Additional copies do not multiply it again. Explicit card-effect draw quantities keep their printed value. |
| Oracle (card_119) | Its optional activated draw cannot be selected with a full hand. Its on-defeat draw resolves normally, including an overflow discard if needed. |
| Redraw (card_435) | After paying and removing this spell, count the remaining hand, discard those cards, and attempt that many draws from the current pile. Do not count the cast spell or refill midway through this effect. |
| Foretell (card_374) / Fate Cut (card_424) | Inspect up to six remaining cards privately. Select one to take or destroy as printed. Preserve the order of other inspected cards. An empty pile supplies no choice. |
| Seek Card (card_427) | Choose a kind—creature, item or spell—present in the remaining pile. Take its first matching card while preserving all other order. |
| Returns to deck | Return the actual instance to a uniformly selected position among the current pile's N+1 positions. The other cards retain their order; the insertion position remains hidden. |
| Returns to hand | Reset permanent creature statistics and status to printed values. Revert a temporary combat form first; retain a permanent generated form. An incoming automatic return to six cards is discarded. |
| Returning Disc (card_258) / Echo Scroll (card_310) with Centaur Archer (card_196) | The item's explicit return to hand takes priority over the creature's generic item return to deck. The equipped creature must survive to that event. |
| Erase Spell (card_460) | Choose one eligible spell from the target's hand, then remove all current hand and remaining draw-pile copies of that ID from both players. Do not alter deployed cards, the starting recipes or the collection. |
| Void Horror (card_186) | At its victory event, remove matching copies of the defeated creature's permanent definition from the opposing hand and remaining draw pile. Deployed creatures and other forms of that creature are unaffected. |
| Cull Copies (card_362) | Snapshot both hands, identify every card ID occurring at least twice across that combined set, and destroy all hand copies of every such ID simultaneously. |
| Bone Mage (card_172) | Use one shared last-destroyed-creature record, including deployed creatures and committed combat participants such as an invader summoned from hand. Hand-card destruction, assist consumption, exchange and transformation do not update it. Return a fresh card of the recorded permanent identity, without undoing its death. |
| Flame Sylph (card_93) | Grant its combat bonus when opponent remaining draw-pile count minus own remaining draw-pile count is at least 3. |
| Guard Anklet (card_275) / Might Bracer (card_276) / Spell Lion (card_90) / Huntress (card_128) / Reed Stalker (card_293_1) | Use the hand snapshot after both equipment commitments and equipment conflicts, excluding committed cards. A later hit that changes a hand does not recalculate this combat's bonus. |

### B8. Numeric and event rulings

| **Case** | **Ruling** |
| --- | --- |
| Random 10–70 in Shade, Shade Robe and Wild Form | Choose uniformly from 10,20,30,40,50,60,70. A single clause naming Attack and Health uses the same draw for both. Separate random clauses draw separately. |
| Swap Stats and Mad Hare | Snapshot permanent Attack A and current permanent Health H. Set permanent Attack=H; set current Health=A and Max Health=A. Exclude temporary combat modifiers. If A is 0, the creature dies. The swap is atomic; an applicable Health/Max Health protection blocks the entire swap. |
| Permanent Max Health increase | First apply its printed cap, then increase current Health by the actual Max Health increase. Thus 60/80 plus 20 becomes 80/100;90/95 plus 20 capped at 100 becomes 95/100. Existing missing Health is preserved. |
| Permanent Max Health decrease | Lower the maximum, then clamp current Health to that maximum. Do not heal or subtract the same delta again. Health at or below 0 causes destruction. |
| Health halving | Halve current permanent Health, rounding down; do not halve Max Health. Max Health thresholds inspect the permanent maximum. |
| Permanent versus temporary values | During-combat and equipment modifiers are temporary. Unqualified map-spell Attack/Max Health alterations and explicitly base-stat effects are permanent. Apply a 100 cap only where printed. |
| Stat formulas based on counts | Use the combat setup snapshot for that formula. A later hand change or creature death does not silently recalculate its earlier contribution. |
| Damaged creature predicates | Already damaged means current permanent Health is below Max Health. Damage of at least 20 means Max Health minus current Health is at least 20. Temporary combat buffers do not count. |
| Island Turtle (card_109) | Add the current global round number to both combat Attack and Health. |
| Veteran Knight (card_141) / Tiger Shifter (card_191) | After round 20 begins at round 21. Round 25 and later begins at round 25. |
| Lap-count formulas | Use that player's completed-lap count, beginning at 0. Lion Drake grows only when its controller actually receives a lap bonus. |
| Destruction count | Use one shared count for deployed-creature deaths and committed combat-participant deaths, including an invader summoned from hand. Count combat death, spell death, self-destruction and the death before a defeat replacement once each. The last-destroyed record uses the same inclusion rule. Exclude card discards, assist consumption, exchange, transformation and voluntary territory release. |
| Pyre King (card_84) / Ash Tribute (card_398) | Read the shared destruction count, grant the printed amount and then reset that same shared count to 0. Other count-based creatures read its current value. |
| Last destroyed record | For simultaneous non-combat deaths, use ascending board-space order under the main simultaneous-effect rule. The final death processed becomes the last record. Combat uses its death-checkpoint order. |
| Crystal theft | Steal at most the victim's current spendable crystals. Theft does not force liquidation. The thief gains only the amount actually taken. |
| Mandatory crystal loss, tolls and paid immunity | These create obligations under the main debt, liquidation and bankruptcy rules. They are not capped like theft. |
| Tithe and other card costs | Use printed base crystal cost and the main modifier order. Tithe Cost is a reference value, not an additional fee. Requirements and discard quantities do not multiply. |
| Gate Stone (card_20) | Waive creature-summoning ownership and discard requirements. Retain crystal costs, forbidden terrain, Defensive invasion restrictions and equipment restrictions. |
| Hit effect | Require at least 1 actual damage to the opposing creature from the qualifying physical hit. A completely prevented or reflected hit does not trigger it. A scroll does not inherit ordinary creature Hit effects. |
| Confusion | Resolve recoil separately after each damaging hit, before another attack opportunity. Reflected and recoil packets are terminal and do not recursively create Confusion recoil. |
| Poison and Regenerates | Resolve Poison before regeneration. A creature that dies to Poison is unavailable for its subsequent regeneration event. |
| On victory | At a combat death checkpoint, a living opposing combatant receives its qualifying victory trigger. It need not survive final cleanup to have earned that trigger. Resolve once per qualifying death under the combat sequence; a later self-destruction may still prevent capture. |
| On defeat | The generic keyword is combat-only. Spell or activated-ability destruction invokes only an explicit outside-combat death condition. A dead creature cannot capture a territory. |
| Initiative grants | Apply initiative sources in layer order: intrinsic creature, creature status, player status, equipment, then global defending First strike. A later active layer overrides an earlier conflicting grant. Last strike does not always win. |
| After combat | Require survival to the effect's scheduled event. Follow the combat section's ordering; a later death does not retroactively cancel an earlier resolved event. |
| Blight Knife | Test whether a regeneration event actually resolved for the opponent; merely having full Health is insufficient. Its test follows regeneration in the combat sequence. |
| Wither Needle | Its newly applied Death Sentence arms for the next fight and does not destroy the opponent in the just-completed fight. |
| Clay Golem | Its after-combat loss is permanent Attack−10 and current Health−10, not Max Health−10. It may kill itself. |
| Drain Ring versus Temptress | Drain Ring explicitly changes permanent base Attack. Temptress sets the opponent's current combat Attack to 0; it does not silently become a permanent reduction. |
| Level-changing combat effects | Respect the territory's protections and level 1–5 bounds. Sequential effects may raise and lower the same land; later toll calculation uses the final resulting level. |
| Crystal income from combat damage | Use actual damage received, capped at available Health, not advertised Attack or overkill. Gold Slime excludes scroll damage. A fully prevented hit produces no damage-based income. |
| Permanently transforming a creature | Do not retrigger entry Status, Quick action or construction-stage abilities; do not count a destruction. Normal hand placement, exchange and successful normal capture retain their entry rules. |
| Typographic card abbreviations | Water Air on Squall Shield means Water or Air. The words an status effect on Ghoul mean a status effect; levelof on Quake Beast means level of. These do not create additional mechanics. |

## Addendum C — Complete master card list

The catalog contains 487 entries: 253 creatures, 78 items and 156 spells. Rarities are 170 Common, 155 Uncommon, 146 Rare and 16 Special. Five decimal-number generated forms remain distinct entries. Version 1.2 updates card names and their references and retains the stable IDs, categories, numeric values, costs, restrictions and ability effects.

Cost shows the spendable crystal amount and separate territory/discard prerequisites. Tithe shows the reference crystal price while Tithe Stone applies. It is not an extra fee. Health is presented as current printed Health / Max Health. The original spreadsheet's compiler credit is retained in the source record. Card-specific clarifications in Addendum B govern terse or imperfect wording without silently changing a printed number.

### Neutral cards — 61 entries

#### 1 Priest (card_1)

Rare; Neutral creature. Attack 30; Health 30/30. Cost 60 C; Tithe 120 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Activated ability (50 C): Removes status effects from target creature (territory). / Immune to Destroy Item and Steal Item effects.

#### 2 Iron Dragon (card_2)

Rare; Neutral creature. Attack 60; Health 60/60. Cost 100 C; Tithe 200 C.

Requirements: discard 1 card. Forbidden terrain: none. Forbidden equipment: Weapons Armor.

**Abilities:** First strike / Damage immunity: Neutral / Activated ability (70 C): Deals 30 damage to target Neutral creature.

#### 3 Chaos Spawn (card_3)

Common; Neutral creature. Attack 0; Health 30/30. Cost 10 C; Tithe 10 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** During combat: Transforms into a random creature.

#### 4 Highwayman (card_4)

Common; Neutral creature. Attack 20; Health 20/20. Cost 20 C; Tithe 20 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Creature assist / Hit effect: Steals (damage dealt x2) crystals from opponent.

#### 5 Hush Stone (card_5)

Uncommon; Neutral creature. Attack 0; Health 20/20. Cost 50 C; Tithe 75 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Scrolls.

**Abilities:** Defensive / Global effect: All creatures cannot use abilities that trigger after combat or on defeat.

#### 6 Beast Golem (card_6)

Rare; Neutral creature. Attack 30; Health 30/30. Cost 70 C; Tithe 140 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Cannot be targeted by spells or activated abilities. / Damage immunity: Scroll attacks.

#### 7 Mender (card_7)

Uncommon; Neutral creature. Attack 30; Health 30/30. Cost 50 C; Tithe 75 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Combat modifier: Health+20 to Neutral creatures.

#### 8 Bounty Stone (card_8)

Uncommon; Neutral creature. Attack 0; Health 20/20. Cost 40 C; Tithe 60 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Scrolls.

**Abilities:** Defensive / Global effect: All players draw two cards when drawing instead of one.

#### 9 Ward Stone (card_9)

Uncommon; Neutral creature. Attack 0; Health 20/20. Cost 60 C; Tithe 90 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Scrolls.

**Abilities:** Defensive / Global effect: Damage to all creatures from spells and activated abilities is reduced by 10.

#### 10 Brass Owl (card_10)

Common; Neutral creature. Attack 0; Health 20/20. Cost 10 C; Tithe 10 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Armor.

**Abilities:** Quick action / Activated ability (30 C): Target player can choose movement direction next turn.

#### 11 Stone Giant (card_11)

Rare; Neutral creature. Attack 70; Health 70/70. Cost 120 C; Tithe 240 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Armor Tools Scrolls.

**Abilities:** Does not receive lap recovery. / Cannot be targeted by status effects or status activated abilities.

#### 12 Market Doll (card_12)

Uncommon; Neutral creature. Attack 20; Health 20/20. Cost 30 C; Tithe 45 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Activated ability (70 C): Lowers the value of all elemental shares by 20%.

#### 13 Copycat (card_13)

Rare; Neutral creature. Attack 0; Health 30/30. Cost 10 C; Tithe 20 C.

Requirements: discard 1 card. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** During combat: Transforms into same creature as opponent.

#### 14 Dragon Egg (card_14)

Rare; Neutral creature. Attack 0; Health 30/30. Cost 50 C; Tithe 100 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Scrolls.

**Abilities:** Activated ability (100 C): Evolves into a random dragon.

#### 15 Silence Stone (card_15)

Uncommon; Neutral creature. Attack 0; Health 20/20. Cost 40 C; Tithe 60 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Scrolls.

**Abilities:** Defensive / Global effect: All creatures cannot use activated abilities.

#### 16 Mercenary (card_16)

Common; Neutral creature. Attack 40; Health 40/40. Cost 40 C; Tithe 40 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** None.

#### 17 Gem Golem (card_17)

Common; Neutral creature. Attack 20; Health 20/20. Cost 0 C; Tithe 0 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Armor Tools Scrolls.

**Abilities:** Defensive / Health and Max Health cannot be altered by spells or activated abilities. / Does not claim tolls.

#### 18 Rat (card_18)

Common; Neutral creature. Attack 20; Health 10/10. Cost 0 C; Tithe 0 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** First strike.

#### 19 Briar Goblin (card_19)

Common; Neutral creature. Attack 20; Health 30/30. Cost 0 C; Tithe 0 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** None.

#### 20 Gate Stone (card_20)

Rare; Neutral creature. Attack 0; Health 20/20. Cost 70 C; Tithe 140 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Scrolls.

**Abilities:** Defensive / Global effect: Requirements for summoning creatures other than crystal cost are ignored.

#### 21 Sanctuary Stone (card_21)

Uncommon; Neutral creature. Attack 0; Health 20/20. Cost 60 C; Tithe 90 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Scrolls.

**Abilities:** Defensive / Global effect: All players cannot be targeted by instant spells or instant activated abilities (except those that dispel status effects).

#### 22 Ancient Bones (card_22)

Rare; Neutral creature. Attack 0; Health 50/50. Cost 60 C; Tithe 120 C.

Requirements: discard 1 card. Forbidden terrain: none. Forbidden equipment: Weapons Scrolls.

**Abilities:** Defensive / Does not claim tolls. / On defeat: Transforms into Thunder Lizard.

#### 23 Earth Golem (card_23)

Uncommon; Neutral creature. Attack 20; Health 40/40. Cost 70 C; Tithe 105 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Creature assist / Damage immunity: Scroll attacks. / Transforms into Twin Golem if Sky Golem is used as Creature assist.

#### 24 Chameleon (card_24)

Common; Neutral creature. Attack 20; Health 30/30. Cost 40 C; Tithe 40 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Receives terrain bonus from lands of any element.

#### 25 Stride Stone (card_25)

Uncommon; Neutral creature. Attack 0; Health 20/20. Cost 40 C; Tithe 60 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Scrolls.

**Abilities:** Defensive / Global effect: Die yields only 4-6 when rolled normally.

#### 26 Tithe Stone (card_26)

Uncommon; Neutral creature. Attack 0; Health 20/20. Cost 60 C; Tithe 90 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Scrolls.

**Abilities:** Defensive / Global effect: Uncommon cards require 1.5x crystals to use. Rare and Special cards require double.

#### 27 Bedrock Stone (card_27)

Uncommon; Neutral creature. Attack 0; Health 20/20. Cost 50 C; Tithe 75 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Scrolls.

**Abilities:** Defensive / Global effect: All territories are prevented from undergoing land transformation via spells or activated abilities and are immune to effects that lower land levels.

#### 28 Anchor Stone (card_28)

Uncommon; Neutral creature. Attack 0; Health 20/20. Cost 40 C; Tithe 60 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Scrolls.

**Abilities:** Defensive / Global effect: Disables Move and Exchange commands.

#### 29 War Lion (card_29)

Special; Neutral creature. Attack 0; Health 40/40. Cost 100 C; Tithe 200 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** During combat: Attack=(number of territories opponent owns x10). Health=(number of territories user owns x10).

#### 30 Rat Bones (card_30)

Common; Neutral creature. Attack 0; Health 30/30. Cost 40 C; Tithe 40 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Scrolls.

**Abilities:** Defensive / Does not claim tolls. / On defeat: Transforms into Rat.

#### 31 Flying Claw (card_31)

Uncommon; Neutral creature. Attack 10; Health 20/20. Cost 50 C; Tithe 75 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Armor Scrolls.

**Abilities:** Hit effect: Paralysis / Equipment creature

#### 32 Floating Mirror (card_32)

Rare; Neutral creature. Attack 0; Health 30/30. Cost 60 C; Tithe 120 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Armor Scrolls.

**Abilities:** Reflects: Scroll attacks. / Equipment creature

#### 33 Dancing Blade (card_33)

Uncommon; Neutral creature. Attack 20; Health 10/10. Cost 60 C; Tithe 90 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Armor Scrolls.

**Abilities:** First strike / Equipment creature

#### 34 Flying Scroll (card_34)

Rare; Neutral creature. Attack 0; Health 20/20. Cost 40 C; Tithe 80 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Armor Scrolls.

**Abilities:** During combat: Performs a scroll attack of Attack=20 if not equipped with an item. / Equipment creature

#### 35 Floating Shield (card_35)

Common; Neutral creature. Attack 0; Health 30/30. Cost 40 C; Tithe 40 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Armor Scrolls.

**Abilities:** Equipment creature

#### 36 Dancing Spear (card_36)

Common; Neutral creature. Attack 20; Health 20/20. Cost 50 C; Tithe 50 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Armor Scrolls.

**Abilities:** Equipment creature

#### 37 Mad Hare (card_37)

Rare; Neutral creature. Attack 20; Health 30/30. Cost 20 C; Tithe 40 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** After combat: Swaps opponent's Attack and Health values.

#### 38 Solitude Stone (card_38)

Uncommon; Neutral creature. Attack 0; Health 20/20. Cost 70 C; Tithe 105 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Scrolls.

**Abilities:** Defensive / Global effect: Creatures of the same type as those already in play cannot be summoned.

#### 39 Iron Golem (card_39)

Uncommon; Neutral creature. Attack 20; Health 70/70. Cost 80 C; Tithe 120 C.

Requirements: discard 1 card. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** During combat: Attack+30, Health-30 if user possesses fewer crystals than opponent.

#### 40 Templar (card_40)

Rare; Neutral creature. Attack 40; Health 40/40. Cost 80 C; Tithe 160 C.

Requirements: discard 1 card. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Critical Hit: Water+Earth / Damage immunity: Fire+Air

#### 41 Doomsayer (card_41)

Special; Neutral creature. Attack 60; Health 60/60. Cost 150 C; Tithe 300 C.

Requirements: discard 1 card. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Instant Death: 50% / After combat: User loses 100 C. / Activated ability (100 C): Deals damage to all creatures equal to 50% their Max Health value, then is destroyed.

#### 42 Ogre Chief (card_42)

Rare; Neutral creature. Attack 40; Health 50/50. Cost 90 C; Tithe 180 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Scroll Critical Hit / During combat: Attack+30 if Fire Ogre or Air Ogre are in play, Health+30 if Water Ogre or Earth Ogre are in play.

#### 43 Renewal Stone (card_43)

Rare; Neutral creature. Attack 0; Health 20/20. Cost 50 C; Tithe 100 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Scrolls.

**Abilities:** Defensive / Global effect: During combat, all creatures gain Regenerates ability.

#### 44 Land Wraith (card_44)

Rare; Neutral creature. Attack 10; Health 10/10. Cost 40 C; Tithe 80 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Activated ability (80 C): Steals target level 1 enemy territory, then is destroyed.

#### 45 Goblin Chief (card_45)

Uncommon; Neutral creature. Attack 20; Health 40/40. Cost 50 C; Tithe 75 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** During combat: Attack & Health=(number of Briar Goblins in play x20). / Combat modifier: Attack & Health+20 to all Briar Goblins.

#### 46 Headsman (card_46)

Rare; Neutral creature. Attack 50; Health 30/30. Cost 80 C; Tithe 160 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Instant Death: 60% vs. creatures with Max Health of 30 and under.

#### 47 Crystal Guard (card_47)

Rare; Neutral creature. Attack 40; Health 40/40. Cost 70 C; Tithe 140 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** First strike / On victory: User gains 5 elemental shares of same element as combat territory.

#### 48 Skinwalker (card_48)

Rare; Neutral creature. Attack 20; Health 30/30. Cost 10 C; Tithe 20 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Activated ability (50 C): Evolves into a random creature.

#### 49 Watch Stone (card_49)

Uncommon; Neutral creature. Attack 0; Health 20/20. Cost 50 C; Tithe 75 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Scrolls.

**Abilities:** Defensive / Global effect: During combat, all defending creatures gain First strike ability.

#### 50 Skeleton Guard (card_50)

Common; Neutral creature. Attack 30; Health 40/40. Cost 30 C; Tithe 30 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Regenerates.

#### 51 Sky Golem (card_51)

Uncommon; Neutral creature. Attack 40; Health 20/20. Cost 70 C; Tithe 105 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** First strike / Creature assist / Transforms into Twin Golem if Earth Golem is used as Creature assist.

#### 52 Stone Figure (card_52)

Common; Neutral creature. Attack 0; Health 50/50. Cost 20 C; Tithe 20 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Scrolls.

**Abilities:** Defensive / Does not receive lap recovery.

#### 53 Pickpocket (card_53)

Common; Neutral creature. Attack 20; Health 40/40. Cost 30 C; Tithe 30 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Before combat: Steals opponent's item if using no items of your own.

#### 54 Web Spider (card_54)

Uncommon; Neutral creature. Attack 30; Health 40/40. Cost 40 C; Tithe 60 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Hit effect: Paralysis / Status: Terrain Bond

#### 55 Siege Horse (card_55)

Uncommon; Neutral creature. Attack 0; Health 30/30. Cost 50 C; Tithe 75 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Armor Scrolls.

**Abilities:** Terrain bypass / Creature assist

#### 56 Thunder Lizard (card_56)

Common; Neutral creature. Attack 50; Health 60/60. Cost 80 C; Tithe 80 C.

Requirements: discard 1 card. Forbidden terrain: none. Forbidden equipment: Armor Scrolls.

**Abilities:** None.

#### 57 Prism Wall (card_57)

Rare; Neutral creature. Attack 0; Health 30/30. Cost 30 C; Tithe 60 C.

Requirements: discard 1 card. Forbidden terrain: none. Forbidden equipment: Weapons Armor.

**Abilities:** Defensive / Damage immunity: Fire+Water+Earth+Air

#### 58 Banshee (card_58)

Uncommon; Neutral creature. Attack 10; Health 30/30. Cost 40 C; Tithe 60 C.

Requirements: discard 1 card. Forbidden terrain: none. Forbidden equipment: Armor.

**Abilities:** Instant Death: 50% / After combat: Is destroyed.

#### 23.1 Twin Golem (card_23_1)

Special; Neutral creature. Attack 50; Health 50/50. Cost 200 C; Tithe 400 C.

Requirements: discard 1 card. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** First strike / Creature assist / Damage immunity: Scroll attacks. / Transforms into Titan Golem if Beast Golem is used as Creature assist.

#### 6.1 Titan Golem (card_6_1)

Special; Neutral creature. Attack 80; Health 80/80. Cost 250 C; Tithe 500 C.

Requirements: discard 1 card. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** First strike / Cannot be targeted by spells or activated abilities. / Damage immunity: Scroll attacks.

#### 293.1 Reed Stalker (card_293_1)

Special; Neutral creature. Attack 40; Health 40/40. Cost 250 C; Tithe 500 C.

Requirements: discard 1 card. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** First strike / During combat: Attack+ (number of opponent's cards in hand x10).

### Fire cards — 46 entries

#### 59 Warlord (card_59)

Rare; Fire creature. Attack 50; Health 60/60. Cost 90 C; Tithe 180 C.

Requirements: own 2 Fire territories. Forbidden terrain: Water. Forbidden equipment: none.

**Abilities:** Combat modifier: Attack+20 to invading creatures.

#### 60 Underdog (card_60)

Uncommon; Fire creature. Attack 40; Health 40/40. Cost 100 C; Tithe 150 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** During combat: Attack & Health+ (current standing x10).

#### 61 Fire Demon (card_61)

Rare; Fire creature. Attack 50; Health 50/50. Cost 80 C; Tithe 160 C.

Requirements: own 1 Fire territory, discard 1 card. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** First strike / After combat: Destroys a random card from user's hand.

#### 62 Raider (card_62)

Common; Fire creature. Attack 50; Health 40/40. Cost 90 C; Tithe 90 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Quick action

#### 63 Dusk Wight (card_63)

Rare; Fire creature. Attack 20; Health 30/30. Cost 50 C; Tithe 100 C.

Requirements: own 1 Fire territory. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Hit effect: Sleep

#### 64 Berserker (card_64)

Common; Fire creature. Attack 30; Health 40/40. Cost 60 C; Tithe 60 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** During combat: Attack & Health+30 if opponent is recipient of Creature assist effect.

#### 65 Toll Imp (card_65)

Common; Fire creature. Attack 10; Health 30/30. Cost 40 C; Tithe 40 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Armor.

**Abilities:** Claims double the standard toll value. Returns to user's hand if destroyed by spell or activated ability.

#### 66 Ember Shell (card_66)

Rare; Fire creature. Attack 50; Health 60/60. Cost 80 C; Tithe 160 C.

Requirements: own 1 Fire territory. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Defensive / Activated ability (50 C): Casts Half Toll on target land.

#### 67 Cinder Titan (card_67)

Uncommon; Fire creature. Attack 60; Health 60/60. Cost 90 C; Tithe 135 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Armor Scrolls.

**Abilities:** During combat: Attack & Health-30 if user possesses 5 or more territories.

#### 68 Ember Cat (card_68)

Uncommon; Fire creature. Attack 20; Health 30/30. Cost 60 C; Tithe 90 C.

Requirements: none. Forbidden terrain: Water. Forbidden equipment: none.

**Abilities:** Cannot be targeted by spells or activated abilities. / Damage immunity: Attacks from creatures with Attack of 40 and up.

#### 69 Lion Drake (card_69)

Uncommon; Fire creature. Attack 30; Health 50/50. Cost 80 C; Tithe 120 C.

Requirements: own 1 Fire territory. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** First strike / Attack+10 each time user receives a lap bonus (up to a maximum of 100).

#### 70 Coal Golem (card_70)

Rare; Fire creature. Attack 30; Health 30/30. Cost 60 C; Tithe 120 C.

Requirements: own 1 Fire territory. Forbidden terrain: Water. Forbidden equipment: none.

**Abilities:** During combat: Attack & Health+ (number of user's Fire territories x10). / User gains (number of Fire territories x50) crystals if destroyed by spell or activated ability.

#### 71 Summoner (card_71)

Rare; Fire creature. Attack 20; Health 30/30. Cost 40 C; Tithe 80 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons.

**Abilities:** Activated ability (80 C): Summons Fire Demon to vacant land of user's choice, then is destroyed. / Scroll Critical Hit

#### 72 Living Flame (card_72)

Common; Fire creature. Attack 30; Health 50/50. Cost 40 C; Tithe 40 C.

Requirements: none. Forbidden terrain: Water. Forbidden equipment: Armor Scrolls.

**Abilities:** Defensive / Activated ability (30 C): Moves to a neighboring land.

#### 73 Reaper (card_73)

Rare; Fire creature. Attack 70; Health 10/10. Cost 40 C; Tithe 80 C.

Requirements: discard 1 card. Forbidden terrain: none. Forbidden equipment: Weapons.

**Abilities:** Activated ability (50 C): Evolves into Tomb Guard.

#### 74 Door Spirit (card_74)

Rare; Fire creature. Attack 10; Health 20/20. Cost 10 C; Tithe 20 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Activated ability (70 C): Adds Land Ward to target territory.

#### 75 Hearth Spirit (card_75)

Rare; Fire creature. Attack 20; Health 20/20. Cost 10 C; Tithe 20 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Activated ability (30 C): Adds Life Ward to target territory.

#### 76 Dragonling (card_76)

Common; Fire creature. Attack 20; Health 30/30. Cost 50 C; Tithe 50 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Activated ability (120 C): Evolves into Flame Dragon. / Damage immunity: Scroll attacks.

#### 77 Spark Fairy (card_77)

Common; Fire creature. Attack 20; Health 40/40. Cost 50 C; Tithe 50 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Quick action / Activated ability (60 C): Attack+20 to target creature (up to a maximum of 100).

#### 78 Flame Giant (card_78)

Common; Fire creature. Attack 50; Health 50/50. Cost 100 C; Tithe 100 C.

Requirements: own 1 Fire territory. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Critical Hit: Water

#### 79 Smoke Elemental (card_79)

Common; Fire creature. Attack 30; Health 30/30. Cost 70 C; Tithe 70 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Armor.

**Abilities:** Damage reduction: 1/2 of damage received (excludes scroll attacks).

#### 80 Duelist (card_80)

Rare; Fire creature. Attack 50; Health 40/40. Cost 70 C; Tithe 140 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Armor Tools Scrolls.

**Abilities:** Critical Hit: Fire+Water+Earth+Air

#### 81 Clay Golem (card_81)

Common; Fire creature. Attack 40; Health 50/50. Cost 60 C; Tithe 60 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** After combat: Base Attack & Base Health-10

#### 82 Ash Imp (card_82)

Uncommon; Fire creature. Attack 20; Health 20/20. Cost 10 C; Tithe 15 C.

Requirements: discard 1 card. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Activated ability (50 C): Reduces target player's most numerous elemental share by 40%, then is destroyed.

#### 83 Pyre Hound (card_83)

Common; Fire creature. Attack 50; Health 40/40. Cost 80 C; Tithe 80 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Deals only 1/2 damage to Water creatures.

#### 84 Pyre King (card_84)

Rare; Fire creature. Attack 70; Health 60/60. Cost 160 C; Tithe 320 C.

Requirements: own 2 Fire territories, discard 1 card. Forbidden terrain: Air. Forbidden equipment: none.

**Abilities:** Activated ability (30 C): User gains (number of creatures destroyed thus far x50) crystals, then number is reset. / Combat modifier: Attack+10 to Fire+Earth creatures.

#### 85 Ember Fiend (card_85)

Uncommon; Fire creature. Attack 20; Health 20/20. Cost 20 C; Tithe 30 C.

Requirements: own 1 Fire territory. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Activated ability (60 C): Deals 20 damage to target creature.

#### 86 Queen Bee (card_86)

Rare; Fire creature. Attack 20; Health 40/40. Cost 40 C; Tithe 80 C.

Requirements: discard 1 card. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Activated ability (20 C): Adds Killer Bee to user's hand.

#### 87 Killer Bee (card_87)

Common; Fire creature. Attack 20; Health 20/20. Cost 10 C; Tithe 10 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** During combat: Attack & Health+ (number of Killer Bees in play x10).

#### 88 Hex Cat (card_88)

Common; Fire creature. Attack 30; Health 40/40. Cost 70 C; Tithe 70 C.

Requirements: none. Forbidden terrain: Water. Forbidden equipment: none.

**Abilities:** During combat: Attack & Health+20 if combat territory has an status effect upon it.

#### 89 Magma Worm (card_89)

Uncommon; Fire creature. Attack 40; Health 50/50. Cost 70 C; Tithe 105 C.

Requirements: own 1 Fire territory. Forbidden terrain: none. Forbidden equipment: Armor.

**Abilities:** Terrain bypass: Water

#### 90 Spell Lion (card_90)

Uncommon; Fire creature. Attack 0; Health 50/50. Cost 70 C; Tithe 105 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** During combat: Attack & Health= (number of cards in user's hand x10).

#### 91 Minotaur Guard (card_91)

Common; Fire creature. Attack 40; Health 40/40. Cost 70 C; Tithe 70 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** None.

#### 92 Cinder Drake (card_92)

Rare; Fire creature. Attack 40; Health 30/30. Cost 40 C; Tithe 80 C.

Requirements: own 2 Fire territories. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Activated ability (100 C): Deals 10 damage to all Neutral+Water+Earth+Air creatures.

#### 93 Flame Sylph (card_93)

Uncommon; Fire creature. Attack 30; Health 30/30. Cost 50 C; Tithe 75 C.

Requirements: own 1 Fire territory. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Cannot be targeted by spells or activated abilities. / During combat: Attack & Health+20 when user's deck has 3 fewer remaining cards than opponent's deck.

#### 94 Fire Wisp (card_94)

Common; Fire creature. Attack 20; Health 30/30. Cost 30 C; Tithe 30 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** During combat: Attack+20 when invading.

#### 95 Ashbird (card_95)

Common; Fire creature. Attack 30; Health 30/30. Cost 40 C; Tithe 40 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** On defeat: Returns to user's hand.

#### 96 Fire Ogre (card_96)

Common; Fire creature. Attack 30; Health 40/40. Cost 50 C; Tithe 50 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** None.

#### 97 Flame Newt (card_97)

Common; Fire creature. Attack 40; Health 50/50. Cost 80 C; Tithe 80 C.

Requirements: own 1 Fire territory. Forbidden terrain: Water. Forbidden equipment: Armor.

**Abilities:** Health increases for every point of damage received from Fire creatures (excludes scroll attacks).

#### 98 Storyteller (card_98)

Uncommon; Fire creature. Attack 20; Health 30/30. Cost 55 C; Tithe 82 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Creature assist / Activated ability (30 C): Clears all players of status effects.

#### 99 Fire Mage (card_99)

Common; Fire creature. Attack 0; Health 30/30. Cost 40 C; Tithe 40 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons.

**Abilities:** Scroll Critical Hit / During combat: Performs a scroll attack of Attack=20 if not equipped with an item.

#### 100 Sulfur Wisp (card_100)

Uncommon; Fire creature. Attack 10; Health 30/30. Cost 15 C; Tithe 22 C.

Requirements: own 1 Fire territory. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** On defeat: Health-30 to opponent's base Health.

#### 101 Land Broker (card_101)

Common; Fire creature. Attack 20; Health 30/30. Cost 40 C; Tithe 40 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Quick action / Activated ability (0 C): Releases target territory from user's control and reverts it to crystals.

#### 102 Coal Imp (card_102)

Uncommon; Fire creature. Attack 40; Health 30/30. Cost 60 C; Tithe 90 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** During combat: Attack & Health+20 if user has fewer crystals than opponent player.

#### 103 Magma Dragon (card_103)

Rare; Fire creature. Attack 60; Health 50/50. Cost 140 C; Tithe 280 C.

Requirements: own 2 Fire territories. Forbidden terrain: Water. Forbidden equipment: Weapons Armor.

**Abilities:** First strike / Damage immunity: Fire / During combat: Performs a scroll attack of its base Attack value if not equipped with an item.

#### 76.1 Flame Dragon (card_76_1)

Special; Fire creature. Attack 70; Health 70/70. Cost 250 C; Tithe 500 C.

Requirements: own 2 Fire territories. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** First strike / Combat modifier: Attack+10 to Attack=60 or more creatures. / After combat: Evolves into Dragonling.

### Water cards — 45 entries

#### 104 River Beast (card_104)

Rare; Water creature. Attack 30; Health 50/50. Cost 60 C; Tithe 120 C.

Requirements: own 1 Water territory. Forbidden terrain: Fire. Forbidden equipment: Scrolls.

**Abilities:** Activated ability (80 C): Transforms target territory belonging to user into a Water land.

#### 105 River Raider (card_105)

Common; Water creature. Attack 40; Health 40/40. Cost 80 C; Tithe 80 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Hit effect: Steals (user's lap number x20) crystals from opponent player if not equipped with an item.

#### 106 Grave Lily (card_106)

Uncommon; Water creature. Attack 30; Health 50/50. Cost 70 C; Tithe 105 C.

Requirements: own 1 Water territory. Forbidden terrain: Fire. Forbidden equipment: none.

**Abilities:** During combat: Health= (number of creatures destroyed thus far x5).

#### 107 Sea Horn (card_107)

Common; Water creature. Attack 40; Health 30/30. Cost 70 C; Tithe 70 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Damage immunity: Earth+Air / Activated ability (30 C): Evolves into Mist Drake.

#### 108 Water Wisp (card_108)

Common; Water creature. Attack 20; Health 30/30. Cost 30 C; Tithe 30 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Damage immunity: Creatures with Max Health of 30 and under.

#### 109 Island Turtle (card_109)

Uncommon; Water creature. Attack 30; Health 40/40. Cost 90 C; Tithe 135 C.

Requirements: none. Forbidden terrain: Earth. Forbidden equipment: Scrolls.

**Abilities:** During combat: Attack & Health+ (round number).

#### 110 Gulp Whale (card_110)

Uncommon; Water creature. Attack 60; Health 60/60. Cost 90 C; Tithe 135 C.

Requirements: own 1 Water territory. Forbidden terrain: Fire. Forbidden equipment: Armor Scrolls.

**Abilities:** Last strike / After combat: Destroys a single card at random from user's hand.

#### 111 Blood Slime (card_111)

Uncommon; Water creature. Attack 20; Health 20/20. Cost 30 C; Tithe 45 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Creature assist / Before combat: Max Health+ (supporting creature's Max Health). (Up to a maximum of 100).

#### 112 Water Ogre (card_112)

Common; Water creature. Attack 30; Health 40/40. Cost 50 C; Tithe 50 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** None.

#### 113 Page Moth (card_113)

Rare; Water creature. Attack 10; Health 20/20. Cost 10 C; Tithe 20 C.

Requirements: own 1 Water territory. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Activated ability (40 C): User chooses a card from target enemy player's hand and destroys it.

#### 114 Bog Beast (card_114)

Uncommon; Water creature. Attack 50; Health 40/40. Cost 90 C; Tithe 135 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Armor.

**Abilities:** Damage immunity: Terrain bypass

#### 115 Ferryman (card_115)

Rare; Water creature. Attack 20; Health 30/30. Cost 70 C; Tithe 140 C.

Requirements: own 1 Water territory. Forbidden terrain: none. Forbidden equipment: Armor.

**Abilities:** Damage immunity: All non-scroll attacks. / User pays (amount of prevented damage x2) crystals.

#### 116 Blood Midge (card_116)

Common; Water creature. Attack 30; Health 20/20. Cost 50 C; Tithe 50 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** First strike / Hit effect: Destroys a card at random from opponent player's hand.

#### 117 Abyss Dragon (card_117)

Rare; Water creature. Attack 50; Health 60/60. Cost 140 C; Tithe 280 C.

Requirements: own 2 Water territories. Forbidden terrain: Fire. Forbidden equipment: Weapons Armor.

**Abilities:** First strike / Damage immunity: Water / During combat: Performs a scroll attack of its base Attack value if not equipped with an item.

#### 118 River Ooze (card_118)

Uncommon; Water creature. Attack 0; Health 40/40. Cost 70 C; Tithe 105 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Armor Scrolls.

**Abilities:** Terrain bypass / During combat: Attack= (number of user's Water territories x10).

#### 119 Oracle (card_119)

Uncommon; Water creature. Attack 30; Health 40/40. Cost 60 C; Tithe 90 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Activated ability (40 C): User draws a card. / On defeat: User draws a card.

#### 120 Mushroom (card_120)

Common; Water creature. Attack 30; Health 40/40. Cost 60 C; Tithe 60 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** After combat: Max Health+10 (up to a maximum of 100).

#### 121 Gold Slime (card_121)

Common; Water creature. Attack 10; Health 50/50. Cost 40 C; Tithe 40 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Scrolls.

**Abilities:** Defensive / After combat: User gains (damage received x5) crystals (excludes scroll attacks).

#### 122 Quicksand Slime (card_122)

Common; Water creature. Attack 30; Health 30/30. Cost 50 C; Tithe 50 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Armor Scrolls.

**Abilities:** Damage immunity: Fire+Earth

#### 123 Marsh Troll (card_123)

Uncommon; Water creature. Attack 50; Health 50/50. Cost 110 C; Tithe 165 C.

Requirements: own 1 Water territory. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Critical Hit: Creatures with Attack of 20 and under.

#### 124 Alchemist (card_124)

Rare; Water creature. Attack 30; Health 30/30. Cost 50 C; Tithe 100 C.

Requirements: own 1 Water territory. Forbidden terrain: Fire. Forbidden equipment: none.

**Abilities:** Activated ability (50 C): Adds Paralysis to target creature.

#### 125 Marsh Hydra (card_125)

Uncommon; Water creature. Attack 40; Health 50/50. Cost 90 C; Tithe 135 C.

Requirements: own 1 Water territory. Forbidden terrain: none. Forbidden equipment: Armor.

**Abilities:** Regenerates: Except when on Fire land.

#### 126 Water Horse (card_126)

Rare; Water creature. Attack 30; Health 30/30. Cost 70 C; Tithe 140 C.

Requirements: own 1 Water territory. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Stops all passing players other than user when placed on a Water land.

#### 127 Snake Witch (card_127)

Common; Water creature. Attack 30; Health 40/40. Cost 70 C; Tithe 70 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Status: Long March / Activated ability (40 C): Attack-20 to target creature.

#### 128 Huntress (card_128)

Common; Water creature. Attack 0; Health 30/30. Cost 80 C; Tithe 80 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Armor.

**Abilities:** First strike / During combat: Attack= (number of cards in user's hand x10).

#### 129 Lizard Guard (card_129)

Common; Water creature. Attack 30; Health 40/40. Cost 70 C; Tithe 70 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** First strike

#### 130 Dreamkeeper (card_130)

Uncommon; Water creature. Attack 20; Health 30/30. Cost 50 C; Tithe 75 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Status: Land Ward / During combat: Health+20 if combat territory has no status effect upon it.

#### 131 River Dragon (card_131)

Rare; Water creature. Attack 0; Health 30/30. Cost 50 C; Tithe 100 C.

Requirements: own 2 Water territories. Forbidden terrain: Fire. Forbidden equipment: Weapons Armor.

**Abilities:** During combat: Attack & Health= (number of Water elemental shares owned by user).

#### 132 Gorgon (card_132)

Uncommon; Water creature. Attack 30; Health 30/30. Cost 50 C; Tithe 75 C.

Requirements: discard 1 card. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Hit effect: Transforms opponent into Stone Figure.

#### 133 Mist Drake (card_133)

Common; Water creature. Attack 30; Health 40/40. Cost 70 C; Tithe 70 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Damage immunity: Fire+Water / Activated ability (30 C): Evolves into Sea Horn.

#### 134 Shaman (card_134)

Uncommon; Water creature. Attack 20; Health 30/30. Cost 40 C; Tithe 60 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Scroll Critical Hit / Activated ability (50 C): Removes status effects from all creatures (territories).

#### 135 Tide King (card_135)

Rare; Water creature. Attack 50; Health 60/60. Cost 90 C; Tithe 180 C.

Requirements: own 2 Water territories. Forbidden terrain: Fire. Forbidden equipment: none.

**Abilities:** Combat modifier: Health+20 to defending creatures.

#### 136 Elder Mimic (card_136)

Rare; Water creature. Attack 20; Health 30/30. Cost 50 C; Tithe 100 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Activated ability (60 C): Evolves into creature with highest Max Health currently in play.

#### 137 Leviathan (card_137)

Rare; Water creature. Attack 60; Health 70/70. Cost 160 C; Tithe 320 C.

Requirements: own 2 Water territories, discard 1 card. Forbidden terrain: Earth. Forbidden equipment: none.

**Abilities:** Damage immunity: Creatures with Max Health of 50 and up. / Combat modifier: Health+10 to Water+Air creatures.

#### 138 Exorcist (card_138)

Rare; Water creature. Attack 30; Health 30/30. Cost 60 C; Tithe 120 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Damage immunity: Neutral / Instant Death: 80% against Neutral creatures.

#### 139 Sea Monk (card_139)

Rare; Water creature. Attack 20; Health 40/40. Cost 70 C; Tithe 140 C.

Requirements: none. Forbidden terrain: Fire Earth. Forbidden equipment: none.

**Abilities:** Defensive / During combat: No effects or abilities can be used during combat.

#### 140 Salt Witch (card_140)

Uncommon; Water creature. Attack 40; Health 40/40. Cost 80 C; Tithe 120 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Status: Heavy Toll

#### 141 Veteran Knight (card_141)

Uncommon; Water creature. Attack 40; Health 30/30. Cost 100 C; Tithe 150 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** During combat: Attack & Health+30 after round 20.

#### 142 Tide Giant (card_142)

Common; Water creature. Attack 40; Health 60/60. Cost 110 C; Tithe 110 C.

Requirements: own 1 Water territory. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Critical Hit: Fire

#### 143 Swamp Hexer (card_143)

Rare; Water creature. Attack 10; Health 40/40. Cost 20 C; Tithe 40 C.

Requirements: none. Forbidden terrain: Fire. Forbidden equipment: Weapons Scrolls.

**Abilities:** Defensive / Activated ability (50 C): Adds Roll 0 to target player.

#### 144 Shell Drake (card_144)

Common; Water creature. Attack 50; Health 60/60. Cost 100 C; Tithe 100 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Last strike

#### 145 Merman (card_145)

Common; Water creature. Attack 30; Health 40/40. Cost 60 C; Tithe 60 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** After combat: User draws a card if an item was equipped on Merman during combat.

#### 146 Naiad (card_146)

Common; Water creature. Attack 30; Health 30/30. Cost 60 C; Tithe 60 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Armor.

**Abilities:** During combat: Health= (number of user's Water territories x20). / Damage immunity: Water

#### 147 Ice Wall (card_147)

Common; Water creature. Attack 0; Health 40/40. Cost 60 C; Tithe 60 C.

Requirements: none. Forbidden terrain: Fire. Forbidden equipment: Armor Scrolls.

**Abilities:** Defensive / During combat: Health+30

#### 148 Snow Beast (card_148)

Rare; Water creature. Attack 40; Health 40/40. Cost 80 C; Tithe 160 C.

Requirements: own 1 Water territory. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Damage immunity: Fire / Instant Death: 60% against Fire creatures.

### Earth cards — 45 entries

#### 149 Mantrap (card_149)

Common; Earth creature. Attack 20; Health 60/60. Cost 80 C; Tithe 80 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Scrolls.

**Abilities:** Defensive / Instant Death: 80% against creatures with Max Health of 30 and under.

#### 150 Lynx (card_150)

Common; Earth creature. Attack 20; Health 20/20. Cost 40 C; Tithe 40 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Can move to any vacant land within the area. / Cannot be targeted by spells or activated abilities.

#### 151 Bone Guardian (card_151)

Rare; Earth creature. Attack 40; Health 50/50. Cost 100 C; Tithe 200 C.

Requirements: own 1 Earth territory. Forbidden terrain: Water. Forbidden equipment: none.

**Abilities:** Regenerates / Activated ability (60 C): Transforms target Skeleton Guard into Bone Guardian.

#### 152 Root Soldiers (card_152)

Rare; Earth creature. Attack 30; Health 30/30. Cost 60 C; Tithe 120 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** During combat: Attack+ (number of Earth creatures in play x5). / Activated ability (50 C): Evolves into Mud Golem.

#### 153 Moss Giant (card_153)

Rare; Earth creature. Attack 60; Health 70/70. Cost 160 C; Tithe 320 C.

Requirements: own 2 Earth territories, discard 1 card. Forbidden terrain: Water. Forbidden equipment: none.

**Abilities:** Creature assist / Combat modifier: Health+10 to Fire+Earth creatures.

#### 154 Gate Hound (card_154)

Uncommon; Earth creature. Attack 20; Health 40/40. Cost 50 C; Tithe 75 C.

Requirements: own 1 Earth territory. Forbidden terrain: Air. Forbidden equipment: Scrolls.

**Abilities:** Attacks twice.

#### 155 Basilisk (card_155)

Uncommon; Earth creature. Attack 30; Health 40/40. Cost 60 C; Tithe 90 C.

Requirements: own 1 Earth territory. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Hit effect: Transforms opponent into Stone Wall.

#### 156 Bone Dragon (card_156)

Common; Earth creature. Attack 40; Health 60/60. Cost 100 C; Tithe 100 C.

Requirements: none. Forbidden terrain: Air. Forbidden equipment: Armor.

**Abilities:** None.

#### 157 Grove Nymph (card_157)

Common; Earth creature. Attack 20; Health 30/30. Cost 60 C; Tithe 60 C.

Requirements: none. Forbidden terrain: Air. Forbidden equipment: Weapons.

**Abilities:** Creature assist / Can move to any vacant Earth land within the area.

#### 158 Dwarf Guard (card_158)

Common; Earth creature. Attack 30; Health 50/50. Cost 70 C; Tithe 70 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** None.

#### 159 Stone Sentinel (card_159)

Uncommon; Earth creature. Attack 30; Health 50/50. Cost 90 C; Tithe 135 C.

Requirements: own 1 Earth territory. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** First strike / During combat: Attack=50 when defending.

#### 160 Rune Beast (card_160)

Rare; Earth creature. Attack 50; Health 60/60. Cost 90 C; Tithe 180 C.

Requirements: own 1 Earth territory. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** During combat: Health-20 if combat territory has an status effect upon it.

#### 161 Earth Ogre (card_161)

Common; Earth creature. Attack 30; Health 40/40. Cost 50 C; Tithe 50 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** None.

#### 162 Familiar (card_162)

Uncommon; Earth creature. Attack 20; Health 30/30. Cost 60 C; Tithe 90 C.

Requirements: own 1 Earth territory. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Creature assist / Cannot be targeted by spells or activated abilities.

#### 163 Stone Dragon (card_163)

Rare; Earth creature. Attack 50; Health 60/60. Cost 140 C; Tithe 280 C.

Requirements: own 2 Earth territories. Forbidden terrain: Air. Forbidden equipment: Weapons Armor.

**Abilities:** First strike / Damage immunity: Earth / Activated ability (80 C): Deals 30 damage to target Fire or Air creature.

#### 164 Herbalist (card_164)

Uncommon; Earth creature. Attack 10; Health 40/40. Cost 50 C; Tithe 75 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Regenerates / Activated ability (20 C): Recovers target creature's Health by 30.

#### 165 Wayfarer (card_165)

Common; Earth creature. Attack 30; Health 30/30. Cost 60 C; Tithe 60 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Quick action / Activated ability (50 C): Adds Remote command to user until next round.

#### 166 Venom Troll (card_166)

Rare; Earth creature. Attack 50; Health 40/40. Cost 80 C; Tithe 160 C.

Requirements: own 1 Earth territory, discard 1 card. Forbidden terrain: Air. Forbidden equipment: none.

**Abilities:** Hit effect: Poison / Combat modifier: Attack-10 to Air creatures.

#### 167 Sleepy Sloth (card_167)

Uncommon; Earth creature. Attack 20; Health 40/40. Cost 60 C; Tithe 90 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Quick action / Activated ability (40 C): Adds Roll 1 to target player.

#### 168 Grove Warden (card_168)

Uncommon; Earth creature. Attack 30; Health 40/40. Cost 50 C; Tithe 75 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Defensive / After combat: Raises level of combat territory by 1.

#### 169 Healer Fungus (card_169)

Uncommon; Earth creature. Attack 30; Health 30/30. Cost 60 C; Tithe 90 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Quick action / Activated ability (40 C): Max Health+10 to target creature (up to a maximum of 100).

#### 170 Mud Golem (card_170)

Uncommon; Earth creature. Attack 20; Health 40/40. Cost 65 C; Tithe 97 C.

Requirements: none. Forbidden terrain: Air. Forbidden equipment: Armor.

**Abilities:** During combat: Health+ (number of Earth creatures in play x5).

#### 171 Tomb Guard (card_171)

Common; Earth creature. Attack 20; Health 50/50. Cost 40 C; Tithe 40 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons.

**Abilities:** Defensive / On defeat: User gains (lap number x50) crystals.

#### 172 Bone Mage (card_172)

Uncommon; Earth creature. Attack 30; Health 30/30. Cost 50 C; Tithe 75 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Scroll Critical Hit / Activated ability (30 C): Returns last destroyed creature to hand.

#### 173 Wicker Doll (card_173)

Rare; Earth creature. Attack 20; Health 20/20. Cost 40 C; Tithe 80 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Creature assist / Health & Max Health cannot be altered by spells or activated abilities.

#### 174 Scaleback (card_174)

Common; Earth creature. Attack 30; Health 60/60. Cost 60 C; Tithe 60 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** During combat: 50% chance of Health=30.

#### 175 Rakshasa (card_175)

Rare; Earth creature. Attack 50; Health 30/30. Cost 70 C; Tithe 140 C.

Requirements: own 1 Earth territory. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** On victory: Opponent player loses 30% of their most numerous elemental share.

#### 176 Ghoul (card_176)

Common; Earth creature. Attack 20; Health 50/50. Cost 70 C; Tithe 70 C.

Requirements: none. Forbidden terrain: Air. Forbidden equipment: none.

**Abilities:** Hit effect: Paralysis / During combat: Transforms into Blood Noble if combat territory has an status effect upon it.

#### 177 Shellback (card_177)

Common; Earth creature. Attack 40; Health 30/30. Cost 70 C; Tithe 70 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Quick action / Activated ability (40 C): Adds Safe Haven to itself.

#### 178 Scholar (card_178)

Rare; Earth creature. Attack 20; Health 30/30. Cost 70 C; Tithe 140 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Creature assist / Immune to Destroy Item and Steal Item effects.

#### 179 Earth Shaper (card_179)

Rare; Earth creature. Attack 20; Health 30/30. Cost 40 C; Tithe 80 C.

Requirements: own 1 Earth territory. Forbidden terrain: Air. Forbidden equipment: none.

**Abilities:** Quick action / Activated ability (80 C): Transforms target territory in user's possession to an Earth land.

#### 180 Quake Beast (card_180)

Uncommon; Earth creature. Attack 40; Health 50/50. Cost 90 C; Tithe 135 C.

Requirements: own 1 Earth territory. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Activated ability (120 C): Evolves into Moss Giant. / On defeat: Lowers levelof combat territory by 1.

#### 181 Thorn Lizard (card_181)

Common; Earth creature. Attack 20; Health 30/30. Cost 50 C; Tithe 50 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Armor Scrolls.

**Abilities:** Reflects: 1/2 of damage received (excludes scroll attacks). / Activated ability (80 C): Evolves into Quake Beast.

#### 182 Rootfolk (card_182)

Common; Earth creature. Attack 0; Health 40/40. Cost 40 C; Tithe 40 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Activated ability (0 C): User gains (number of Earth creatures in play x20) crystals. / On defeat: User gains (number of Fire creatures in play x10) crystals.

#### 183 Squirrel (card_183)

Common; Earth creature. Attack 20; Health 30/30. Cost 30 C; Tithe 30 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Creature assist

#### 184 Devourer (card_184)

Rare; Earth creature. Attack 40; Health 40/40. Cost 70 C; Tithe 140 C.

Requirements: own 1 Earth territory. Forbidden terrain: Air. Forbidden equipment: none.

**Abilities:** On victory: Attack & Max Health+10 (up to a maximum of 100).

#### 185 Burrow Worm (card_185)

Uncommon; Earth creature. Attack 40; Health 50/50. Cost 70 C; Tithe 105 C.

Requirements: own 1 Earth territory. Forbidden terrain: none. Forbidden equipment: Armor.

**Abilities:** Terrain bypass: Air

#### 186 Void Horror (card_186)

Rare; Earth creature. Attack 40; Health 10/10. Cost 20 C; Tithe 40 C.

Requirements: own 1 Earth territory, discard 1 card. Forbidden terrain: none. Forbidden equipment: Weapons.

**Abilities:** Last strike / Instant Death: 70% / On victory: Destroys any cards identical to defeated creature in opponent player's deck and hand.

#### 187 Blood Noble (card_187)

Rare; Earth creature. Attack 40; Health 40/40. Cost 80 C; Tithe 160 C.

Requirements: own 1 Earth territory. Forbidden terrain: Water Air. Forbidden equipment: Armor.

**Abilities:** First strike / Hit effect: Health+ (damage dealt to opponent).

#### 188 Poison Cap (card_188)

Uncommon; Earth creature. Attack 10; Health 50/50. Cost 10 C; Tithe 15 C.

Requirements: own 1 Earth territory. Forbidden terrain: none. Forbidden equipment: Weapons Scrolls.

**Abilities:** Defensive / Regenerates / Activated ability (100 C): Mass Poison

#### 189 Stone Wall (card_189)

Common; Earth creature. Attack 0; Health 60/60. Cost 30 C; Tithe 30 C.

Requirements: none. Forbidden terrain: Air. Forbidden equipment: Armor Scrolls.

**Abilities:** Defensive

#### 190 Boarfolk (card_190)

Common; Earth creature. Attack 20; Health 40/40. Cost 80 C; Tithe 80 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** During combat: Attack+30 when invading.

#### 191 Tiger Shifter (card_191)

Uncommon; Earth creature. Attack 60; Health 50/50. Cost 90 C; Tithe 135 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** During combat: Attack & Health-20 in round 25 and later.

#### 192 Toll Badger (card_192)

Common; Earth creature. Attack 30; Health 40/40. Cost 80 C; Tithe 80 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Quick action / Toll value for occupied territory becomes 1.5x.

#### 193 Treefolk (card_193)

Common; Earth creature. Attack 30; Health 30/30. Cost 60 C; Tithe 60 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons.

**Abilities:** Creature assist

### Air cards — 46 entries

#### 194 Cutthroat (card_194)

Uncommon; Air creature. Attack 40; Health 10/10. Cost 20 C; Tithe 30 C.

Requirements: own 1 Air territory, discard 1 card. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Activated ability (80 C): Destroys target creature if it has taken damage of 20 or more, then returns to user's hand.

#### 195 Raven (card_195)

Common; Air creature. Attack 20; Health 30/30. Cost 30 C; Tithe 30 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Critical Hit: Creatures with Max Health of 30 and under.

#### 196 Centaur Archer (card_196)

Common; Air creature. Attack 30; Health 40/40. Cost 80 C; Tithe 80 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** First strike / After combat: Items equipped return to user's deck.

#### 197 Seraph (card_197)

Rare; Air creature. Attack 10; Health 30/30. Cost 30 C; Tithe 60 C.

Requirements: own 1 Air territory. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Hit effect: 60% chance of causing creatures with Max Health of 50 and up to return to their hand.

#### 198 Cloud Tinker (card_198)

Common; Air creature. Attack 10; Health 30/30. Cost 30 C; Tithe 30 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Activated ability (20 C): User chooses a card from target player's hand and destroys it. Target player draws a new card.

#### 199 Dusk Hunter (card_199)

Rare; Air creature. Attack 40; Health 40/40. Cost 80 C; Tithe 160 C.

Requirements: own 1 Air territory. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Damage immunity: Earth / Instant Death: 60% to Earth creatures.

#### 200 Snare Beetle (card_200)

Rare; Air creature. Attack 10; Health 50/50. Cost 40 C; Tithe 80 C.

Requirements: discard 1 card. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Defensive / Status: Snare

#### 201 Burst Balloon (card_201)

Rare; Air creature. Attack 20; Health 40/40. Cost 40 C; Tithe 80 C.

Requirements: own 1 Air territory, discard 1 card. Forbidden terrain: none. Forbidden equipment: Tools Scrolls.

**Abilities:** On victory: Is destroyed. / On defeat: Destroys opponent.

#### 202 Bolt Tower (card_202)

Uncommon; Air creature. Attack 10; Health 50/50. Cost 30 C; Tithe 45 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons Scrolls.

**Abilities:** Defensive / Activated ability (30 C): Deals 10 damage to target creature.

#### 203 Thunderbird (card_203)

Rare; Air creature. Attack 0; Health 40/40. Cost 60 C; Tithe 120 C.

Requirements: own 2 Air territories. Forbidden terrain: Earth. Forbidden equipment: none.

**Abilities:** During combat: Attack & Health= (number of Air creatures in play x10).

#### 204 Scrap Imp (card_204)

Uncommon; Air creature. Attack 20; Health 30/30. Cost 70 C; Tithe 105 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Before combat: Destroys opponent's item.

#### 205 Griffin (card_205)

Common; Air creature. Attack 50; Health 50/50. Cost 90 C; Tithe 90 C.

Requirements: none. Forbidden terrain: Earth. Forbidden equipment: Scrolls.

**Abilities:** None.

#### 206 Cliff Harpy (card_206)

Common; Air creature. Attack 30; Health 30/30. Cost 60 C; Tithe 60 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** First strike

#### 207 Sky Llama (card_207)

Common; Air creature. Attack 20; Health 40/40. Cost 60 C; Tithe 60 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Activated ability (30 C): Adds Roll 6 to target player. / Able to move to any vacant Air land in the area.

#### 208 Giant Hunter (card_208)

Common; Air creature. Attack 50; Health 40/40. Cost 90 C; Tithe 90 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Critical Hit: Creatures with Max Health of 50 and up.

#### 209 Gift Imp (card_209)

Rare; Air creature. Attack 20; Health 20/20. Cost 40 C; Tithe 80 C.

Requirements: own 1 Air territory. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Before combat: Gives opponent its own item and forces them to use it.

#### 210 Sapper (card_210)

Common; Air creature. Attack 40; Health 60/60. Cost 100 C; Tithe 100 C.

Requirements: own 1 Air territory, discard 1 card. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** After combat: Lowers level of combat territory by 1 unless it's an Air land.

#### 211 Storm Dragon (card_211)

Rare; Air creature. Attack 60; Health 50/50. Cost 140 C; Tithe 280 C.

Requirements: own 2 Air territories. Forbidden terrain: Earth. Forbidden equipment: Weapons Armor.

**Abilities:** First strike / Damage immunity: Air / Activated ability (80 C): Deals 30 damage to target Water or Earth creature.

#### 212 Storm Lord (card_212)

Rare; Air creature. Attack 70; Health 60/60. Cost 160 C; Tithe 320 C.

Requirements: own 2 Air territories, discard 1 card. Forbidden terrain: Fire. Forbidden equipment: none.

**Abilities:** Activated ability (60 C): Target enemy player loses (number of elemental shares owned x5) crystals. / Combat modifier: Attack+10 to Water+Air creatures.

#### 213 Phantom (card_213)

Uncommon; Air creature. Attack 30; Health 30/30. Cost 50 C; Tithe 75 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Status: Paid Shield

#### 214 Moth Fiend (card_214)

Common; Air creature. Attack 30; Health 50/50. Cost 90 C; Tithe 90 C.

Requirements: discard 1 card. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** First strike / During combat: Attack & Health= (number of Neutral creatures in play x10).

#### 215 Doom Giant (card_215)

Uncommon; Air creature. Attack 50; Health 60/60. Cost 70 C; Tithe 105 C.

Requirements: own 1 Air territory. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Status: Death Sentence

#### 216 Night Reaver (card_216)

Rare; Air creature. Attack 20; Health 40/40. Cost 70 C; Tithe 140 C.

Requirements: own 2 Air territories. Forbidden terrain: Water. Forbidden equipment: Weapons Armor.

**Abilities:** First strike / During combat: Attack+ (level of combat territory x20).

#### 217 Hellsteed (card_217)

Uncommon; Air creature. Attack 30; Health 30/30. Cost 50 C; Tithe 75 C.

Requirements: own 1 Air territory. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Terrain bypass

#### 218 Winged Duelist (card_218)

Uncommon; Air creature. Attack 30; Health 30/30. Cost 60 C; Tithe 90 C.

Requirements: own 1 Air territory. Forbidden terrain: none. Forbidden equipment: Armor.

**Abilities:** First strike / Hit effect: Paralysis

#### 219 Holy Knight (card_219)

Rare; Air creature. Attack 50; Health 50/50. Cost 90 C; Tithe 180 C.

Requirements: own 1 Air territory. Forbidden terrain: Earth. Forbidden equipment: none.

**Abilities:** Critical Hit: Neutral / Regenerates

#### 220 Winged Horse (card_220)

Common; Air creature. Attack 30; Health 20/20. Cost 60 C; Tithe 60 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** First strike / Cannot be targeted by spells or activated abilities / Damage immunity: Scroll attacks.

#### 221 Pollen Swarm (card_221)

Uncommon; Air creature. Attack 1; Health 1/1. Cost 0 C; Tithe 0 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Multiplies when moving, leaving copies in both former and new locations.

#### 222 Iron Eater (card_222)

Common; Air creature. Attack 40; Health 40/40. Cost 90 C; Tithe 90 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** After combat: Attack & Max Health+10 if opponent equipped an item (up to a maximum of 100).

#### 223 Wind Steed (card_223)

Uncommon; Air creature. Attack 40; Health 40/40. Cost 60 C; Tithe 90 C.

Requirements: own 1 Air territory. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Activated ability (60 C): Moves target creature belonging to user 2 spaces.

#### 224 Soul Eater (card_224)

Rare; Air creature. Attack 20; Health 30/30. Cost 60 C; Tithe 120 C.

Requirements: discard 1 card. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** During combat: Attack+ (number of creatures destroyed thus far x5).

#### 225 Shade (card_225)

Common; Air creature. Attack 0; Health 30/30. Cost 30 C; Tithe 30 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** During combat: Attack & Health=(random value between 10 and 70).

#### 226 Riddle Sphinx (card_226)

Rare; Air creature. Attack 40; Health 50/50. Cost 80 C; Tithe 160 C.

Requirements: own 1 Air territory, discard 1 card. Forbidden terrain: Earth. Forbidden equipment: none.

**Abilities:** Hit effect: Confusion / Combat modifier: Health-10 to Earth creatures.

#### 227 Bog Sprite (card_227)

Common; Air creature. Attack 30; Health 30/30. Cost 40 C; Tithe 40 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Activated ability (80 C): Evolves into Marsh Troll.

#### 228 Temptress (card_228)

Common; Air creature. Attack 40; Health 40/40. Cost 50 C; Tithe 50 C.

Requirements: discard 1 card. Forbidden terrain: Earth. Forbidden equipment: none.

**Abilities:** Hit effect: Opponent's Attack=0.

#### 229 Sword Maiden (card_229)

Rare; Air creature. Attack 40; Health 30/30. Cost 90 C; Tithe 180 C.

Requirements: own 1 Air territory. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** First strike / Status: Life Ward / Activated ability (100 C): Evolves into Sword Queen.

#### 230 Wind Sprite (card_230)

Common; Air creature. Attack 20; Health 20/20. Cost 20 C; Tithe 20 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Damage immunity: Attacks from creatures with Max Health of 40 and up. / Activated ability (100 C): Evolves into Thunderbird.

#### 231 Raven Monk (card_231)

Uncommon; Air creature. Attack 40; Health 40/40. Cost 110 C; Tithe 165 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** First strike / Scroll Critical Hit / Can move to any opponent-owned Air land in the area.

#### 232 Twinblade Guard (card_232)

Rare; Air creature. Attack 10; Health 40/40. Cost 60 C; Tithe 120 C.

Requirements: discard 1 card. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Attacks twice.

#### 233 Whirlwind (card_233)

Common; Air creature. Attack 20; Health 50/50. Cost 50 C; Tithe 50 C.

Requirements: none. Forbidden terrain: Earth. Forbidden equipment: Armor Scrolls.

**Abilities:** First strike / Defensive / During combat: Attack+30, Health-10

#### 234 Tangleweed (card_234)

Uncommon; Air creature. Attack 20; Health 60/60. Cost 30 C; Tithe 45 C.

Requirements: own 1 Air territory. Forbidden terrain: none. Forbidden equipment: Weapons Scrolls.

**Abilities:** Defensive / Level of occupied land cannot be changed.

#### 235 Mist Stalker (card_235)

Common; Air creature. Attack 30; Health 50/50. Cost 70 C; Tithe 70 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** After combat: Adds Half Toll to defending creature if Mist Stalker is not equipped with an item.

#### 236 Hexer (card_236)

Uncommon; Air creature. Attack 20; Health 30/30. Cost 50 C; Tithe 75 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Weapons.

**Abilities:** Activated ability (30 C): Steals (number of spell and item cards in target enemy player's hand x20) crystals. / Scroll Critical Hit

#### 237 Sky Wyvern (card_237)

Uncommon; Air creature. Attack 40; Health 40/40. Cost 90 C; Tithe 135 C.

Requirements: none. Forbidden terrain: Earth. Forbidden equipment: Armor.

**Abilities:** First strike / Can move to any vacant Air land in the area.

#### 238 Air Ogre (card_238)

Common; Air creature. Attack 30; Health 40/40. Cost 50 C; Tithe 50 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** None.

#### 229.1 Sword Queen (card_229_1)

Special; Air creature. Attack 40; Health 40/40. Cost 250 C; Tithe 500 C.

Requirements: own 2 Air territories. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** First strike / Creature assist / Cannot be damaged by spells or activated abilities.

### Multi cards — 10 entries

#### 239 Blood Vine (card_239)

Uncommon; Fire + Earth creature. Attack 30; Health 50/50. Cost 90 C; Tithe 135 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Hit effect: Health+(damage dealt to opponent).

#### 240 Fire Lily (card_240)

Special; Fire + Earth creature. Attack 50; Health 40/40. Cost 90 C; Tithe 180 C.

Requirements: own 1 Fire territory, own 1 Earth territory. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** During combat: Attack=(number of Fire+Earth territories user owns x10). / After combat: Destroys opponent if no damage was dealt to opponent during combat.

#### 241 Rain Nymph (card_241)

Special; Water + Air creature. Attack 40; Health 30/30. Cost 90 C; Tithe 180 C.

Requirements: own 1 Water territory, own 1 Air territory. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** During combat: Health=(number of Water+Air territories user owns x10). / Activated ability (50 C): Max Health+5 to all user's creatures (up to a maximum of 100).

#### 242 Ice Beast (card_242)

Rare; Water + Air creature. Attack 0; Health 30/30. Cost 40 C; Tithe 80 C.

Requirements: own 1 Water territory, own 1 Air territory. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Reflects: Fire+Water+Earth+Air

#### 243 Forge Giant (card_243)

Rare; Earth + Air creature. Attack 40; Health 50/50. Cost 100 C; Tithe 200 C.

Requirements: own 1 Earth territory, own 1 Air territory. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** First strike / Activated ability (200 C): Raises target level 1 territory to level 3.

#### 244 Pumpkin Head (card_244)

Rare; Fire + Earth creature. Attack 10; Health 60/60. Cost 40 C; Tithe 80 C.

Requirements: own 1 Fire territory, own 1 Earth territory. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Last strike / Hit effect: Steals (own remaining base Health x2) crystals from opponent player.

#### 245 Lava Spirit (card_245)

Rare; Fire + Earth creature. Attack 30; Health 30/30. Cost 100 C; Tithe 200 C.

Requirements: own 1 Fire territory, own 1 Earth territory. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** During combat: Attack & Health=(number of Fire+Earth lands owned by user x15).

#### 246 Storm Spirit (card_246)

Rare; Water + Air creature. Attack 30; Health 30/30. Cost 100 C; Tithe 200 C.

Requirements: own 1 Water territory, own 1 Air territory. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** During combat: Attack & Health=(number of Water+Air lands owned by user x15).

#### 247 Bronze Flock (card_247)

Uncommon; Water + Air creature. Attack 50; Health 40/40. Cost 90 C; Tithe 135 C.

Requirements: none. Forbidden terrain: none. Forbidden equipment: Scrolls.

**Abilities:** Terrain bypass: Water+Air

#### 248 Rune Mage (card_248)

Rare; Fire + Water creature. Attack 20; Health 30/30. Cost 60 C; Tithe 120 C.

Requirements: own 1 Fire territory, own 1 Water territory. Forbidden terrain: none. Forbidden equipment: none.

**Abilities:** Cannot be targeted by spells or activated abilities. / Activated ability (60 C): Adds Spell Guard to target player. / Scroll Critical Hit

### Items cards — 78 entries

#### 249 Statue Tome (card_249)

Uncommon; Tool item. Cost 10 C; Tithe 15 C.

**Abilities:** Hit effect: Transforms opponent into Stone Figure. / After combat: Equipped creature is transformed into Stone Figure.

#### 250 Steam Ring (card_250)

Uncommon; Tool item. Cost 50 C; Tithe 75 C.

**Abilities:** Attack+20 / Terrain bypass: Fire Water

#### 251 Spite Mask (card_251)

Uncommon; Tool item. Cost 10 C; Tithe 15 C.

**Abilities:** After combat: Deals amount of damage received during combat to opponent's base Health.

#### 252 Vital Blade (card_252)

Uncommon; Weapon item. Cost 40 C; Tithe 60 C.

**Abilities:** Attack+ (Max Health value).

#### 253 Siege Horn (card_253)

Uncommon; Weapon item. Cost 30 C; Tithe 45 C.

**Abilities:** Attack+20 / Hit effect: 100% Instant Death against Defensive creatures.

#### 254 War Axe (card_254)

Common; Weapon item. Cost 30 C; Tithe 30 C.

**Abilities:** Attack+40

#### 255 Dust Ring (card_255)

Uncommon; Tool item. Cost 50 C; Tithe 75 C.

**Abilities:** Attack+20 / Terrain bypass: Air Earth

#### 256 Chaos Blade (card_256)

Special; Weapon item. Cost 80 C; Tithe 160 C.

**Abilities:** Attack+40 / Health+40 / Hit effect: Opponent player discards entire hand and draws 6 new cards.

#### 257 Scatter Scroll (card_257)

Rare; Scroll item. Cost 70 C; Tithe 140 C.

**Abilities:** Scroll Attack: 50% chance of moving opponent to a random vacant land.

#### 258 Returning Disc (card_258)

Uncommon; Weapon item. Cost 40 C; Tithe 60 C.

**Abilities:** Attack+20 / Health+10 / After combat: Returns to hand

#### 259 Dueling Shield (card_259)

Common; Armor item. Cost 30 C; Tithe 30 C.

**Abilities:** Damage immunity: Attacks from creatures with Attack of 30 and under.

#### 260 Trebuchet (card_260)

Uncommon; Weapon item. Cost 90 C; Tithe 135 C.

**Abilities:** Attack+30 / Health+30

#### 261 Chainmail (card_261)

Common; Armor item. Cost 10 C; Tithe 10 C.

**Abilities:** Health+30

#### 262 Greatsword (card_262)

Rare; Weapon item. Cost 60 C; Tithe 120 C.

**Abilities:** Attack+50

#### 263 Victory Coin (card_263)

Uncommon; Tool item. Cost 0 C; Tithe 0 C.

**Abilities:** On victory: User gains 10 elemental shares of same element as combat territory.

#### 264 Blight Knife (card_264)

Rare; Tool item. Cost 20 C; Tithe 40 C.

**Abilities:** After combat: Destroys opponent if they regenerated.

#### 265 Mirror Pendant (card_265)

Rare; Tool item. Cost 100 C; Tithe 200 C.

**Abilities:** Attack=0 / Reflects: All non-scroll attacks.

#### 266 Arbalest (card_266)

Uncommon; Weapon item. Cost 70 C; Tithe 105 C.

**Abilities:** Attack+30 / Health+20

#### 267 Spite Rune (card_267)

Uncommon; Tool item. Cost 10 C; Tithe 15 C.

**Abilities:** On defeat: Deals damage equal to 50% of opponent's base Health.

#### 268 Doom Necklace (card_268)

Rare; Tool item. Cost 60 C; Tithe 120 C.

**Abilities:** Attack+30 / Terrain bypass / After combat: Equipped creature is destroyed.

#### 269 Heavy Plate (card_269)

Rare; Armor item. Cost 60 C; Tithe 120 C.

**Abilities:** Last strike / Attack-30 / Health+60

#### 270 Wither Needle (card_270)

Rare; Weapon item. Cost 30 C; Tithe 60 C.

**Abilities:** Attack+20 / After combat: Adds Death Sentence to opponent.

#### 271 Swift Rapier (card_271)

Common; Weapon item. Cost 50 C; Tithe 50 C.

**Abilities:** First strike / Attack+30

#### 272 Stone Shield (card_272)

Uncommon; Armor item. Cost 25 C; Tithe 37 C.

**Abilities:** Damage immunity: Earth / Negates all non-scroll attack damage when equipped by an Earth creature.

#### 273 Flame Shield (card_273)

Uncommon; Armor item. Cost 25 C; Tithe 37 C.

**Abilities:** Damage immunity: Fire / Negates all non-scroll attack damage when equipped by a Fire creature.

#### 274 Fire Scroll (card_274)

Common; Scroll item. Cost 60 C; Tithe 60 C.

**Abilities:** Scroll Attack: Attack=30 / Scroll Critical Hit: Water Air

#### 275 Guard Anklet (card_275)

Uncommon; Tool item. Cost 80 C; Tithe 120 C.

**Abilities:** Health+ (number of cards in user's hand x10).

#### 276 Might Bracer (card_276)

Rare; Tool item. Cost 80 C; Tithe 160 C.

**Abilities:** Attack+ (number of cards in user's hand x10).

#### 277 Frost Scroll (card_277)

Common; Scroll item. Cost 60 C; Tithe 60 C.

**Abilities:** Scroll Attack: Attack=30 / Scroll Critical Hit: Fire Earth

#### 278 Mist Potion (card_278)

Common; Tool item. Cost 70 C; Tithe 70 C.

**Abilities:** Attack=0 / Damage immunity: All non-scroll attacks.

#### 279 Doom Gem (card_279)

Uncommon; Tool item. Cost 20 C; Tithe 30 C.

**Abilities:** After combat: If user's creature's Health is 20 or under, both it and opponent's creature are destroyed.

#### 280 Spear (card_280)

Common; Weapon item. Cost 40 C; Tithe 40 C.

**Abilities:** Attack+20 / Health+20

#### 281 Tithe Pike (card_281)

Uncommon; Weapon item. Cost 40 C; Tithe 60 C.

**Abilities:** Attack+20 / On victory: Lowers value of elemental shares of the same element as opponent by 50%.

#### 282 Imp Claw (card_282)

Common; Tool item. Cost 50 C; Tithe 50 C.

**Abilities:** Before combat: Destroys opponent's weapon, scroll, or tool.

#### 283 Imp Fang (card_283)

Common; Tool item. Cost 50 C; Tithe 50 C.

**Abilities:** Before combat: Destroys opponent's armor, tool, or supporting creature.

#### 284 Giant Shield (card_284)

Common; Armor item. Cost 40 C; Tithe 40 C.

**Abilities:** Damage immunity: Attacks from creatures with Attack of 40 and up.

#### 285 Iron Dagger (card_285)

Uncommon; Weapon item. Cost 50 C; Tithe 75 C.

**Abilities:** Attack+30 / Immune to Destroy Item and Steal Item effects.

#### 286 Leather Vest (card_286)

Common; Armor item. Cost 0 C; Tithe 0 C.

**Abilities:** Health+20

#### 287 War Bow (card_287)

Common; Weapon item. Cost 60 C; Tithe 60 C.

**Abilities:** Attack+20 / Health+30

#### 288 Sword (card_288)

Common; Weapon item. Cost 10 C; Tithe 10 C.

**Abilities:** Attack+30

#### 289 Iron Mace (card_289)

Common; Weapon item. Cost 0 C; Tithe 0 C.

**Abilities:** Attack+20

#### 290 Lava Armor (card_290)

Rare; Armor item. Cost 50 C; Tithe 100 C.

**Abilities:** Attack+ (number of Fire creatures in play x10). / Health+ (number of Earth creatures in play x10).

#### 291 Lava Shield (card_291)

Uncommon; Armor item. Cost 40 C; Tithe 60 C.

**Abilities:** Health+20 / Damage immunity: Fire Earth

#### 292 Lava Hammer (card_292)

Common; Weapon item. Cost 20 C; Tithe 20 C.

**Abilities:** Attack+20 / Critical Hit: When equipped creature is Fire or Earth

#### 293 Shape Belt (card_293)

Rare; Tool item. Cost 70 C; Tithe 140 C.

**Abilities:** Transforms equipped creature into Reed Stalker.

#### 294 Flail (card_294)

Common; Weapon item. Cost 40 C; Tithe 40 C.

**Abilities:** Attack+30 / Health+10

#### 295 Bone Brooch (card_295)

Uncommon; Tool item. Cost 60 C; Tithe 90 C.

**Abilities:** On defeat: Transforms equipped creature into Skeleton Guard.

#### 296 Grey Cloak (card_296)

Common; Armor item. Cost 20 C; Tithe 20 C.

**Abilities:** Health+20 / Equipped creature becomes Neutral.

#### 297 Sunfire Scroll (card_297)

Rare; Scroll item. Cost 120 C; Tithe 240 C.

**Abilities:** Scroll Attack: Attack=50

#### 298 Stone Charm (card_298)

Common; Tool item. Cost 50 C; Tithe 50 C.

**Abilities:** Attack=0 / Health=80

#### 299 Plate Armor (card_299)

Rare; Armor item. Cost 60 C; Tithe 120 C.

**Abilities:** Health+50

#### 300 Prism Staff (card_300)

Common; Weapon item. Cost 80 C; Tithe 80 C.

**Abilities:** If the element of user's creature is different from the enemy's, the user's creature gains Attack/Health+40.

#### 301 Shifter Ring (card_301)

Common; Tool item. Cost 0 C; Tithe 0 C.

**Abilities:** Transforms equipped creature into a random different creature.

#### 302 Rat Charm (card_302)

Rare; Tool item. Cost 50 C; Tithe 100 C.

**Abilities:** Hit effect: Transforms opponent into Rat.

#### 303 Drain Ring (card_303)

Common; Tool item. Cost 30 C; Tithe 30 C.

**Abilities:** First strike / Hit effect: Opponent's base Attack=0.

#### 304 Scale Coat (card_304)

Common; Armor item. Cost 30 C; Tithe 30 C.

**Abilities:** Health+40

#### 305 Dark Armor (card_305)

Uncommon; Armor item. Cost 30 C; Tithe 45 C.

**Abilities:** Health+ ((7- combat territory level) x10).

#### 306 Harvest Plow (card_306)

Rare; Tool item. Cost 100 C; Tithe 200 C.

**Abilities:** After combat: Raises level of combat territory by 1.

#### 307 Sleep Scroll (card_307)

Common; Scroll item. Cost 50 C; Tithe 50 C.

**Abilities:** Scroll Attack: Adds Sleep to opponent.

#### 308 Rock (card_308)

Common; Tool item. Cost 40 C; Tithe 40 C.

**Abilities:** First strike / Attack+10 / Health+10

#### 309 Smoke Lantern (card_309)

Common; Tool item. Cost 30 C; Tithe 30 C.

**Abilities:** Damage immunity: Scroll attacks and Terrain bypass ability.

#### 310 Echo Scroll (card_310)

Rare; Scroll item. Cost 70 C; Tithe 140 C.

**Abilities:** Scroll Attack: Attack=30 / After combat: Returns to hand

#### 311 Shade Robe (card_311)

Common; Armor item. Cost 40 C; Tithe 40 C.

**Abilities:** Attack & Health+ (random value between 10 and 70).

#### 312 Thorn Shield (card_312)

Uncommon; Armor item. Cost 60 C; Tithe 90 C.

**Abilities:** Reflects: 1/2 of damage received (excluding scroll attacks).

#### 313 Squall Armor (card_313)

Rare; Armor item. Cost 50 C; Tithe 100 C.

**Abilities:** Attack+ (number of Air creatures in play x10). / Health+ (number of Water creatures in play x10).

#### 314 Rage Sword (card_314)

Rare; Weapon item. Cost 60 C; Tithe 120 C.

**Abilities:** Attack+60, Health-30.

#### 315 Squall Shield (card_315)

Uncommon; Armor item. Cost 40 C; Tithe 60 C.

**Abilities:** Health+20 / Damage immunity: Water Air

#### 316 Squall Spear (card_316)

Common; Weapon item. Cost 20 C; Tithe 20 C.

**Abilities:** Attack+20 / Critical Hit: When equipped creature is Water or Air

#### 317 Halo Scroll (card_317)

Uncommon; Scroll item. Cost 80 C; Tithe 120 C.

**Abilities:** Scroll Attack: Attack=30 / Scroll Critical Hit: Unless equipped creature is Neutral / Immune to Destroy Item and Steal Item effects.

#### 318 Thief's Glove (card_318)

Rare; Tool item. Cost 80 C; Tithe 160 C.

**Abilities:** Before combat: Steals opponent's item and uses it.

#### 319 Gravestone (card_319)

Common; Tool item. Cost 0 C; Tithe 0 C.

**Abilities:** On defeat: User draws cards until their hand contains 6 cards.

#### 320 Twin Batons (card_320)

Rare; Weapon item. Cost 70 C; Tithe 140 C.

**Abilities:** Attacks twice.

#### 321 Heavy Shield (card_321)

Common; Armor item. Cost 40 C; Tithe 40 C.

**Abilities:** Damage reduction: 1/2 of damage received (excludes scroll attacks).

#### 322 Forked Spear (card_322)

Rare; Weapon item. Cost 70 C; Tithe 140 C.

**Abilities:** Attack+40 / Health+10

#### 323 Battle Robe (card_323)

Uncommon; Armor item. Cost 50 C; Tithe 75 C.

**Abilities:** Health+30 / Immune to Destroy Item and Steal Item effects.

#### 324 Giant Slayer (card_324)

Rare; Weapon item. Cost 40 C; Tithe 80 C.

**Abilities:** Attack+30 / Critical Hit: Creatures with Max Health of 40 and up.

#### 325 Tide Shield (card_325)

Uncommon; Armor item. Cost 25 C; Tithe 37 C.

**Abilities:** Damage immunity: Water / Negates all non-scroll attack damage when equipped by a Water creature.

#### 326 Gale Shield (card_326)

Uncommon; Armor item. Cost 25 C; Tithe 37 C.

**Abilities:** Damage immunity: Air / Negates all non-scroll attack damage when equipped by an Air creature.

### Spells cards — 156 entries

#### 327 Acid Storm (card_327)

Common; Multi-target instant spell. Cost 70 C; Tithe 70 C.

**Abilities:** Deals 30 damage to all Defensive creatures.

#### 328 Terrain Break (card_328)

Uncommon; Single-target status spell. Cost 60 C; Tithe 90 C.

**Abilities:** Target creature cannot receive terrain bonus.

#### 329 Spell Guard (card_329)

Uncommon; Single-target status spell. Cost 50 C; Tithe 75 C.

**Abilities:** Negates the next spell or activated ability that targets the chosen player (except those that dispel status effects).

#### 330 Market Boom (card_330)

Uncommon; Multi-target instant spell. Cost 50 C; Tithe 75 C.

**Abilities:** Raises the value of all elemental shares by 20%.

#### 331 Rockslide (card_331)

Rare; Multi-target instant spell. Cost 150 C; Tithe 300 C.

**Abilities:** Deals 30 damage to all creatures in level 5 territories.

#### 332 Reverse Step (card_332)

Common; Single-target status spell. Cost 20 C; Tithe 20 C.

**Abilities:** Target player moves backward instead of forward upon rolling the die.

#### 333 Null Ray (card_333)

Uncommon; Single-target instant spell. Cost 70 C; Tithe 105 C.

**Abilities:** Destroys target Neutral creature.

#### 334 Emberquake (card_334)

Special; Single-target instant spell. Cost 100 C; Tithe 200 C.

**Abilities:** Deals 40 damage to target creature if user owns a combined total of 5 or more Fire and Earth territories.

#### 335 Toll Lock (card_335)

Uncommon; Single-target status spell. Cost 40 C; Tithe 60 C.

**Abilities:** Target enemy player cannot claim tolls for 2 rounds.

#### 336 War Chant (card_336)

Common; Single-target status spell. Cost 30 C; Tithe 30 C.

**Abilities:** Player effect: Attack+20 for 4 rounds.

#### 337 Hunger Curse (card_337)

Rare; Single-target status spell. Cost 50 C; Tithe 100 C.

**Abilities:** Destroys a single card at random from hand of target creature's owner after combat. / Extra cast

#### 338 Steam Storm (card_338)

Rare; Multi-target instant spell. Cost 120 C; Tithe 240 C.

**Abilities:** Deals 20 damage to all Water and Air creatures.

#### 339 Steal Gear (card_339)

Uncommon; Single-target instant spell. Cost 80 C; Tithe 120 C.

**Abilities:** User chooses an item card from target enemy player's hand and steals it.

#### 340 False Summons (card_340)

Rare; Single-target instant spell. Cost 100 C; Tithe 200 C.

**Abilities:** Transforms 2 of the cards remaining in target enemy player's deck into Briar Goblins.

#### 341 Cart Ride (card_341)

Common; Single-target instant spell. Cost 50 C; Tithe 50 C.

**Abilities:** Moves target creature belonging to user 2 spaces. / Returns to deck.

#### 342 Purge Curse (card_342)

Common; Single-target instant spell. Cost 20 C; Tithe 20 C.

**Abilities:** Removes status effect from target creature (territory). / Extra cast

#### 343 Meteor (card_343)

Rare; Single-target instant spell. Cost 120 C; Tithe 240 C.

Requirements: discard 1 card.

**Abilities:** Lowers level of target enemy territory by 2.

#### 344 Free Summons (card_344)

Rare; Single-target status spell. Cost 50 C; Tithe 100 C.

**Abilities:** User can summon creatures for no crystal cost if creatures of higher cost are already in play. Lasts until user reaches the base.

#### 345 Share Tax (card_345)

Rare; Single-target instant spell. Cost 90 C; Tithe 180 C.

**Abilities:** Target enemy player loses (number of elemental shares owned x10) crystals.

#### 346 Weaken (card_346)

Uncommon; Multi-target instant spell. Cost 60 C; Tithe 90 C.

**Abilities:** Attack-20 to all creatures in target area.

#### 347 Shatter (card_347)

Common; Single-target instant spell. Cost 30 C; Tithe 30 C.

**Abilities:** User chooses a non-creature card from target enemy player's hand and destroys it. / Extra cast

#### 348 Smash Gear (card_348)

Uncommon; Multi-target instant spell. Cost 80 C; Tithe 120 C.

**Abilities:** Destroys all item cards from all players' hands.

#### 349 Heal (card_349)

Common; Single-target instant spell. Cost 10 C; Tithe 10 C.

**Abilities:** Fully recovers target creature's Health.

#### 350 Sap Strength (card_350)

Rare; Single-target instant spell. Cost 30 C; Tithe 60 C.

**Abilities:** Attack=0 to target creature. / Extra cast

#### 351 Land Lock (card_351)

Rare; Multi-target status spell. Cost 80 C; Tithe 160 C.

**Abilities:** Prevents changing of levels in any territories in the target area for 2 rounds.

#### 352 Decay (card_352)

Rare; Multi-target instant spell. Cost 100 C; Tithe 200 C.

**Abilities:** Lowers the level of all level 3 territories by 1.

#### 353 Giant Pox (card_353)

Rare; Multi-target instant spell. Cost 100 C; Tithe 200 C.

**Abilities:** Reduces Health to 1/2 of its current value for all creatures with Max Health of 60 and up.

#### 354 Market Tax (card_354)

Rare; Multi-target instant spell. Cost 90 C; Tithe 180 C.

**Abilities:** All players lose (number of elemental shares owned x5) crystals.

#### 355 Lift Curse (card_355)

Common; Single-target instant spell. Cost 10 C; Tithe 10 C.

**Abilities:** Removes status effect from target player. / Returns to deck.

#### 356 Crystal Drain (card_356)

Uncommon; Single-target instant spell. Cost 80 C; Tithe 120 C.

**Abilities:** User steals 30% of target enemy player's crystals.

#### 357 Toll Share (card_357)

Common; Single-target status spell. Cost 40 C; Tithe 40 C.

**Abilities:** User gains 50% of tolls collected by other players until user reaches the base.

#### 358 Land Freeze (card_358)

Uncommon; Single-target status spell. Cost 50 C; Tithe 75 C.

**Abilities:** Level of target player's lands cannot be changed for 3 rounds.

#### 359 Mirror Wealth (card_359)

Uncommon; Single-target instant spell. Cost 80 C; Tithe 120 C.

**Abilities:** Sets user's crystals to 50% of target enemy player's crystals.

#### 360 Terrain Curse (card_360)

Uncommon; Multi-target instant spell. Cost 80 C; Tithe 120 C.

**Abilities:** Lowers Health of all creatures whose elements differ from the territories they inhabit by 1/2.

#### 361 Raise Land (card_361)

Uncommon; Single-target instant spell. Cost 100 C; Tithe 150 C.

**Abilities:** Raises the level of target level 1 territory by 1.

#### 362 Cull Copies (card_362)

Uncommon; Multi-target instant spell. Cost 20 C; Tithe 30 C.

**Abilities:** If any card exists more than once across all players' hands, said copies of that card are destroyed.

#### 363 Vacant Jump (card_363)

Common; Single-target instant spell. Cost 20 C; Tithe 20 C.

**Abilities:** Transports user to nearest vacant land within the area. User cannot roll the die this turn.

#### 364 Dismiss (card_364)

Rare; Single-target instant spell. Cost 100 C; Tithe 200 C.

**Abilities:** Returns 1 creature with status effect and no summoning conditions to owner's hand.

#### 365 Hand Stipend (card_365)

Common; Single-target status spell. Cost 60 C; Tithe 60 C.

**Abilities:** Every round, target player gains (number of cards in hand x10) crystals. Effect ends when target reaches the base.

#### 366 Land Bounty (card_366)

Common; Single-target instant spell. Cost 80 C; Tithe 80 C.

**Abilities:** User gains (own highest-level territory's level x100) crystals.

#### 367 Bulk Up (card_367)

Uncommon; Single-target instant spell. Cost 50 C; Tithe 75 C.

**Abilities:** Max Health+20, Attack-20 to target creature. / Extra cast

#### 368 Recall Weak (card_368)

Rare; Single-target instant spell. Cost 100 C; Tithe 200 C.

**Abilities:** Returns target player's creature with the lowest Max Health to their hand.

#### 369 Land Harvest (card_369)

Common; Multi-target instant spell. Cost 20 C; Tithe 20 C.

**Abilities:** All players gain (number of territories in their possession x50) crystals.

#### 370 Cantrip (card_370)

Common; Single-target instant spell. Cost 20 C; Tithe 20 C.

**Abilities:** User draws 1 card. / Adds Cantrip to hand.

#### 371 Bare Knuckles (card_371)

Uncommon; Single-target status spell. Cost 50 C; Tithe 75 C.

**Abilities:** No effects or abilities can be used during combat on the target territory. / Extra cast

#### 372 Roll 5 (card_372)

Common; Single-target status spell. Cost 30 C; Tithe 30 C.

**Abilities:** Target player's die roll yields a 5 for 2 rounds.

#### 373 Half Toll (card_373)

Common; Single-target status spell. Cost 50 C; Tithe 50 C.

**Abilities:** Decreases target territory's toll value by 1/2.

#### 374 Foretell (card_374)

Common; Single-target instant spell. Cost 40 C; Tithe 40 C.

**Abilities:** User views the top 6 cards in their deck, then selects 1 to place in their hand.

#### 375 Earth Jump (card_375)

Common; Single-target instant spell. Cost 20 C; Tithe 20 C.

**Abilities:** Transports user to nearest Earth land within the area. User cannot roll the die this turn.

#### 376 Sell Shares (card_376)

Rare; Single-target instant spell. Cost 70 C; Tithe 140 C.

Requirements: discard 1 card.

**Abilities:** Target player's elemental shares of selected element and area are reverted to crystals.

#### 377 Blizzard (card_377)

Rare; Multi-target instant spell. Cost 120 C; Tithe 240 C.

**Abilities:** Deals 20 damage to all Fire and Earth creatures.

#### 378 Ice Shard (card_378)

Uncommon; Single-target instant spell. Cost 80 C; Tithe 120 C.

**Abilities:** Deals 30 damage to target Fire or Earth creature.

#### 379 Windfall (card_379)

Common; Single-target instant spell. Cost 50 C; Tithe 50 C.

**Abilities:** Target player gains 100 crystals and draws a card.

#### 380 Hidden Camp (card_380)

Rare; Single-target instant spell. Cost 10 C; Tithe 20 C.

Requirements: discard 1 card.

**Abilities:** Places Briar Goblin on land occupied by user if it is currently empty. / Adds Hidden Camp to hand.

#### 381 Share Bounty (card_381)

Common; Single-target instant spell. Cost 30 C; Tithe 30 C.

**Abilities:** Caster gains 15% of the total value of target player's elemental shares in crystals.

#### 382 All Roll 1 (card_382)

Uncommon; Multi-target status spell. Cost 50 C; Tithe 75 C.

**Abilities:** All players' next die roll yields a 1.

#### 383 Heavy Toll (card_383)

Common; Single-target status spell. Cost 20 C; Tithe 20 C.

**Abilities:** Raises target territory's toll value to 1.5x. / During combat: Health-10

#### 384 Sprint (card_384)

Common; Single-target status spell. Cost 50 C; Tithe 50 C.

**Abilities:** Locks target player's die roll to 6-8 for 2 rounds.

#### 385 Curse Ward (card_385)

Uncommon; Single-target status spell. Cost 40 C; Tithe 60 C.

**Abilities:** Target player's territories with status effects cannot be targeted by spells or activated abilities that apply status effects for 8 rounds.

#### 386 Sanctum (card_386)

Rare; Single-target status spell. Cost 70 C; Tithe 140 C.

**Abilities:** Target creature's Health and Max Health cannot be altered by spells or activated abilities. / Territory level cannot be lowered.

#### 387 Pale Fire (card_387)

Uncommon; Multi-target instant spell. Cost 60 C; Tithe 90 C.

**Abilities:** Deals 20 damage to all Neutral creatures in target area.

#### 388 Roll 0 (card_388)

Uncommon; Single-target status spell. Cost 30 C; Tithe 45 C.

**Abilities:** Target player's next die roll yields a 0.

#### 389 Roll 1 (card_389)

Common; Single-target status spell. Cost 20 C; Tithe 20 C.

**Abilities:** Target player's next die roll yields a 1.

#### 390 Roll 2 (card_390)

Common; Single-target status spell. Cost 10 C; Tithe 10 C.

**Abilities:** Target player's next die roll yields a 2.

#### 391 Roll 3 (card_391)

Common; Single-target status spell. Cost 10 C; Tithe 10 C.

**Abilities:** Target player's next die roll yields a 3.

#### 392 Roll 6 (card_392)

Common; Single-target status spell. Cost 10 C; Tithe 10 C.

**Abilities:** Target player's next die roll yields a 6.

#### 393 Roll 8 (card_393)

Uncommon; Single-target status spell. Cost 30 C; Tithe 45 C.

**Abilities:** Target player's next die roll yields an 8.

#### 394 Bounty (card_394)

Rare; Single-target status spell. Cost 10 C; Tithe 20 C.

**Abilities:** Player effect: Target player gains 200 crystals for every creature they destroy in combat for 4 rounds.

#### 395 Battle Fervor (card_395)

Common; Single-target status spell. Cost 40 C; Tithe 40 C.

**Abilities:** During combat, Attack & Health+30 to target creature. / Extra cast

#### 396 Storm Insight (card_396)

Special; Single-target instant spell. Cost 100 C; Tithe 200 C.

**Abilities:** User draws 6 cards if user owns a combined total of 5 or more Water and Air territories.

#### 397 Fever (card_397)

Common; Single-target status spell. Cost 40 C; Tithe 40 C.

**Abilities:** During combat, Attack & Health-20 to target creature. / Extra cast

#### 398 Ash Tribute (card_398)

Rare; Single-target instant spell. Cost 10 C; Tithe 20 C.

**Abilities:** User gains (number of creatures destroyed thus far x20) crystals, then number is reset.

#### 399 Land Shift (card_399)

Uncommon; Single-target instant spell. Cost 80 C; Tithe 120 C.

**Abilities:** Transforms target territory into its owner's most numerous land type.

#### 400 Truce (card_400)

Common; Single-target status spell. Cost 60 C; Tithe 60 C.

**Abilities:** Target player is exempt from tolls but cannot invade enemy territories for 2 rounds.

#### 401 Blood Flies (card_401)

Uncommon; Multi-target instant spell. Cost 80 C; Tithe 120 C.

**Abilities:** Deals 20 damage to all creatures in target area that have already taken damage.

#### 402 Ambush (card_402)

Rare; Single-target instant spell. Cost 180 C; Tithe 360 C.

**Abilities:** User invades target enemy territory with creature from hand that has no summoning conditions.

#### 403 Water Jump (card_403)

Common; Single-target instant spell. Cost 20 C; Tithe 20 C.

**Abilities:** Transports user to nearest Water land within the area. User cannot roll the die this turn.

#### 404 Land Levy (card_404)

Uncommon; Single-target instant spell. Cost 20 C; Tithe 30 C.

**Abilities:** User steals (number of target's possessed territories x20) crystals from target enemy player.

#### 405 Land Ward (card_405)

Common; Single-target status spell. Cost 80 C; Tithe 80 C.

**Abilities:** Target territory cannot be targeted by spells or activated abilities (except those that dispel status effects).

#### 406 Wild Form (card_406)

Common; Single-target status spell. Cost 20 C; Tithe 20 C.

**Abilities:** During combat, target creature's Attack & Health= (random value between 10-70).

#### 407 Land Blight (card_407)

Uncommon; Single-target instant spell. Cost 80 C; Tithe 120 C.

**Abilities:** Lowers target territory's level by 1.

#### 408 Swap Stats (card_408)

Rare; Single-target instant spell. Cost 70 C; Tithe 140 C.

Requirements: discard 1 card.

**Abilities:** Swaps target creature's Attack and Health values.

#### 409 Force Bolt (card_409)

Common; Single-target instant spell. Cost 50 C; Tithe 50 C.

**Abilities:** Deals 20 damage to target enemy creature.

#### 410 Lap Bonus (card_410)

Common; Single-target instant spell. Cost 0 C; Tithe 0 C.

**Abilities:** User gains (lap number x50) crystals.

#### 411 Vital Bloom (card_411)

Rare; Multi-target instant spell. Cost 30 C; Tithe 60 C.

**Abilities:** Max Health+5 to all creatures (up to a maximum of 100).

#### 412 Mass Life Ward (card_412)

Rare; Multi-target status spell. Cost 100 C; Tithe 200 C.

**Abilities:** Adds Life Ward to all creatures in target area.

#### 413 Beast Form (card_413)

Uncommon; Single-target status spell. Cost 50 C; Tithe 75 C.

**Abilities:** Player effect: Transforms into Thunder Lizard for 3 rounds.

#### 414 Terrain Bond (card_414)

Common; Single-target status spell. Cost 50 C; Tithe 50 C.

**Abilities:** Target creature receives terrain bonus from lands of any element. / Extra cast

#### 415 Fire Jump (card_415)

Common; Single-target instant spell. Cost 20 C; Tithe 20 C.

**Abilities:** Transports user to nearest Fire land within the area. User cannot roll the die this turn.

#### 416 Growth Curse (card_416)

Common; Single-target status spell. Cost 40 C; Tithe 40 C.

**Abilities:** Max Health+20 to target creature (up to a maximum of 100). / Adds Poison.

#### 417 Crystal Curse (card_417)

Common; Single-target instant spell. Cost 20 C; Tithe 20 C.

**Abilities:** Target enemy player loses 100 crystals.

#### 418 Stun Curse (card_418)

Uncommon; Single-target status spell. Cost 50 C; Tithe 75 C.

**Abilities:** Adds Paralysis to target creature. / Extra cast

#### 419 Safe Haven (card_419)

Uncommon; Single-target status spell. Cost 70 C; Tithe 105 C.

**Abilities:** Target territory cannot be invaded. / Target territory's toll value becomes 0.

#### 420 Checkpoint Pass (card_420)

Uncommon; Single-target instant spell. Cost 80 C; Tithe 120 C.

**Abilities:** User gets clearance from all checkpoints.

#### 421 Life Ward (card_421)

Uncommon; Single-target status spell. Cost 30 C; Tithe 45 C.

**Abilities:** Target creature's Health and Max Health cannot be altered by spells or activated abilities.

#### 422 Mass Poison (card_422)

Uncommon; Multi-target status spell. Cost 100 C; Tithe 150 C.

**Abilities:** Adds Poison to all creatures in target area.

#### 423 Air Jump (card_423)

Common; Single-target instant spell. Cost 20 C; Tithe 20 C.

**Abilities:** Transports user to nearest Air land within the area. User cannot roll the die this turn.

#### 424 Fate Cut (card_424)

Uncommon; Single-target instant spell. Cost 20 C; Tithe 30 C.

**Abilities:** User views the top 6 cards in target enemy player's deck, then selects 1 to destroy. / Extra cast

#### 425 Shapeshift (card_425)

Rare; Single-target instant spell. Cost 80 C; Tithe 160 C.

Requirements: discard 1 card.

**Abilities:** Transforms target creature into a random different creature.

#### 426 Market Slump (card_426)

Common; Multi-target instant spell. Cost 70 C; Tithe 70 C.

**Abilities:** Lowers the value of all elemental shares by 30%.

#### 427 Seek Card (card_427)

Rare; Single-target instant spell. Cost 40 C; Tithe 80 C.

**Abilities:** User draws 1 card of specified type from their deck.

#### 428 Curse Fire (card_428)

Rare; Multi-target instant spell. Cost 100 C; Tithe 200 C.

**Abilities:** Deals 20 damage to all creatures in territories with status effects.

#### 429 Snare (card_429)

Rare; Single-target status spell. Cost 100 C; Tithe 200 C.

**Abilities:** Forces any player that steps onto target territory to stop. Effect ends when triggered or after 2 rounds.

#### 430 Blend Land (card_430)

Rare; Single-target instant spell. Cost 60 C; Tithe 120 C.

**Abilities:** Transforms target territory into a multi-element land.

#### 431 Luxury Ban (card_431)

Uncommon; Multi-target instant spell. Cost 80 C; Tithe 120 C.

**Abilities:** Destroys all cards with a crystal cost of 100 or more from all players' hands.

#### 432 Mirror Ward (card_432)

Rare; Single-target status spell. Cost 80 C; Tithe 160 C.

**Abilities:** Target creature reflects all non-scroll attack damage during combat.

#### 433 Mass Heal (card_433)

Common; Multi-target instant spell. Cost 40 C; Tithe 40 C.

**Abilities:** Fully recovers Health of all creatures in target area.

#### 434 Alms (card_434)

Common; Single-target instant spell. Cost 0 C; Tithe 0 C.

Requirements: discard 1 card.

**Abilities:** User gains 80 crystals. / Adds Alms to hand.

#### 435 Redraw (card_435)

Uncommon; Single-target instant spell. Cost 50 C; Tithe 75 C.

**Abilities:** User discards all cards from current hand and draws an equal number of new cards from their deck. / Extra cast

#### 436 Rally (card_436)

Uncommon; Multi-target instant spell. Cost 60 C; Tithe 90 C.

**Abilities:** Attack+10 to all creatures in target area (up to a maximum of 100).

#### 437 Swap Allies (card_437)

Common; Single-target instant spell. Cost 30 C; Tithe 30 C.

**Abilities:** Exchanges creatures in 2 of user's territories. / Returns to deck

#### 438 Substitute (card_438)

Rare; Single-target instant spell. Cost 120 C; Tithe 240 C.

**Abilities:** Exchanges target creature with another from its owner's hand.

#### 439 Far Command (card_439)

Uncommon; Single-target status spell. Cost 50 C; Tithe 75 C.

**Abilities:** Adds Remote command to user for 2 rounds.

#### 440 Deck Renewal (card_440)

Common; Single-target instant spell. Cost 70 C; Tithe 70 C.

Requirements: discard 1 card.

**Abilities:** Target player's deck is reverted to the state it was in when the game began.

#### 441 Stout Heart (card_441)

Uncommon; Multi-target instant spell. Cost 70 C; Tithe 105 C.

**Abilities:** Max Health=40 to all creatures with status effects and Max Health of 30 and under.

#### 442 Half Ransom (card_442)

Special; Single-target instant spell. Cost 80 C; Tithe 160 C.

Requirements: discard 1 card.

**Abilities:** User steals 50% of a random opponent player's crystals.

#### 443 Curse Tax (card_443)

Uncommon; Multi-target instant spell. Cost 80 C; Tithe 120 C.

**Abilities:** Decreases crystals of all players with status effects by 30%.

#### 444 Petrify (card_444)

Rare; Multi-target instant spell. Cost 150 C; Tithe 300 C.

Requirements: discard 1 card.

**Abilities:** Transforms all creatures in target area with Max Health of 30 and under into Stone Figures.

#### 445 Mage Bane (card_445)

Rare; Multi-target instant spell. Cost 70 C; Tithe 140 C.

**Abilities:** Deals 20 damage to all creatures with activated abilities.

#### 446 Ember Treasury (card_446)

Special; Single-target instant spell. Cost 100 C; Tithe 200 C.

**Abilities:** User gains 500 C if user owns a combined total of 5 or more Fire and Earth territories.

#### 447 Death Sentence (card_447)

Rare; Single-target status spell. Cost 100 C; Tithe 200 C.

**Abilities:** Target creature is destroyed after combat.

#### 448 Wither (card_448)

Common; Single-target instant spell. Cost 20 C; Tithe 20 C.

**Abilities:** Attack & Max Health-10 to target enemy creature.

#### 449 Summon Ban (card_449)

Uncommon; Single-target status spell. Cost 70 C; Tithe 105 C.

**Abilities:** Prevents target enemy player from using creature cards for 2 rounds.

#### 450 Paid Shield (card_450)

Rare; Single-target status spell. Cost 40 C; Tithe 80 C.

**Abilities:** Target creature negates all non-scroll attack damage in combat. User loses (amount of prevented damage x3) crystals.

#### 451 Water Rite (card_451)

Rare; Single-target instant spell. Cost 160 C; Tithe 320 C.

**Abilities:** Transforms target territory into a Water land.

#### 452 Gentle Chant (card_452)

Uncommon; Single-target status spell. Cost 40 C; Tithe 60 C.

**Abilities:** Player effect: Deals only 1/2 damage to all creatures for 3 rounds.

#### 453 Drag (card_453)

Common; Single-target status spell. Cost 20 C; Tithe 20 C.

**Abilities:** Locks target player's die roll to 1-3 for 2 rounds.

#### 454 Speed Bane (card_454)

Uncommon; Multi-target instant spell. Cost 70 C; Tithe 105 C.

**Abilities:** Deals 20 damage to all creatures with First strike ability.

#### 455 Death Bounty (card_455)

Uncommon; Single-target status spell. Cost 10 C; Tithe 15 C.

**Abilities:** User gains (target creature's Max Health x5) crystals if target creature is destroyed by a spell or activated ability.

#### 456 Raise Skeleton (card_456)

Common; Single-target instant spell. Cost 40 C; Tithe 40 C.

Requirements: discard 1 card.

**Abilities:** Places a Skeleton Guard on a random vacant land.

#### 457 Long March (card_457)

Uncommon; Single-target status spell. Cost 20 C; Tithe 30 C.

**Abilities:** Target creature can travel to any vacant land within the area when moving.

#### 458 Buyout (card_458)

Uncommon; Single-target instant spell. Cost 50 C; Tithe 75 C.

**Abilities:** User chooses a card from target player's hand and destroys it. / Target player gains 150 crystals.

#### 459 Peakfall (card_459)

Uncommon; Single-target instant spell. Cost 120 C; Tithe 180 C.

**Abilities:** Lowers level of target enemy player's highest-level territory by 1.

#### 460 Erase Spell (card_460)

Rare; Single-target instant spell. Cost 100 C; Tithe 200 C.

**Abilities:** User selects one spell card from target player's hand, then destroys all instances of this card in all players' hands and decks.

#### 461 Quick Command (card_461)

Common; Single-target status spell. Cost 60 C; Tithe 60 C.

**Abilities:** Adds Remote command to user until next round. / Returns to deck.

#### 462 Nudge (card_462)

Rare; Single-target instant spell. Cost 100 C; Tithe 200 C.

**Abilities:** Moves target creature 1 space.

#### 463 Waypoint Jump (card_463)

Common; Single-target instant spell. Cost 10 C; Tithe 10 C.

**Abilities:** Transports user to nearest special land (checkpoint, temple, etc.). User cannot roll the die this turn.

#### 464 Measure Life (card_464)

Uncommon; Single-target instant spell. Cost 70 C; Tithe 105 C.

**Abilities:** Max Health=30 to target creature.

#### 465 World Storm (card_465)

Rare; Multi-target instant spell. Cost 200 C; Tithe 400 C.

Requirements: discard 1 card.

**Abilities:** Deals 20 damage to all creatures.

#### 466 Storm Ruin (card_466)

Special; Single-target instant spell. Cost 100 C; Tithe 200 C.

**Abilities:** Target territory's level becomes 1 if user owns a combined total of 5 or more Water and Air territories.

#### 467 Steal Spell (card_467)

Uncommon; Single-target instant spell. Cost 80 C; Tithe 120 C.

**Abilities:** User chooses a spell card from target enemy player's hand and steals it.

#### 468 Restore Stats (card_468)

Uncommon; Multi-target instant spell. Cost 40 C; Tithe 60 C.

**Abilities:** Returns ability values of all creatures in target area to the original values on their cards.

#### 469 Guard Chant (card_469)

Common; Single-target status spell. Cost 30 C; Tithe 30 C.

**Abilities:** Player effect: Health+20 for 4 rounds.

#### 470 Land Trade (card_470)

Rare; Single-target instant spell. Cost 100 C; Tithe 200 C.

**Abilities:** User chooses and exchanges equal-level territories owned by user and target enemy player.

#### 471 Bonus Share (card_471)

Rare; Single-target status spell. Cost 60 C; Tithe 120 C.

**Abilities:** For two rounds caster gains the other players' base bonus.

#### 472 Lap Boost (card_472)

Common; Single-target status spell. Cost 20 C; Tithe 20 C.

**Abilities:** User's next lap bonus is increased to 1.5x. Effect ends when user reaches the base.

#### 473 Fire Rite (card_473)

Rare; Single-target instant spell. Cost 160 C; Tithe 320 C.

**Abilities:** Transforms target territory into a Fire land.

#### 474 Scald (card_474)

Uncommon; Single-target instant spell. Cost 80 C; Tithe 120 C.

**Abilities:** Deals 30 damage to target Water or Air creature.

#### 475 Wall Shape (card_475)

Uncommon; Single-target instant spell. Cost 80 C; Tithe 120 C.

**Abilities:** Transforms target creature into a predetermined Defensive creature of the same element.

#### 476 Double Cost (card_476)

Uncommon; Single-target status spell. Cost 70 C; Tithe 105 C.

**Abilities:** Target enemy player's creature and item cards cost twice as many crystals until target reaches the base.

#### 477 Air Rite (card_477)

Rare; Single-target instant spell. Cost 160 C; Tithe 320 C.

**Abilities:** Transforms target territory into an Air land.

#### 478 Earth Rite (card_478)

Rare; Single-target instant spell. Cost 160 C; Tithe 320 C.

**Abilities:** Transforms target territory into an Earth land.

#### 479 Draw Two (card_479)

Common; Single-target instant spell. Cost 40 C; Tithe 40 C.

**Abilities:** User draws 2 cards from their deck.

#### 480 Base Recall (card_480)

Rare; Single-target instant spell. Cost 80 C; Tithe 160 C.

Requirements: discard 1 card.

**Abilities:** Transports target player straight to base. User cannot roll the die this turn.

#### 481 Spark (card_481)

Common; Single-target instant spell. Cost 30 C; Tithe 30 C.

**Abilities:** Deals 10 damage to target creature. / Extra cast

#### 482 Seven Wishes (card_482)

Special; Single-target instant spell. Cost 100 C; Tithe 200 C.

**Abilities:** User chooses 1 effect among 7 possible choices.

## Addendum D — Fixed Rival deck

The Rival starts each match with this fixed 50-card deck. It contains 18 distinct Common cards, with 36 creatures, six items and eight spells. The game shuffles the recipe at match start and uses the same recipe for draw-pile renewal.

| **Copies** | **Power Crystals card** | **Kind / element** | **Card ID** |
| --- | --- | --- | --- |
| 4 | Mercenary | Creature / Neutral | card_16 |
| 4 | Rat | Creature / Neutral | card_18 |
| 4 | Briar Goblin | Creature / Neutral | card_19 |
| 2 | Fire Wisp | Creature / Fire | card_94 |
| 4 | Fire Ogre | Creature / Fire | card_96 |
| 2 | Water Wisp | Creature / Water | card_108 |
| 4 | Water Ogre | Creature / Water | card_112 |
| 4 | Earth Ogre | Creature / Earth | card_161 |
| 2 | Squirrel | Creature / Earth | card_183 |
| 2 | Raven | Creature / Air | card_195 |
| 4 | Air Ogre | Creature / Air | card_238 |
| 2 | Leather Vest | Item | card_286 |
| 2 | Iron Mace | Item | card_289 |
| 2 | Rock | Item | card_308 |
| 2 | Sprint | Spell | card_384 |
| 2 | Force Bolt | Spell | card_409 |
| 2 | Lap Bonus | Spell | card_410 |
| 2 | Drag | Spell | card_453 |
| 50 | Total | 36 creatures, 6 items, 8 spells | 18 distinct IDs |

## Source record and version notes

The master-card input is the accepted Power Crystals catalog, schema version 2, derived from the user's supplied spreadsheet compiled by IVIad IVIaxx on 7 May 2012, with information credited there to Culdcept Central. The conversion key links each stable card ID to its original source name and its v1.0 and v1.2 display names.

Primary rules references are the publisher-hosted gameplay manual, the original US instruction manual and in-game help, and the [publisher's Saga rules FAQ](https://www.culdcept.com/saga/saga_faq/). Card-list explanations are used where the supplied spreadsheet omits a finite transformation pool or similar necessary definition. The [printed mini-strategy guide](https://www.videogamemanual.com/xbox360/Culdcept%20Saga%20-%20Mini%20Strategy%20Guide.pdf) also informs the distinction between visible hand information and hidden combat equipment selection.

Version 1.0 established the single-map duel, the 5/3/1 victory-pack loop, the economy and combat rules, and the complete card catalog.

Version 1.1 documented the 50-card requirement for both decks, one additional Leather Vest (card_286) in the starter, and the fixed Rival recipe.

Version 1.2 restores both documented recipes, renames all 487 cards and updates name references in rules, status definitions and generated forms. The companion master spreadsheet lists the cards and both recipes, and the conversion key records all display-name changes.
