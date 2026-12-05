# Card expansion plan

Increments 1–11 and Increment 12 D1–D3 are implemented. Increment 10 completes ordered combat events, defensive responses, cross-phase statuses, equipment conflicts and resumable controller choices. Increment 11 adds typed combat identities, temporary forms, permanent transformations, Golem fusion, ordered replacements and the two finite C6 lookups. D1–D2 adds private pile choices and cross-zone effects. D3 adds structural movement, combat displacement and the spell-phase combat continuation, bringing the ordinary catalog to 460 cards. All 59 original Increment 10 candidates and all 26 original Increment 11 candidates are active. [Activation history](CARD_IMPLEMENTATION_STATUS.md#coverage-totals) · [D3 completion](INCREMENT_12_COMPLETION.md#d3-structural-movement-and-spell-phase-combat) · [Machine-readable card coverage](catalog/implementation-coverage.json)

## Release rules

- Enable a card in the first increment where all its handlers, restrictions and supported targets are verified. The coverage report lists every mechanic group a card needs and the increment where their requirements meet.
- Continue using both original fixed recipes. Keep the ordinary reward sampler and profile format. Require explicit Rival recipe authorization for reserved Special entries and explicit verified sources for generated forms.
- Use deterministic paired tests for legality, preview and commitment by both participants. Run `npm run validate:catalog`, `npm run build`, focused fixtures, the existing browser suites and seeded simulations at each cut. Compare against known baseline failures and check Play, rematch, reward claims and saved profiles on an isolated origin.
- Prioritize small deterministic changes with the greatest immediate releases. Verify every new combat stage, hidden-information boundary, choice continuation and transformation dependency. Add end-to-end combinations whenever two groups enable the same card.

## Recommended increments

Counts through D3 record actual ordinary card activations. Pending counts depend on complete shared mechanics, named targets and verification. A source hold or verification failure postpones the affected card and its dependents. Groups in the same release may be implemented in parallel where their dependencies permit.

| Increment | Work | New ordinary cards | Separate availability |
| ---: | --- | ---: | --- |
| 1 | Register direct additions ✓ | 17 | — |
| 2 | Parameterize existing effects and finish play costs ✓ | 37 | 3 Rival-only, reserved |
| 3 | Expand deterministic combat preparation and attacks ✓ | 70 | 1 Rival-only, reserved |
| 4 | Expand direct board, economy and hand effects ✓ | 66 | 2 Rival-only, reserved |
| 5 | Add shared statuses and rule gates ✓ | 48 | — |
| 6 | Expand move, arrival and command options ✓ | 45 | 1 Rival-only, reserved |
| 7 | Wire entry actions, global gates and price rules ✓ | 24 | — |
| 8 | Complete bounded combat follow-ups ✓ | 25 | — |
| 9 | Generalize economy obligations and the card-cost lifecycle ✓ | 0 | — |
| 10 | Extend the ordered combat event pipeline | 25 original candidates active in B1, ten in B2, eight in B3, 11 in B4, two in B5 and three in C5. Gravestone shipped early from Increment 12. | Fire Lily supported, Doomsayer pending |
| 11 | Implement typed forms and replacement | Complete. 26 original candidates and three carried Increment 10 candidates active. | All five named forms active. |
| 12 | Extend hand, deck and conditional action systems | Five active in D1–D2, five active in D3, Substitute on source hold | Chaos Blade supported, Seven Wishes pending for D4 |
| 13 | Finish shared global rules and cross-system cards | 4 (1 source hold) | — |
| 14 | Release complete general creature pools | 4 | — |

Ordered combat supplies the death, status and equipment events that transformations rely on. D3's spell-phase combat continuation and shared choices also support D4's composed effects. Cross-system global restrictions and general random pools follow after their target cohorts and event consumers are verified.

The general random effects stay behind the full 244-card ordinary creature pool. Fixed named pools can ship earlier once their exact endpoints work. When ordinary creature cards depend on each other’s forms, ship the verified connected set together. Require every documented outcome to be supported before enabling a general random effect. [GDD transformation rules](Power_Crystals_GDD_v1_2.md#b3-transformations-copies-and-generated-cards)

## Grouped implementation work

Affected cards may appear in multiple groups. The unlocked column counts ordinary cards whose final required group is this group in the proposed order. Target dependencies can postpone a card beyond its last own mechanic. The coverage report contains the complete affected and unlocked ID lists.

### 1. Register direct additions

| Shared mechanic | Needed by | Unlocked here | Complexity / interaction risk | Depends on |
| --- | ---: | ---: | --- | --- |
| Definition and existing handler registration | 455 | 17 | Low / Low | Foundation rules |

**Definition and existing handler registration.** Project master fields to runtime definitions and register existing abilities or equipment parameters. Preserve foundation values, recipe IDs, reward sampling and saved profiles. [playable-catalog.js](../playable-catalog.js) · [fixed-decks.js](../fixed-decks.js) · [equipment.js](../equipment.js) · [combat.js](../combat.js)

- Verify every printed field and exact ID.
- Test existing ability and restriction combinations for both participants.
- Compare reward and starting-deck eligibility.

### 2. Parameterize existing effects and finish play costs

| Shared mechanic | Needed by | Unlocked here | Complexity / interaction risk | Depends on |
| --- | ---: | ---: | --- | --- |
| Reusable combat predicates and bonuses | 45 | 16 | Low / Medium | Definition and existing handler registration |
| Single-target spell parameters | 24 | 9 | Low / Low | Definition and existing handler registration |
| Fixed positive dice and roll duration | 5 | 4 | Low / Low | Definition and existing handler registration |
| Deployment prerequisites and chosen discards | 113 | 8 | Medium / Medium | Definition and existing handler registration |

**Reusable combat predicates and bonuses.** Bind role, affinity, permanent stat and equipment predicates to invasion bonuses, physical Critical Hit, free immunity, half reduction and conditional Regenerates. Evaluate the specified owner, operand and phase. Keep physical, numerical scroll and innate effects distinct. [combat.js](../combat.js) `prepareCombat` · [combat.js](../combat.js) `resolveCombat` · [equipment.js](../equipment.js) `checkEquipment`

- Exercise inclusive thresholds and reverse role/affinity cases.
- Check distinct equipment and intrinsic sources and no double multiplication.
- Confirm quote and Rival combat outcomes agree.

**Single-target spell parameters.** Parameterize amounts, player or board filters and Extra cast independently for existing wallet, damage, healing and hand effects. Use effect data for target labels, previews and Rival evaluation. [rules.js](../rules.js) `checkSpell` · [rules.js](../rules.js) `previewSpell` · [rules.js](../rules.js) `commitSpell` · [spell-view.js](../spell-view.js)

- Test amount, ownership and filter boundaries.
- Check no legal target, a stale quote and chained Extra cast.
- Confirm lethal damage records the correct spell ID.

**Fixed positive dice and roll duration.** Register positive forced totals and their next-roll or round-based expiry using the same distribution and status lifecycle. Cover caster versus target phase anchoring. [movement-status.js](../movement-status.js) · [rules.js](../rules.js) `commitRoll` · [dice-roll-view.js](../dice-roll-view.js)

- Run fixed totals above the ordinary die maximum.
- Check Roll 5 on successive turns and its exact expiry.
- Confirm display, Rival forecasting and sampling agree.

**Deployment prerequisites and chosen discards.** Share hand-deployment prerequisite quotes across summon, invasion and exchange. Combine repeated ordinary terrain counts with any explicit discard quantity. Offer and revalidate the paying player’s exact other copies. Reuse the additional-discard commitment for applicable spells. Keep assists and native movement outside deployment requirements. [rules.js](../rules.js) `checkDeployment` · [rules.js](../rules.js) `checkInvasionBattle` · [rules.js](../rules.js) `planCommand` · [equipment.js](../equipment.js) `checkEquipment`

- Test insufficiency for each cause, duplicate copies and ownership change before commit.
- Check payment and discard once for both participants.
- Verify no summon restrictions or costs are wrongly charged on assist or movement.
- Show full preview including command, summon, invasion and spell paths.

### 3. Expand deterministic combat preparation and attacks

| Shared mechanic | Needed by | Unlocked here | Complexity / interaction risk | Depends on |
| --- | ---: | ---: | --- | --- |
| Affinity sets and terrain qualification | 17 | 2 | Medium / Medium | Definition and existing handler registration |
| Snapshot combat formulas and B/S/T/L Health | 77 | 36 | Medium / High | Reusable combat predicates and bonuses, Affinity sets and terrain qualification |
| Ranked initiative | 6 | 2 | Low / Medium | Reusable combat predicates and bonuses |
| Consecutive attacks per opportunity | 3 | 3 | Medium / Medium | Ranked initiative |
| Bounded attack and defensive payloads | 32 | 20 | Medium / Medium | Reusable combat predicates and bonuses, Affinity sets and terrain qualification, Snapshot combat formulas and B/S/T/L Health |
| Bounded combat setup randomness | 3 | 3 | Medium / Medium | Snapshot combat formulas and B/S/T/L Health |

**Affinity sets and terrain qualification.** Support one and two affinities, exact set comparisons versus any-match predicates, Neutral, and documented terrain Health exceptions. Reuse an ordinary-element ownership census for prerequisites and keep terrain categories distinct from a creature’s affinity. [combat.js](../combat.js) `describeCombat` · [economy.js](../economy.js) · [rival-evaluator.js](../rival-evaluator.js) `guard` · [card-detail.js](../card-detail.js)

- Test both affinities, OR deduplication, exact-set effects and Neutral.
- Check precedence when terrain is retained but a combat form changes.
- Verify deck filters and Rival terrain estimates.

**Snapshot combat formulas and B/S/T/L Health.** Use shared typed assignment/addition layers and snapshot counts such as territory, affinity, hand, damage, round, level, share and wallet. Apply bounded stat-only auras. Split final Health into exposed B, suppressed S, temporary T and terrain L. Take hand snapshots after committed copies leave the hand and account for hypothetical loadouts in the public Rival evaluator. [combat.js](../combat.js) `describeCombat` · [combat.js](../combat.js) `prepareCombat` · [combat.js](../combat.js) `survivingHealth` · [combat.js](../combat.js) `recordBattle`

- Cover assignments overriding earlier layers and later additions.
- Verify one-time snapshot, post-reveal hand counts, injured survivors and zero B+T at entry.
- Check permanent cleanup and signed or assigned stats in combat preview and replay.

**Ranked initiative.** Register Last strike and First strike with ordered rank grants. Preserve invader-first ties and support explicitly authorized later sources overwriting an earlier grant. [combat.js](../combat.js) `prepareCombat` · [combat.js](../combat.js) `resolveCombat` · [combat-view.js](../combat-view.js)

- Exercise all rank pairings plus equipment replacing innate First strike.
- Show winning initiative source in preview and committed replay.

**Consecutive attacks per opportunity.** Permit two consecutive attempts for one eligible opportunity, resolving every attempt before the next and stopping a dead participant. Use the equipped numerical scroll on each attempt without a second cost or consumption. [combat.js](../combat.js) `resolveCombat` · [equipment.js](../equipment.js) `checkEquipment` · [combat-view.js](../combat-view.js)

- Test first- and second-hit lethal, zero damage and scroll bypass.
- Verify one equipment payment and correct no-reply display.
- Validate Rival estimates against the same attack loop.

**Bounded attack and defensive payloads.** Add explicit terrain-bypass flags, bounded numeric intrinsic scroll and Equipment-creature transfers, typed free scroll/bypass immunity, scroll critical variants and scoped outgoing damage modifiers. Keep source choice, multiplier order and round-once rules explicit. [combat.js](../combat.js) `resolveCombat` · [combat.js](../combat.js) `applyDamage` · [equipment.js](../equipment.js) `checkEquipment`

- Contrast physical and numeric scroll Attack with adjacency and terrain.
- Check bypass immunity, odd rounding, and identical versus distinct modifiers.
- Verify Equipment creature transfer, deployed ability and slot conflicts separately.

**Bounded combat setup randomness.** Represent each documented combat setup distribution explicitly. Sample once during authoritative setup, keep a jointly stated Attack and Health roll shared, and enumerate bounded outcomes for Rival estimates without sampling live RNG. [combat.js](../combat.js) `prepareCombat` · [rules.js](../rules.js) `commitEquipment` · [rival-evaluator.js](../rival-evaluator.js) `equipmentPlan`

- Exercise every allowed value and 50% boundary.
- Check combined setup, repeat previews without RNG consumption and identical replay.
- Ensure signed effects and assignments use the same Health layers.

### 4. Expand direct board, economy and hand effects

| Shared mechanic | Needed by | Activated in Increment 4 | Complexity / interaction risk | Depends on |
| --- | ---: | ---: | --- | --- |
| Permanent board stats and ordinary land effects | 53 | 17 | Medium / Medium | Single-target spell parameters |
| Deterministic one-map batches | 32 | 17 | Medium / Medium | Permanent board stats and ordinary land effects, Affinity sets and terrain qualification |
| Bank income, compulsory losses and share operations | 29 | 10 | Medium / Medium | Single-target spell parameters |
| Public hand operations and ordinary card return | 31 | 13 | Medium / Medium | Single-target spell parameters |
| Card-effect draws and renewal | 11 | 6 | Medium / Medium | Public hand operations and ordinary card return |
| Named ordinary copies and placement | 4 | 2 | Medium / Medium | Public hand operations and ordinary card return, Deployment prerequisites and chosen discards |
| Shared destruction count and simple provenance | 13 | 1 | Medium / Medium | Snapshot combat formulas and B/S/T/L Health, Permanent board stats and ordinary land effects |

**Permanent board stats and ordinary land effects.** Reuse targeted Health mutation, destruction and ordinary land improvement for bounded permanent Attack/Health/Max Health changes, land levels and terrain. Separate typed protection checks from the actual mutation and preserve caps, recalculation and provenance. [rules.js](../rules.js) `commitSpell` · [rules.js](../rules.js) `planCommand` · [economy.js](../economy.js)

- Exercise max-Health cap deltas and zero-Health deaths.
- Cover affected and excluded lands and level limits.
- Judge preview, board income, shares and Rival projection from the same result.

**Deterministic one-map batches.** Apply a documented direct effect to the eligible snapshot of the one map or both participants. Reuse typed protections and explicitly order simultaneous deaths and target decisions. Handle a legal area with no matching subset. [rules.js](../rules.js) `spellTargets` · [rules.js](../rules.js) `commitSpell` · [state.js](../state.js)

- Test target filtering and empty areas.
- Check ascending-space death records, current versus maximum Health, and duplicate affinity matches.
- Confirm exactly one spell payment and board refresh per batch.

**Bank income, compulsory losses and share operations.** Reuse public counts for deterministic gains, qualified lap changes, lap-healing exclusions and bank transfers. Apply source-specific theft caps, forced sales and persistent share price changes. Route scoped compulsory spell losses through the shared insolvency flow. Keep advanced combat obligations and status-driven revenue in their later increments. [rules.js](../rules.js) `lapPayment` · [rules.js](../rules.js) `processArrival` · [shares.js](../shares.js) `deriveShareMarket` · [economy.js](../economy.js) `deriveEconomy`

- Test exact rounding, live wallet caps, unit versus value formulas and no compensation for destruction.
- Check actual qualifying Base income and status expiry ordering.
- Verify no extra Base victory or double payout.

**Public hand operations and ordinary card return.** Reuse the public hand and spent zones for bounded selections, replacement and return. Use correct identity at return, full-hand ordering and uniform deck insertion where applicable. Budget simple random hand choices separately from hidden pile inspection. [rules.js](../rules.js) `spellTargets` · [rules.js](../rules.js) `commitSpell` · [combat.js](../combat.js) `settleCombat` · [opening-deal.js](../opening-deal.js)

- Cover six-card hand, card instance uniqueness and removal of one versus all selected copies.
- Test automatic return ordering and preserved unselected pile order.
- Confirm no profile or fixed recipe mutations.

**Card-effect draws and renewal.** Route explicit draws, fixed-pattern hand redraws and full recipe renewal through reusable transitions. Apply the card-specific no-mid-effect-refill and owner-choice overflow rules. Give the relevant target the existing hand discard decision without advancing phase early. [rules.js](../rules.js) `beginTurn` · [rules.js](../rules.js) `discardCard` · [opening-deal.js](../opening-deal.js) `buildDrawPile`

- Test empty and short piles, no refill for partial effect, and full immutable-template renewal.
- Exercise overflow or blocked choice for each participant.
- Verify order and RNG are stable in previews and cancellation.

**Named ordinary copies and placement.** Create explicit ordinary IDs already verified for match use, with fresh instance identity and the prescribed destination and affordability checks. Suppress ordinary entry Status and Quick action on spell placement. Apply six-card hand behavior to created copies. [opening-deal.js](../opening-deal.js) `expandRecipe` · [rules.js](../rules.js) `checkSummonSite` · [rules.js](../rules.js) `checkDeployment`

- Test vacant land, restricted terrains, no legal position and a full hand.
- Verify each named target is supported and ordinary.
- Confirm exact randomness over legal destinations and unchanged collection.

**Shared destruction count and simple provenance.** Record one destruction per eligible board creature or committed combatant. Preserve the history while maintaining a separately resettable shared counter. Record the permanent identity, source, controller, position and pre-death stats. Ash Tribute uses the resettable count. Death Bounty uses spell or activation provenance. B1 added hostile pre-strike source attribution. [Destruction ledger](../destruction.js) · [Combat settlement](../combat.js) · [Spell commitment](../rules.js)

- Exercise shared count reset and pre- versus post-death stats.
- Cover simultaneous ordering and deploy/assist/hand/voluntary-release exclusions.
- Check combat-source attribution for Bounty and exclude ordinary returns.

### 5. Add shared statuses and rule gates

| Shared mechanic | Needed by in the audit | Activated | Complexity / interaction risk | Depends on |
| --- | ---: | ---: | --- | --- |
| Scoped status slots and clocks | 74 | 19 | Medium / High | Single-target spell parameters |
| Target, Health, toll, level, invasion and action gates | 48 | 29 | Medium / High | Scoped status slots and clocks, Permanent board stats and ordinary land effects, Deployment prerequisites and chosen discards |

**Scoped status slots and clocks.** A shared lifecycle manages one player slot, one occupied-territory slot, and the independent Crystal Circuit lock. Round expiry uses the applying turn's phase. Next-roll, Base, next-complete-turn and event expiration use their own boundaries. Named cleansing, movement, exchange, destruction and ownership transfer use the same slots. [Status lifecycle](../shared-status.js) · [Spell registry](../status-spell-effects.js) · [Rival public state](../rival-public.js) · [Game presentation](../ui.js)

- Check phase timing under both turn orders and status replacement.
- Check entry, move, exchange, transfer and consuming trigger.
- Verify preview, status labels and Rival public projection.

**Target, Health, toll, level, invasion and action gates.** Target legality, automatic effect negation, typed Health mutation, level changes, invasion, deployment and equipment checks share the authoritative rule paths. The settlement pipeline quotes tolls after combat and credits Toll Share once. Remote command expands the normal command’s reach and uses the normal action limit. Checkpoint Pass sets the existing clearance markers for the next qualifying Base arrival. [Target and Health protections](../status-protections.js) · [Rule gates](../status-rule-gates.js) · [Economy](../economy.js) · [Destruction](../destruction.js) · [Complete activation roster](CARD_IMPLEMENTATION_STATUS.md#prompt-33d-activation)

- Cross-check single versus area targeting, explicit cleansing and multi-component changes.
- Test movement/hand invasion, collateral life changes, replacement and toll rounding.
- Use the same gate for previews and actual effects.

### 6. Expand move, arrival and command options

| Shared mechanic | Needed by | Unlocked here | Complexity / interaction risk | Depends on |
| --- | ---: | ---: | --- | --- |
| Zero results and bounded transport | 15 | 8 | Medium / High | Fixed positive dice and roll duration, Single-target spell parameters |
| Direction changes and bounded stops | 5 | 3 | Medium / Medium | Zero results and bounded transport, Scoped status slots and clocks |
| Reusable targeted activations and remote commands | 62 | 26 | Medium / Medium | Permanent board stats and ordinary land effects, Scoped status slots and clocks, Target, Health, toll, level and invasion gates |
| Bounded creature movement ranges | 11 | 8 | Medium / High | Reusable targeted activations and remote commands, Zero results and bounded transport |

The 42 remaining projected cards plus Cutthroat, Storm Lord and Rune Mage are active. All Roll 1, Checkpoint Pass, Far Command and Quick Command shipped in Increment 5. The route primitives also support Brass Owl's choice and Snare Beetle's status once their normal-entry dependencies are ready. [Actual activation roster](CARD_IMPLEMENTATION_STATUS.md#prompt-33e-activation)

**Zero results and bounded transport.** Unify current-space, route, and simple transport arrival plans. Resolve each destination once, keep forced other-turn relocation separate, and use circle distance with explicit nearest ties. Skip a roll only when the card says so and keep the established Exchange access override. [rules.js](../rules.js) `commitRoll` · [rules.js](../rules.js) `stepMovement` · [rules.js](../rules.js) `processArrival` · [session.js](../session.js)

- Test zero at Base, checkpoints, own/vacant/enemy land and Exchange.
- Test caster versus non-caster transport, nearest ties, turn phase and command options.
- Check no double income, relocation toll, replay or stale animation callback.

**Direction changes and bounded stops.** Use authoritative route options for next-move reversal or direction choice and a documented in-route stop. Separate chosen direction, final roll total and persisted movement direction. Carry stop consumption and relevant status into the public state. [rules.js](../rules.js) `traverse` · [rules.js](../rules.js) `stepMovement` · [movement-status.js](../movement-status.js) · [rival-evaluator.js](../rival-evaluator.js)

- Test reversed wraparound, direction choice, interrupted routes and stop consumption once.
- Verify modifier expiration and movement animation use the committed route.
- Check Rival forecast of both directions and fixed results.

**Reusable targeted activations and remote commands.** Build on the remote eligibility shipped in Increment 5. Register card-specific command costs and target kinds, reusing the bounded board, hand, movement status and economy effects. Drive options and effective command reach from a shared quote. Retain ownership, once-per-command timing and exact cash payment. [rules.js](../rules.js) `planCommand` · [territory-view.js](../territory-view.js) `territoryCommandOptions` · [rival-candidates.js](../rival-candidates.js)

- Test ownership, same-turn action count, stale selection, empty target set and pass/cancel.
- Test both participants and command-specific render feedback.
- Confirm paid activated movement does not pay original deployment cost or create a landing toll.

**Bounded creature movement ranges.** Generate allowed areas or edge distances for established creature move and invasion actions. Apply the card’s affinity, ownership, vacancy and invasion filters and preserve status cleanup and origin reset. Include legal movement ranges in UI and Rival candidates. [rules.js](../rules.js) `planCommand` · [combat.js](../combat.js) `describeMovementCombat` · [territory-view.js](../territory-view.js)

- Test edge counting through special spaces where explicitly granted, forbidden endpoints and origin/destination changes.
- Verify movement combat ownership and hand return, no token movement or toll.
- Check defensive and Safe Haven constraints.

### 7. Wire entry actions, global gates and price rules

| Shared mechanic | Needed by in the audit | Activated | Complexity / interaction risk | Depends on |
| --- | ---: | ---: | --- | --- |
| Normal entry status and Quick action | 18 | 14 | Medium / High | Reusable targeted activations and remote commands, Bounded creature movement ranges, Scoped status slots and clocks |
| Narrow deployed-source gates | 15 | 7 | Medium / Medium | Snapshot combat formulas and B/S/T/L Health, Reusable targeted activations and remote commands, Ranked initiative, Direction changes and bounded stops |
| Base-expiring price and narrow global cost modifiers | 3 | 3 | Medium / High | Deployment prerequisites and chosen discards, Scoped status slots and clocks, Narrow deployed-source gates |

**Normal entry Status and Quick action.** Normal hand summons and exchanges and successful landing invasion captures apply the creature's printed Status and can offer one command at the new territory. The session resumes the original turn after the immediate command or decline. [Entry hooks](../entry-actions.js) · [Rules](../rules.js) · [Session](../session.js)

- Test entry routes, legal no-target and cancellation.
- Prove no duplicate actions after replay or rerender.
- Confirm no normal entry trigger for movement, generated forms or later replacements.

**Narrow deployed-source gates.** The shared census supplies turn-start draws, spell and activation damage reduction, deployment requirements, command restrictions, normal-roll distributions, land protection, and combat rank and stat auras. Continuous gates read the current board. Combat bonuses and ranks use the preparation snapshot. [Deployed effects](../deployed-effects.js) · [Combat preparation](../combat-preparation.js) · [Movement status](../movement-status.js)

- Test two copies, vacant or suppressed sources and previous phase versus current state.
- Verify scope to own or either player and interactions with ordinary restrictions.
- Check source removal and Rival forecast.

**Base-expiring price and narrow global cost modifiers.** Deployment, spells, equipment and Creature assist use a shared quote. It applies Tithe Stone and Double Cost together, rounds once and then applies the Free Summons waiver to qualifying deployments. Printed crystal cost remains available for card references and eligibility predicates. [Card pricing](../card-costs.js) · [Equipment](../equipment.js) · [Status clock](../shared-status.js)

- Check every hand-play path, simultaneous multipliers, duration expiry and preview revalidation.
- Test higher-cost eligibility including equality, two Tithe sources, and a 0 C quote with outstanding prerequisites.

### 8. Complete bounded combat follow-ups

| Shared mechanic | Needed by | Unlocked here | Complexity / interaction risk | Depends on |
| --- | ---: | ---: | --- | --- |
| Bounded combat follow-ups | 26 | 25 | Medium / High | Consecutive attacks per opportunity, Bounded attack and defensive payloads, Permanent board stats and ordinary land effects, Public hand operations and ordinary card return, Target, Health, toll, level and invasion gates |

**Bounded combat follow-ups.** Immediate hooks handle positive physical-hit Attack changes, hand destruction and status application. The combat-end steps handle hostile statuses, regeneration, surviving creature and equipment effects, armed destruction, item returns and settlement. The reserved combat territory retains its level and status until the applicable effects finish. An off-turn draw uses the same owner-choice overflow path and can suspend the current battle continuation. [Combat rules](../combat.js) · [Session](../session.js)

- Test physical hit with zero damage, scroll exclusion and reply changes.
- Exercise survivor-only triggers, level/Health protection and current-versus-base changes.
- Check ordering with hand return, final capture and tolls.

### 9. Generalize economy obligations and the card-cost lifecycle

| Shared mechanic | Needed by | Activated here | Complexity / interaction risk | Depends on |
| --- | ---: | ---: | --- | --- |
| General debt, creditor and settlement events | 8 | 0 | High / High | Bank income, bounded theft and existing share operations, Shared destruction count and simple provenance |
| Extended card-cost and automatic protection ordering | 5 | 0 | Medium / High | Base-expiring price and narrow global cost modifiers, Target, Health, toll, level and invasion gates |

**General debt, creditor and settlement events.** Compulsory payments carry a frozen principal, explicit creditor, source event and continuation. Ordered obligations share the existing live share and territory valuations, liquidation rules and bankruptcy recovery. Combat queues obligations during its atomic resolution and presents any mandatory financial decisions at settlement. [Increment 9 completion report](INCREMENT_9_COMPLETION.md) · [Rules](../rules.js) · [Shares](../shares.js)

- Test zero wallet and zero assets, multiple debtors and mid-battle debt.
- Test mandatory losses versus theft, unpaid toll basis and bankruptcy recovery.

**Extended card-cost and automatic protection ordering.** Shared quotes and commitment support a final wider Free Casting override while still checking separate ownership and discard requirements. Protection checks distinguish target eligibility, effect prevention and automatic cancellation. Preview and Rival evaluation use the shared protection rules. [Card costs](../card-costs.js) · [Protection rules](../status-protections.js) · [Equipment](../equipment.js)

- Test own or opposing single-target effects, explicit cleansing exclusions, area effects bypass and stale quotes.
- Exercise multiple cost sources and free overrides.

### 10. Extend the ordered combat event pipeline

Implement in focused, dependency-ordered slices. First define strike, death and reserved-territory checkpoints and source attribution. Add the ordered attack responses through those checkpoints and route paid immunity to the shared obligation queue. Wire cross-phase status hooks at their documented checkpoints, then add the original-source equipment conflict stage before stat preparation. Verify combinations and enable cards only after their complete behavior passes. [Increment 10 implementation sequence](INCREMENT_9_COMPLETION.md#increment-10-implementation-sequence)

B1 activates 23 candidates from the ordered-event group, Headsman and Banshee from the status group, and Gravestone ahead of Increment 12. B2 activates the nine defensive response candidates and Timed Bounty. B3 activates the eight remaining status candidates. B4 activates all 11 equipment candidates. B5 activates Rakshasa and Tithe Pike with resumable controller choices, completing 56 of the 59 original candidates. C5 completes the three carried candidates with Ancient Bones, Rat Bones and Ashbird. [Increment 10 reconciliation](INCREMENT_10_COMPLETION.md#final-increment-10-reconciliation-after-c5) · [Coverage](catalog/implementation-coverage.json)

| Shared mechanic | Needed by | Original candidates | Active through C5 | Complexity / interaction risk | Depends on |
| --- | ---: | ---: | ---: | --- | --- |
| Ordered hit, death, victory and after-combat events | 55 | 29 | 29 | High / High | Bounded combat follow-ups, Shared destruction count and simple provenance |
| Reflection, absorption and status-only scrolls | 11 | 9 | 9 | High / High | Ordered hit, death, victory and after-combat events, General debt, creditor and settlement events |
| Cross-phase status triggers and suppression | 12 | 10 | 10 | High / High | Ordered hit, death, victory and after-combat events, Extended card-cost and automatic protection ordering, Scoped status slots and clocks |
| Ordered equipment conflicts and permission checks | 14 | 11 | 11 | High / High | Ordered hit, death, victory and after-combat events, Bounded attack and defensive payloads |
| Reserved territory changes during combat | 1 | 0 | 0 | Medium / High | Ordered hit, death, victory and after-combat events, Permanent board stats and ordinary land effects, Target, Health, toll, level and invasion gates |

**Ordered hit, death, victory and after-combat events.** B1 records physical and numerical scroll damage totals, reserves qualifying Hit effects and confirms deaths in ordered batches before defeat and victory effects. B2 records terminal reflection and recoil attribution and pays Timed Bounty at each qualifying death checkpoint. B5 validates and applies each controller choice at its suspended victory event before resuming the rest of combat. [Combat rules](../combat.js) · [Destruction records](../destruction.js) · [Settlement](../rules.js)

- Cover valid hits, terminal packets, healing rescue and double strikes.
- Exercise simultaneous defeats, revenge, self-destruction, suppression, surviving events, origin reservation and toll.
- Verify sequential controller decisions, current-slot sources, event-time affinities and the use of mutated share values in settlement.

**Reflection, absorption and status-only scrolls.** The per-strike resolver applies the first matching tier in the GDD response order. The confirmed paid-tier ruling selects Ferryman at 2 C per prevented point when Paid Shield also qualifies. Terminal reflected damage consumes T then B at the same strike checkpoint and shares the established destruction ledger. Sleep Scroll and D3's Scatter Scroll connect independently of numerical damage. [Defensive response rules](RULES_OVERRIDES.md#defensive-responses) · [D3 relocation](RULES_OVERRIDES.md#structural-movement-displacement-and-spell-phase-combat) · [Shared obligations](../obligations.js)

- Test odd splits, reflected numeric/status payloads, two mirrors, scroll immunity and paid versus free immunity.
- Verify no recursive hit, reflection or recoil events and correct settlement on simultaneous death.

**Cross-phase status triggers and suppression.** B3 applies Paralysis and Confusion through the shared status slot. It reuses terminal recoil and its self-destruction attribution. Bare Knuckles and eligible Sea Monk suppress combat effects during preparation and at later event boundaries. The effect-free state can persist after a later form change. [Shared statuses](../shared-status.js) · [Combat rules](RULES_OVERRIDES.md#cross-phase-statuses-and-combat-suppression)

- Check immune entry/structural effects and spell/ability protections.
- Test effect-free combat and new forms, Poison before regeneration, arming and per-hit recoil.
- Test phase consumption, target protections and replay.

**Ordered equipment conflicts and permission checks.** B4 resolves the original creature and equipment sources in the four-stage order. Typed slot operations retain each committed copy's identity and original cost. The shared preparation path applies current-slot protection, literal category filters, forced transfer and Blood Slime's permanent Health increase before equipment statistics. [Equipment legality](../equipment.js) · [Combat preparation](../combat-preparation.js) · [Equipment conflict rules](RULES_OVERRIDES.md#ordered-equipment-conflicts)

- Test two competing steal effects, destroyed source, item protecting itself, category scope and forced category override.
- Verify concealed choices and one payment, including replacements and final return.

**Reserved territory changes during combat.** Apply multiple land-changing events during the ordered death, victory and end phases, retaining reservation until outcome. Enforce level protections and derive the final owner, reset and toll after the ordered events. [rules.js](../rules.js) `completeInvasion` · [combat.js](../combat.js) `settleCombat` · [economy.js](../economy.js) `deriveEconomy`

- Test consecutive opposing level operations and the vacancy/capture transition.
- Check level limits and protections before each event.

### 11. Implement typed forms and replacement

C1–C2 implements temporary creature, player and equipment transformations on the typed identity lifecycle. C3 adds named evolutions, permanent preparation fusion and four permanent match-only forms. C4 implements ordered Hit transformations, Statue Tome's surviving wearer effect, Elder Mimic's controller selection and Petrify's board snapshot. C5 implements fresh revival and hand return at the confirmed-death checkpoint. C6 completes the finite lookups for Dragon Egg and Wall Shape. [C1–C2 activation](INCREMENT_11_COMPLETION.md#ordinary-activation) · [C3 activation](INCREMENT_11_COMPLETION.md#c3-ordinary-activation) · [C4 activation](INCREMENT_11_COMPLETION.md#c4-ordinary-activation) · [C5 activation](INCREMENT_11_COMPLETION.md#c5-ordinary-activation) · [C6 activation](INCREMENT_11_COMPLETION.md#c6-ordinary-activation)

| Shared mechanic | Needed by | Unlocked here | Complexity / interaction risk | Depends on |
| --- | ---: | ---: | --- | --- |
| Permanent and temporary transformations | 30 | 21 | High / High | Ordered equipment conflicts and permission checks, Cross-phase status triggers and suppression, Snapshot combat formulas and B/S/T/L Health |
| Named form generation and defeat replacements | 4 | 3 | High / High | Permanent and temporary transformations, Ordered equipment conflicts and permission checks, Ordered hit, death, victory and after-combat events |
| Bounded named transformation lookups | 2 | 2 | Medium / Medium | Permanent and temporary transformations |

**Permanent and temporary transformations.** Combat tracks entering and permanent definitions, the current form and effective affinity independently. C1–C2 establishes the temporary form order and cleanup. C3 handles permanent activation, fusion and surviving Flame Dragon reversion. C4 updates combat predicates at each eligible Hit, resets permanent Health before the next death checkpoint and applies board-based permanent transformations through the command and spell commitment paths. [Combat preparation](../combat-preparation.js) · [Combat settlement](../combat.js) · [Deployment rules](../rules.js)

- Test nested form ordering and nonrecursive Copycat snapshots.
- Check suppressed injury, permanent death, every exit and no accidental entry trigger.
- Verify permanent transformations ignore deployment-only requirements where specified.
- Reuse the B5 event continuation for documented form or affinity choices. Give each decision the authoritative entering, current and permanent identities its ruling needs. Verify the retained defeated-affinity snapshot before processing any replacement. [B5 continuation](INCREMENT_10_COMPLETION.md#b5-mechanics)

**Named form generation and defeat replacements.** C3 completes all five generated definitions and their named paths. Permanent generated forms retain their definition through hand returns and temporary combat cleanup. C5 adds revival and return after confirmed destruction and ordered defeat and victory consequences. Each battle side can receive at most one replacement, with eligible current-slot Bone Brooch before the innate effect. [Playable catalog](../playable-catalog.js) · [Opening deal](../opening-deal.js) · [Combat settlement](../combat.js)

- Verify the named generation paths, exact stable IDs and one assist consumption on fusion.
- Check fresh instance statistics, full-hand disposal, event-time effect eligibility, each side's replacement limit and final ownership and toll.

**Bounded named transformation lookups.** Dragon Egg samples once from its five validated endpoints on commitment. Wall Shape uses the actual board affinity and presents only the fixed results for a dual-affinity target's constituent affinities. Both transformations use the shared printed-stat reset and retain the original creature instance and land. [C6 verification](INCREMENT_11_COMPLETION.md#c6-verification) · [GDD named lookups](Power_Crystals_GDD_v1_2.md#b3-transformations-copies-and-generated-cards)

- Check exact ID membership, dual and Neutral creature affinity, a creature on terrain of another element and the unsupported-target activation gate.
- Verify no fallback to general random generation or an ordinary acquisition path.

### 12. Extend hand, deck and conditional action systems

D1 activates Foretell and Fate Cut. D2 activates Bone Mage, Void Horror and Seraph, and registers Chaos Blade (`card_256`) for explicit Rival recipes. Cutthroat (`card_194`), False Summons (`card_340`) and Gravestone (`card_319`) were activated earlier. D3 activates Pollen Swarm, Scatter Scroll, Cart Ride, Ambush and Nudge. Substitute remains on source hold. Seven Wishes (`card_482`) depends on D4's composed effects and menu. [D1–D2 completion](INCREMENT_12_COMPLETION.md) · [D3 completion](INCREMENT_12_COMPLETION.md#d3-structural-movement-and-spell-phase-combat)

| Shared mechanic | Needed by | Unlocked here | Complexity / interaction risk | Depends on |
| --- | ---: | ---: | --- | --- |
| Private inspection and ordered hidden-pile effects | 2 | 2 active | High / High | Card-effect draws and renewal, Public hand operations and ordinary card return |
| Cross-zone returns and removals | 6 | Three ordinary and one reserved Special active in D2, two ordinary active earlier | Medium / High | Private inspection and ordered hidden-pile effects, Ordered hit, death, victory and after-combat events |
| Spell-caused combat, displacement and structural board moves | 7 | Five ordinary active in D3, one source hold | High / High | Bounded creature movement ranges, Zero results and bounded transport, Permanent and temporary transformations |
| Multi-step spell choices and composed effects | 1 | 0 | High / High | Spell-caused combat, displacement and structural board moves, Extended card-cost and automatic protection ordering, General debt, creditor and settlement events, Deterministic one-map batches |

**Private inspection and ordered hidden-pile effects.** Foretell and Fate Cut expose up to six committed options to the caster. The validated operation transfers or destroys one stable instance and preserves the remaining order. Earlier Seek Card and False Summons retain their own grants. [Private choice rules](../rules.js) · [Public Rival state](../rival-public.js) · [Spell view](../spell-view.js)

- Test both controllers, short/empty piles and no future order leak.
- Check exact filtered selection, seeded RNG and no fabricated deck renewal.

**Cross-zone returns and removals.** Bone Mage uses the shared permanent death record. Void Horror removes matching hand and pile copies at the victory event. Seraph uses the combat exit and fresh-return operation. Chaos Blade replaces the current hand with a bounded effect draw before the next strike. Match mutations preserve the starting templates and player progress. [Destruction records](../destruction.js) · [Combat](../combat.js) · [Hand effects](../direct-hand-effects.js)

- Test simultaneous hand sweeps, known versus hidden information, duplicate IDs and exact returned form.
- Exercise pending overflow, copy provenance and empty zones.

**Spell-caused combat, displacement and structural board moves.** The shared movement operations validate endpoints and retain a Pollen Swarm original for the combat census. Cart Ride, Ambush and Nudge keep the active spell turn while their combatants use the common equipment, combat, overflow and settlement path. Scatter Scroll resolves its actual destination at the status-only strike and settles it with the reserved land. Ordinary toll still requires a token landing. [Creature movement](../creature-movement.js) · [Structural spells](../structural-spells.js) · [Combat](../combat.js) · [Session](../session.js)

- Preserve the original spell continuation and later board commands in new consumers.
- Exercise temporary form reversion, reserved land and the actual legal destination distribution.

**Multi-step spell choices and composed effects.** Combine the documented menus, nested target choices and outcome combinations through shared effects. Resolve one selected option, add typed cancellation and stale-target handling, and keep option-specific permissions explicit. [rules.js](../rules.js) `previewSpell` · [spell-view.js](../spell-view.js) · [rival-candidates.js](../rival-candidates.js)

- Begin D4 with the exact Seven Wishes menu and its per-option targets, eligibility and status scope. Reuse the spell choice, pricing and compulsory settlement paths for composed resolutions. [GDD Seven Wishes](Power_Crystals_GDD_v1_2.md#b5-seven-wishes)
- Exercise all seven choices and exact mixed targeting, costs and automatic protections.
- Test Rival option valuation, pending decisions, empty targets and one-time cost. Register the Special after the explicitly authorized Rival recipe and ordinary availability checks pass.

### 13. Finish shared global rules and cross-system cards

| Shared mechanic | Needed by | Unlocked here | Complexity / interaction risk | Depends on |
| --- | ---: | ---: | --- | --- |
| Global precedence and event-time suppression | 4 | 4 | High / High | Narrow deployed-source gates, Ordered hit, death, victory and after-combat events, Cross-phase status triggers and suppression, Spell-caused combat, displacement and structural board moves |

**Global precedence and event-time suppression.** Complete global effects that query living sources at event boundaries, suppress triggers, or restrict whole classes of actions. Deduplicate sources, make removal immediate where specified and apply the documented exceptions to both ordinary and effect-driven decisions. [rules.js](../rules.js) `enterPhase` · [combat.js](../combat.js) `prepareCombat` · [combat.js](../combat.js) `resolveCombat` · [rival-public.js](../rival-public.js)

- Test source destruction during phase, overlapping sources, revived source and suppression precedence.
- Check Before combat, Hit, victory, defeat and After combat eligibility separately.

### 14. Release complete general creature pools

| Shared mechanic | Needed by | Unlocked here | Complexity / interaction risk | Depends on |
| --- | ---: | ---: | --- | --- |
| Complete random transformation pools | 4 | 4 | High / High | Permanent and temporary transformations, Named form generation and defeat replacements |

**Complete random transformation pools.** Use explicit per-effect pools and uniform sampling, excluding current form where required and all Special IDs from the general pool. General random effects require the complete documented 244-ordinary-creature pool or an explicit user-approved temporary scope. Gate source activation on all eligible target definitions and any cyclic same-increment dependencies. [opening-deal.js](../opening-deal.js) `expandRecipe` · [playable-catalog.js](../playable-catalog.js) · [docs/Power_Crystals_GDD_v1_2.md](../docs/Power_Crystals_GDD_v1_2.md)

- Verify full ID equality, uniformity, finite dragon and wall lookups, and no unsupported or current result where prohibited.
- Test RNG isolation, creation without collection ownership and Special copy exceptions.

## Source decisions to resolve before activation

| Card | Open question |
| --- | --- |
| `card_38` Solitude Stone | Before enabling Solitude Stone, confirm whether and when non-summon placement and an exchange against its departing creature count for “same type as those already in play.” Apply explicit creation/evolution exceptions. |
| `card_70` Coal Golem | Confirm whose Fire territories count for the spell/activated destruction payout and at which snapshot. The separate combat bonus explicitly says the controller’s Fire territories. |
| `card_83` Pyre Hound | The physical half-damage interaction is explicit. Confirm whether the broad printed wording also modifies numerical scroll damage, which has its own GDD formula. |
| `card_438` Substitute | Confirm who chooses the incoming creature and whether substitution charges or waives the incoming creature’s crystal, ownership and discard requirements. The printed ability has no separate payment/selection clause. |

Established landing-only Exchange access, the 5,000-point victory threshold, current reward odds and existing Player deck constraints continue to govern the playable game. Route effects and new ordinary cards use those contracts. [Rules overrides](RULES_OVERRIDES.md)

## Preliminary list results

- The four preliminary Tier A creatures and all 13 numerical equipment candidates fit direct registration.
- Boarfolk, Giant Hunter and Quicksand Slime stay Tier B. Flame Giant, Marsh Troll, Marsh Hydra, Tide Giant, Holy Knight and Templar stay Tier C, including where they also need a shared combat predicate.
- Shell Drake, Ice Wall, Chameleon, Stone Figure and Pyre Hound stay Tier D. Pyre Hound has the scroll-scope hold above.
- Roll 5, Roll 2, Roll 3 and Roll 8 are Tier B. Roll 0 is Tier D because the engine and Rival also need current-space resolution.

## Complete Tier A–D list

This is the original 322-card ordinary plan and all 10 entries with separate availability. Increments 1–6 are active apart from the marked holds. Early releases retain their original row below when they were part of the original Tier A–D audit. A dagger marks a source hold. [Actual activation history](CARD_IMPLEMENTATION_STATUS.md)

### Increment 1 — Register direct additions

| ID | Card | Tier | Kind |
| --- | --- | --- | --- |
| `card_129` | Lizard Guard | A | Creature |
| `card_156` | Bone Dragon | A | Creature |
| `card_205` | Griffin | A | Creature |
| `card_206` | Cliff Harpy | A | Creature |
| `card_254` | War Axe | A | Item |
| `card_260` | Trebuchet | A | Item |
| `card_262` | Greatsword | A | Item |
| `card_266` | Arbalest | A | Item |
| `card_271` | Swift Rapier | A | Item |
| `card_277` | Frost Scroll | A | Item |
| `card_280` | Spear | A | Item |
| `card_287` | War Bow | A | Item |
| `card_294` | Flail | A | Item |
| `card_297` | Sunfire Scroll | A | Item |
| `card_299` | Plate Armor | A | Item |
| `card_304` | Scale Coat | A | Item |
| `card_322` | Forked Spear | A | Item |

### Increment 2 — Parameterize existing effects and finish play costs

| ID | Card | Tier | Kind |
| --- | --- | --- | --- |
| `card_40` | Templar | C | Creature |
| `card_56` | Thunder Lizard | C | Creature |
| `card_57` | Prism Wall | C | Creature |
| `card_78` | Flame Giant | C | Creature |
| `card_80` | Duelist | B | Creature |
| `card_122` | Quicksand Slime | B | Creature |
| `card_123` | Marsh Troll | C | Creature |
| `card_125` | Marsh Hydra | C | Creature |
| `card_142` | Tide Giant | C | Creature |
| `card_190` | Boarfolk | B | Creature |
| `card_208` | Giant Hunter | B | Creature |
| `card_219` | Holy Knight | C | Creature |
| `card_259` | Dueling Shield | B | Item |
| `card_272` | Stone Shield | B | Item |
| `card_273` | Flame Shield | B | Item |
| `card_284` | Giant Shield | B | Item |
| `card_291` | Lava Shield | B | Item |
| `card_292` | Lava Hammer | B | Item |
| `card_315` | Squall Shield | B | Item |
| `card_316` | Squall Spear | B | Item |
| `card_321` | Heavy Shield | B | Item |
| `card_324` | Giant Slayer | B | Item |
| `card_325` | Tide Shield | B | Item |
| `card_326` | Gale Shield | B | Item |
| `card_333` | Null Ray | D | Spell |
| `card_356` | Crystal Drain | B | Spell |
| `card_359` | Mirror Wealth | B | Spell |
| `card_366` | Land Bounty | B | Spell |
| `card_372` | Roll 5 | B | Spell |
| `card_378` | Ice Shard | B | Spell |
| `card_381` | Share Bounty | B | Spell |
| `card_390` | Roll 2 | B | Spell |
| `card_391` | Roll 3 | B | Spell |
| `card_393` | Roll 8 | B | Spell |
| `card_404` | Land Levy | B | Spell |
| `card_474` | Scald | B | Spell |
| `card_481` | Spark | B | Spell |

### Increment 3 — Expand deterministic combat preparation and attacks

| ID | Card | Tier | Kind |
| --- | --- | --- | --- |
| `card_24` | Chameleon | D | Creature |
| `card_33` | Dancing Blade | D | Creature |
| `card_34` | Flying Scroll | D | Creature |
| `card_35` | Floating Shield | D | Creature |
| `card_36` | Dancing Spear | D | Creature |
| `card_39` | Iron Golem | D | Creature |
| `card_42` | Ogre Chief | D | Creature |
| `card_55` | Siege Horse | D | Creature |
| `card_59` | Warlord | D | Creature |
| `card_60` | Underdog | D | Creature |
| `card_64` | Berserker | D | Creature |
| `card_67` | Cinder Titan | D | Creature |
| `card_83` | Pyre Hound † | D | Creature |
| `card_87` | Killer Bee | D | Creature |
| `card_89` | Magma Worm | D | Creature |
| `card_90` | Spell Lion | D | Creature |
| `card_97` | Flame Newt | D | Creature |
| `card_99` | Fire Mage | D | Creature |
| `card_102` | Coal Imp | D | Creature |
| `card_103` | Magma Dragon | D | Creature |
| `card_109` | Island Turtle | D | Creature |
| `card_114` | Bog Beast | D | Creature |
| `card_117` | Abyss Dragon | D | Creature |
| `card_118` | River Ooze | D | Creature |
| `card_128` | Huntress | D | Creature |
| `card_131` | River Dragon | D | Creature |
| `card_135` | Tide King | D | Creature |
| `card_137` | Leviathan | D | Creature |
| `card_141` | Veteran Knight | D | Creature |
| `card_144` | Shell Drake | D | Creature |
| `card_146` | Naiad | D | Creature |
| `card_147` | Ice Wall | D | Creature |
| `card_153` | Moss Giant | D | Creature |
| `card_154` | Gate Hound | D | Creature |
| `card_159` | Stone Sentinel | D | Creature |
| `card_170` | Mud Golem | D | Creature |
| `card_174` | Scaleback | D | Creature |
| `card_185` | Burrow Worm | D | Creature |
| `card_191` | Tiger Shifter | D | Creature |
| `card_203` | Thunderbird | D | Creature |
| `card_214` | Moth Fiend | D | Creature |
| `card_216` | Night Reaver | D | Creature |
| `card_217` | Hellsteed | D | Creature |
| `card_225` | Shade | D | Creature |
| `card_232` | Twinblade Guard | D | Creature |
| `card_233` | Whirlwind | D | Creature |
| `card_245` | Lava Spirit | D | Creature |
| `card_246` | Storm Spirit | D | Creature |
| `card_247` | Bronze Flock | D | Creature |
| `card_250` | Steam Ring | D | Item |
| `card_252` | Vital Blade | D | Item |
| `card_255` | Dust Ring | D | Item |
| `card_269` | Heavy Plate | D | Item |
| `card_275` | Guard Anklet | D | Item |
| `card_276` | Might Bracer | D | Item |
| `card_278` | Mist Potion | D | Item |
| `card_290` | Lava Armor | D | Item |
| `card_296` | Grey Cloak | D | Item |
| `card_298` | Stone Charm | D | Item |
| `card_300` | Prism Staff | D | Item |
| `card_305` | Dark Armor | D | Item |
| `card_309` | Smoke Lantern | D | Item |
| `card_311` | Shade Robe | D | Item |
| `card_313` | Squall Armor | D | Item |
| `card_314` | Rage Sword | D | Item |
| `card_320` | Twin Batons | D | Item |

### Increment 4 — Expand direct board, economy and hand effects

The table records the original candidates. Grave Lily and Soul Eater were enabled in Increment 3. Coal Golem remains on source hold. [Increment 4 activation and counts](CARD_IMPLEMENTATION_STATUS.md#newly-enabled-cards)

| ID | Card | Tier | Kind |
| --- | --- | --- | --- |
| `card_52` | Stone Figure | D | Creature |
| `card_69` | Lion Drake | D | Creature |
| `card_70` | Coal Golem † | D | Creature |
| `card_106` | Grave Lily | D | Creature |
| `card_111` | Blood Slime | D | Creature |
| `card_224` | Soul Eater | D | Creature |
| `card_258` | Returning Disc | D | Item |
| `card_310` | Echo Scroll | D | Item |
| `card_327` | Acid Storm | D | Spell |
| `card_330` | Market Boom | D | Spell |
| `card_331` | Rockslide | D | Spell |
| `card_338` | Steam Storm | D | Spell |
| `card_339` | Steal Gear | D | Spell |
| `card_343` | Meteor | D | Spell |
| `card_346` | Weaken | D | Spell |
| `card_348` | Smash Gear | D | Spell |
| `card_350` | Sap Strength | D | Spell |
| `card_352` | Decay | D | Spell |
| `card_353` | Giant Pox | D | Spell |
| `card_360` | Terrain Curse | D | Spell |
| `card_361` | Raise Land | D | Spell |
| `card_362` | Cull Copies | D | Spell |
| `card_367` | Bulk Up | D | Spell |
| `card_368` | Recall Weak | D | Spell |
| `card_369` | Land Harvest | D | Spell |
| `card_370` | Cantrip | D | Spell |
| `card_376` | Sell Shares | D | Spell |
| `card_377` | Blizzard | D | Spell |
| `card_379` | Windfall | D | Spell |
| `card_380` | Hidden Camp | D | Spell |
| `card_387` | Pale Fire | D | Spell |
| `card_398` | Ash Tribute | D | Spell |
| `card_399` | Land Shift | D | Spell |
| `card_401` | Blood Flies | D | Spell |
| `card_407` | Land Blight | D | Spell |
| `card_408` | Swap Stats | D | Spell |
| `card_411` | Vital Bloom | D | Spell |
| `card_426` | Market Slump | D | Spell |
| `card_427` | Seek Card | D | Spell |
| `card_430` | Blend Land | D | Spell |
| `card_431` | Luxury Ban | D | Spell |
| `card_433` | Mass Heal | D | Spell |
| `card_434` | Alms | D | Spell |
| `card_435` | Redraw | D | Spell |
| `card_436` | Rally | D | Spell |
| `card_440` | Deck Renewal | C | Spell |
| `card_445` | Mage Bane | D | Spell |
| `card_448` | Wither | D | Spell |
| `card_451` | Water Rite | D | Spell |
| `card_454` | Speed Bane | D | Spell |
| `card_456` | Raise Skeleton | D | Spell |
| `card_458` | Buyout | D | Spell |
| `card_459` | Peakfall | D | Spell |
| `card_460` | Erase Spell | D | Spell |
| `card_464` | Measure Life | D | Spell |
| `card_465` | World Storm | D | Spell |
| `card_467` | Steal Spell | D | Spell |
| `card_468` | Restore Stats | D | Spell |
| `card_470` | Land Trade | D | Spell |
| `card_473` | Fire Rite | D | Spell |
| `card_477` | Air Rite | D | Spell |
| `card_478` | Earth Rite | D | Spell |
| `card_479` | Draw Two | D | Spell |

### Increment 5 — Add shared statuses and rule gates

The original list includes Curse Tax, which shipped in Increment 4. Spell Guard, Toll Share, All Roll 1, Checkpoint Pass, Far Command and Quick Command moved forward into this release. [Actual activation roster](CARD_IMPLEMENTATION_STATUS.md#prompt-33d-activation)

| ID | Card | Tier | Kind |
| --- | --- | --- | --- |
| `card_6` | Beast Golem | D | Creature |
| `card_11` | Stone Giant | D | Creature |
| `card_17` | Gem Golem | D | Creature |
| `card_65` | Toll Imp | D | Creature |
| `card_68` | Ember Cat | D | Creature |
| `card_88` | Hex Cat | D | Creature |
| `card_93` | Flame Sylph | D | Creature |
| `card_160` | Rune Beast | D | Creature |
| `card_162` | Familiar | D | Creature |
| `card_173` | Wicker Doll | D | Creature |
| `card_220` | Winged Horse | D | Creature |
| `card_234` | Tangleweed | D | Creature |
| `card_328` | Terrain Break | D | Spell |
| `card_335` | Toll Lock | D | Spell |
| `card_336` | War Chant | D | Spell |
| `card_342` | Purge Curse | D | Spell |
| `card_351` | Land Lock | D | Spell |
| `card_355` | Lift Curse | D | Spell |
| `card_358` | Land Freeze | D | Spell |
| `card_364` | Dismiss | D | Spell |
| `card_365` | Hand Stipend | D | Spell |
| `card_373` | Half Toll | D | Spell |
| `card_383` | Heavy Toll | D | Spell |
| `card_385` | Curse Ward | D | Spell |
| `card_386` | Sanctum | D | Spell |
| `card_395` | Battle Fervor | D | Spell |
| `card_397` | Fever | D | Spell |
| `card_400` | Truce | D | Spell |
| `card_405` | Land Ward | D | Spell |
| `card_406` | Wild Form | D | Spell |
| `card_412` | Mass Life Ward | D | Spell |
| `card_414` | Terrain Bond | D | Spell |
| `card_419` | Safe Haven | D | Spell |
| `card_421` | Life Ward | D | Spell |
| `card_428` | Curse Fire | D | Spell |
| `card_441` | Stout Heart | D | Spell |
| `card_443` | Curse Tax | D | Spell |
| `card_449` | Summon Ban | D | Spell |
| `card_452` | Gentle Chant | D | Spell |
| `card_455` | Death Bounty | D | Spell |
| `card_469` | Guard Chant | D | Spell |
| `card_471` | Bonus Share | D | Spell |
| `card_472` | Lap Boost | D | Spell |

### Increment 6 — Expand move, arrival and command options

The table retains the original 46-card projection. All Roll 1, Checkpoint Pass, Far Command and Quick Command shipped in Increment 5. Cutthroat, Storm Lord and Rune Mage join the 42 remaining cards in the actual release. [Actual activation roster](CARD_IMPLEMENTATION_STATUS.md#prompt-33e-activation)

| ID | Card | Tier | Kind |
| --- | --- | --- | --- |
| `card_2` | Iron Dragon | D | Creature |
| `card_12` | Market Doll | D | Creature |
| `card_44` | Land Wraith | D | Creature |
| `card_66` | Ember Shell | D | Creature |
| `card_74` | Door Spirit | D | Creature |
| `card_75` | Hearth Spirit | D | Creature |
| `card_82` | Ash Imp | D | Creature |
| `card_84` | Pyre King | D | Creature |
| `card_85` | Ember Fiend | D | Creature |
| `card_86` | Queen Bee | D | Creature |
| `card_92` | Cinder Drake | D | Creature |
| `card_98` | Storyteller | D | Creature |
| `card_104` | River Beast | D | Creature |
| `card_113` | Page Moth | D | Creature |
| `card_126` | Water Horse | D | Creature |
| `card_134` | Shaman | D | Creature |
| `card_143` | Swamp Hexer | D | Creature |
| `card_150` | Lynx | D | Creature |
| `card_157` | Grove Nymph | D | Creature |
| `card_163` | Stone Dragon | D | Creature |
| `card_164` | Herbalist | D | Creature |
| `card_198` | Cloud Tinker | D | Creature |
| `card_202` | Bolt Tower | D | Creature |
| `card_207` | Sky Llama | D | Creature |
| `card_211` | Storm Dragon | D | Creature |
| `card_223` | Wind Steed | D | Creature |
| `card_231` | Raven Monk | D | Creature |
| `card_236` | Hexer | D | Creature |
| `card_237` | Sky Wyvern | D | Creature |
| `card_243` | Forge Giant | D | Creature |
| `card_332` | Reverse Step | D | Spell |
| `card_363` | Vacant Jump | D | Spell |
| `card_375` | Earth Jump | D | Spell |
| `card_382` | All Roll 1 | D | Spell |
| `card_388` | Roll 0 | D | Spell |
| `card_403` | Water Jump | D | Spell |
| `card_415` | Fire Jump | D | Spell |
| `card_420` | Checkpoint Pass | D | Spell |
| `card_423` | Air Jump | D | Spell |
| `card_429` | Snare | D | Spell |
| `card_437` | Swap Allies | D | Spell |
| `card_439` | Far Command | D | Spell |
| `card_457` | Long March | D | Spell |
| `card_461` | Quick Command | D | Spell |
| `card_463` | Waypoint Jump | D | Spell |
| `card_480` | Base Recall | D | Spell |

### Increment 7 — Wire entry actions, global gates and price rules

The initial projection below includes Mender, Goblin Chief and Watch Stone, which shipped in Increment 3. The remaining 24 are the Prompt 33F activation roster. [Final roster](CARD_IMPLEMENTATION_STATUS.md#prompt-33f-activation)

| ID | Card | Tier | Kind |
| --- | --- | --- | --- |
| `card_7` | Mender | D | Creature |
| `card_8` | Bounty Stone | D | Creature |
| `card_9` | Ward Stone | D | Creature |
| `card_10` | Brass Owl | D | Creature |
| `card_15` | Silence Stone | D | Creature |
| `card_20` | Gate Stone | D | Creature |
| `card_25` | Stride Stone | D | Creature |
| `card_26` | Tithe Stone | D | Creature |
| `card_27` | Bedrock Stone | D | Creature |
| `card_28` | Anchor Stone | D | Creature |
| `card_45` | Goblin Chief | D | Creature |
| `card_49` | Watch Stone | D | Creature |
| `card_62` | Raider | D | Creature |
| `card_77` | Spark Fairy | D | Creature |
| `card_101` | Land Broker | D | Creature |
| `card_127` | Snake Witch | D | Creature |
| `card_130` | Dreamkeeper | D | Creature |
| `card_140` | Salt Witch | D | Creature |
| `card_165` | Wayfarer | D | Creature |
| `card_167` | Sleepy Sloth | D | Creature |
| `card_169` | Healer Fungus | D | Creature |
| `card_177` | Shellback | D | Creature |
| `card_179` | Earth Shaper | D | Creature |
| `card_192` | Toll Badger | D | Creature |
| `card_200` | Snare Beetle | D | Creature |
| `card_344` | Free Summons | D | Spell |
| `card_476` | Double Cost | D | Spell |

### Increment 8 — Complete bounded combat follow-ups

The original appendix listed 23 candidates. Centaur Archer shipped in Increment 4 and Timed Bounty shipped in B2. The 21 remaining planned cards and four additional releases form the actual Increment 8 roster. [Actual roster](CARD_IMPLEMENTATION_STATUS.md#prompt-33g-activation) · [Deferred dependencies](INCREMENT_8_COMPLETION.md#remaining-catalog)

| ID | Card | Tier | Kind |
| --- | --- | --- | --- |
| `card_61` | Fire Demon | D | Creature |
| `card_71` | Summoner | D | Creature |
| `card_81` | Clay Golem | D | Creature |
| `card_110` | Gulp Whale | D | Creature |
| `card_120` | Mushroom | D | Creature |
| `card_121` | Gold Slime | D | Creature |
| `card_145` | Merman | D | Creature |
| `card_168` | Grove Warden | D | Creature |
| `card_188` | Poison Cap | D | Creature |
| `card_196` | Centaur Archer | D | Creature |
| `card_210` | Sapper | D | Creature |
| `card_215` | Doom Giant | D | Creature |
| `card_222` | Iron Eater | D | Creature |
| `card_228` | Temptress | D | Creature |
| `card_235` | Mist Stalker | D | Creature |
| `card_270` | Wither Needle | D | Item |
| `card_303` | Drain Ring | D | Item |
| `card_306` | Harvest Plow | D | Item |
| `card_337` | Hunger Curse | D | Spell |
| `card_394` | Bounty | D | Spell |
| `card_416` | Growth Curse | D | Spell |
| `card_422` | Mass Poison | D | Spell |
| `card_447` | Death Sentence | D | Spell |

### Separate availability

| ID | Card | Tier | Availability path |
| --- | --- | --- | --- |
| `card_29` | War Lion | D | Explicit Rival recipe only |
| `card_6_1` | Titan Golem | D | Named creation in increment 11 through `card_23_1`, `card_6` |
| `card_293_1` | Reed Stalker | Existing | Temporary combat form from Shape Belt (`card_293`) in C2 |
| `card_229_1` | Sword Queen | D | Named creation in increment 11 through `card_229` |
| `card_241` | Rain Nymph | D | Explicit Rival recipe only |
| `card_334` | Emberquake | B | Explicit Rival recipe only |
| `card_396` | Storm Insight | D | Explicit Rival recipe only |
| `card_442` | Half Ransom | C | Explicit Rival recipe only |
| `card_446` | Ember Treasury | B | Explicit Rival recipe only |
| `card_466` | Storm Ruin | D | Explicit Rival recipe only |

All 16 Special and generated availability classifications are indexed in the coverage report and the GDD. [Coverage report](catalog/implementation-coverage.json) · [GDD availability](Power_Crystals_GDD_v1_2.md#b1-special-cards)
