# Phase 40 Crystal Circuit proposal

The starting point is main at `f0e91940e6df91f8bb6a70290bf9f5479c4afa3b`, the Phase 39 merge and the exact revision in the brief. The starting checkout was clean. The proposal applies to new single-player, private multiplayer and rematch sessions. Preserve Phase 39 behavior on older served checkpoints through a rules-version check. Preserve profile data, card identities, recipes and reward receipts. [GDD v1.2](Power_Crystals_GDD_v1_2.md) · [Established rules](RULES_OVERRIDES.md) · [Catalog impact register](PHASE_40_CARD_REGISTER.md)

## Turn and information

1. Start the active turn, make that participant's previously awaiting creatures ready, expire statuses, settle mandatory income and debt, draw, and resolve hand overflow. Preserve the existing skip-turn rules.
2. Offer the existing before-movement spell allowance and printed Extra cast continuation. Give a ready Sky Llama its narrow Territory opportunity before dice commitment, with the same position and remote command eligibility it would have for an ordinary activation.
3. Offer the dice selection, or apply a committed skip. Confirm one route, process its reached spaces in order, and resolve one final landing. Landing on a rival occupant offers an invasion or toll. Finish the mandatory landing decision and any combat, trade, debt or discard continuation before reopening the remaining optional actions.
4. Offer one Summon, one Spell, one Territory command and one Equipment action in any legal order. Show all four, with availability or spent reasons. Summoning from hand and committing a landing hand invasion spend Summon, including a loss. A creature move invasion or ordinary creature exchange spends Territory. A spell placement spends the initiating Spell. A cancelled preview or rejected choice preserves the allowance. Explicitly passing the remaining phase closes all four. Printed Extra cast stays in its own window. A specific command grant stays in its printed scope and never refreshes an ordinary allowance.
5. End the turn after mandatory cleanup, resuming any interrupted decision under its original actor and remaining allowances. After both turns, advance the round or compare final Total Power at round 100.

A fresh board identity is sick until its controller's next turn starts. This covers a new hand summon, hand replacement, survivor from a hand invasion, generated creature, and spell deployment on either turn. It defends, accepts equipment and spells, and may resolve automatic entry, combat, death and continuous rules. It cannot move itself by command or use an activated creature or Territory ability. Its land may be improved. Moving an existing creature or transforming its form preserves readiness. Transferring control sets the ready point to the new controller's next turn. A Quick prompt offers only commands legal for its new occupant, such as a land improvement, excludes Exchange Creature, and resumes the interrupted sequence upon decline.

Each owner sees their own hand. Both seats and Rival see opposing hand counts, wallets, public dice, deployed cards and their attachments, and legitimate public plays. A hand choice reveals only its legal candidates and only to the chooser after committing the action, including an unrestricted entire-hand inspection where printed. Scoped handles expire when the decision closes. Random selection stays authoritative and count effects disclose the count the rule permits. Preserve sealed simultaneous battle commitments, including pre-commit counts and wallets, until reveal. The same viewer rules apply to initial and reconnect payloads, quotes, animations, logs, history and player-facing exports. Match RNG, deck order, and unresolved competing choices remain in the checkpoint.

## Movement

Setup publicly rolls three recurring D6s per seat once. The new setup option adds a recurring D4 to the chooser's recipe and rolls its starting copy. Keep the board tokens and the 50 C Skip choice. Display die identity, face and temporary status. Normally commit one die. With permission, commit an ordered pair and designate the first. Remove the dice together, and at the next selection opportunity refill an empty bag by rolling its recurring recipe. Temporary dice stay until spent and never recur. Previewing, changing selection or reconnecting preserves existing die identities and values.

Apply grants and conversions before commitment, then face overrides, fixed final distance and direction. Trace one route at the resulting sum unless a fixed effect replaces it. Only a committed action draws random values. Disclose any range in the forecast. A fixed zero still consumes the selected dice and resolves the current space once. A skipped roll uses no dice and does not expire a next-roll effect. Preserve compulsory stops, direction choices, checkpoint markers, Base passage and landing-only Exchange.

| Source | Ruling and example |
| --- | --- |
| Sprint | Add a temporary die with a uniform public face in 8–12 and grant one extra selection this turn. With a 10 showing, a chooser may select two other dice and leave the 10 in the bag. |
| Drag | Target either player. Reroll every die presently in that bag as a D4, keeping each identity and recurring or temporary flag. Later grants keep their definitions and an empty bag refills from the ordinary recipe. The other bag stays identical. |
| Fixed results | Roll 0/1/2/3/5/6/8, All Roll 1, Sleepy Sloth and Swamp Hexer set final distance. Hexer sets zero. Preserve targets, printed duration including Roll 5's two rounds, and the existing status precedence and consumption. A 4 and 6 committed under Roll 1 move one space. |
| Stride Stone | Apply once when any Stone is active. Replace the first committed die's face with a uniform 6, 7 or 8. A second die showing 3 makes the preview range 9–11. A fixed final value takes precedence. |
| Sky Llama | Pay 30 C and spend Territory for a temporary publicly rolled D6 and an extra selection this turn. Keep its separate movement to vacant Air. Before payment, disclose if the targeted seat is off-turn or has already moved and will only retain the die. |
| Extra selection | Sprint and Sky Llama stack their granted dice and share one extra selection. A second grant still adds a die. Unused selection permission expires at the end of the current turn. |
| Jumps and Base Recall | Preserve destinations, nearest ties and protection. A successful own-turn teleport processes the destination once. Off-turn Base Recall moves its target without ordinary arrival income, trade or victory and applies roll suppression to the caster. A transport after movement preserves the prior dice commitment. |

## Equipment and battle

In the Equipment action, select an owned bearer and one legal non-scroll item from hand. Pay the effective cost once, show the item publicly and ask before replacing a carried item. One physical attachment follows the bearer on board moves and compatible form changes. Release, return, death, replacement or an incompatible form puts the old attachment in its owner's discard unless explicit text provides another destination.

A carried item uses no fresh battle play. Independently, each side may commit one eligible fresh equipment card, scroll or creature assist. An attached bearer may choose a legal scroll or assist and cannot add a second physical item. Scroll determines attack mode when paired with a carried weapon. Each effect still checks its trigger and attack type. A carried item with a legal modifier active at setup, a selected attack mode or a triggered ability is used, remains effective through multiple hits and settles once. A blocked or inapplicable attachment can remain on its surviving eligible bearer. Effects requiring an unequipped bearer see the attached gear. When a conflict targets one item, choose the eligible unprotected fresh battle item before an eligible attachment. Preserve category restrictions and ownership rules. Track a single physical copy, bearer, original owner, paid cost, used flag and actual final destination.

For example, a bearer with an attached Sword can commit Fire Scroll. Fire Scroll's attack mode applies. Sword contributes only where its text and the attack rules permit. An applicable setup bonus counts as use even if the bearer never attacks. An attachment suppressed throughout battle remains if the bearer survives and the attachment is still legal. Returning Disc and Echo Scroll keep their explicit returns when eligible. [Prior conflict and return rulings](RULES_OVERRIDES.md#ordered-equipment-conflicts)

## Territory, income and scoring

Count chains independently by owner and element. Chain multipliers at sizes 1, 2, 3, 4 and 5 or more are 1.0, 1.5, 1.8, 2.0 and 2.2. Floor each chained land value, apply the toll ratio and its conditional multipliers, then floor the payment once.

| Level | Unchained value | Upgrade price by destination | Terrain Health | Toll ratio | Chain-5 toll |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 100 C | 100 C | 10 | 1/5 | 44 C |
| 2 | 175 C | 200 C | 15 | 3/10 | 115 C |
| 3 | 300 C | 300 C | 20 | 2/5 | 264 C |
| 4 | 500 C | 400 C | 25 | 3/5 | 660 C |
| 5 | 850 C | 500 C | 30 | 150/187 | 1,500 C |

Normal claims establish level 1 at the legal summon cost. Charge development to level 1 only if an existing rule explicitly sells that development. The price from level 1 to 5 is 1,400 C. A level-5 territory at chain 5 is worth 1,870 C. Its 1.5× toll is 2,250 C and its 2× toll is 3,000 C. Preserve toll exemptions, mandatory obligations, repriced liquidation and bankruptcy.

A seat starts at 200 C and gets 50 C for Skip. A newly cleared checkpoint pays 50 C. On an own Base passage or arrival with both clearances, pay 200 C, plus 20 C per previously completed lap, plus 20 C per currently owned territory, plus share dividend. Preserve Lap Boost, Bonus Share and printed adjustments. A player's dividend is the sum of each element's `floor(units × current price × 15 / 100)`. Landless, tied and minority holders are eligible on their own qualifying laps. Three holdings at 20 C each pay 9 C.

Compute owned chain-adjusted values before share prices. Each element's structural price is `10 + floor(sum of its owned chained territory values / 100)`. Apply market adjustments and the 1 C floor. Two separate owners of level-1 Fire lands give 12 C, one owner of both gives 13 C and zero owned Fire lands gives 10 C. Use these same prices for market effects, quotes, trades, share holdings, forced sales and Total Power. Preserve effects that reference share quantities, completed laps, portfolio values or the base income component.

Total Power is wallet plus owned chained land value plus current portfolio value. At a qualifying own Base passage or arrival, including committed zero at Base, settle lap income and existing pending obligations before testing 3,000. The checkpoint prerequisite is for income. Resolve round 100 by Total Power with an exact-tie draw. Keep the Phase 39 rewards and idempotent receipt processing, including one standard pack for the winner and each eligible finisher's own final Total Power divided by 100, rounded down.

## Playtest decisions

| Decision | Revisit in playtesting |
| --- | --- |
| Sprint 8–12 | Public faces are literal movement values, including 12. |
| Destination-indexed improvements | Levels 2 through 5 cost 200, 300, 400 and 500 C respectively. |
| Sky Llama timing | A ready accessible source may spend the ordinary Territory allowance before movement; the spent allowance follows the turn. |
| Extra selection | Multiple grants produce multiple dice and at most two committed dice for the movement. |
| Item use and conflicts | Applicable modifiers at setup count as use. Inapplicable or blocked gear can persist. One-item effects prioritize eligible fresh gear. Scroll determines attack mode. |
| Scoped choice | Commit the initiating action before exposing eligible cards. The chooser completes the pending step using opaque handles. |

The audit uses seeds 20270701–20270800 with the fixed recipes and the same randomized setup policy. Record finish distributions and unresolved outliers, including lap, toll, dividend, liquidation and action frequency, in the completion report. Human session length requires timed sessions. The seeded audit does not impose a target-duration gate.

## Recorded Phase 39 baseline

Node 24.22.3 and npm 11.19.1 passed the locked installs. Catalog validation reported 487 definitions, 471 ordinary collectibles and two legal 50-card recipes. The expansion suite passed 2,565 checks and the production build passed. Multiplayer passed 39 engine checks and 33 Worker checks. The browser verification page recorded 551 passes and 12 failures on the untouched baseline. The completion report tracks browser fixture results and pacing in detail.

The original seeded audit completed all 100 matches as Rival Base wins, with a median of 29 rounds and 58 turns started. An independent scripted match reached the round-100 exact-tie draw. The 100 matches recorded 841 laps, 359 liquidations, 32 bankruptcies, and 5,658 C in dividends.
