# Increment 9 completion report

Prompt 34A starts from merged Prompt 33G at `4c3f946` and adds shared economy, settlement, pricing and protection infrastructure. The ordinary playable catalog contains **364 cards**. [Card coverage](CARD_IMPLEMENTATION_STATUS.md#coverage-totals) · [Expansion plan](CARD_EXPANSION_PLAN.md#9-generalize-economy-obligations-and-the-card-cost-lifecycle)

## Infrastructure audit

| Area | Support already present in Prompt 33G | Increment 9 work |
| --- | --- | --- |
| Landing toll and compulsory spell loss | Landing tolls froze their amount at commitment and could pay the territory owner. Direct spell losses handled bank and participant payments and had a spell-specific loss queue. Bounded theft used current wallet cash. | Represent tolls and explicit compulsory losses through the same obligation lifecycle. Store the frozen amount, debtor, creditor, source, trigger and continuation. Feed declared activation, paid-response and post-combat payments into the same queue. |
| Liquidation and bankruptcy | Share sales used the live market. Territory releases used their current chain-adjusted value, moved the creature to spent cards without a death event, reset the vacant land and recalculated remaining assets. Insolvency reset the debtor to Base and 200 C. | Preserve live asset prices for successive sales and apply proceeds only to each frozen balance. Maintain ordered transfers and bankruptcy outcomes across multiple obligations and across active and inactive debtors. |
| Combat and mandatory continuations | Atomic combat kept its destination reserved through bounded follow-ups. The final board determined capture and a landing's toll. Combat draws could suspend progress for the affected participant's discard, and result acknowledgment was a distinct step. | Bring combat-created obligations into finance at the settlement boundary. Resume pending discards, completed combat presentation, and the committed turn continuation without replaying the battle or settlement. |
| Card costs | Shared quotes used printed crystal prices, Tithe Stone deduplication, Double Cost and Free Summons. Ownership and additional discards followed separate rules. Sealed equipment preserved the public wallet and hand until reveal. | Support the wider Free Casting waiver and validate current prices at commitment. Preserve the committed cost through later changes and automatic cancellation. |
| Targeting and automatic protection | Land Ward, innate targeting rules, explicit cleansing exemptions and typed Health protection already existed. Spell Guard intercepted one eligible targeted spell or activation after payment, and area effects bypassed it. | Apply reusable protection decisions across preview and commitment with source and target attribution. Preserve protective consumption for the actual committed effect. |
| Rival and presentation | Rival used the public state projection and shared liquidation, action and equipment quotes. The liquidation decision offered share sales, territory releases and bankruptcy previews. | Use the same obligation, price and protection checks for both participants. Show the source, creditor and balance through the existing mandatory decision flow. |

[Shortage and liquidation rules](Power_Crystals_GDD_v1_2.md#shortage-liquidation-and-bankruptcy) · [Established overrides](RULES_OVERRIDES.md) · [Prompt 33G report](INCREMENT_8_COMPLETION.md)

## Shared implementation

- The obligation record stores the original amount, current balance, payment status, debtor, creditor, source and triggering event. It carries the continuation across payment decisions. Occurrences from a single effect can name different debtors, and debts from different events queue in their committed order. Actual transfers use spendable cash and amounts paid to the bank leave the match economy. Ordinary theft uses available cash only. [Obligation record](../obligations.js) · [Payment lifecycle](../rules.js) · [Direct economy effects](../direct-economy-effects.js)
- A share sale or territory release rechecks the current amount and current asset valuation before proceeding. A release clears the creature and status, resets the territory level and updates remaining chain and market values. The release preserves the creature-destruction history and counter. A creditor receives the amount actually paid and the debtor keeps any proceeds above the obligation. Bankruptcy resets only the debtor's position, wallet, direction, own status and checkpoints. For an active debtor the committed effect's remaining mandatory work finishes before normal end-of-turn processing. [Rules](../rules.js) · [Share trade quotes](../shares.js) · [Territory economy](../economy.js)
- The combat resolver collects compulsory payments during qualifying prevention and post-combat events. A paid response uses the attack's prevented amount and leaves the strike fully prevented even if the wallet is short. A combat draw's mandatory discard retains the same resolved fight. After board settlement, the final landing toll joins the queue, available cash is applied and the result opens for acknowledgment. Acknowledging the result reveals any mandatory liquidation. The retained fight and continuation keep the charges, destruction and territory settlement to one occurrence. [Combat](../combat.js) · [Turn continuation](../session.js)
- Shared pricing retains Tithe Stone deduplication, Double Cost scope, the strictly-higher printed cost comparison for Free Summons, and one final rounding before eligible zero-cost overrides. The reusable Free Casting status uses the shared three-round clock. It waives only card crystal prices. Ownership, additional discards, printed activation fees and Creature assist permissions keep their documented treatment. Settlement preserves the validated charge through later board and status changes. [Card pricing](../card-costs.js) · [Status clock](../shared-status.js) · [Equipment](../equipment.js)
- Spell Guard predicts cancellation without denying selection. It captures the protecting status's source and the blocked action and target, and consumes after payment before the eligible effect resolves. Suppression preserves committed crystal and discard costs. Area effects and explicit cleansing bypass its cancellation. Direct Health prevention and targeting restrictions still apply through their own checks. Rival forecasts use the public quote and an isolated projected status. [Automatic protection](../status-protections.js) · [Rival evaluation](../rival-evaluator.js)
- The existing Sell Assets panel shows the debtor's source, creditor, principal, payment and balance, with live asset proceeds and bankruptcy consequences. Rival liquidation uses the same legal quotes and existing public information controls. Completed combat presentation records committed obligation events and uses the established result dismissal. [Liquidation view](../liquidation-view.js) · [Board UI](../ui.js) · [Rival public projection](../rival-public.js) · [Combat view](../combat-view.js)

## Catalog and deferred mechanics

| Catalog | Creatures | Items | Spells | Common | Uncommon | Rare | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Prompt 33G | 175 | 54 | 135 | 146 | 119 | 99 | 364 |
| Prompt 34A | 175 | 54 | 135 | 146 | 119 | 99 | 364 |

The cards associated with Increment 9 and eligible for immediate release already shipped. Storm Lord and Rune Mage entered in Increment 6, while Spell Guard and Toll Share entered in Increment 5. Highwayman and Pumpkin Head require ordered combat effects. Ferryman, Phantom and Paid Shield require the full defensive response stage. Priest needs equipment conflicts, and Sanctuary Stone needs global precedence. Doomsayer and Seven Wishes still have separate Special availability and later effect work. The remaining master catalog includes 107 ordinary entries, 11 Rival-only entries and five named generated forms. [Machine-readable coverage](catalog/implementation-coverage.json) · [Special availability](Power_Crystals_GDD_v1_2.md#b1-special-cards)

Coal Golem and Pyre Hound retain their source holds. Timed Bounty (`card_394`, printed as Bounty) requires attributable qualifying pre-strike deaths and one payout per eligible destruction. Reflection, full defensive responses, status-only scrolls, cross-phase combat suppression and ordered equipment conflicts remain in Increment 10. Transformations and revival retain their later dependencies. [Source decisions](CARD_EXPANSION_PLAN.md#source-decisions-to-resolve-before-activation) · [Destruction records](../destruction.js)

Both original 50-card recipes remain in use. Each Player victory grants nine uniform draws from the playable ordinary pool, with replacement. Defeats and draws grant no cards. The version 1 profile continues to store owned quantities, saved decks, deck selection and completed reward records under `power-crystals.profile`. [Playable catalog](../playable-catalog.js) · [Profile](../profile.js)

## Verification

`npm run test:expansion` passed **1,258 deterministic tests**, 37 more than the merged Prompt 33G baseline. Catalog validation passed all 487 master definitions, 367 indexed references, 364 ordinary registrations and both original fixed recipes. [Catalog validator](../scripts/validate-catalog.mjs)

The ten new price and protection cases exercise both participants, stale prices and protection quotes, combined multipliers, the final Free Casting override, retained charges after a Tithe Stone removal, paid crystal and discard order, attributed and exactly-once protection consumption, and cleansing, area and public projection behavior. [Price and protection fixtures](../scripts/expansion-price-protection-lifecycle.test.mjs)

Obligation fixtures cover bank and participant creditors, a zero wallet, changing share and territory values, rejected stale quotes, excess proceeds, a partial payment and bankruptcy in either participant's turn. Storm Lord's compulsory activation effect and Hexer's bounded theft exercise the same voluntary fee boundary. The continuation cases cover hand overflow, end turn, Base victory, round-limit scoring and persistent profile isolation. [Obligation lifecycle fixtures](../scripts/expansion-obligation-lifecycle.test.mjs)

Prepared-fighter fixtures exercise paid immunity across two strikes, free immunity priority, ordered creature and equipment payments, both debtors, a frozen landing toll after its creditor liquidates the battle territory, and bankruptcy during Quick action and round-limit continuations. The session fixture runs overflow, result acknowledgment and liquidation in sequence. Public Rival fixtures cover forecast selection and multiple pending debts. [Combat obligation fixtures](../scripts/expansion-combat-obligations.test.mjs) · [Combat hand continuation](../scripts/expansion-combat-hand.test.mjs) · [Public forecast and liquidation fixtures](../scripts/expansion-combat-followups-rival.test.mjs)

### Production build and Chromium checks

Vite 7.3.8 built **171 modules**. Chromium reported zero uncaught page errors. Production Play Match, pass, roll, cancel and confirm concession, rematch and byte-for-byte stored profile retention passed on desktop, mobile portrait and mobile landscape. [Production build](../README.md#production-build) · [Browser verification](../verification.html)

| Production check | Merged Prompt 33G | Prompt 34A |
| --- | ---: | ---: |
| Chromium regression runner, all 32 suites | 524 passed, 18 failed | 524 passed, same 18 failed |
| Layout | 23 passed, 3 failed | 23 passed, same 3 failed |
| Inspection, two desktop viewports | 68 passed | 68 passed |
| Deployment | 4 passed | 4 passed |
| Layered combat, desktop and mobile portrait | 22 passed | 22 passed |
| Reconstructed Prompt 33G targeted production smoke | 22 passed | 22 passed |
| Targeted Increment 9 production smoke | — | 6 passed |

The 11 reconstructed scenarios and three new scenarios ran in isolated fixtures against the production controls at 1280×720 and 393×852. The new scenarios verified a Market Tax bank payment with a queued second debtor, excess land proceeds and continuation, a participant toll with partial payment and bankruptcy after the final share sale, and Spell Guard preview, cancellation and one paid consumption. The exact toll record assertion gained checks for the immutable source, trigger and continuation. [Prompt 33G smoke scenarios](INCREMENT_8_COMPLETION.md#chromium-regression-and-production-checks) · [Economy checks](../stage3-economy-checks.js)

### Known baseline failures

The 18 known Chromium regression failures comprise one Rival overflow assertion using an undefined helper, four legacy summon and lap assertions, a terrain command assertion, a debt economy assertion, three battle presentation assertions, one concealed Creature assist case, one movement confirmation case, one Rival token landing case, two collection cases, one title deck menu case, and two audio cases. The three layout failures cover the seventh-card discard controls at 1280×720 and 1920×1080 and the long turn prompt at 1920×1080. [Regression runner](../verification.html) · [Layout suite](../layout-checks.html) · [Prompt 33G baseline](INCREMENT_8_COMPLETION.md#chromium-regression-and-production-checks)

### Fixed-deck comparison

The 200 matches ran with the same two original recipes, seeds, coverage Player policy and production Rival evaluator on Prompt 33G and Prompt 34A. All Node per-match metrics matched, including winner, ending reason, turns, actions and power. All normalized terminal gameplay records matched, including participant card zones, territories, logs, combat records, destruction history and match results. The comparison normalized generated match UUIDs and copy namespaces, sorted object fields and excluded empty queue and continuation fields that differ by version. The Chromium production runs also matched every reported per-match result across revisions. [Seeded match runner](../match-simulation.js) · [Simulation audit](../simulation-audit.js)

| Start seed | Matches | Prompt 33G Player / Rival / draw | Prompt 34A Player / Rival / draw | Ending reasons |
| --- | ---: | --- | --- | --- |
| `20270701` | 100 | 2 / 98 / 0 | 2 / 98 / 0 | 100 Base on each revision |
| `4294967246` | 100 | 4 / 96 / 0 | 4 / 96 / 0 | 100 Base on each revision |

### Seeded obligation and protection matches

Two batches used temporary 50-card recipes with Spell Guard, Share Tax, Market Tax, Crystal Curse and Curse Tax. The production session used the seeded coverage Player policy and the public-information Rival evaluator. All 48 matches passed the audit and ended at Base. Bank payment counts identify the debtor. Guard cancellation counts identify the caster whose spell was cancelled. Liquidation and bankruptcy counts include all sources, including tolls. [Fixture simulation](../scripts/simulate-increment-9.mjs) · [Simulation audit](../simulation-audit.js)

| Start seed | Matches | Player / Rival / draw | Bank payments P / R | Guard cancellations P / R | Liquidations P / R | Bankruptcies P / R |
| --- | ---: | --- | --- | --- | --- | --- |
| `20270701` | 24 | 0 / 24 / 0 | 36 / 82 | 18 / 0 | 127 / 31 | 14 / 0 |
| `4294967246` | 24 | 1 / 23 / 0 | 43 / 78 | 26 / 0 | 131 / 46 | 16 / 0 |

The seeded runs observed zero queued obligations at render. Ordered obligations from multiple debtors and paid combat responses use isolated fixtures for deliberate coverage.

## Increment 10 implementation sequence

The current projection is **59 ordinary cards** across ordered combat events (29), defensive responses (nine), cross-phase statuses (ten) and equipment conflicts (11). The two Rival-only candidates continue through their explicit recipe rules. These counts depend on complete behavior and verification. [Increment 10 card groups](CARD_EXPANSION_PLAN.md#10-extend-the-ordered-combat-event-pipeline) · [Machine-readable coverage](catalog/implementation-coverage.json)

1. Define the combat checkpoints and event data first. Use typed damage, source controller, actual damage, and reserved territory identity for pre-strike, per-hit and end phases. Confirm simultaneous deaths before defeat and surviving victory effects. Keep invader-before-defender ordering and the reserved land until final ownership, vacancy and toll. Add the anti-regeneration checkpoint and attribute hostile pre-strike defeats before reassessing Timed Bounty. [Death and victory sequence](Power_Crystals_GDD_v1_2.md#death-victory-and-revival) · [After-combat ordering](Power_Crystals_GDD_v1_2.md#after-combat-resolution)
2. Add the documented response precedence to typed attacks. Cover free full immunity, full reflection, absorption, paid full immunity, half reflection and half reduction. Treat reflected packets as terminal, preserve odd splits, and classify status-only scrolls independently of numeric damage. Capture paid immunity and post-combat obligations when they trigger and drain them after atomic resolution. Confirm which paid response applies when Ferryman and Paid Shield both qualify, since they share a priority and charge different rates. [Defensive responses](Power_Crystals_GDD_v1_2.md#immunity-reflection-absorption-and-reduction)
3. Bind the cross-phase status rules to their own checkpoints. Cover Paralysis and Confusion across movement and combat decisions, effect-free combat and its structural exceptions, and the documented one-use and per-hit statuses. Check which effects remain eligible after slot replacement and when event-time suppression is evaluated. [Combat suppression](Power_Crystals_GDD_v1_2.md#combat-without-abilities) · [Status rules](Power_Crystals_GDD_v1_2.md#b4-status-definitions-and-all-status-spells)
4. Add the four original-source equipment conflict stages between reveal and stat snapshots. Apply category permissions and protection before moving, destroying, giving or absorbing slots. Preserve payment and committed-card identity, and expose only public facts during Rival forecasts. Pair dual Thief's Gloves, a removed original source, and an item that protects itself with later return and post-combat checks. [Concealed commitment](Power_Crystals_GDD_v1_2.md#equipment-choice-and-concealed-commitment) · [Equipment conflicts](Power_Crystals_GDD_v1_2.md#before-combat-equipment-conflicts)
5. Release only after verifying the combined event order for each card. Include terminal reflection and simultaneous death, immunity precedence with bankruptcy, ordered land changes through settlement, sealed equipment and retained combat replay. Leave transformation, revival and general global precedence to their scheduled follow-ups. [Release rules](CARD_EXPANSION_PLAN.md#release-rules) · [Final ownership](Power_Crystals_GDD_v1_2.md#final-ownership-and-toll)
