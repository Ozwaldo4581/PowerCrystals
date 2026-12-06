# Power Crystals — Project Notes

Design references are indexed in [docs/](docs/README.md).
Rules profile: **foundation_v0_1** (unchanged).

Each prompt entry describes the rules and verification at that checkpoint.

## Prompt 39 FINAL — Unified match rewards

Phase 39 starts from the merged Phase 38 FINAL revision `1cf3a95e048f7c004db4346c4c2e5ac14424c380`. Single-player and private PvP earn CR from the committed final Total Power at a rate of one CR per 100 points, rounded down. Normal victories also earn one unopened standard pack. A concession or incomplete match grants no reward, and the fixed Phase 35 victory payout is retired. The existing Crystal Shards balance now displays as CR.

The browser commits the reward, pack identity and match receipt together. The multiplayer Worker persists each authenticated seat's entitlement before delivery. The browser binds the reward to the profile used at readiness and acknowledges only once the profile transaction commits. [Completion and verification](docs/PHASE_39_COMPLETION.md) · [Windows deployment and recovery](multiplayer/README.md)

## Prompt 38 FINAL — Private online head-to-head

Phase 38 starts at the merged Phase 38A revision `af32f076652cfe155d6f30f04dd53138c75852b7`. Private PvP uses the production catalogue and shared rules with a two-human command runtime. A SQLite-backed Cloudflare Durable Object owns each room, commits gameplay, and sends each authenticated seat a tailored view. Versioned checkpoints preserve live decisions and replay a single suspended combat when the room wakes.

Both players use legal local saved decks. The room pauses when a player disconnects, allows either player to concede, and starts a fresh match when both agree to a rematch with ready decks. PvP leaves the local profile economy intact. [Architecture and verification](docs/PHASE_38_FINAL_COMPLETION.md) · [Worker operations](multiplayer/README.md)

## Prompt 37B — Multiple participant statuses and streamlined Turn Controls

Phase 37B starts from the Phase 37A merge at `c8fab5ab19292fe63ce78839b0d7b8ade9fc6c2f`. Each participant can hold a collection of distinct statuses with independent lifecycles. A successful application replaces only an identical status. Lift Curse and Storyteller clear all statuses within their existing participant scopes. Creature and territory mechanics still use a single status slot.

The participant panels show status counts and **Details** lists the effects, their sources and their deadlines. The center uses **Roll**, **Summon**, **Cast Spell**, **Territory**, **Pass**, and **End Turn**. Choose **Territory** for movement or another eligible territory command. Ordinary board actions and the second spell retain their independent allowances. [Rules](docs/RULES_OVERRIDES.md#phase-37b-participant-statuses) · [Completion and verification](docs/PHASE_37B_COMPLETION.md)

All 2,557 deterministic tests and 22 focused production workflows passed. The carried browser suites reported 544 passes and 12 historical failures, with one historical movement assertion corrected. All 860 randomized audit matches completed with zero invariant violations and zero unresolved decisions. All 16 repeat Phase 37B replays matched exactly. [Verification results](docs/PHASE_37B_COMPLETION.md#verification)

## Prompt 37A — Flexible post-roll actions

Phase 37A starts from the Phase 37 merge at `d4878697049152368333401de4fd633459f23623`. Either participant can now take an ordinary board action and cast their second spell in either order after resolving the landing. The allowances are independent and carry through mandatory continuations. **Pass** forfeits the optional actions that remain, and **End Turn** commits the handoff. The second-spell status clock runs once at the opening of the combined phase.

Turn Controls keep **Summon** and **Cast Spell** visible during the combined phase. The Inspector follows the selected card or territory. The Rival compares both action categories and can forecast one follow-up using public state. [Rules](docs/RULES_OVERRIDES.md#phase-37a-turn-and-spell-timing) · [Completion and verification](docs/PHASE_37A_COMPLETION.md)

All 2,539 deterministic tests, 33 layout checks and 15 focused production workflows passed. The Chromium regression matched Phase 37's 13 historical failures. All 280 historical comparisons matched, 16 Phase 37A replays reproduced exactly, and all 860 randomized audit matches completed with both action orders observed for each participant and zero invariant failures. [Verification results](docs/PHASE_37A_COMPLETION.md#verification)

## Prompt 37 FINAL — Second spell phase, action controls and HUD refinement

Phase 37 starts from merged PR #25 at `442022d3eb8212ddb1468895faa57d325969aff6`. Player and Rival receive their own spell window before movement and another after board actions. The rules retain each spell’s originating phase through extra casts and mandatory continuations. The Rival evaluates the two windows independently using the current public match state.

Turn Controls offer legal action categories independently of inspection. The Inspector shows actions for the selected card instance or territory. The hand uses direct card selection, including for a confirmed mandatory discard. Committed territory increases produce an actor-colored notification and a board highlight. Fixed-height participant panels give Wallet and Total Power more room alongside Details. [Rules](docs/RULES_OVERRIDES.md#phase-37-turn-and-spell-timing) · [Implementation and verification](docs/PHASE_37_COMPLETION.md)

All 2,499 deterministic cases, 33 layout checks and ten focused production workflows passed. The 32 carried Chromium suites matched the 13 historical failure IDs. All 264 legacy replays matched Phase 36, 16 two-phase replays reproduced exactly, and the 860 production-flow audit matches completed with zero failures. [Verification](docs/PHASE_37_COMPLETION.md#verification)

## Prompt 36 FINAL — Randomized boards and pre-match tokens

Phase 36 branches from merged PR #24 at `275653fab4169a33fb27f4dbd0a165ca47d3aeac`. Play Match and Rematch shuffle the twenty ordinary territory elements and keep the four special spaces in place. An animated coin flip reveals normal turn order, then each participant commits one token in reverse order. A conversion changes one eligible random territory, Skip adds 50 starting C, and the second placer can reroll the current terrain distribution.

Setup owns its own random stream. Both placements finish before deck shuffle, opening hands and the first normal turn. The selected Player recipe and profile identity are checked again at launch, and the share market is derived from the final territories. The fixed-board initializer remains available for historical fixtures and exact replay verification. [Completion and verification](docs/PHASE_36_COMPLETION.md) · [Setup rules](docs/RULES_OVERRIDES.md#phase-36-match-setup)

Verification passed 2,449 deterministic cases and 14 focused production browser scenarios. The 32 carried Chromium suites and the layout checks matched the Phase 35 failure identifiers. All 248 legacy replays matched exact Phase 35, and the 860 randomized audit matches completed without invariant failures. [Verified results](docs/PHASE_36_COMPLETION.md#verification)

## Prompt 35 — Booster packs and persistent economy

Phase 35 starts from merged Phase 34 `3fabc06e259a7eb9b95058d89908ab054f8c35ad`. The version 2 profile adds Crystal Shards, unopened standard packs, committed opening receipts and transaction identities. Version 1 migration preserves progress and starts the new balances at zero. A new profile starts with 200 CS and two packs. A Player victory grants 50 CS and one unopened pack. [Completion and verification](docs/PHASE_35_COMPLETION.md)

The title now links to Card Collection, Deck Management, Pack Store and Open Packs. Card Collection sorts and filters owned copies and can destroy surplus copies. Deck Management preserves recipes of any size, supports independent copies and uses the shared 50-card match legality check. The original production recipes carry forward. [Economy and deck rules](README.md#collection-and-deck-management)

## Prompt 34 FINAL — Complete card catalog

Phase 34 starts at merged D3 `3a1ecf1920781ab94d86005a1f25fba6c8f62e4f`. D4 adds Substitute and Seven Wishes. Increment 13 completes Hush Stone, Sanctuary Stone, Solitude Stone, Renewal Stone, Coal Golem and Pyre Hound. Increment 14 releases the four general transformation sources with all 244 eligible ordinary creatures and registers the eight remaining reserved Specials. [D4 implementation](docs/INCREMENT_12_COMPLETION.md#d4-substitute-and-seven-wishes) · [Increment 13](docs/INCREMENT_13_COMPLETION.md) · [Increment 14](docs/INCREMENT_14_COMPLETION.md)

The registry contains **471 ordinary collectibles**, five named match forms and eleven Specials for explicit Rival recipes. The original 50-card production recipes, version 1 profile and nine uniform victory draws remain the current rules. [Catalog reconciliation](docs/PHASE_34_FINAL_COMPLETION.md#catalog-reconciliation) · [Coverage](docs/catalog/implementation-coverage.json)

All 2,398 deterministic cases passed and the production build completed. Chromium matched D3's 18 regression and three layout failures, passed the carried smoke, 24 new desktop and mobile smoke checks and nine live Play Match checks. The 200 fixed-recipe and 48 obligation replays matched exact D3. The ordinary expansion audit passed 480 matches and observed all 244 general creature results across four sources. The reserved audit passed 180 matches across three explicit Rival recipes. [Final verification](docs/PHASE_34_FINAL_COMPLETION.md#verification)

## Prompt 34D3 — Increment 12 structural movement and spell-phase combat

D3 starts from merged PR #21 at `74e4bee8dac130ff7bc39146d2cc533a254589b0`. Pollen Swarm moves a distinct copy and retains its original. Cart Ride moves a caster-owned creature two spaces and returns the committed spell to its current pile. Scatter Scroll can displace a combatant through the ordered combat exit. Ambush and Nudge share the same remote combat continuation as Cart Ride, with equipment and mandatory decisions assigned to the combatants' controllers. The result and any compulsory settlement finish before the caster resumes their turn. [D3 completion](docs/INCREMENT_12_COMPLETION.md#d3-structural-movement-and-spell-phase-combat) · [D3 rules](docs/RULES_OVERRIDES.md#structural-movement-displacement-and-spell-phase-combat)

The D3 roster has **460 ordinary cards**, comprising 236 creatures, 76 items and 148 spells. The rarity totals are 167 Common, 152 Uncommon and 141 Rare. The five named forms and reserved Fire Lily and Chaos Blade bring the runtime catalog to 467 registrations. Substitute is the remaining ordinary Increment 12 source hold. Seven Wishes remains reserved for D4's composed effects and Special menu. [D3 roster](docs/INCREMENT_12_COMPLETION.md#d3-roster) · [Coverage](docs/catalog/implementation-coverage.json) · [D3 verification](docs/INCREMENT_12_COMPLETION.md#d3-verification)

## Prompt 34D1–D2 — Increment 12 private piles and cross-zone effects

D1–D2 starts at merged PR #20, `6230c95110469641a67a81f59b94d65da601ea03`. Foretell and Fate Cut use a controller-scoped choice after spell payment and applicable automatic protection. The authorized choice binds up to six exact current copies and preserves every unselected copy's order. Bone Mage copies the latest permanent destruction record. Void Horror removes exact definition matches at its surviving victory event. Seraph returns a fresh permanent copy through the combat exit, and reserved Chaos Blade replaces the opposing hand from the current draw pile. [D1–D2 mechanics](docs/INCREMENT_12_COMPLETION.md#shared-mechanics) · [Rules](docs/RULES_OVERRIDES.md#private-pile-choices-and-cross-zone-effects)

The ordinary roster now has **455 cards**, including 235 creatures, 75 items and 145 spells. It includes 166 Common, 151 Uncommon and 138 Rare cards. The runtime has 462 definitions with five named generated forms and the two reserved Specials, Fire Lily and Chaos Blade. Standard recipes, rewards and version 1 profiles retain their existing rules. Five ordinary structural movement and spell-combat candidates remain for D3, with Substitute separately on source hold. [Roster and remaining scope](docs/INCREMENT_12_COMPLETION.md) · [Machine-readable coverage](docs/catalog/implementation-coverage.json)

Catalog validation, the production build and all 2,146 deterministic tests passed. Chromium reproduced the 18 known regression and three known layout failures, and passed all 80 layered checks, 164 individual historical smoke checks across 162 groups, and 24 new desktop and mobile smoke checks. All 200 fixed-recipe replays and 48 obligation replays matched merged C6. The final expansion batches audited 480 matches and 5,454 battles, with committed effects for all five ordinary additions on both sides. [Verification](docs/INCREMENT_12_COMPLETION.md#verification)

## Prompt 34C6 — Increment 11 finite permanent transformations

C6 starts at merged PR #19, `455463c69c7e7b830f0fdd62df25d7b196392463`. Dragon Egg (`card_14`) pays 100 C and makes one uniform draw from the five documented dragons. Wall Shape (`card_475`) costs 80 C and uses the fixed Defensive form for the target's actual board affinity. The caster chooses one constituent on a dual-affinity target before committing. Both keep the permanent instance and territory, restore printed statistics and clear the old territory status. Rival forecasts score the same legal results on public state. [C6 report](docs/INCREMENT_11_COMPLETION.md#fifth-review--c6-exact-dragon-evolution-and-wall-shape) · [Rules](docs/RULES_OVERRIDES.md#finite-permanent-transformations)

Catalog validation, the Vite production build and all 2,002 deterministic tests passed. Chromium matched the 18 known regression and three known layout failures and passed all 80 layered combat checks, 154 individual historical smoke checks across 152 groups, and ten new desktop and mobile checks. All 200 fixed-recipe and 48 obligation replays matched merged C5. The two seeded batches audited 480 matches and 3,488 battles and observed both cards' committed effects for both participants. [C6 verification](docs/INCREMENT_11_COMPLETION.md#c6-verification)

Increment 11 closes with 29 ordinary additions since merged B5 and **450 ordinary cards** in play. The roster includes 232 creatures, 75 items and 143 spells, with 165 Common, 149 Uncommon and 136 Rare. All 59 original Increment 10 candidates, all five named forms and reserved Fire Lily are supported. The live catalog contains 456 total registrations. Eleven ordinary Increment 12 candidates remain, including Substitute on source hold, and Gravestone remains an early B1 activation. [Reconciliation](docs/INCREMENT_11_COMPLETION.md#final-increment-11-reconciliation) · [Increment 12 dependencies](docs/INCREMENT_11_COMPLETION.md#increment-12-dependencies)

## Prompt 34C5 — Increment 11 ordered defeat replacements

C5 starts from merged PR #18 at `32ae2dbd9422be2f49b7212af1cf12ca61de1610`. Ancient Bones, Rat Bones, Ashbird and Bone Brooch bring the ordinary catalog to **448 cards**, with 231 creatures, 75 items and 142 spells, and 165 Common, 148 Uncommon and 135 Rare. All five named forms remain match-only, and Fire Lily remains reserved for explicit Rival recipes. [C5 roster](docs/INCREMENT_11_COMPLETION.md#c5-ordinary-activation) · [Machine-readable coverage](docs/catalog/implementation-coverage.json)

The ordered combat checkpoint records confirmed death before eligible defeat and victory effects and up to one replacement per battle side. Bone Brooch takes precedence over innate revival or return. Board replacements start at printed statistics with clean status and equipment. Ashbird uses the forced fresh-card return, including automatic discard at hand capacity. The reserved territory settles from the final occupants and level. Ancient Bones and Rat Bones use zero toll as permanent occupants. [C5 lifecycle](docs/INCREMENT_11_COMPLETION.md#c5-replacement-lifecycle) · [Rules](docs/RULES_OVERRIDES.md#ordered-defeat-replacements)

Catalog validation and the Vite build passed. All 1,949 deterministic tests passed. Chromium passed all 80 carried layered checks, 138 individual historical smoke checks across 136 groups, and 16 new desktop and mobile smoke checks. It reproduced the 18 known regression failures and the three known layout failures. All 200 fixed-recipe and 48 obligation replays matched merged C4. The two expansion batches audited 5,348 battles in 480 matches and observed committed effects from all four C5 additions for both participants. [C5 verification](docs/INCREMENT_11_COMPLETION.md#c5-verification)

All 59 original Increment 10 candidates are active. Dragon Egg and Wall Shape are the remaining ordinary Increment 11 candidates for C6. [Reconciliation](docs/INCREMENT_10_COMPLETION.md#final-increment-10-reconciliation-after-c5) · [Remaining dependencies](docs/INCREMENT_11_COMPLETION.md#c5-remaining-dependencies)

## Prompt 34C4 — Increment 11 permanent Hit and board transformations

C4 starts from merged PR #17 at `62e43d5c8aa208f15965b475ded01fbbe96db51c`. Gorgon, Basilisk, Rat Charm and Statue Tome add permanent transformations to the ordered physical Hit queue. Statue Tome also transforms its surviving current wearer. Elder Mimic chooses among deployed creatures with the highest current permanent Max Health. Petrify applies a board-order area snapshot using permanent Max Health and commits one additional discard. [C4 rules and roster](docs/INCREMENT_11_COMPLETION.md#third-review--c4-permanent-hit-and-board-transformations) · [Rules](docs/RULES_OVERRIDES.md#permanent-hit-and-board-transformations)

The ordinary catalog now contains **444 cards** with 228 creatures, 74 items and 142 spells, and 163 Common, 147 Uncommon and 134 Rare cards. All five named forms are available in matches, and Fire Lily remains reserved for explicit Rival recipes. [Activation and coverage](docs/INCREMENT_11_COMPLETION.md#c4-ordinary-activation) · [Machine-readable coverage](docs/catalog/implementation-coverage.json)

Catalog validation, Vite and all 1,880 deterministic checks passed. Production Chromium kept the same 18 regression and three layout failures as C3, passed all 74 carried and six new layered checks, and passed 128 individual historical smoke checks across 126 groups plus ten new smoke checks. All 200 fixed-recipe and 48 obligation replays matched merged C3. Two seeded 240-match expansion batches audited 4,274 battles and observed committed effects from all six C4 additions for both participants across the batches. C5 is the next increment. [Verification](docs/INCREMENT_11_COMPLETION.md#c4-verification) · [Remaining dependencies](docs/INCREMENT_11_COMPLETION.md#c4-remaining-dependencies)

## Prompt 34C C3 — Increment 11 permanent evolution and Golem fusion

C3 starts from merged PR #16 at `9fe23b91bba6c46a054ce019066b648149eeb094`. Thirteen ordinary creatures bring the catalog to **438 cards** with 225 creatures, 72 items and 141 spells, and 163 Common, 144 Uncommon and 131 Rare cards. Twin Golem, Titan Golem, Flame Dragon and Sword Queen join Reed Stalker in match-only availability. [Activation and availability](docs/INCREMENT_11_COMPLETION.md#c3-ordinary-activation) · [Coverage](docs/catalog/implementation-coverage.json)

The permanent transformation operation handles ten named self evolutions, Bone Guardian's targeted Skeleton Guard transformation, three Golem fusion paths and Flame Dragon's surviving reversion. Fusion reads the eligible current assist after the original equipment opportunities and consumes that copy at its committed price. Combat keeps the entering definition and recorded terrain qualification through later form changes. Returned generated copies use their documented hand-use costs and prerequisites. [Rules](docs/RULES_OVERRIDES.md#permanent-evolution-and-golem-fusion) · [C3 completion report](docs/INCREMENT_11_COMPLETION.md#second-review--c3)

Catalog validation, the Vite production build and all **1,799 deterministic tests** passed. Chromium passed 524 regression, 23 layout, 68 inspection, four deployment and 74 layered combat checks, with the same 18 regression and three layout failures as merged C1–C2. The reconstructed 102 carried smoke groups and 24 new standalone checks passed on C3. All 200 fixed-recipe and 48 obligation replays matched. The two 240-match expansion batches audited 6,216 battles and exercised all 13 new ordinary cards for both participants. [C3 verification](docs/INCREMENT_11_COMPLETION.md#c3-verification)

## Prompt 34C C1–C2 — Increment 11 typed identities and temporary forms

C1–C2 starts from merged PR #15 at `0326c3de72a01e43f43e174d278a2ba58da4acdc`. Copycat, Ghoul, Shape Belt and Beast Form bring the ordinary catalog to **425 cards**, with 212 creatures, 72 items and 141 spells, and 157 Common, 141 Uncommon and 127 Rare cards. Shape Belt creates the temporary match-only Reed Stalker. Fire Lily continues to be available for explicit Rival recipes. [Activation and availability](docs/INCREMENT_11_COMPLETION.md#ordinary-activation) · [Coverage](docs/catalog/implementation-coverage.json)

Combat keeps the entering and permanent creature definitions, current combat form, current affinity and equipment sources distinct. Preparation resolves intrinsic, player and equipment forms in order. Cleanup uses exposed and suppressed Health on the surviving permanent creature. The first Increment 11 review covers C1–C2. The other 25 candidates require C3–C6 mechanics, including the three remaining original Increment 10 cards. [Transformation rules](docs/RULES_OVERRIDES.md#typed-combat-identities-and-temporary-forms) · [Verification and remaining work](docs/INCREMENT_11_COMPLETION.md#verification)

Catalog validation, the production build and all **1,680 deterministic tests** passed. Chromium reproduced B5’s 18 regression and three layout failures and passed 68 layered checks, 88 carried smoke checks and 14 new desktop and mobile smoke checks. All 200 fixed-recipe and 48 obligation replays matched merged B5. In the 480 audited expansion matches, both participants used all four ordinary additions and exercised the Reed Stalker path in both batches. [Verification results](docs/INCREMENT_11_COMPLETION.md#verification)

## Prompt 34B5 — Increment 10 resumable combat-time controller choices

B5 starts from merged PR #14 at `374d4420725297d1880ef37cf6070e8f3661a65d`. Rakshasa (`card_175`) and Tithe Pike (`card_281`) bring the ordinary catalog to **421 cards**, with 210 creatures, 71 items and 140 spells, and 156 Common, 140 Uncommon and 125 Rare cards. Both original 50-card recipes and reserved Fire Lily carry forward. [B5 activation](docs/INCREMENT_10_COMPLETION.md#b5-activation) · [Coverage](docs/catalog/implementation-coverage.json)

The session pauses at a mandatory victory choice and resumes that event after validation, including a Player choice during Rival's turn. Rakshasa destroys opposing units of one most-numerous share type. Tithe Pike halves one eligible market price for a defeated creature's affinity. Creature effects precede item effects, and later liquidation sees the changed quantities and prices. [B5 mechanics](docs/INCREMENT_10_COMPLETION.md#b5-mechanics) · [Rules](docs/RULES_OVERRIDES.md#combat-time-controller-choices)

B5 passed catalog validation, the Vite build and all **1,630 deterministic tests**. Chromium reproduced the 18 known regression failures and three layout failures and passed all 62 layered checks, all 80 carried smoke checks and eight new production smoke checks. All 200 fixed-recipe and 48 obligation replays matched merged B4. Both participants used both additions across the 480 audited expansion matches. [B5 verification](docs/INCREMENT_10_COMPLETION.md#b5-verification)

B5 brings the original Increment 10 candidate total to **56 of 59**. Ancient Bones, Rat Bones and Ashbird need Increment 11 replacement handling. Gravestone shipped early from Increment 12. [Verification and remaining dependencies](docs/INCREMENT_10_COMPLETION.md#b5-verification)

## Prompt 34B4 — Increment 10 ordered equipment conflicts

B4 starts from merged PR #13 at `b9ce8e3b69cccbb5c8f0a9f0d4debb0279257ab9`. The 11 ordinary additions bring the pool to **419 cards**, with 209 creatures, 70 items and 140 spells, and 156 Common, 139 Uncommon and 124 Rare cards. Both fixed 50-card recipes and the reserved Fire Lily registration carry forward. [B4 roster](docs/INCREMENT_10_COMPLETION.md#b4-activation) · [Coverage](docs/catalog/implementation-coverage.json)

- Combat keeps original equipment commitments and current slots separately. Creature Before combat effects resolve before the two original equipment sources. Current-slot protection and literal categories govern destruction, theft and forced gifting. Transfer keeps the same card copy, and final return and spending use the current controller. [Equipment rules](docs/RULES_OVERRIDES.md#ordered-equipment-conflicts) · [Combat preparation](combat-preparation.js)
- Blood Slime grows from the eligible surviving ordinary assist at its own Before combat stage. Combat preparation uses current equipment for stats and the original commitments for snapshot counts and costs. Priest adds a 50 C cleanse and Halo Scroll resolves its wearer-based critical in the existing numerical scroll pipeline. [B4 mechanics](docs/INCREMENT_10_COMPLETION.md#b4-mechanics)
- The Rival uses the same rules on hypothetical public loadouts. Committed playback shows revealed equipment, slot changes and settlement before manual Continue. All 200 fixed replays and 48 obligation matches matched merged B3. Both participants used every B4 addition across the two audited 240-match expansion batches. [Seeded verification](docs/INCREMENT_10_COMPLETION.md#b4-seeded-verification)

Catalog validation, the production build and all **1,586 deterministic tests** passed. Chromium reproduced the same 18 known regression failures and three layout failures. It passed all 48 carried layered checks, eight new layered checks, 60 carried targeted smoke checks and 20 new targeted desktop and mobile smoke checks. [B4 deterministic verification](docs/INCREMENT_10_COMPLETION.md#b4-deterministic-verification) · [B4 production checks](docs/INCREMENT_10_COMPLETION.md#b4-production-chromium)

B4 brings the original Increment 10 candidate total to **54 of 59**. Gravestone shipped early from Increment 12. Three held candidates need replacement handling and two need resumable combat-time controller choices. [Reconciliation](docs/INCREMENT_10_COMPLETION.md#b4-increment-10-reconciliation)

## Prompt 34B3 — Increment 10 cross-phase statuses

B3 starts from merged PR #12 at `a84e0cf85aa26f74e3208e3eac7577023c72c86d`. The eight releases bring the active ordinary pool to **408 cards**, with 204 creatures, 64 items and 140 spells, and 153 Common, 135 Uncommon and 120 Rare cards. [B3 roster and verification](docs/INCREMENT_10_COMPLETION.md#b3-cross-phase-statuses-and-combat-suppression) · [Coverage](docs/catalog/implementation-coverage.json)

- Paralysis uses the shared status slot and applies at equipment choice, ordinary activated abilities and combat events. The strike resolver preserves previously reserved same-hit effects and checks each subsequent attack opportunity. Riddle Sphinx applies Confusion and uses the existing recoil and lethal modifier attribution. [Cross-phase rules](docs/RULES_OVERRIDES.md#cross-phase-statuses-and-combat-suppression)
- Bare Knuckles and eligible Sea Monk apply effect-free combat. Permanent statistics, ordinary terrain and adjacency remain, and committed costs and mandatory settlement still apply. Timed Bounty's combat-status award is suppressed while the ordinary destruction ledger still records deaths. [Combat without abilities](docs/Power_Crystals_GDD_v1_2.md#combat-without-abilities) · [B3 mechanics](docs/INCREMENT_10_COMPLETION.md#b3-mechanics)
- Rival equipment and combat forecasts use the public status and suppression rules. Combat results show committed changes, skipped attacks and recoil before the existing manual Continue. [Rival forecast](rival-evaluator.js) · [Combat presentation](combat-view.js)

Catalog validation and Vite passed with **1,517 deterministic passes**. Chromium reproduced the 18 known regression failures and three known layout failures, and passed all 48 layered, 42 carried targeted and 18 new desktop/mobile targeted checks. All 200 fixed-recipe replays and 48 obligation and protection matches matched merged B2. Both participants played all eight additions in each of the two audited 240-match expansion batches. [B3 verification](docs/INCREMENT_10_COMPLETION.md#b3-verification)

## Prompt 34B2 — Increment 10 defensive responses

B2 starts at `9511aae1bdfc18ead412b9cc23c6a5f56e268a81`, the merged head of PR #11 on `main`. Nine defensive response cards and Timed Bounty bring the ordinary playable pool to **400** with 198 creatures, 64 items and 138 spells, and 153 Common, 130 Uncommon and 117 Rare cards. [B2 roster](docs/INCREMENT_10_COMPLETION.md#b2-activation) · [Coverage JSON](docs/catalog/implementation-coverage.json)

- Each strike resolves one ordered defensive response, including terminal reflection and conversion to Health. Sleep Scroll uses a status-only connection. Ordinary and reflected damage use the shared strike checkpoint and its reserved healing rules. [Defensive responses](docs/RULES_OVERRIDES.md#defensive-responses)
- Paid protection creates a compulsory bank obligation for the protected creature's controller even when the wallet is empty. Ferryman's 2 C per point takes precedence when Paid Shield also qualifies, as authorized for B2. The session uses the existing combat result acknowledgment and payment continuation. [B2 mechanics](docs/INCREMENT_10_COMPLETION.md#b2-mechanics)
- Timed Bounty grants 200 C once per opposing creature death attributed to the beneficiary's combat source. Terminal reflection identifies its controller, and terminal Confusion recoil identifies the recoiling controller. The sources that apply Confusion remain scheduled for B3. [Bounty attribution](docs/INCREMENT_10_COMPLETION.md#timed-bounty)

Catalog validation, the Vite build and all **1,443 deterministic tests** passed. Chromium repeated the 18 known regression failures and three known layout failures, and passed 48 layered combat checks, 38 carried-forward production smoke checks and four new live smoke checks. All 200 fixed-recipe replays and 48 obligation and protection matches matched merged B1. Both participants used all ten additions in each of the two audited 240-match expansion batches. [B2 verification](docs/INCREMENT_10_COMPLETION.md#b2-verification)

## Prompt 34B — Increment 10 B1 combat events

The first Increment 10 release adds 26 ordinary cards and brings the playable pool to **390**. The pool contains 194 creatures, 61 items and 135 spells, with 152 Common, 128 Uncommon and 110 Rare cards. Fire Lily has a reserved Rival-only definition. Both fixed recipes remain in use. [Activation roster](docs/INCREMENT_10_COMPLETION.md#ordinary-activation) · [Coverage JSON](docs/catalog/implementation-coverage.json)

- A combat death checkpoint confirms its batch in invader-then-defender order, resolves non-replacement defeat effects and then runs victory effects for surviving opponents. Successful physical hits reserve creature and item effects. Typed attack totals close before combat-end effects, and anti-regeneration checks the opponent's eligibility even at full Health. [Combat rules](docs/RULES_OVERRIDES.md#ordered-combat-events)
- Committed event frames show defeat, victory and anti-regeneration effects through the existing combat presentation. Public Rival forecasts enumerate eligible chance outcomes and include projected combat crystal and share changes. Combat settlement retains the landing and compulsory-payment continuations. [Completion report](docs/INCREMENT_10_COMPLETION.md#implemented-mechanics)
- Timed Bounty remains pending terminal damage and complete opposing-source attribution. The remaining Increment 10 work includes owner-choice victory effects, defensive responses, cross-phase suppression and original-source equipment conflicts. Replacements and forms require the scheduled Increment 11 work. [Remaining dependencies](docs/INCREMENT_10_COMPLETION.md#remaining-work)

All 1,363 deterministic tests passed. Catalog validation and the Vite build passed. Chromium reproduced 524 regression passes, the same 18 regression failures and the same three layout failures. All 28 layered combat and 38 targeted production checks passed. The 200 fixed-recipe matches reproduced the merged 34A gameplay records, and both participants used all 26 new ordinary cards across 480 audited expansion matches. [Executed verification](docs/INCREMENT_10_COMPLETION.md#verification)

## Prompt 34A — General debt, settlement and automatic protection

Increment 9 generalizes compulsory payments and their settlement, extends committed card prices and formalizes automatic protection timing. It adds zero cards to the 364-card ordinary catalog. The original fixed decks and version 1 profile carry forward. [Completion report](docs/INCREMENT_9_COMPLETION.md) · [Coverage JSON](docs/catalog/implementation-coverage.json)

- A compulsory payment records a frozen amount with the debtor, creditor, source event and continuation. Bank and participant payments share the existing liquidation and bankruptcy path. Asset values remain current at each sale. Combat obligations reach the financial decision flow after combat settles.
- The same card-cost and protection rules serve both participants. Free Casting provides a final zero-cost override for future cards with this effect. Spell Guard cancels one eligible single-target effect after payment. The existing decision panels show the creditor, source and outstanding amount. [Gameplay rules](docs/RULES_OVERRIDES.md#compulsory-obligations-and-automatic-protection)
- Coal Golem and Pyre Hound remain on source hold. Timed Bounty still needs source-controller attribution for eligible pre-strike combat deaths. Increment 10 covers the remaining ordered combat events, defensive responses, cross-phase statuses and equipment conflicts. [Increment 10 sequence](docs/INCREMENT_9_COMPLETION.md#increment-10-implementation-sequence)

The deterministic suite passed **1,258 tests**. Catalog validation passed and Vite built 171 modules. Chromium repeated 524 regression passes, the same 18 known regression failures and the same three layout failures. All 22 layered combat checks, 22 reconstructed baseline smoke checks and six new targeted production checks passed. All 200 fixed-deck matches reproduced the Prompt 33G normalized records and outcomes. The 48 obligation and protection matches passed the simulation audit. [Executed verification](docs/INCREMENT_9_COMPLETION.md#verification)

## Prompt 33G — Bounded combat follow-ups

Increment 8 adds 25 ordinary cards and brings the catalog to 364. The roster contains 21 planned additions and four earlier releases from Increment 10. Centaur Archer already shipped in Increment 4, and Timed Bounty still requires source attribution for pre-strike combat deaths. The new pool contains 175 creatures, 54 items and 135 spells, with 146 Common, 119 Uncommon and 99 Rare. Both fixed recipes, saved profiles and nine-card victory rewards carry forward. [Exact roster](docs/CARD_IMPLEMENTATION_STATUS.md#prompt-33g-activation) · [Coverage JSON](docs/catalog/implementation-coverage.json)

- Each qualifying physical hit resolves its bounded follow-up before the next attack. Combat end resolves hostile statuses, regeneration, surviving creature and equipment effects, armed destruction, and equipment returns before deciding the final territory and landing toll.
- Level and status changes use the reserved combat territory and final survivors. Off-turn draws can require the owner to discard and then continue the original battle. The combat view replays committed events and keeps manual dismissal.
- Coal Golem and Pyre Hound retain their source holds. Later increments cover general obligations, ordered combat events, transformations and revival, hidden-pile effects, and cross-system or random-pool rules. [Combat rules](docs/RULES_OVERRIDES.md#bounded-combat-follow-ups) · [Completion report and remaining catalog](docs/INCREMENT_8_COMPLETION.md)

The deterministic suite passed **1,221 tests**. Vite built 170 modules and catalog validation passed. Chromium repeated 524 passes, the same 18 regression failures and the same three layout failures. All 22 layered combat checks and 22 reconstructed targeted production smoke checks passed. The 200 fixed-deck replays matched the merged Prompt 33F normalized records, outcomes and ending reasons. The two 240-match expansion batches passed the audit, and each participant played all 25 additions across both batches. [Executed verification](docs/INCREMENT_8_COMPLETION.md#verification)

## Prompt 33F — Entry actions, global gates and card-cost modifiers

Increment 7 added all 24 ordinary cards projected in the latest coverage report. Mender, Goblin Chief and Watch Stone were in the original 27-card projection and shipped in Increment 3. Review of the complete catalog found no additional fully supported ordinary cards for this release. The 339-card pool has 158 creatures, 50 items and 131 spells, with 135 Common, 114 Uncommon and 90 Rare. Both original 50-card recipes, the saved profile format and nine-card victory rewards carry forward. [Exact roster](docs/CARD_IMPLEMENTATION_STATUS.md#prompt-33f-activation) · [Coverage JSON](docs/catalog/implementation-coverage.json)

- Normal hand summons, exchanges and successful normal invasion captures apply printed entry statuses and offer eligible Quick actions. A Quick command or decline consumes the immediate decision once. Its continuation honors any combat, debt or hand discard before normal progression.
- The active-source census supplies draw, damage, command, deployment, roll and territory gates. Combat stats and rank use the preparation snapshot. Card prices use printed cost, distinct active multipliers and a final Free Summons waiver. Previews, commitments and Rival decisions use the same quotes and public equipment selection stays concealed until reveal.
- Coal Golem and Pyre Hound remain on source hold. Timed Bounty still requires source-controller attribution for pre-strike combat defeats. Increment 8 covers bounded combat follow-ups. [Rules](docs/RULES_OVERRIDES.md#entry-actions-deployed-effects-and-prices) · [Deferred work and next increment](docs/INCREMENT_7_COMPLETION.md#deferred-cards-and-next-increment)

The deterministic suite passed **1,091 tests**. Vite built 167 modules and catalog validation passed. Chromium repeated 524 passes, the same 18 regression failures and the same three layout failures. The separate inspection, deployment and layered combat checks all passed. All 200 fixed-deck replays matched the merged Prompt 33E baseline after normalizing generated IDs and the new source-location metadata. The two 240-match expansion batches passed the audit with 0 and 2 Player wins. The exploratory Player and production Rival each used all 24 new cards across both batches. Focused scenarios covered every new card and its abilities for both participants. [Completion report and verification results](docs/INCREMENT_7_COMPLETION.md)

## Prompt 33E — Movement, arrival and command options

Increment 6 enabled 45 ordinary cards. All Roll 1, Checkpoint Pass, Far Command and Quick Command shipped in Increment 5. The release includes all 42 remaining projected cards plus Cutthroat, Storm Lord and Rune Mage. Cutthroat reuses destruction and hand return. Storm Lord reuses compulsory debt and combat preparation. Rune Mage reuses Spell Guard, spell-target immunity and Scroll Critical Hit. The 315-card pool contains 136 creatures, 50 items and 129 spells, with 127 Common, 102 Uncommon and 86 Rare. [Exact roster by card ID and mechanics group](docs/CARD_IMPLEMENTATION_STATUS.md#prompt-33e-activation) · [Coverage JSON](docs/catalog/implementation-coverage.json)

- Rolled routes share arrival processing with zero and direct transportation. A committed zero resolves the standing space once. A jump chooses among nearest destinations by circuit edges and skips intermediate arrivals. Casting Base Recall on the other participant relocates that token and expires applicable until-Base effects. The route records the continuing direction, temporary direction, die result and actual stopping point separately. Final landings determine Exchange access.
- Territory commands use the same quotes for legal destinations, player previews, Rival options and commitment. Activations use the printed cost and the existing territory action. Remote command widens eligible owned territories through the same command gate. Expanded creature movement applies terrain, vacancy, ownership and invasion rules before using the existing combat path. [Movement and command rules](docs/RULES_OVERRIDES.md#movement-arrival-and-commands)
- The original fixed recipes and profile records carry forward. Each Player victory still grants nine uniform draws with replacement from the full ordinary pool.

Coal Golem and Pyre Hound retain their source holds. Timed Bounty still needs pre-strike combat source attribution. Brass Owl and Snare Beetle wait for normal-entry Quick action and Status. Cart Ride and Nudge need spell-phase movement combat. Increment 7 covers entry actions, narrow deployed-source rules and price rules. [Deferred requirements](docs/CARD_IMPLEMENTATION_STATUS.md#coverage-totals) · [Next increment](docs/CARD_EXPANSION_PLAN.md#7-wire-entry-actions-global-gates-and-price-rules) · [Increment 6 completion report](docs/INCREMENT_6_COMPLETION.md)

### Executed verification

| Check | Passed | Failed |
| --- | ---: | ---: |
| Deterministic expansion tests | 965 | 0 |
| Chromium production regression runner, 32 suites | 524 | 18 |
| Separate layout | 23 | 3 |
| Separate inspection | 68 | 0 |
| Separate deployment costs | 4 | 0 |
| Layered combat at desktop and portrait sizes | 12 | 0 |
| Fixed-deck seeded matches, compared in Node and production Chromium | 200 | 0 |
| Seeded matches with temporary expansion decks | 480 | 0 |

Catalog validation verified the 487 master definitions, 367 indexed references, all 315 playable definitions, printed activation costs and both original recipes. The Vite 7.3.8 production build compiled 163 modules. Chromium reproduced each of the 18 known Prompt 33D regression failures and three layout failures. No uncaught page errors occurred. The existing manual checklists were outside the automated run.

Production browser smoke exercised Play, pass, roll, canceling and confirming concession, and Rematch at desktop and both mobile orientations. Twelve production smoke cases exercised Roll 0, a tied Waypoint Jump with checkpoint credit, Reverse Step, remote Bolt Tower activation, expanded Lynx movement and Long March at desktop and portrait sizes. Four isolated development fixture runs exercised direction selection and a Base victory that granted nine duplicate Roll 0 cards, preserving a pre-existing saved deck and reward history through reload.

The two fixed-deck batches finished at Base with 2 Player wins and 98 Rival wins at seed `20270701`, and 4 Player wins and 96 Rival wins at seed `4294967246`. Node and production Chromium agreed on every match record. Against clean Prompt 33D, 194 detailed match records matched and all 200 winners and termination reasons matched. The six differing trajectories first diverged when the Rival chose whether or which Sprint or Drag to cast.

The Increment 6 expansion simulations used six temporary 50-card recipes with 24 creatures, 8 items and 18 spells each. Every recipe carried five or six new creatures and two new spells. Each batch covered all 30 directed pairings with eight matches per pairing. The seeded Player coverage policy and the production Rival evaluator used the same legal action checks.

| Expansion seed | Matches | Player wins | Rival wins | Draws | New cards played by Player / Rival |
| --- | ---: | ---: | ---: | ---: | ---: |
| `20270701` | 240 | 3 | 237 | 0 | 45 / 45 |
| `4294967246` | 240 | 0 | 240 | 0 | 45 / 45 |

Both participants drew and played all 45 additions and fought with all 33 new creatures in both batches. Across both batches, the Player activated 26 of the 28 distinct new activation sources and the Rival activated 19. Each moved 29 distinct additions through ordinary creature commands. [Expansion simulation](scripts/simulate-expansion-e.mjs)

Focused deterministic scenarios exercise all 45 additions for both participants, including the activation and movement effects autonomous play skipped. The catalog suite also verifies earning every newly playable ID, including duplicates, selecting a saved deck that contains it and dealing it without changing the production Rival recipe. [Movement scenarios](scripts/expansion-movement-arrival.test.mjs) · [Activation scenarios](scripts/expansion-activated-abilities.test.mjs) · [Creature movement scenarios](scripts/expansion-creature-movement.test.mjs) · [Catalog eligibility](scripts/expansion-catalog.test.mjs)

### Increment 5 simulation investigation

The clean Prompt 33D reruns reproduced 4 Player wins and 236 Rival wins at seed `20270701`, and 1 Player win and 239 Rival wins at seed `4294967246`. Six temporary 50-card recipes each carried 24 creatures, 8 items and 18 spells, including two Increment 5 creatures and six Increment 5 spells. Earlier cards filled the remaining slots. Each batch ran eight matches for each directed pair of different recipes, alternating which participant received each recipe.

The seeded Player coverage policy casts a random legal spell 75% of the time, attempts a random legal invasion 72% of the time when available, prioritizes a random legal summon and samples eligible commands. The shipped Rival scores public outcomes for economy, territory and combat. In the clean fixed-deck run, the Player cast 1,629 spells, invaded 1,418 times and improved 626 territories. The Rival cast 709 spells, invaded 865 times and improved 1,345 territories. The Player entered liquidation 613 times and the Rival 116 times.

| Clean Prompt 33D recipe control | Player wins | Rival wins | Draws |
| --- | ---: | ---: | ---: |
| Production recipes | 6 | 194 | 0 |
| Production recipes swapped | 1 | 199 | 0 |
| Starter recipe on both sides | 1 | 199 | 0 |
| Rival recipe on both sides | 3 | 197 | 0 |

Each control ran 200 matches. All ended at Base and passed the simulation audits. The skew persisted with identical recipes, so the two expansion batches mainly measure a coverage-oriented policy facing a competitive evaluator. These checks found no gameplay defect accounting for the result. [Simulation policy](match-simulation.js) · [Increment 5 recipe generator](scripts/simulate-expansion-d.mjs)

## Prompt 33D — Shared statuses and rule gates

Increment 5 enabled 48 ordinary cards. Of the original 43 projected additions, Curse Tax shipped in Increment 4. All 42 remaining candidates are active. Six moved forward from later increments: Spell Guard, Toll Share, All Roll 1, Checkpoint Pass, Far Command and Quick Command. Scoped status slots and clocks unlocked 19 cards. Target, Health, toll, level, invasion and action gates unlocked 29. The 270-card pool contains 103 creatures, 50 items and 117 spells, with 115 Common, 88 Uncommon and 67 Rare. [Exact roster by card ID and mechanics group](docs/CARD_IMPLEMENTATION_STATUS.md#prompt-33d-activation) · [Coverage JSON](docs/catalog/implementation-coverage.json)

- Each participant and occupied territory has a single replaceable status slot. Land Lock has a separate area slot. The shared clock handles persistent statuses, fixed phase boundaries, actual rolls, Base arrival, the recipient’s next complete turn and one-shot events. Movement, exchange, return and destruction clear applicable territory statuses. Ownership-only transfers preserve status and its absolute expiry.
- Spell and activation selection gates distinguish single targets from area effects. Spell Guard consumes after commitment, and explicit cleansing can pass applicable targeting protections. Health, Max Health, healing, damage, permanent Attack and destruction use distinct mutation checks. Swap Stats resolves atomically when protected.
- Toll calculations combine multipliers before rounding. Settlement uses the final combat board and credits Toll Share from the amount actually collected, including partial bankruptcy. Level guards apply to commands and spells, and mandatory vacancy still resets the land. Truce, Safe Haven and Summon Ban restrict distinct movement and card-use paths. Remote command expands targeting for the normal command. Checkpoint Pass sets the existing clearance markers for the next qualifying Base arrival.
- Layered combat includes temporary player and territory modifiers, shared Wild Form rolls and terrain qualification. Rival previews use the same public duration and legality rules without accessing private draw order or consuming live randomness. The Inspector, participant details, spell previews and event log explain status source, timing, replacement and blocked actions.

Coal Golem and Pyre Hound remain on source hold. Timed Bounty (`card_394`) remains deferred because combat preparation deaths from effects such as Fever and Heavy Toll lack source-controller attribution. Death Bounty (`card_455`) pays on its separate spell or activated-ability destruction trigger. Roll 0, advanced movement and targeted activations continue in Increment 6. Normal-entry Status and Quick action, transformations, private deck inspection and ordered combat triggers retain their scheduled increments. [Deferred requirements](docs/CARD_IMPLEMENTATION_STATUS.md#coverage-totals) · [Next increment](docs/CARD_EXPANSION_PLAN.md#6-expand-move-arrival-and-command-options)

### Executed verification

| Check | Passed | Failed |
| --- | ---: | ---: |
| Deterministic expansion tests | 774 | 0 |
| Chromium production regression runner, 32 suites | 524 | 18 |
| Separate production layout | 23 | 3 |
| Separate production inspection | 68 | 0 |
| Separate production deployment costs | 4 | 0 |
| Layered combat view at desktop and portrait sizes | 12 | 0 |
| Fixed-recipe seeded matches, compared in Node and Chromium | 200 | 0 |
| Expanded test-recipe seeded matches | 480 | 0 |

Catalog validation checked all 487 master definitions and both original recipes. The Vite 7.3.8 production build compiled 158 modules. `git diff --check` passed. Chromium 156 reproduced the same 18 regression failures and three layout failures as the clean Prompt 33C baseline (`ffc1668`), with no uncaught page errors. The known regression failures remain in deck overflow, summons, commands, debt, combat presentation, Creature assist, movement status, token movement, collection, deck selection and audio. The three layout failures concern fitting the seventh hand slot and discard controls at 1280×720 and 1920×1080, and fitting the longer turn prompt at 1920×1080. Separate manual checklists were outside this run.

The 200 fixed-deck results matched Prompt 33C byte for byte in Node and the production browser runner. The two 100-match batches yielded 2 and 4 Player wins and 98 and 96 Rival wins. All matches finished at Base.

| Expansion seed | Matches | Player wins | Rival wins | Draws | Additions played by both |
| --- | ---: | ---: | ---: | ---: | ---: |
| `20270701` | 240 | 4 | 236 | 0 | 40 |
| `4294967246` | 240 | 1 | 239 | 0 | 41 |

Both sides drew all 48 additions in each batch, and both fought with all 12 creatures. The seeded Player policy played all 48 cards. The autonomous Rival played 41 across both batches. Land Lock, Land Ward, Mass Life Ward, Checkpoint Pass, Life Ward, Curse Fire and Stout Heart were played only by the Player policy. Focused seeded fixtures separately committed all 36 spells for both actors and deployed all 12 creatures for both actors with committed combat coverage. Those 96 scenarios verify costs, effects, instance identity and repeat-commitment behavior where applicable. [Simulation command](README.md#verification) · [Spell scenarios](scripts/expansion-status-spell-integration.test.mjs) · [Creature scenarios](scripts/expansion-status-creature-integration.test.mjs)

Production smoke checks exercised Play, Concede and Rematch at desktop and both mobile orientations. War Chant and Quick Command previews, cancellation, casts and status details passed at desktop and portrait sizes. An isolated development smoke used the existing victory test hook to grant exactly nine cards, including duplicates, and verified that a second claim granted no cards. It retained the existing saved deck, collection and prior reward history through reload, rejected an unavailable owned card and played a saved deck containing an acquired Increment 5 card.

## Prompt 33C — Direct board, economy and hand effects

Enabled 66 ordinary cards in Increment 4, including 4 creatures, 2 items and 60 spells. The playable catalog now contains 222 cards across 91 creatures, 50 items and 81 spells, with 95 Common, 70 Uncommon and 57 Rare. Centaur Archer, False Summons, Share Tax, Market Tax, Crystal Curse and Curse Tax moved forward from later increments. Both fixed 50-card recipes and the existing profile and reward format carry forward. [Exact roster by mechanics group](docs/CARD_IMPLEMENTATION_STATUS.md#newly-enabled-cards) · [Coverage JSON](docs/catalog/implementation-coverage.json)

- Permanent changes to Attack, Health, Max Health, level and terrain use reusable effect definitions. Area effects snapshot eligible creatures in space order and count each creature once, including dual-affinity matches. Max Health gains add the amount actually gained to current Health. Lethal changes use the shared destruction record. Raise Land can improve a vacant level-1 territory and that improvement carries into its next occupation.
- Market adjustments persist through territory changes. Compulsory spell losses freeze their amounts in turn order and use the same sales, releases and bankruptcy flow as tolls. Existing theft still stops at the victim’s wallet. Lion Drake grows on a completed lap and Stone Figure skips lap healing.
- Spell costs can include exact discard copies. Hand spells support theft, destruction, redraw, bounded draw-pile changes and immutable full-recipe renewal. Effect draws stop at an empty pile and can require a discard from either participant. Named placement uses fresh match instances. Combat item returns preserve the exact committed instance and applicable destination priority.
- Ash Tribute consumes a shared destruction count while keeping its historical provenance. Special and generated availability, Coal Golem, Pyre Hound, timed Bounty, and advanced status, combat and pile-inspection mechanics remain in their scheduled groups. Increment 5 is next for status slots and rule gates. [Expansion plan](docs/CARD_EXPANSION_PLAN.md#5-add-shared-statuses-and-rule-gates)

### Executed verification

| Check | Passed | Failed |
| --- | ---: | ---: |
| Deterministic expansion tests | 541 | 0 |
| Chromium production regression runner, 32 suites | 524 | 18 |
| Separate production desktop layout | 23 | 3 |
| Separate production desktop inspection | 68 | 0 |
| Separate production deployment-cost checks | 4 | 0 |
| Layered combat view at desktop and portrait sizes | 12 | 0 |
| Fixed-recipe seeded matches | 200 | 0 |
| Expanded test-recipe seeded matches | 480 | 0 |

Catalog validation and the 154-module Vite production build passed. The 18 Chromium regression failures and three separate layout failures reproduced the Increment 3 baseline. The manual browser checklists were outside this run.

The 200 fixed-recipe results matched the clean Increment 3 revision (`78c1ffc`) byte for byte. The production browser runner also matched all 200 fixed-recipe rows. The expanded simulations ran 240 matches from seed `20270701` and 240 from seed `4294967246`, using six rotating test-only recipes. The first batch ended with 4 Player wins and 236 Rival wins. The second ended with 1 Player win and 239 Rival wins. Both sides drew all 66 additions. The Player played all 66 and the autonomous Rival played 45 across the two batches. Both sides fought with each of the four added creatures and equipped both added items. The 120 focused seeded scenarios committed all 60 new spells for each participant and checked legal costs, repeat commitment rejection and match instance integrity. [Simulation command](README.md#verification)

The Chromium acquisition smoke used an isolated existing-format profile and a test-triggered victory. It verified the one-time nine-card grant, continued exclusion of unavailable IDs, and retained collections, saved deck IDs, selected deck and prior reward history through reload and deck editing. The live casting checks exercised Deck Renewal’s exact discard payment, 50 distinct fresh instance IDs from the saved recipe and Draw Two’s overflow discard and Move continuation. Neither cast changed the saved profile.

## Prompt 33B — Combat preparation and attacks

Enabled 70 ordinary cards in Increment 3, including 53 creatures and 17 items. The live catalog contains 156 cards across 87 creatures, 48 items and 21 spells, with 81 Common, 45 Uncommon and 30 Rare. Both fixed 50-card recipes and the existing v1 profile format remain in use. Nine-card victory packs sample uniformly with replacement from the 156 ordinary IDs. [Exact activation list](docs/CARD_IMPLEMENTATION_STATUS.md#prompt-33b-activation) · [Coverage JSON](docs/catalog/implementation-coverage.json)

- Combat setup snapshots deployment, hand counts, wallets, shares, destruction count and board census. The shared layer engine applies assignments and additions in source order. The live game resolves bounded setup rolls after equipment reveal, and the Rival enumerates their probabilities against public equipment alternatives.
- Entering affinity determines terrain qualification. Dual affinities support both membership and exact-set comparisons, and Grey Cloak's temporary Neutral affinity retains the already-qualified terrain Health. Combat separates exposed base, suppressed base, temporary and terrain Health. Survivors retain exposed plus suppressed Health up to permanent Max Health.
- First, ordinary and Last strike follow source precedence with invader-first ties. Attacks twice runs a second strike in the same opportunity only while both combatants remain alive. Numerical scrolls replace eligible strikes. Equipment payment and consumption occur once per combat. The committed record drives playback, audio and replay.
- Five cards moved forward. Mender, Goblin Chief and Watch Stone reuse the deployed combat snapshot. Grave Lily and Soul Eater read the existing destruction history at setup. Warlord's explicitly named invaders are eligible after vacating land when the granting Warlord is still deployed. Gate Hound bans the Scroll item category and can use Flying Scroll as a supporting creature under its written transfer rule.
- Coal Golem and Pyre Hound remain on source hold. Roll 0, Deck Renewal, combat status spells, ordered Hit and defeat effects, and transformations remain on their planned increments. Special and generated availability remains separate. [Expansion plan](docs/CARD_EXPANSION_PLAN.md)

### Executed verification

| Check | Passed | Failed |
| --- | ---: | ---: |
| Deterministic expansion tests | 274 | 0 |
| Chromium production regression runner, 32 suites | 524 | 18 |
| Separate production desktop layout | 23 | 3 |
| Separate production desktop inspection | 68 | 0 |
| Separate production deployment-cost checks | 4 | 0 |
| Layered combat view at desktop and portrait sizes | 12 | 0 |
| Fixed-recipe seeded matches | 200 | 0 |
| Expanded test-recipe seeded matches | 360 | 0 |

Catalog validation and the 150-module Vite production build passed. The 18 regression failures and three layout failures reproduced the Prompt 33A baseline. The new regression pass covers dual-affinity filtering. All 200 fixed-recipe results matched the clean merged Prompt 33A revision (`59ad64b`). A separate differential check matched initiative, attacks, survival, Health pools and regeneration across 133,280 prior-catalog matchups.

The expanded simulations used four rotating test-only decks and 120 seeds each starting at `20270701`, `4294967246` and `31720271`. The batches ended with 7, 5 and 5 Player wins and 113, 115 and 115 Rival wins, respectively. All 70 additions were drawn and played by both participants across the batches. Every new item was equipped by both sides and every new creature fought. River Dragon fought only for the Player in these batches. A separate deterministic Rival encounter verified its share-based combat and pre-strike Health calculation. [Simulation command](README.md#verification)

Chromium smoke checks covered Play, concession, rematch and an isolated Prompt 33A profile. A test-triggered victory granted the new cards exactly once and retained the earlier reward record. A saved deck used the acquired Twinblade Guard in the live combat flow and paid for Fire Scroll once for two strikes. The standalone layered combat checks exercised hidden setup rolls, suppression and cleanup, initiative precedence, consecutive-strike audio, and replay at 1280×720 and 390×844. The manual checklists were outside this run.

## Prompt 33A — Playable catalog increments 1 and 2

Enabled all 54 projected ordinary cards, including 16 creatures, 25 items and 13 spells. The live catalog contains 86 cards (34 creatures, 31 items and 21 spells), with 60 Common, 17 Uncommon and 9 Rare. Both original 50-card recipes and the v1 profile format are intact. The nine-card victory pack samples with replacement at equal odds across the 86 enabled ordinary IDs. [Exact activation list](docs/CARD_IMPLEMENTATION_STATUS.md#newly-enabled-cards) · [Coverage JSON](docs/catalog/implementation-coverage.json)

- Reusable combat predicates check role, affinity, permanent Attack and Max Health. Creature and equipment effects share physical critical, physical immunity, reduction, regeneration and numeric scroll resolution. Result frames and the card viewer display the configured conditions.
- Reusable spell definitions cover single-target damage, destruction, healing, crystal gains and transfers, Extra cast, and fixed positive roll results. Roll 5 lasts two rounds. Rolls 2, 3 and 8 consume their status on the next committed roll.
- Summon, landing invasion and hand exchange share ownership and exact extra-discard validation. Player previews show eligible hand copies before payment, and Rival decisions quote and spend their own selected copies. Deployment requirements do not apply to Creature assist.
- Re-evaluation found no additional fully supported ordinary cards in this cut. Roll 0 needs the later arrival, Rival forecasting and presentation work. Deck Renewal needs the later draw-pile path. Coal Golem and Pyre Hound retain their source holds. Special and generated entries retain their existing availability rules. [Remaining work](docs/CARD_EXPANSION_PLAN.md)

### Executed verification

| Check | Passed | Failed |
| --- | ---: | ---: |
| Deterministic expansion tests | 151 | 0 |
| Chromium production regression runner, 32 suites | 523 | 18 |
| Separate production desktop layout | 23 | 3 |
| Separate production desktop inspection | 68 | 0 |
| Separate production deployment-cost checks | 4 | 0 |
| Fixed-recipe seeded matches | 200 | 0 |
| Expanded test-recipe seeded matches | 200 | 0 |

`npm run validate:catalog`, the 144-module Vite production build and `git diff --check` passed. The 18 regression failures and three layout failures matched the existing baseline. The eight new browser regression passes exercised the positive fixed rolls for both participants. All 200 fixed-recipe simulations matched the earlier per-seed results and logs. A direct combat comparison also matched the earlier preparation, damage and strike transcripts for 43,808 foundation matchups.

The expanded simulations alternated two test-only 50-card recipes between participants, using 100 seeds each from `20270701` and `4294967246`. Both batches completed with 2 Player wins and 98 Rival wins. Each batch drew every new card on both sides and played all 54 additions. Across both batches every addition was played by each participant. [Simulation command](README.md#verification)

Play, concession and rematch passed in Chromium 156. A development browser test used an isolated test route to trigger the existing victory hook. It verified nine earned cards, one grant per match, surviving reward history, preserved collections and saved decks, rejection of an unavailable owned card, and successful deck editing and play with Templar and Roll 2. The production summon flow passed at 1280×720, 390×844, 844×390 and 320×568 with an unchanged stored profile. The separate manual checklists were outside this run.

## Prompt 32 — Card mechanics audit and expansion plan

Audited all 487 card IDs against the current rules and GDD v1.2. The audit found 32 Existing, 17 Tier A, 30 Tier B, 10 Tier C, 275 Tier D and 123 Tier E entries. The first two increments could reach 86 ordinary cards. All eight initial increments could reach 354 with the two initial source holds resolved or 352 with those cards deferred. The estimates exclude all 11 Rival-only Special entries and five generated forms. [Engine audit](docs/CARD_IMPLEMENTATION_STATUS.md) · [Expansion plan](docs/CARD_EXPANSION_PLAN.md) · [Machine-readable coverage](docs/catalog/implementation-coverage.json)

Coverage checks matched every ID, name, kind, rarity and availability class against the master and all 32 Existing IDs against the playable definitions. The 332 technical Tier A–D entries appear exactly once in the plan. All referenced group and card IDs resolve. `npm run validate:catalog` and `npm run build` passed, and checksums confirmed every runtime source and asset in scope matched the start of this audit. The browser regression baseline is recorded in Prompt 31 below.

## Prompt 31 — Design documentation and master catalog

The workspace started from the legacy export. It was fast-forwarded to GitHub `main` at `75af09a`, the standalone Vite revision containing the authoritative v1.2 Word document. The design index links the original and Markdown GDD, the compiled catalog, and the earlier artifacts preserved under `docs/historical/`. The GDD conversion audit matched 3,398 nonempty paragraphs, 29 tables with 467 rows, 54 links, all list structures, and 487 card IDs. The map diagram is a 7×7 Markdown grid. [Design index](docs/README.md)

The master JSON documents 487 cards (253 creatures, 78 items, and 156 spells) with 170 Common, 155 Uncommon, 146 Rare, and 16 Special. The Special entries comprise 11 reserved for explicit Rival use and five generated forms. The reference index links 367 source locations and six aliases to stable card IDs. The Word document supplied all definitions and recipes. Its referenced v1.2 companion spreadsheet and conversion key were unavailable. [Catalog and verification command](docs/catalog/README.md)

The playable catalog keeps the 32 foundation definitions, both original 50-card recipes, and the existing nine-card reward odds. The runtime gates the match definition map, Player deck eligibility, ordinary rewards, and Special and generated availability separately. No new card or effect was activated. The deck editor, selection dialog, and match start exclude unavailable cards from legal decks while retaining stored records. The `power-crystals.profile` key and schema version 1 remain in use. [Playable catalog](playable-catalog.js) · [Profile](profile.js)

The two recipes match GDD Addenda A and D by ID and quantity. All 32 playable definitions match after normalization of printed representation, including eight blank runtime abilities rendered as `None.` in the GDD. The documented review points include landing-only Exchange access, the 5,000 victory target, uniform rewards, the Player deck copy rule, and match and reward-reveal recovery. [Rules overrides](docs/RULES_OVERRIDES.md)

### Executed verification

`npm run validate:catalog` passed. It checks every normalized definition against the Markdown GDD, the 54 status spells, all reference targets, the 32 playable definitions and eligibility, and both fixed recipes. Its registration checks keep Special and generated forms out of starting Player decks and ordinary rewards.

`npm ci` with a writable temporary cache and `npm run build` passed. Chromium 156 ran the Vite production build and compared it with clean `75af09a`. All named outcomes matched the baseline after normalizing generated fixture instance IDs.

| Check | Passed | Failed |
| --- | ---: | ---: |
| Regression runner, all 32 suites reported | 515 | 18 |
| Separate desktop layout page | 23 | 3 |
| Separate desktop inspection page | 68 | 0 |
| Seeded matches, 100 each from `20270701` and `4294967246` | 200 | 0 |

The 21 fixture failures reproduce the existing M02 issues listed below. All 200 seeded matches produced identical per-seed logs, outcomes, and metrics. Play, concession, and rematch passed. An isolated stored v1 profile with a 50-copy deck containing an owned, unavailable `card_3` and an earlier reward record could neither select that deck nor start a match with it. The profile stayed byte-identical. The Starter Deck started successfully, and the browser made no master catalog request. The manual checklists and independent Prompt 5 original-catalog comparison were outside this run.

## M02 — Post-migration verification

The verified standalone revision is `e3a413c`. The comparison found no migration-related defect requiring a runtime fix. M02 records the verified baseline and follow-up items.

### Executed checks

- A clean `npm ci` installed 13 packages on Node.js 24.22.3 and npm 11.19.1. Vite 7.3.8 compiled 136 modules. Both `npm run dev` and `npm run preview` started successfully.
- Chromium ran the same automated checks against the original export (`bbc859f`), Vite development, and Vite production preview. The export was served with the same fonts locally and its external startup integrations were blocked. Each named case matched across the three runs. The totals below apply to each run.

  | Checks | Passed | Failed | Skipped |
  | --- | ---: | ---: | ---: |
  | Regression runner (32 of 32 suites reported) | 515 | 18 | 0 |
  | Separate desktop layout page | 23 | 3 | 0 |
  | Separate desktop inspection page | 68 | 0 | 0 |
  | Total | 606 | 21 | 0 |

- The standalone runs issued zero external requests and reported zero uncaught page exceptions, console errors, or HTTP errors. Development used 139 local resource URLs and a same-origin hot-reload socket. Preview used 119 local resource URLs. Each run logged three expected warnings from audio error fixtures and three cancelled media requests during iframe teardown.
- The production simulator completed all 200 matches with zero failures or skips. Each seed matched the export. Development also matched the first batch of 100. The batch starting at `20270701` ended with 2 Player wins and 98 Rival wins. The batch starting at `4294967246`, which crosses the 32-bit seed boundary, ended with 4 Player wins and 96 Rival wins. All games ended at Base, with an average final round of 29.7 and zero draws. The audit covered 2,283 invasions, 729 liquidations, and 289 Exchange trades. Separate deterministic cases exercised the round cap and concession. These win rates describe the seeded test policies.

### Browser interactions

- The static build loaded and started a match from a subdirectory at 1280×720, 390×844, and 844×390 without browser diagnostics.
- Seven existing presentation suites were also run at 390×844 portrait and 844×390 landscape against the export, development, and production. Every run reported 95 passes and the same four failures already included in the regression runner. Combat controls remained reachable by scrolling.
- Development and preview passed the live browser matrix at 1280×720, 1920×1080, and 844×390. It exercised the title, collection and deck dialogs, audio controls, board, participant details, hand and Inspector, Match Menu, concession result, and Rematch. All 11 live-match checks also passed at 390×844. The portrait title's Settings, Audio, Select Deck, and deck editor were reachable with emulated touch. Resizing preserved a pending spell target, summon choice, and match state in the menu. With matching fonts, the export, development, and preview portrait title captures matched pixel for pixel, as did portrait match board captures from the export and preview.
- In development and production Play with fixed rolls, the Player bought two Fire shares for 30 crystals on landing at the Exchange, and the Rival resolved its own visit automatically. The offer, quantity validation, wallet, share totals, and turn handoff passed. Both participants crossed space 12 without trading in a separate scenario. On a later production visit, the Player sold one Fire share for the quoted price and Total Power stayed level.
- A production Play liquidation covered a 20-crystal toll with 10 crystals in the wallet and 10 owed. After inspecting both territories, the Player previewed releasing space 5 for 100 crystals, with the Fire chain dropping from one to zero. Confirming once cleared ownership and debt, left 90 crystals, and re-enabled End Turn.
- With a legal scenario seeded in the test browser, rotation preserved a pending equipment choice. Confirming a Sword applied its cost once and captured the intended territory. A seeded Base victory opened all nine reward cards, kept the chosen card viewer open across rotation, and led to the Victory result and title. The collection grew from 50 to 59 cards and retained those quantities and the same saved decks after reload.
- Isolated browser storage initialized the Starter Deck and 50 owned copies across 26 card IDs. Creating, selecting and editing a second legal deck survived reload. Saving an edit that would leave the selected deck at 49 cards was blocked. A loaded v1 profile without audio settings remained byte-identical until an intentional edit. It kept its original deck ID, card counts, and earlier reward after the edit. A future schema remained byte-identical while the game used an in-memory Starter Deck. Development and preview used independent profiles in the same browser, and opening preview left the development profile intact.
- Development and preview also verified repeat claims through an existing test-only victory path. The stored reward matched all nine displayed cards, duplicates accumulated to give 59 total copies, and decks stayed intact. Replaying the same match ID before and after a real reload caused no storage writes. The victory, reward open, and reward reveal cues each played once.
- Development and preview both respected strict autoplay restrictions, started music after a trusted gesture, and reused the same audio element from title to match. The bundled track started near 5 seconds and looped when playback reached the end after a seek. Gain followed Master × channel × cue. Muting paused music and suppressed new cues, and settings survived reload and restored defaults. Using the sliders during a match preserved the active participant, round, phase, die result, token position, and ownership.
- The Audio Settings pointer interaction played one modal cue. A controlled three-space roll produced 13 dice ticks, one dice result, one departure, two intermediate steps, and one arrival. With an injected soundtrack 404, the game continued with synthesized interface and dice cues and warned once per logical music track.

### Source and build audit

- The audit covered 170 tracked files, including Office document contents, and 126 production files, including 36 HTML pages. It found zero references to the original hosting platform. The built card JSON and soundtrack matched the source assets, and the distribution included both font license notices. Vite is a development dependency. The app uses no external runtime package.

### Existing issues and follow-up

The export and standalone runs reproduced the same 18 fixture failures.

| Suite page | Failed | Observed mismatch |
| --- | ---: | --- |
| `stage2-checks.html` | 1 | The Rival overflow case calls a missing `assert` helper. |
| `stage3-checks.html` | 4 | A Rival invasion leaves the renewal fixture waiting for equipment, and three wallet expectations omit Rival toll payments. |
| `stage3-command-checks.html` | 1 | The fixture's expected projection omits `shareValue`. |
| `stage3-debt-checks.html` | 1 | The checkpoint wallet expectation omits a paid Rival toll. |
| `stage4-presentation-checks.html` | 3 | The Fast Rival result still queues presentation callbacks, and two fixtures lack their expected Equip Sword and Equip Chainmail controls. |
| `stage5-assist-checks.html` | 1 | The Rival chooses different equipment from the fixture expectation. |
| `stage6-status-checks.html` | 1 | The fixture collects a landing count that its expected array omits. |
| `token-movement-checks.html` | 1 | The Turn Controls phase label is Spell when the test expects Move. |
| `collection-checks.html` | 2 | The fixture's Starter Deck is marked illegal, and the current title menu also includes Audio. |
| `deck-select-checks.html` | 1 | The expected title menu omits Audio. |
| `audio-checks.html` | 2 | The registry fixture rejects `victory`, `defeat`, and `draw`. The first modal-open cue is absent in the synthetic click sequence. |

- The three layout failures concern the seventh hand slot at 1280×720 and 1920×1080, plus overflow in the 1920×1080 Turn Controls prompt. The inspection page passed 34 checks at each desktop size.
- At 390×844, the initial title and the Card Collection grid clip in portrait. The owned-cards panel measured 28 px across with 175 px of scroll width and 150 px cards. The export, development, and preview had identical geometry. Panning in the emulated touch viewport affected which card targets were reachable.
- The reward card viewer exceeds the viewport height in the fixture at both mobile sizes. Its portrait reward grid is 8 px wider than the viewport. These issues also occur on the export.
- Muting an already-ringing synthesized cue lets that cue complete. Inspect the cue lifetime and the synthetic modal-open sequence separately from the migration.
- The Exchange Inspector says a player can trade by passing space 12. The game only offers a trade when movement ends there, as documented in **How to Play**.
- Some live checklists still refer to the removed Restart Prototype control. The victory checklist also says there are no rewards after a completed match, while an eligible Player victory awards a pack. Reconcile these checklists and the baseline fixture expectations with the shipped game before expanding gameplay.
- The live run used scripted scenarios. Bankruptcy recovery was covered by deterministic fixtures and simulations, and a Base victory and its reward screen were covered with a seeded browser state. The ordinary Play checklist that calls for two consecutive natural match endings remains open. Steps that require the removed Restart Prototype control could not run.
- Obtain the separately approved Prompt 5 JSON to perform the independent catalog comparison, and verify rights for the retained soundtrack before distributing it. [Audio Asset Reference](./AUDIO_ASSETS.md)

## M01 — Standalone Vite migration

- Vite builds the game, the deterministic runner and individual verification pages, the layout and inspector checks, and the seeded simulation. See [README.md](./README.md) for setup and verification routes.
- The game starts from `index.html` and `main.js`. The original export's splash, branding, metadata, SDK, progress logging and import map were removed. The game shell keeps the local CSS defaults it uses.
- `game.css` explicitly orders game styles, including the former inline styles in `game-shell.css`, so the browser applies the same cascade in both development and production builds.
- The production build resolves the shipped card catalog and soundtrack through Vite-managed URLs. Oxanium and Rajdhani use local font files and the build includes their license notices. [Audio Asset Reference](./AUDIO_ASSETS.md)
- The migration preserves the implemented rules profile, card data, recipes, profile key and schema. The browser associates saved progress with its original origin, and each new origin initializes its own profile.
- `npm ci` and `npm run build` succeeded with Node.js 24.22.3 and npm 11.19.1. Chromium smoke checks covered Play, dialogs, deck editing, profile reload, and local audio and font loading. The development server and the production build served under a static subdirectory passed smoke checks at 1280×720, 390×844, and 844×390 with zero external requests. At each size, the title, initial match, and open Match Menu screenshots matched the export pixel for pixel when both builds used the same font files.
- All 32 regression suites reported 515 passes and 18 failures on both the export baseline and the production build. The separate layout page reported 23 passes and the same three baseline failures involving the seventh hand slot and a long Turn Controls prompt. Inspection passed all 68 checks across both desktop sizes. All ten simulations starting at seed `20270701` completed with identical results. Separate manual checklists and the independent catalog comparison remain pending.

The following sections record earlier increments and their verification status at the time.

## Responsive layout (desktop, mobile landscape, mobile portrait)
- **One implementation:** all changes are CSS in `match-layout.css` plus the title-stage fit in `main.js`. The same DOM, views and session serve every layout; rotation/resizing is pure reflow, so matches, selections, pending decisions, audio and animations are untouched. Animations measure element positions when they play, so they follow the current layout.
- **Landscape (default):** board left, sidebar right. `--board-size` = min(half the content width, available height), so board and sidebar split ~50/50; the board stays square. Sidebar rows: condensed participants (`--participants-h`, Wallet + Total Power + Details), Inspector (`minmax(--inspector-min, 1fr)`, internal scroll, never collapsed), hand. Board typography, gaps, radii and tokens scale from `--board-size` using the approved 1920×1080 ratios, with small floors. The center keeps the crystal icon, title and Turn Controls; `--center-unit` has a 9 px floor and the center scrolls internally rather than clipping.
- **Hand:** `--mini-width` fits six normal slots across the hand width (portrait 2:3 cards), capped at 17dvh so short screens keep the Inspector. The 7th (overflow) card scrolls horizontally.
- **Short landscape (≤560 px tall):** tighter frame/gaps, the board is sticky while the sidebar may scroll the page; the Inspector keeps ≥140 px.
- **Portrait:** `.match-side` uses `display: contents` so its panels join one column: bar → participants → square full-width board → Inspector (fixed clamp height, internal scroll) → hand. The page scrolls vertically; horizontal overflow is hidden.
- **Modals (≤760 px wide or ≤560 px tall):** every open dialog is capped to the viewport with internal scrolling; the Match Menu stacks its panel above the log in one column; narrow command dialogs use single-column fields.
- **Title:** `fitStage()` uses a 1080×1920 virtual stage in portrait (`.portrait-stage`) and 1920×1080 in landscape.
- **Not run:** browser checks at 1920×1080, 1280×720, 844×390 (phone landscape) and 390×844 (phone portrait), rotation during a match and with modals open. Existing `layout-checks` target only the two desktop sizes.

## Removed controls
- Restart Prototype (match bar, spell, Exchange and combat dialogs), the dev Skip to Victory button and the Match Menu Sound modal (`sound-view.js`) were removed. New matches start from Play, Rematch or Return to Title. Audio Settings remains the single volume control.

## Match progression, results and collection audio
- **Reference:** `AUDIO_ASSETS.md` lists every registered audio ID, its current source (all synth fallbacks or silent), its trigger and its intended direction.
- **Progression (`gameplay-audio.js`):**
  - `match_start` plays once per new match ID (first match, Rematch, Restart).
  - `turn_start` plays on a committed `turn` log entry with the Player active. The Rival's turns are silent.
  - `checkpoint_reach` / `lap_complete` play on checkpoint marker or `lapsCompleted` changes for either participant. They replace that commit's `crystal_gain` so the income chime doesn't stack.
- **Results (`main.js` result block):**
  - `victory`, `defeat` or `draw` plays once per match ID, from the existing guard that also prevents representing a completed result.
  - Concession counts as a defeat; dev Skip to Victory counts as a victory.
- **Rewards (`reward-view.js`, `sfx` option):**
  - `reward_open` plays 1.1 s after `victory`, then ONE combined `reward_reveal` (≥ 650 ms later) when the nine cards appear together.
  - An already-claimed pack is silent. Timers are cancelled on close/reset.
  - The reward dialog's generic modal chime is suppressed.
- **Decks:** `deck_save` plays on a successful deck-editor save (`onSaved`); `deck_select` on a successful selection (`onChange`).
- **Unchanged:** reward generation, quantities, deck validation and profile data.
- **Integration review (code-level, not listened to):**
  - All SFX (files and synth) go through `playSfx`, so every cue respects Master × SFX × gain and mute. Existing fixtures cover the volume math and mute.
  - Ordinary cues are 0.22–0.55 gain and ≤ 0.8 s; results and rewards are ≤ 1.8 s.
  - Per-ID cooldowns and voice caps, plus the global cap of 8, limit stacking during fast Rival play.
  - Audio is fire-and-forget and never awaited. Missing files fall back silently.
  - Settings persist through the profile and are untouched by Rematch.
  - **Open question:** no BGM files exist, so the balance between music and SFX is unverified.

## Card, dice and movement audio
- **Registry (`GAMEPLAY_SFX`):** `card_draw`, `card_discard`, `card_whoosh`, `creature_summon`, `spell_cast`, `dice_tick`, `dice_result`, `token_depart`, `token_step`, `token_arrive`, each with a replaceable synth fallback. Card handling is mostly paper/air noise; only the summon and spell payoffs carry crystalline tone. `dice_tick` and `token_step` are ≤ 60 ms, low gain, `maxVoices: 1` with cooldowns (30 / 70 ms) so fast-Rival animations thin out instead of stacking.
- **Cards:** `card_draw` / `card_discard` come from new committed log entries of kind `draw` / `discard` (either participant; one cue per kind per commit) in `gameplay-audio.js`. `summon-view.js` (`sfx` option) plays `card_whoosh` at the start of every card flight (to the modal and away from it), `creature_summon` when the summon presentation completes (card reaches its territory), and `spell_cast` at spell impact, just before the impact render.
  - Payoff absorption: `creature_summon` / `spell_cast` call `gameplayAudio.absorb('territory' | 'status')`, so the next committed diff drops the duplicate `territory_*` / `status_*` cue and delays its remaining cues (e.g. the crystal cost) by 220 ms.
- **Dice (`dice-roll-view.js`, `sfx` option):** `dice_tick` on every face change of the existing fast-to-slow cadence (13 ticks, same for normal and modified ranges such as Sprint/Drag); `dice_result` when the final result pulses. Forced rolls (single-result sources: Roll 1 / Roll 6) and reduced motion skip cycling, so only `dice_result` plays. Audio never touches the game RNG.
- **Movement (`gameplayAudio.observeMovement(state, tokenPulse)`, first line of the session render, including arrival frames):** a new departure pulse → `token_depart`; each position change of the moving participant → `token_step`; a new arrival pulse → `token_arrive` (replaces that final hop's step). With reduced motion there are no pulses, so only steps play. New match IDs and redraws are silent.
- **Fixtures (`audio-checks`):** cue lengths/limits, draw/discard for both participants, absorption, Player and Rival movement sequences, redraw silence, and the real dice view for normal, Sprint (Rival), Roll 1 / Roll 6 forced and fast-Rival rolls. Not yet executed in a browser; listening test pending.
- No animation timing, card effect, movement rule or progression was changed.

## Gameplay audio: economy, territory, status and combat
- **Registry:** `GAMEPLAY_SFX` in `audio-registry.js` (merged into `SFX`): `crystal_gain`, `crystal_loss`, `territory_claim`, `territory_upgrade`, `territory_loss`, `status_apply`, `status_expire`, `combat_start`, `equipment_reveal`, `combat_attack`, `combat_damage`, `combat_scroll`, `combat_block`, `combat_critical`, `combat_regenerate`, `card_destroy`, `combat_defend`. No files supplied yet: each has a replaceable synth fallback (crystalline sine partials for economy/territory; band-passed noise body + low tone for physical combat hits, via the new `type: 'noise'` synth note in `audio.js`). All notes end by 0.8 s. Setting `src` replaces a cue with no code changes.
- **Economy / territory / status (`gameplay-audio.js`):** `observe(state)` runs on each full committed render in `main.js` (not token-arrival frames) and diffs a snapshot of wallets, territory owner/level and participant/territory statuses (compared by value). Inspections and redraws are silent; Total Power is never read. A new match ID only sets a silent baseline; no cues after `matchResult`.
  - One cue per category per commit, staggered 150 ms: territory (claim > loss > upgrade), then crystal (Player's wallet direction first, else Rival's — so a toll between both plays one cue), then status (apply > expire).
  - Covers income, tolls, summon/spell/equipment costs, improvements and Exchange trades for both participants via the same two crystal cues.
  - While a combat window is active (`equipmentDecision`, `combatEncounter`, `combatResult`), economy/territory diffs are absorbed silently; the combat view voices them.
- **Combat (`combat-view.js`, `sfx` option):** `combat_start` when the window first enters combat (generic modal chime suppressed via `data-sfx="none"`); `equipment_reveal` on the reveal screen/frame only when at least one side equipped something. Each battle-sequence frame voices its event: strike → `combat_scroll` / `combat_critical` / `combat_attack`, then 200 ms later `card_destroy` (defeated) / `combat_block` (immunity or reduction) / `combat_damage` (damage dealt); regeneration → `combat_regenerate`; settlement → `territory_claim` (captured), `territory_loss` (vacant) or `combat_defend` (defender holds); landing toll → `crystal_loss`.
  - Each result is voiced once (WeakSet). **Replay presentation, the remainder after Skip to result, result review and Continue are silent.** Fast Rival / reduced motion play only `card_destroy` + the settlement cue.
- **Fixtures:** `audio-checks` covers cue IDs/lengths, Player and Rival gain/loss, two-sided toll dedupe, claim/upgrade/loss, status apply/expire, combat absorption and redraw silence (also fixed the registry prefix check to accept `snake_case` cue IDs). Not yet executed in a browser; listening test pending.

## Interface sound cues

- **IDs (`UI_SFX` in `audio-registry.js`, merged into `SFX`):** `ui_hover`, `ui_click`, `ui_confirm`, `ui_cancel`, `ui_invalid`, `ui_card_select`, `ui_modal_open`, `ui_modal_close`. No audio files were supplied, so each has a short **synthesized Web Audio fallback** (`synth`: soft sine/triangle glass ticks and small two-note chimes, low-passed, all ≤ 0.3 s). Setting `src` to a file replaces the fallback with no code changes. Hover gain (0.22) is well below every activation cue (0.4–0.55); per-ID cooldowns and voice caps apply as for all SFX. The Audio Context is created on the first gesture.
- **`ui-sounds.js` (`installUiSounds(audio)`, called once in `main.js`)** applies cues by passive document-level delegation, so it covers the main menu, Match Menu, Turn Controls, participant panels, Inspector, card viewer, Card Collection, deck selection/editor, Exchange, combat, results/rewards and Audio Settings without touching their code or behavior:
  - Hover: `pointerover` from mouse/pen only (never touch), once per newly entered control; disabled controls are silent.
  - Activation: `click`, which also covers keyboard Enter/Space and touch. `classifyControl` picks `ui_card_select` (hand/collection card faces), `ui_cancel` (Cancel/Close/Back/Pass/Return to Title, `form method="dialog"` closers), `ui_confirm` (Confirm/Save/Play Match/Rematch/Continue/Summon/Invade/Buy/Sell/Pay Toll/Roll/End Turn/Select…), else `ui_click`. Disabled controls never fire; `aria-disabled="true"` gives `ui_invalid`; range sliders are silent. Override any element with `data-sfx="click|confirm|cancel|card|invalid|none"`.
  - Modals: a `MutationObserver` on dialog `open` plays `ui_modal_open`/`ui_modal_close`. The activation cue waits one tick; if it was an ordinary click the modal cue **replaces** it, while confirm/cancel/card cues win over the modal tone — one sound per interaction. Programmatic opens (combat, Exchange, results, rewards) chime; dice and summon/spell presentation dialogs (`.dice-roll`, `.summon-dialog`) are silent.
  - `uiSounds.invalid()` replaces a pending click with `ui_invalid`; used when Play/Rematch is refused for an illegal deck.
- Nothing awaits audio; mute/volume from Audio Settings apply to every cue.
- [Audio checks](./audio-checks.html) add registry coverage, classification, hover once/no touch/no disabled, one cue per click incl. keyboard, modal replacement and presentation silence, and invalid replacement. **Not run here: 0 executed, 0 passed, 0 failed.** The sound character itself needs a live listen.

## Audio infrastructure and Audio Settings

- **Registry (`audio-registry.js`):** the only place audio files are named. Stable IDs: `bgm.title`, `bgm.match`; `sfx.ui.click`, `sfx.ui.open`, `sfx.dice.roll`, `sfx.card.flip`, `sfx.crystal.chime`, `sfx.token.step`, `sfx.combat.hit`, `sfx.match.victory`, `sfx.match.defeat`. Each entry has `src` (an `assets/...` path or `null`), `gain`, and for SFX `preload`, `cooldownMs` and `maxVoices`. **No audio assets have been supplied yet, so every `src` is `null`** and the game is silent. To add or replace a sound, set `src`; no gameplay code changes.
- **Manager (`audio.js`, `createAudioManager`):** `playMusic(id)` keeps one looping BGM element; the same ID never restarts, a new ID stops the old one first (no overlap). Modals don't touch music, so it continues through them. `playSfx(id)` is fire-and-forget and returns a boolean synchronously; per-ID cooldown, per-ID voice cap and a global cap (`MAX_SFX_VOICES = 8`) prevent pile-ups. Preload-flagged SFX are loaded once into templates and cloned. Playback is locked until `unlockOnFirstGesture` sees a pointer/key/touch, then any requested music starts. Unknown IDs, `null` sources, load errors, thrown constructors and rejected `play()` promises are swallowed with one console warning per ID. Nothing is awaited by gameplay. Muted or zero-volume music is paused; SFX are skipped.
- **Wiring (`main.js`):** title → `bgm.title`; `startMatch()` (Play/Rematch/Restart) → `bgm.match` (continuous across rematches); Return to Title or invalid-deck return → `bgm.title`. No SFX are triggered by gameplay events yet; that is future work once assets exist. No gameplay logic changed.
- **Settings (`audio-settings-view.js`, `#audio-dialog`):** Master, BGM and Sound Effects sliders (0–100%), Mute all audio, Restore Defaults and Close. Opened from the title (**Audio**), the title Settings dialog, and Match Menu (**Audio Settings**, stacked over the menu like How to Play). Changes apply on `input` immediately; slider drags are saved debounced (250 ms), toggles/defaults/close save at once. A failed save keeps the applied values and shows a message.
- **Persistence:** `profile.audioSettings = { master, music, sfx, muted }` (defaults 0.8 / 0.6 / 0.8 / false), stored in the existing profile (schema still v1; older profiles without the field load with defaults and are not rewritten at startup). `setAudioSettings` is a pure update; saves reread the latest profile and go through `persistProfile`, serialized, so collection, decks, selection and rewards are never altered. Unreadable stored profiles are still never overwritten (settings then live in memory).
- [Audio checks](./audio-checks.html) (registered in the runner) use fake audio elements and in-memory storage to cover the registry, unlock gating, no-overlap music, volume math, mute, clamping, cooldown and voice caps, graceful failures, profile round-trip and isolation, and the modal (immediate apply, debounced save, mute, defaults, failed save, Close). **Not run here: 0 executed, 0 passed, 0 failed.**

## Victory target 5,000 and dev Skip to Victory

- `CONFIG.victoryTarget` is now **5,000** Total Power (was 7,000). The HUD, rules text, result reason and evaluator heuristics all read the constant. Fixture literals in `victory-checks.js`, `stability-checks.js`, `stage3-economy-checks.js` and `exchange-checks.js` were shifted by −2,000 so every boundary case (exactly at target, 1 below, lap-converted) keeps the same relationship. Older sections below that mention 7,000 are historical.
- **Match Menu → ⚡ Skip to Victory (Dev)** closes the menu and calls `session.skipToVictory()`, which commits `devSkipToVictory(state)` (reason `dev-victory`, winner Player) through the normal result path. It is refused while a roll, card presentation or concession confirmation is pending. Because the reason is not concession, it is reward-eligible: it opens Victory Rewards (nine cards, exactly once per match ID) and then the result dialog. This is a development shortcut and should be removed or hidden before release.
- **Verification status:** browser fixtures were not executed in this editing environment; 0 tests run, 0 passed, 0 failed. Static validation only.

## Victory rewards (temporary foundation rule)

- Rules live in `profile.js`.
  - `isRewardEligible(result)`: the winner is `player` and the reason isn't concession. Defeats, draws and concessions get nothing.
  - `rollRewardCards(catalogIds, rng)`: nine independent picks, with replacement, from the distinct IDs of the whole catalog (all 32 definitions, including Rival-only and unowned cards). Equal odds; no rarity weighting, quotas or duplicate protection.
  - `grantVictoryReward(profile, matchId, cards)`: adds +1 owned per card (duplicates accumulate). In the same update it records `matchRewards[matchId] = { matchId, completedAt, reward: { type: 'victory', cards } }`. If that match ID was already recorded, it returns `granted: false` with the original cards and changes nothing.
- `main.js` presents each completed match once, keyed by `presentedResultFor`. For an eligible victory it opens Victory Rewards with `claimVictoryReward(matchId)`.
  - That claim is cached per match ID for the page. It rereads the stored profile, grants the pack, persists it immediately through `persistProfile`, then calls `profileChanged()`, so Card Collection and the deck editor show the cards at once.
  - The match-ID record blocks repeats across refreshes, reopened results and repeated completion handling. A failed save may be retried.
  - Rewards are never added to saved decks.
- `reward-view.js` is the modal, using the collection dialog shell. It shows nine portrait cards in pack order, with duplicates as separate cards; empty artwork areas are kept by `card-face.js`. Clicking a card opens the existing enlarged viewer, which browses the pack. **Continue** (the only exit) leads to the existing result dialog. Starting a new match dismisses the modal.
- [Reward checks](./reward-checks.html) cover eligibility, pack size, duplicates, the reachability of all cards, a uniformity test over 72,000 draws, duplicate accumulation, persistence round-trip, exactly-once grants including after a simulated refresh, untouched decks, collection summary, and the modal, viewer and Continue. Not run here.

## Selected deck in matches

- **Play Match**, **Rematch** and **Restart Prototype** all go through `startMatch()` in `main.js`. It reads the current profile synchronously and calls `resolveSelectedDeck(profile, cardsById)` (`match-deck.js`), then `session.start({ playerDeck })`.
- `resolveSelectedDeck` refuses a deck that is missing, isn't exactly 50 cards, has more copies than owned, or contains unknown card IDs. Each refusal comes with a readable explanation. On success it returns a frozen copy of the recipe.
- `session.start({ playerDeck })` builds a match-specific deck table with `matchDecks(decksById, playerDeck)`. The Player slot (`starter_fire_earth`, the key `opening-deal.js` reads) holds the selected recipe; the Rival slot is the unchanged fixed `rival_fixed` deck. That table is used for the opening deal and stored in the session's `drawOptions`, so turn-start draw-pile renewal rebuilds the **complete selected recipe**.
- Shuffling, opening hands, draws, discards, the hand limit and every rule are unchanged. Headless fixtures that call `start()` with no argument keep the fixed Player deck.
- Card instances are fresh match copies, and nothing in a match writes the profile, so owned quantities and saved recipes never change. Rematch and Restart re-read the selected deck, so a deck selected or edited from the Match Menu's Card Collection applies to the next match.
- **Invalid selection:** Play stays on the title screen. If Rematch or Restart finds the deck invalid, the match stops and the game returns to the title. Either way, `#start-message` explains the problem and `#deck-problem-actions` offers **Select Deck** and **Edit Deck**. The message clears once the selected deck is legal again.
- [Selected-deck match checks](./match-deck-checks.html) start real sessions with the Starter Deck and a new legal deck. They check Player and Rival copies against the correct recipes, shuffle variation, full renewal from the selected recipe, rematches with the same or a different deck and fresh instance IDs, profile byte-identity, the fixed Rival deck, and missing, short or over-owned refusals. They cover dealing and renewal, not full simulated matches. Not run here.

## Main menu deck selection

- Under **Play Match** on the title screen: **Current Deck: <name>** (`#current-deck`), then the **Select Deck** button (`#select-deck-btn`). Card Collection, How to Play and Settings are unchanged.
- `deck-select-view.js` builds the Select Deck modal from the collection dialog shell (`.collection-dialog.deck-select-dialog`, smaller fixed size, scrolling list; styles in `deck-editor.css`). Each row shows the name, the card count and a status: Selected, Ready or Not match-legal. The selected row has a gold highlight and `aria-current`. Each row has a **Select** button and a **View / Edit** button, which opens the editor. The modal also has **Create New Deck** and **Close** buttons.
- Selecting a deck persists immediately through `persistProfile(selectDeck(...))`. The Select button is disabled for illegal decks, and `selectDeck` itself rejects them.
- `main.js` creates **one shared deck editor** for Card Collection and Select Deck (`getEditor`). Its saves and deck selections call `profileChanged()`, which refreshes the Current Deck line and any open list. Starting a match or showing a result closes all profile dialogs.
- Matches deal from the selected deck (see “Selected deck in matches”). The Rival deck is unchanged, and no rewards are given.
- [Deck selection checks](./deck-select-checks.html) cover listing, highlighting, legal-only selection (including a forced click), immediate persistence, rename refresh, editor access, Close, and the real title menu order and indicator (read-only). Not run here.

## Deck editor

- `deck-editor.js` (+ `deck-editor.css`) is a shared modal opened from Card Collection: each saved deck's **Edit** button (`data-open-deck`) and **Create New Deck**. The dialog has the same fixed size as the collection, an editable name (max 40 characters, required), an "N / 50 cards" count, and Cancel / Save Deck buttons. A validation list explains what is wrong. On the left, owned cards appear as the existing portrait faces, each with Owned / In deck / Available counts and −/+ buttons, plus a type filter. On the right is the deck list (×qty, −/+). Both panels scroll internally. Clicking a face or deck row opens the full card viewer.
- The editor works on a private copy of the deck and collection. Cancel or Esc discards it, so nothing is written. On save, the editor rereads the latest profile, merges the deck with `saveDeck` and persists it through `persistProfile`. New decks get a `createDeckId` ID (`deck-<uuid>`), which never changes. Editing, including renaming Starter Deck, keeps the ID. Decks only reference owned quantities, so multiple decks can use the same copies and the collection is never changed.
- **Rules** (`validateDeck` in `profile.js`): exactly `DECK_SIZE` = 50 cards, and no card above its owned quantity. FOUNDATION_GDD.md documents no other deck-construction rules, so no per-card copy limit was added. The + button is capped by available copies and the 50-card total.
- **Incomplete or illegal decks:** a deck that is not the selected one may be saved as a draft. It is shown as “Not match-legal” in Saved Decks. The **selected** deck must stay legal, so Save is blocked while it is illegal. `selectDeck` refuses illegal decks, so an invalid deck can never become the match deck. Matches deal from the selected deck.
- `main.js` `persistProfile` writes to `localStorage` only when the profile was loaded or created successfully and still reads back as valid. Unreadable stored data is never overwritten. With an unsaved fallback profile, edits stay in memory for the session.
- [Deck editor checks](./deck-editor-checks.html) use an in-memory store to cover creation to 50, owned-copy caps, name validation, unique ID and an untouched collection, editing and renaming in place, illegal draft saves and blocked selection, the selected-deck save block, Cancel and Esc byte-identity, over-owned flags, card inspection, and Card Collection integration. Not run here.

## Card Collection

- **Card Collection** replaces View Decks on the title screen and in Match Menu, How to Play and match results. The fixed Player/Rival deck reference modal (`deck-view.js`) was removed. Fixed recipes in `Power_Crystals_Fixed_Decks.json` and `fixed-decks.js` are unchanged, and matches still use them, including the Rival deck. `deck-view.css` remains because `.deck-control` and `.deck-header` are shared.
- `collection-view.js` rereads the saved profile from `localStorage` each time the modal opens. It uses `profile.js`’s unsaved fallback only if no stored profile is readable. Each owned card with quantity above zero appears once as the existing portrait card face with a ×N badge, in catalog order. The header shows total and distinct cards owned. Filters cover All, Creature, Item and Spell, and the element filter applies to creatures. Clicking a card opens the existing enlarged viewer, which browses the filtered set.
- Saved Decks lists each profile deck’s name, total card count, selected status and “Not match-legal” when applicable. **Edit** (`data-open-deck`) and **Create New Deck** open the deck editor; the list refreshes after a save. Viewing alone never writes the profile.
- The modal has a fixed size (up to 1480×900, within the viewport). The card grid and deck list scroll internally.
- [Collection checks](./collection-checks.html) are in the [verification runner](./verification.html). They compare displayed IDs, quantities and totals with starter and modified profiles, including zero quantities. They also cover filters, deck rows, reserved buttons, viewer opening, the unchanged Rival recipe, and the real title modal against the saved profile without writing to it. These checks were not run here.

## Persistent player profile (data layer only)

- `profile.js` stores one hidden profile in browser `localStorage` under `power-crystals.profile`. It has no accounts, login, or profile selection. Card Collection reads it; the deck editor is the only UI that writes it (decks only).
- Schema `version: 1` includes `createdAt` and `collection` (owned quantities by stable `card_N` ID). `decks` are keyed by unique deck ID as `{ id, name, cards }`. The profile also stores `selectedDeckId` and `matchRewards`, keyed by match ID as `{ matchId, completedAt, reward }`.
- `main.js` calls `initializeProfile` on page load. It writes only when no profile exists, using the fixed `starter_fire_earth` recipe for the collection and the selected **Starter Deck** (`starter-deck`). Existing profiles are loaded without writing. Corrupt, unavailable or newer-version data is never overwritten; the game uses an unsaved in-memory starter profile. Future schema upgrades go in `migrateProfile`.
- Pure helpers (`saveDeck`, `selectDeck`, `recordMatchReward`, `hasMatchReward`) return validated copies. `saveProfile` validates the profile before persisting it. `recordMatchReward` refuses a repeated match ID.
- Matches still deal from the fixed recipes into fresh copies. Match state never references the profile, so using, discarding, or losing a card cannot reduce owned quantities. Restart and rematch leave the profile untouched.
- The [profile checks](./profile-checks.html) cover initialization, no-overwrite on repeat startup, corrupt and newer data, deck/selection round-trip, reward deduplication, and collection isolation from matches. They also reload the real game in a frame, start a match and restart it, then confirm the stored profile is byte-identical. The checks are in the [verification runner](./verification.html) but were not run here.

## Animated spell casts

- Both sides share the creature summon card, dimmed modal, and timings. Casts leave the visible hand slot or caster panel without switching the displayed hand. Heal and Force Bolt land on the affected territory, movement spells land on the affected token, Shatter lands on the affected opponent’s panel, and Lap Bonus lands on the caster’s panel. With no visible destination, the card shrinks and fades at board center.
- Target confirmation comes before playback. The rules commit exactly once, and the match display updates at impact while the native modal still blocks input for the target pulse. Player controls and Rival follow-up casts or rolls resume after the pulse; Shatter’s Extra cast and existing movement status replacement and clocks are unchanged. Fast Rival shortens the cast, and reduced motion keeps a static reveal without flights or a pulse. Restart and stop cancel playback; headless sessions retain their original timing.
- [Spell presentation checks](./spell-presentation-checks.html) cover all eight spells for both sides in the existing [verification runner](./verification.html). The [landscape checks](./layout-checks.html) also cover the live Play confirmation path. Browser execution and visual checks were not run here.

## Animated creature summons

- Successful Player and Rival summons use the existing full portrait card face and reserved artwork well. The card flies from its visible hand slot to a centered, dimmed reveal, holds for review, then shrinks into the destination. If the summoner’s card is not on screen, the flight starts at their participant panel without switching the displayed hand. Cyan and red identify the summoner.
- The session commits the summon through the existing rules exactly once. The board and hand keep their pre-summon display until playback finishes, and the native modal blocks interaction. Only then does the territory reveal its creature and owner and the Rival finish its turn. Fast Rival shortens travel and review; reduced motion shows a static card before revealing the territory. Restart or stop cancels old playback; sessions without a presenter keep their original behavior.
- The [summon presentation checks](./summon-presentation-checks.html) are part of the existing [verification runner](./verification.html). They cover both sides and provide a live checklist for motion and layout. The separate [landscape checks](./layout-checks.html) also exercise the actual Play button wiring: the live Summon button must open the card modal before ownership appears. Browser execution and live visual checks were not run here.

## Departure and arrival token pulses

- After the dice reveal, the moving crystal briefly scales and glows in cyan (Player) or red (Rival). The original 300 ms first-hop delay serves as the pause after departure; route hops keep their original cadence. A second pulse at the actual destination precedes landing decisions, automatic Rival actions, or a Base victory result. Token and board layout are unchanged.
- Fast Rival shortens the Rival pulses and keeps its existing accelerated hops. Reduced motion skips both pulses and their waits. The rules still commit movement, checkpoint income, Exchange eligibility and landing outcomes on exactly the same steps. Finalizing an Exchange visit does not replay the arrival pulse; direct bankruptcy relocation remains separate.
- The [token movement fixtures](./token-movement-checks.html) are registered in the existing [verification runner](./verification.html). They cover both sides, action gating, normal and accelerated timing, reduced motion, Exchange landings and passage, and a winning Base hop. Browser fixtures and live visual checks were not run here.

## Animated dice roll presentation

- The same modal opens on every committed Player and Rival movement roll. Normal, Sprint and Drag cycle only their legal faces for about 1.37 seconds at normal speed, then pulse the committed number. Roll 1 and Roll 6 reveal and pulse immediately. All rolls hold the final result for one extra second before auto-dismissing. Modifier names and effects come from the shipped card definitions.
- Fast Rival shortens Rival playback only. Reduced motion replaces animation with a short static result for both sides. The native dialog keeps the board inert and blocks Escape while the result is playing.
- The rules engine commits once before playback. Presentation does not sample RNG, and no movement step is scheduled until the modal closes. Restart and match teardown invalidate outstanding presentation work. Session callers without the optional presenter (including seeded simulation) keep their original scheduling.
- The [dice roll checks](./dice-roll-checks.html) are registered in the existing [verification runner](./verification.html). They cover all five roll conditions for both participants, motion settings, the movement gate, duplicate completion and restart. Browser fixtures and live checks at 1280×720 and 1920×1080 were not run here.

## Stable landscape match layout

- The landscape match uses named board and sidebar areas with viewport-sized tracks. The two equal participant panels show only name, Wallet, Total Power, and Details. Selecting either panel still switches the public hand; choosing Details does not.
- Details uses the existing session pause to present current participant stats, including economy and shares, victory progress, chains, checkpoints, position, laps, and movement status. Close or Escape returns to the same hand, Inspector selection, and pending decision without a gameplay render.
- The Inspector fills the recovered space. Its heading and cost stay in place while facts and contextual actions scroll together when needed. The board and sidebar retain their sizes across phases. The hand reserves room for a seventh card and its discard controls, so existing slots do not resize during overflow. No portrait layout, rules, card data, or Rival logic changed.
- The landscape board center restores the approved vertical stack: crystal above the centered title, then the centered Turn Controls panel at roughly 77% of the interior width. The panel sizes to its rows, prompt, and buttons without an internal scrollbar. Mandatory liquidation remains inside the board, with scrolling confined to the sale preview.
- The [landscape checks](./layout-checks.html) target 1280×720 and 1920×1080, including the board-center geometry, normal turn transitions, modal pause/resume, and Inspector and overflow stress fixtures. Browser execution and live visual comparison were not run here.

## Manual combat result acknowledgment

- Completed Player and Rival battles keep the existing outcome, final persistent Health, equipment and toll breakdown, and replayable transcript visible until the human chooses **Continue**. Fast Rival still skips straight to the result; it no longer dismisses it. Replay and Skip only change what is shown.
- The existing single-use acknowledgment resumes the match without settling combat again. Landing tolls still resolve as part of combat settlement; any outstanding mandatory liquidation waits for Continue, then finishes before normal turn progression. Combat rules, Rival strategy, and styling are unchanged.
- The [combat presentation fixtures](./stage4-presentation-checks.html) cover Player and Rival results, normal and Fast Rival playback, duplicate dismissal, and both sides’ liquidation sequencing. The paths were reviewed in source; the browser fixtures and live match checks were not run here.

## Inspector mockup refinement

- The match Inspector shows the selected card’s crystal cost once in the header (including zero), then the contextual action, gold card name, two compact columns of relevant facts, and faithful full-width printed rules. Territory facts and command quotes remain available. Summon appears only for a legal selection; invalid selections still show the existing rule reason where applicable.
- The first hand-card click selects and inspects that copy; clicking it again opens the existing paused viewer without changing the selection. A legal Player creature uses the highlight for summoning or overflow discard, with the same confirmation and validation. No card data, gameplay rules, viewer, hand layout, Match Menu, Event Log, or artwork changed in this refinement.
- The Stage 2 presentation fixture checks isolated header cost, zero cost and Attack, and owner/slot context. Browser execution and live layout at 1280×720 and 1920×1080 were not run here.

## Prompt 28B — Match log, Inspector and hand card viewer (historical)

- **Menu and Event Log:** Ordinary gameplay no longer renders an Event Log panel. Events continue accumulating in the match history. Opening Match Menu shows the complete log immediately to the left, at the latest entry, with independent backward scrolling. Both panels share a native modal backdrop and close together. Match status, How to Play, Concede Match and its confirmation/result flow, View Decks, and Fast Rival remain available.
- **Full-width Inspector:** The middle row under the participant panels shows grouped territory, economy and occupant facts without an internal scroller. It includes public status timing where applicable and contextual action prices quoted by the existing rules. The complete board, center emblem, turn controls, participant hand switching and six portrait slots (seven on overflow) are retained. Participant stats and the Menu log still have their own scrolling when needed.
- **Card inspection:** Clicking an occupied card in either hand opens a read-only native modal. Previous/next buttons and arrow keys follow the displayed order by physical copy, with no wrapping. Close or Escape restores the underlying screen. Both modals share the existing session pause/resume mechanism. Discard and summon use explicit **Select** controls plus their existing confirmation; spell, Shatter, territory exchange, invasion, equipment/assist, and defense keep their existing pickers or actions, with read-only hand access from the relevant decision dialogs.
- **Visual adaptation:** The viewer follows the approved side-by-side mockup using the current navy, gold and elemental styles. Both card sizes use the same crisp card face and empty inset artwork wells. A presentation-only stable-ID registry accepts future artwork paths; none were assigned or generated. No card data, scripts that govern gameplay, map, decks, Rival logic or match-result rules changed. Work stops at Prompt 28B.
- **Checks performed:** Reviewed source wiring for the unbounded event history, shared pause and resume, copy order, explicit selection and concealed equipment boundaries. Static project validation reported no blocking issues. The existing verification runner and suites are retained; older hand display fixtures use the current shared-hand API. The separate [card viewer checks](./inspection-checks.html) exercise all 32 cards at both desktop sizes and provide a live workflow checklist. **Not run:** Browser acceptance A–AA, the 1920×1080 and 1280×720 fixture runs, the existing browser regression suites, or live match play. Actual layout fit, keyboard and backdrop behavior, and Rival timing are not confirmed by static validation.

## Prompt 28A — Approved match interface

- **Layout and card faces:** The match uses a responsive navy-and-gold grid with the complete elemental circuit at left and the emblem, turn controls and liquidation inside it. On the right, selectable Player/Rival status panels sit over the separate scrolling Inspector and Event Log and one shared public hand. Player is selected in each new match. Hand switching is presentation-only; entering a human discard, spell, summon, invasion or equipment decision selects Player. The six portrait slots grow to seven during overflow. Card frames identify element or type, and the Inspector uses the full printed card details. Shatter still uses the authorized opposing-card picker; equipment/assist, including defense on Rival's turn, still uses the existing decision dialog and concealment rules.
- **Modal match menu:** The top-right Menu opens a right-aligned native modal, also reachable from match decision dialogs. The unchanged board stays underneath and is inert. Configuration provides STATUS, and committed match state provides TURN STATUS. How to Play opens the unchanged rules dialog; closing it or canceling concession returns to the still-open Menu. While the Menu is open, guarded Rival, movement and combat presentation callbacks wait between atomic actions. Closing resumes pending work through the same scheduler; confirming concession uses the existing result path and invalidates that work. Restart Prototype remains separate; View Decks and Fast Rival are available inside Menu.
- **Mockup adaptations:** Tile labels, ownership markers, creature stats, progress bars and additional economy details are retained rather than reducing tiles and panels to the illustrative labels. Card art wells use reusable glyphs instead of illustrations. Existing spell, territory, market and combat decision dialogs remain in place. No gameplay rules, data, recipes, evaluator or match-result rules changed. No Prompt 29 work or card art was started.
- **Checks performed:** Source review traced the 24 configured coordinates, public-hand and inspector wiring, configuration-backed status, existing spell/equipment/concession paths, and the shared scheduler guard. Static project validation reported no blocking issues. All 21 verification suites remain registered; four fixtures were added to the existing match-ending suite for pause/resume, concession invalidation, public hand overflow/inspection and menu status. **Not run:** browser acceptance **A–Z**, full deterministic verification, seeded simulations, or the live [1920×1080 and 1280×720 checklist](./victory-checks.html#manual). In particular, actual layout, native modal input/focus behavior and live timing are not confirmed by static validation.

## Foundation stabilization — regression and seeded matches

- **Coverage retained:** The 21-suite [verification runner](./verification.html) retains all 20 prior deterministic suites: the 24-space board, initiative and phases, movement/checkpoints/lap income and healing, the 32-card catalog and exact fixed 50-copy recipes, opening draws/overflow/renewal, summons/ownership, chains and tolls, territory commands, liquidation/bankruptcy, landing and movement invasions, concealed equipment and persistent/temporary Health. The combat suites cover all foundation creature abilities and equipment effects (including support, initiative, scrolls and affinity modifiers); the spell suites cover all eight spells and status replacement/expiry. Rival legal-action and public-information fixtures, Exchange, Base and round-limit outcomes, concession, restart and rematch fixtures remain registered. No previous suite was replaced.
- **Exact economy:** The new [economy and invariant suite](./stability-checks.html) pins the 200 C starting wallet, 50 C checkpoints, `200 + 20 × (completedLaps − 1) + 20 × ownedTerritories + qualifyingShareDividend`, floored 20% permanent Max Health lap healing, land levels 1–5 and values `100/200/400/800/1600`, chain multipliers `1.0/1.5/1.8/2.0/2.2`, toll rates `20/30/40/60/80%`, upgrade cost as the unchained difference, terrain conversion at `100 × level + 200`, and the 7,000 Power / 100 complete rounds limits. **Exchange is included**: starting prices, strict-lead dividends and liquidation remain active.
- **Simulation:** Use **Run Simulation** on the verification page. The default batch is ten seeds starting at `20270701`; choose 1 for replay or 25/50/100 for a larger sample. The driver uses the production session, shipped Rival evaluator, real recipes and rules. A seeded test-only policy takes legal Player decisions with independent random streams for turn/dice, shuffles and policy choices. Animations are omitted. The observer checks balances and integer accounting, deployments and Health, live card zones and overflow, action budgets, frozen/final tolls, one settlement per invasion, and result integrity. Restart/rematch token and callback isolation is also covered by the deterministic suites. A stall, invariant violation or exhausted processing budget reports the seed, phase and recent events; it does not generate a synthetic game result.
- **Actual results:** Static project validation reported no blocking diagnostics. JavaScript/browser execution was unavailable here: deterministic tests **0 passed, 0 failed, 335 not run** (source inventory across 21 suites; excludes manual checks and the optional external-catalog comparison). Automated matches **0 completed, 0 failed, 10 default matches not run**. No win rates, average rounds, or strategy patterns were observed. The development page calculates these from completed matches when run; they describe the test policies and seeds, not human-versus-Rival balance.
- **Defects and limitations:** No gameplay defect was confirmed or corrected in this pass. Browser suites and simulator, the 1280×720 live check, complete human matches and repeated result navigation, and the independent approved-catalog comparison remain unverified. The Player automation is a testing policy, not a human model; the production Rival is a bounded tactical evaluator, not a full-game search. Ordinary Play is unchanged: one human, one Rival, one map, fixed decks, and no saved matches, progression or rewards. No card data, constants, victory rules or visual assets changed.

## Prompt 27 — Repeatable fixed-deck matches (Stage 7)

- **Title and references:** Power Crystals opens on **Crystal Circuit**, with **Play Match**, **View Decks**, **How to Play**, and **Settings** for the existing Fast Rival playback option. The rules reference covers the implemented victory, turn, route, board, combat, spell, card, debt, and Exchange rules. The same read-only card inspector is available from the title, rules, board, and results; it displays recipe quantities, never live draw order.
- **Fresh setup:** Play Match and Rematch share the same setup path: new match identity, 24 spaces with 20 vacant level-1 territories, both sides at Base with 200 C, zero laps/shares, clear checkpoint markers, and no statuses or obligations. Both unchanged 50-copy recipes are independently shuffled and deal four opening cards each. A fair coin flip sets the order for the match; only the first participant immediately takes the normal round-1 draw.
- **Results and navigation:** Victory, Defeat, and Draw explain the ending and show the final round and both sides’ wallet, owned territory value/count, completed laps, share market value, and Total Power. View Decks leaves the frozen result underneath. Rematch starts a new duel, while Return to Title discards the completed session. Pending decisions, deferred work, and scheduled game and combat-presentation callbacks are invalidated before a match can be replaced. The existing debug Restart Prototype remains separate from ordinary rematch.
- **Limits:** One Rival, one map, fixed decks. No rewards, collection, deck editing, progression, or saved matches. Closing or refreshing abandons an unfinished match. Fast Rival is a playback option for the current page, not a difficulty or saved preference.
- **Actual verification:** Static project validation found no blocking issues. The [verification runner](./verification.html) includes updated ending fixtures and new checks for exact recipe identity, opening draws, rematch isolation, and stale callbacks. The browser suites, [1280×720 Play checklist](./victory-checks.html#manual), and completing and repeating full matches without reload were **not run here**. Live dialog navigation, full-loop behavior, and strategic balance remain unverified.

## Prompt 26 — Foundation match endings (historical)

- **Objective and Base victory:** Both participants need **7,000 Total Power** from the authoritative economy: wallet crystals + owned territory value (including chains) + share market value. The HUD displays both bars and shows **Return to Base** whenever the goal is met but the match is still live. A win is checked only on the active participant’s committed arrival at or passage through Base (space 0), including an explicit zero-step resolution there; no zero die face was added. Resolve a qualified lap first: increment completed laps, pay lap income and any share dividends, restore eligible deployed creatures’ Health, and clear checkpoint markers. Two markers are required for the lap, not for victory. No win is possible with mandatory debt still pending. Initial placement, starting a turn on Base, inspection, commands, opponent-turn income or repricing, outside relocation, and bankruptcy rescue are not victory events. A confirmed Base win cuts the remaining route before landing or any later toll/action.
- **Round limit:** The fixed coin-flip order defines each complete round. After the second participant completes round **100**, settle mandatory effects and debt and run the normal End-phase cleanup before comparing final Total Power. Higher power wins at any score; equality draws. Round 101 never starts. An earlier Base win in round 100 still ends immediately. Bankruptcy remains ordinary recovery with 200 C and a direct relocation to Base. If combat bankruptcy closes the last turn, the terminal comparison follows the normal combat-result acknowledgment, after the settlement and recovery.
- **Concession and result:** **Concede Match** pauses the match while confirmation is open. Cancel resumes the same state and pending work; confirm immediately records a Player loss without resolving any abandoned choices or debt. A single frozen result stores the match ID, winner (null for a draw), reason (`base-victory`, `round-limit`, or `concession`), final round, and each participant’s Total Power, wallet, territory value and share value. The result screen presents Victory, Defeat, or Draw with the settled breakdown. Queued work cannot continue after commitment. **Restart Prototype** discards the current match and starts a fresh ID; it is not a concession. There are no rewards or persistent progression. Rematch and result navigation are deferred to Prompt 27.
- **Verification:** Static project validation found no blocking diagnostics. Acceptance cases A–N and additional lap, zero-movement, combat-at-cap and result-display fixtures are registered in the [20-suite verification runner](./verification.html). Browser suites, the [1280×720 Play checklist](./victory-checks.html#manual), and complete-match playtesting were **not run here**.

## Prompt 25 — Foundation Rival evaluator (historical)

- **Fairness and execution:** `rival-public.js` passes a detached snapshot of hands, wallets, deployments, statuses, current committed movement, battle matchup and deck counts. Draw-pile contents, RNG, future outcomes, UI selections and sealed equipment never cross that boundary. `rival-candidates.js` enumerates options with the same checks and previews used for human actions. `rival-evaluator.js` simulates deterministic effects on scratch state or uses pure rule calculations, then ranks outcomes. Only `session.js` commits the winner. The same cost, turn, board action, combat, debt and bankruptcy rules apply to both sides; cards, fixed recipes and `foundation_v0_1` are unchanged.
- **Scoring:** `RIVAL_WEIGHTS` contains crystal-equivalent tuning. Optional actions compete against Pass (zero; stable ties prefer no action) or the mandatory toll. Board valuation includes both Total Power totals, chain and share-price changes, expected toll value, defender durability/affinity, the loss of improved origins, and a soft liquidity penalty below 200 C. Hand valuation weighs current affordability, redundant copies, expansion, equipment utility and situational spells. Both players' public movement distributions are enumerated exactly per evaluated roll, with a discounted second roll for persistent movement effects; route evaluation uses shared checkpoint/Base income, projected landing tolls, affordability on vacant lands and useful command access. Shatter evaluates the victim's public card value and re-plans for Extra cast.
- **Combat and assets:** All affordable legal equipment and creature assists, including Pass, use the shared combat preparation and resolver. Opposing Pass and each distinct legal public loadout form the reply set; a weighted worst-case/mean blend favors reliable outcomes. Scores count capture/hold, persistent damage, actual toll if held, cost and hand consumption. Exchange evaluates all affordable buys up to the legal cap and bounded sale breakpoints around cash reserve and dividend leads. Debt weighs remaining obligation, loss of defenders and tolls, portfolio repricing and collateral chain losses; it requotes after every sale or release, leaving bankruptcy to the rules.
- **Play:** The Rival keeps a readable pace by default. **Fast Rival** accelerates Rival movement and skips its attack replay to the result; the regular replay also has **Skip to result**. Human defense always waits for a real equipment choice or Pass. After either side attacks, the completed result waits for the human to choose **Continue**, even with Fast Rival enabled. Larger searches are sliced across browser callbacks; restarting invalidates queued work.
- **Limits:** This is bounded tactical scoring, not a full-game search. Movement estimates cannot predict deployment, later trades, or later spell choices, and use toll exposure rather than planning speculative battles. Defender risk away from an actual encounter uses a durability proxy. Exchange sale quantities are sampled at decision breakpoints; debt is re-planned greedily, not exhaustively optimized. The evaluator’s 7,000 Total Power and Base-distance heuristics do not commit results; the match rules above do. No strategic balance claim has been made.
- **Actual verification:** Static project validation found no blocking diagnostics. The [Rival checks](./rival-checks.html) are registered in the [19-suite runner](./verification.html). The Rival checks, browser regressions, [1280×720 Play checklist](./rival-checks.html#manual), and complete-match playtesting were **not run here**.

## Included in the foundation — Elemental shares and Exchange (Prompt 24 handoff)

- **Space 12** is the Exchange, in its original position on the 24-space Crystal Circuit. It remains a special space: it cannot hold a deployment, be improved, change terrain, or grant global territory-command access. The `foundation_v0_1` profile, 32-card catalog and both 50-copy recipes are unchanged. No share-related cards or collection assets were added.
- **Holdings and price:** Both sides start with 0 Fire, Water, Earth and Air shares. Each price is `max(1, 10 + floor(sum of matching unchained territory values / 100) + marketAdjustment)`, with adjustments fixed at zero. All matching ordinary lands count, including vacant lands; each contributes `100 × 2^(level − 1)`. Chain multipliers, special, Neutral and multi-element terrain are excluded. The four starting prices are 15 C. Deriving from the current board keeps upgrades, terrain changes, resets, spells and battle settlements in sync without a separate price cache.
- **Visits ([authorized landing-only rule](docs/historical/FOUNDATION_GDD.md)):** Player and Rival may use the Exchange only when the final step of committed movement lands on space 12. Passing through does not pause the route, create a visit, or allow trading. Starting there or relocating onto the space does not open a visit. Buy 0–50 whole shares of one element with wallet crystals, sell any positive held quantity of one element, or Pass. There is no fee or price impact from trading. Resolving the visit consumes it once, finishes landing, and leaves the board action untouched. Checkpoint and Base pass-through effects, share liquidation, and Rival trade strategy are unchanged. Restart clears holdings and pending decisions and invalidates callbacks.
- **Power and dividends:** The HUD separates wallet crystals, owned land value, share value and Total Power; the Exchange inspector shows all four quotes. On a qualified Base arrival, the ordinary `200 + 20 × (completed laps − 1) + 20 × owned lands` payout also includes `floor(holding value × 10 / 100)` for each element where the arriving participant holds strictly more than the opponent. Ties pay nothing; the dividend is rounded separately per element. Existing checkpoint markers and lap healing are unchanged.
- **Debt:** Cash is applied first; the debtor may then sell shares anywhere or release land, in either order. Land resets can change both sides' portfolio values and the quotes for subsequent share sales. The original toll never changes. Bankruptcy runs only after cash, shares and land cannot cover the shortfall. Rival compares shares and land, requotes after each sale, and at the Exchange weighs a 200 C cash reserve, public toll exposure, and attainable dividend leads; that reserve is not a player restriction.
- **Verification:** The [Exchange suite](./exchange-checks.html) covers direct landings and uninterrupted pass-through for both participants, rejected trades without a visit, the Player dialog, the existing Rival buy/sell/pass strategy, and checkpoint and Base pass-through income. It is registered in the [regression runner](./verification.html). Browser fixtures and the [1280×720 Play checklist](./exchange-checks.html#manual) were not run here.

## Stage 6 foundation stabilization (historical)

- **Catalog audit:** `Power_Crystals_Fixed_Decks.json` is unchanged. It contains **32 distinct Common cards**: **18 creatures, 6 items and 8 spells**, with the v1.2 ID/name pairs intact. Exact immutable recipes are **50 Player copies** (28 creatures, 9 items, 13 spells) and **50 Rival copies** (36 creatures, 6 items, 8 spells). See [the creature and equipment tables](#foundation-card-coverage) and the two spell sections below for all 32 effects and roles. Source review traced printed abilities through deployment/territory validation, combat preparation and resolution, equipment legality, or spell and movement commitment—not just inspector text.
- **Card zones:** The frozen recipes expand into unique immutable ID/definition pairs. Normal draw transfers one exact copy into hand. Renewal builds a new full draw pile without touching old cards, injuries or deployments. Deployments wrap a copy with persistent stats; a committed invader leaves hand or its old territory, and the defending deployment is reserved until settlement. Sealed items/assists stay in hand until both commitments, then move to their combat slots and finally to spent. An exchange returns the outgoing identity without its stats; a surviving retreat instead creates a fresh identity from the same definition, with an immutable old-to-new link in battle history. That return goes to spent if the hand is already at six. A capture preserves the original invader and remaining persistent Health. The destruction ledger records only actual creature defeats; ordinary discards, Shatter, equipment/assist use, retreat and liquidation do not create creature deaths.
- **Continuation:** Start and ordinary Draw advance automatically; only a human overflow needs a discard. Spell closes with an ordinary cast or Pass, and one Roll advances through movement to a land action or enemy-landing decision. Commitments lock combat through private equipment selection, resolution and result acknowledgment. The Rival acts automatically when it owns the decision, pauses for human defense, then resumes after the result and any required liquidation. Combat Continue and equipment Pass are deliberate acknowledgments. End Turn hands off once. Restart is available inside the spell and combat dialogs and invalidates old choices and timers.
- **Verification:** Static validation found no blocking diagnostics. **Not run:** Stage 6 integration cases A–T, the Stage 6.1 and 6.2 suites, all Stage 1–5 browser regressions, the independent original-JSON comparison, and ordinary Play at 1280×720. This editing environment cannot execute the browser fixtures. Run the current suites from [the verification runner](./verification.html), then use the [integration desktop checklist](./foundation-integration-checks.html#manual).
- **Known limits / next stage:** No further foundation-card defect was confirmed by source review; browser acceptance and desktop layout are unverified. **Stage 7: complete Rival strategy and the match loop**, including victory and round-limit handling. No new cards, statuses, collection features or other mechanics were added.

## Implemented: Stage 6, Increment 2 — Movement spells and player statuses

- **Sprint (`card_384`, 50 C)** replaces normal rolls with equally likely 6/7/8; **Drag (`card_453`, 20 C)** replaces them with equally likely 1/2/3. **Roll 1 (`card_389`, 20 C)** and **Roll 6 (`card_392`, 10 C)** fix the next committed roll to 1 or 6 without sampling RNG. Each spell targets either participant, uses the standard spell allowance, and leaves the board action available. The catalog, both fixed recipes and `foundation_v0_1` are unchanged.
- Each side has one status slot. A new status replaces the old one, and the log records the replacement. The phase-entry clock expires Sprint and Drag immediately before the applying participant enters the application phase two absolute rounds later. Mandatory discard delays entry to Spell; round changes and other participants’ phase entries do not expire it. Fixed results only consume on a committed roll, or can be replaced or explicitly cleared. Bankruptcy clears the debtor’s slot without rolling; restart starts with both slots empty.
- **Status** shows the effect and deadline under the affected participant; **Last die** and the log name the committed result’s source. Eight-space rolls go through the ordinary clockwise path with unchanged route income and landing rules.
- The temporary Rival policy enumerates public legal outcomes for the next roll, comparing checkpoint/lap income and landing toll exposure against the printed cost. It retains its instant-spell priorities and does not sample the future roll. The final evaluator remains deferred to Stage 7.
- **Verification:** Static validation reported no blocking diagnostics. Stage 6.2 browser cases A–P, earlier regression suites, and ordinary Play at 1280×720 were **not run**. Use [Run All Tests](./verification.html) for all sixteen suites and the [Stage 6.2 desktop checklist](./stage6-status-checks.html#manual) for the Play check.

## Implemented: Stage 6, Increment 1 — Spell phase and instant spells (historical)

- The turn goes **Start → Draw → Spell → Move → Landing and board action → End**. Mandatory overflow resolves first. Use **Spells** to choose the exact hand copy and target, review cost and consequences, and confirm; or choose **Pass spells** to proceed to Roll. Cancel and rejected or stale confirmations do not spend or close the phase. An ordinary spell closes it; each Shatter leaves it open with no hard cap. Spell casting does not consume the board action; Living Flame still uses its territory command.
- **Shatter (`card_347`, 30 C):** destroys the selected opposing item or spell copy, places it in spent, and grants Extra cast. No creature destruction is recorded. **Heal (`card_349`, 10 C):** restores persistent Health of any deployed creature to permanent Max Health, with no other changes; a full-Health creature is legal.
- **Force Bolt (`card_409`, 50 C):** deals 20 persistent damage to one opposing deployed creature, ignoring combat defenses and regeneration. A lethal Bolt records one spell-sourced creature death, clears the territory to vacant Level 1 without changing terrain, and immediately changes the derived chain, land values and Total Power. No combat or toll is resolved by the spell. **Lap Bonus (`card_410`, 0 C):** the bank adds 50 C per completed lap at resolution; zero laps is legal. No route income, movement, or healing occurs.
- Rival uses the same legality and commitment path. The temporary policy prefers positive Lap Bonus, meaningful friendly healing, profitable lethal Bolt, or removing a threatening public hand card with Shatter; otherwise it passes. It never looks at upcoming draws or sealed combat choices. The final strategic spell evaluator is Stage 7.
- **Verification at handoff:** Static validation reported no blocking diagnostics; Stage 6.1 A–Q, the shipped-dialog fixture R, all earlier browser suites, and ordinary Play at 1280×720 were **not run**. The older fixtures pass explicitly before rolling, and the Rat-dependent toll/renewal fixtures defer Rival's Force Bolts in their seeded draw piles.

## Implemented: Stage 5 complete — Living Flame and foundation abilities (historical)

- **Territory commands → Activated Ability · 30 C** is Living Flame's printed exception to Defensive. It requires the active participant's unused board action, an eligible owned origin and enough spendable crystals. Only the two actual circuit neighbors are considered; Water, special spaces and friendly occupants are rejected. Ordinary movement and hand invasion remain blocked.
- The preview shows the 30 C charge, destination, lost improvements and, when applicable, the defender and possible equipment. Cancel is non-mutating. Confirm deducts the activation cost once, spends the action and vacates the origin, clearing status and resetting to Level 1 without changing terrain. The token does not move. A vacant move or capture keeps the physical deployment and permanent stats, including injuries as updated by combat. Enemy moves reuse concealed movement combat, with no 40 C summon charge and no landing toll. A surviving retreat produces a fresh printed copy, in hand or spent at the six-card cap, and the origin remains vacant.
- Rival quotes the same command, considers profitable vacant relocations and invasions, and checks equipment affordability after the 30 C payment. Its movement combat still waits for human defense and result acknowledgement. The unchanged fixed Rival recipe does not contain Living Flame; Rival activation is covered using seeded fixtures.

### Foundation card coverage

| Foundation creature | Implemented coverage |
| --- | --- |
| `card_16` Mercenary | Printed stats and normal rules; no special ability |
| `card_18` Rat | First strike; cannot use Scrolls |
| `card_19` Briar Goblin | Printed stats and normal rules; no special ability |
| `card_50` Skeleton Guard | Regenerates persistent Health after surviving combat; cannot use Scrolls |
| `card_72` Living Flame | Common Fire, 40 C, 30 ATK, 50 HP / Max HP; Defensive and 30 C neighboring movement; no Water, Armor or Scrolls |
| `card_79` Smoke Elemental | Halves incoming physical damage, rounded down; cannot use Armor |
| `card_91` Minotaur Guard | Printed stats and normal rules; no special ability |
| `card_94` Fire Wisp | +20 Attack while invading |
| `card_96` Fire Ogre | Printed stats and normal rules; no special ability |
| `card_108` Water Wisp | Immune to physical strikes by attackers with permanent Max Health ≤30 |
| `card_112` Water Ogre | Printed stats and normal rules; no special ability |
| `card_158` Dwarf Guard | Printed stats and normal rules; no special ability |
| `card_161` Earth Ogre | Printed stats and normal rules; no special ability |
| `card_183` Squirrel | Creature assist; cannot use Scrolls |
| `card_189` Stone Wall | Defensive; no Air, Armor or Scrolls; can defend with Rock |
| `card_193` Treefolk | Creature assist; cannot use Weapons |
| `card_195` Raven | Ordinary physical Critical Hit ×1.5 against permanent Max Health ≤30; cannot use Scrolls |
| `card_238` Air Ogre | Printed stats and normal rules; no special ability |

| Foundation equipment | Implemented coverage |
| --- | --- |
| `card_261` Chainmail | 10 C Armor; +30 temporary Health |
| `card_274` Fire Scroll | 60 C Scroll; replaces physical strike with 30 damage, or 45 against Water/Air; bypasses terrain Health and physical defenses |
| `card_286` Leather Vest | 0 C Armor; +20 temporary Health |
| `card_288` Sword | 10 C Weapon; +30 combat Attack |
| `card_289` Iron Mace | 0 C Weapon; +20 combat Attack |
| `card_308` Rock | 40 C Tool; First strike, +10 combat Attack and +10 temporary Health |

All eight spell effects and movement status timing are documented in the Stage 6 sections above.

**Verification:** Stage 5.4 A–O and the catalog audit, all earlier browser suites, and ordinary Play at 1280×720 were **Not run** at handoff. The [Stage 5.4 checks](./stage5-complete-checks.html) include a separate desktop checklist.

## Implemented: Stage 5, Increment 3 — Creature assist (historical)

- Only Squirrel (`card_183`) and Treefolk (`card_193`) can use a creature from their controller's hand as an assist. It takes the same single concealed slot as an ordinary item or Pass, has no item category, and uses the support's full printed crystal cost. Deployment terrain, ownership, summon-only discards and Defensive do not restrict supports. Squirrel's Scroll restriction and Treefolk's Weapon restriction still apply to ordinary items.
- A support adds its printed Attack to combat Attack and its printed Max Health to temporary Health (T). It grants no abilities, extra attacks or adjacency, and does not deploy or change permanent stats. Both sides pay and remove the exact selected copies only at reveal; the cards go to spent after combat without a creature-death event. Cleanup discards unused temporary Health without healing injuries.
- The private picker shows the cost and both stat bonuses, including +0 Attack, and the reveal and battle transcript identify the supports. Rival uses the same legality and resolver against publicly possible responses, weighing the combat outcome first and preferring the cheaper equivalent choice or Pass. The sealed commitment is never an AI input.
- No catalog, recipe or rules-profile changes. No equipment-creature, fusion or transformation systems were added.
- **Verification:** Static validation reported no blocking diagnostics. Stage 5.3 A–N, all earlier browser regression suites, and ordinary Play at 1280×720 are **Not run**. Open [the Creature assist checks](./stage5-assist-checks.html) for the fixtures and desktop checklist, or choose **Run All Tests** in [the verification runner](./verification.html) to run all thirteen suites.

## Implemented: Stage 5, Increment 2 — Defensive responses, regeneration and scroll attacks (historical)

- Physical strikes start from final combat Attack, apply any ordinary Critical Hit and round down, then check the target's defensive response before consuming terrain → equipment → persistent Health. Water Wisp (`card_108`) blocks the whole physical packet from an attacker with permanent Max Health ≤30. Smoke Elemental (`card_79`) halves incoming physical damage, rounded down. Full immunity takes precedence over reduction. A strike records outgoing and received damage, actual Health removed by pool, overkill, and whether the target was defeated before its attack opportunity.
- Fire Scroll (`card_274`) is a 60 C Scroll using the same concealed, single-use equipment slot. A legal wearer uses its normal attack opportunity and initiative to deal 30 numerical scroll damage, or 45 against Water or Air affinity regardless of terrain. Scrolls ignore Attack bonuses, ordinary Critical Hit, both physical defensive responses, and terrain Health. They consume equipment then persistent Health; exhausting those two pools defeats a target even if terrain Health remains. The exact equipped copy is paid for at reveal and spent after combat, even when the wearer never gets to strike.
- Any surviving Skeleton Guard (`card_50`) restores persistent Health to permanent Max Health after all strikes, before cleanup and settlement. Defeated guards do not revive; terrain and equipment Health are not restored. Scrolls remain forbidden for Skeleton Guard and Armor remains forbidden for Smoke Elemental.
- Both invasion types and Rival's public-information predictions use the same resolver. The battle panel, transcript and event log distinguish physical strikes, critical damage, immunity, reduction, scroll damage and regeneration. Skip and Replay read the committed record without applying combat or charges again. The fixed catalog, recipes and rules profile are unchanged.
- **Verification:** Static validation reported no blocking diagnostics. Stage 5.2 A–Q, Stage 1–5.1 browser regressions, and ordinary Play at 1280×720 are **Not run**. Open [the Stage 5.2 checks](./stage5-defense-checks.html) for the new fixtures and desktop checklist, or choose **Run All Tests** on [the verification page](./verification.html) to run all twelve suites. A browser pass is not claimed.

## Implemented: Stage 5, Increment 1 — Initiative and offensive combat modifiers (historical)

- After equipment reveal and stat preparation, higher initiative attacks first: First strike +1, ordinary 0, Last strike −1 (reserved). Ties favor the invader. No fighter attacks twice or after being defeated. Rat has intrinsic First strike on either side; Rock supplies First strike without stacking, +10 combat Attack and +10 equipment Health. Rock remains a 40 C Tool in the normal concealed, one-slot, single-use equipment flow.
- Fire Wisp gains +20 combat Attack only as the invader in either invasion type. Raven multiplies outgoing physical damage (not Attack) by 1.5, rounded down, against permanent Max Health of 30 or less. Current, terrain and equipment Health do not affect this threshold. Physical damage still drains terrain → equipment → persistent Health. Settlement persists only permanent stats and surviving persistent Health; landing toll and debt rules are unchanged.
- The battle panel and transcript show initiative, its sources, who strikes first, and applied offensive modifiers from the committed record. Skip and Replay remain presentation-only. Existing Defensive restrictions still apply. The fixed catalog and recipes are unchanged.
- **Verification:** A–M, the Stage 1–4 browser regression suites, and ordinary Play at 1280×720 are all **Not run**. Open [the Stage 5 checks](./stage5-offense-checks.html) directly, or use **Run All Tests** on [the verification page](./verification.html) to run all eleven suites. No browser acceptance is claimed.

## Implemented: Stage 4 stabilization — Basic combat presentation (historical)

- The shared combat screen puts the invader on the left and the defender on the right. Reusable affinity-tinted crests stand in for creature art. The panel separates persistent Health, equipment Health, and terrain Health, and shows permanent Attack, adjacency, equipment bonuses, and total combat Attack. Strike frames report actual damage and how much each pool absorbed, in terrain → equipment → persistent order.
- Phase order: commit an invasion → privately lock invader equipment and then defender equipment → reveal and pay both together → prepare combat stats → invader strike → defender retaliation only if alive → survival → territory settlement → landing toll if due. Once both choices commit, the gameplay engine settles exactly once. `combatResult.record` / `state.battleHistory` hold immutable snapshots of loadouts, prepared stats, strikes, survival, cleaned-up Health, final occupancy, and any initial toll disposition. The view reads those snapshots; Skip, Replay and inspecting the transcript never resolve combat again. Continue acknowledges the result once and opens existing liquidation if needed. Restart clears that match's history and invalidates queued presentation work.
- Landing invasions pay the printed deployment cost and can charge a settled, chain-adjusted toll after a defending hold. Movement invasions pay no deployment cost or toll, even on a destination where a separate landing toll was already paid. They vacate and reset the origin before combat; a surviving capture keeps the destination level, and a retreat returns a fresh copy or discards it when the hand is full.
- Defensive and deployment/equipment restrictions remain active. All 32 definitions and both 50-card recipes are unchanged.

| Verification scope | Actual status |
| --- | --- |
| Static project validation | No blocking diagnostics; not a runtime test |
| Deterministic basic-combat scenarios A–O | Not run — browser execution unavailable here |
| Existing Stage 1–4.3 fixture suites | Not run — browser execution unavailable here |
| Manual Play at 1280×720 | Not run — deferred by the project owner |

Run the suites with [Run All Tests](./verification.html), or open the [A–O scenarios](./stage4-presentation-checks.html) directly. **Known defects:** no specific runtime defect confirmed in the Stage 4 pass; browser behavior and desktop layout remain unverified.

## Implemented: Stage 4, Increment 3 — Creature movement invasions

- After normal token movement and mandatory landing settlement, an eligible owned land can use **Territory commands → Move creature**. Eligibility is unchanged: the land was entered this turn, including the owned landing, or the token ended on Base or a checkpoint. Passing those special spaces does not grant remote access. One shared board action is required; pending debt blocks it. Only real circuit neighbors are valid; special spaces, jumps, friendly occupants and terrain-forbidden destinations are blocked. Defensive creatures cannot use this command; Living Flame’s separate activated command is documented above. Ordinary moves to vacant lands still work.
- An enemy neighbor opens a cancellable preview showing the origin, value lost, actual mover stats, destination and defender, both sides' legal equipment options, and chain changes. Confirmation alone spends the action and clears origin ownership, occupancy and status, resetting the origin to level 1 without changing terrain. The same physical instance enters combat with its current permanent stats, without drawing or paying for another copy. The token, checkpoint and lap records are untouched. The origin does not support the invader's adjacency Attack, because the matchup is prepared after vacancy.
- `landing_invasion` and `movement_invasion` share `combat.js` matchup preparation, the concealed equipment flow, ordinary physical strikes and settlement. Only a defending hold in a landing invasion can create a landing toll. Movement neither creates a toll nor replaces any earlier paid obligation, even at the same destination. Existing frozen debt, liquidation and bankruptcy handling still apply to landing tolls. The destination is reserved by the equipment/combat phases. Moving captures retain destination level and terrain and the mover's surviving stats. On a hold the origin remains empty: a defeated mover enters the death ledger; a surviving retreat retires the deployment and creates a fresh printed card in hand or spent at the six-card cap. Mutual defeat resets both lands to vacant level 1. Equipment is paid once on reveal, then spent separately from deaths.
- Rival keeps its ordinary summon preference. Otherwise it compares legal moving attacks against a safe improvement or Pass. It accounts for lost chain-adjusted land value, potential captured value, equipment cost and battle results against publicly possible defensive equipment. Unprofitable moves are skipped. Human defenders get the same equipment prompt during Rival's turn, which waits for Continue. Restart invalidates pending quotes and decisions, plus any queued reveal or combat work.

### Stage 4.3 verification status

| Scope | Executed status |
| --- | --- |
| Static project validation | No blocking diagnostics; not a runtime test |
| Stage 4.3 fixtures A–S and supplemental settlement/eligibility checks | Not run |
| Stage 1–4.2 browser regression | Not run |
| Ordinary Play at 1280×720 | Not run |

Open [the movement invasion checks](./stage4-movement-checks.html), or select **Run All Tests** in [the verification runner](./verification.html) to run the isolated suites. Use the movement invasion page's separate live checklist for ordinary Play and record actual outcomes before acceptance. No browser acceptance is claimed.

## Implemented: Stage 4, Increment 2 — Concealed equipment and human defense (historical)

- After the invasion creature and its printed summon cost are public, the invader commits one item or Pass, then the defender commits one item or Pass. Choices cannot be changed. No equipment payment, hand removal, highlight, log or stat change occurs before both commitments. The rules coordinator keeps sealed choices outside the public match state. At reveal, each exact item copy leaves its hand and its printed cost is paid once. Both choices are shown together, and equipped copies are consumed to spent after combat regardless of outcome.
- Chainmail (`card_261`, Armor, 10 C) gives +30 temporary Health. Leather Vest (`card_286`, Armor, 0 C) gives +20 temporary Health. Sword (`card_288`, Weapon, 10 C) gives +30 combat Attack. Iron Mace (`card_289`, Weapon, 0 C) gives +20 combat Attack. Categories and restrictions use the unchanged fixed catalog. Rock, Fire Scroll and the specific Creature assist exceptions are documented above. Spells cannot fill an equipment slot.
- Physical damage consumes terrain protection, then equipment protection, then base Health. Attack bonuses and unused protection are discarded at cleanup; survivors keep only remaining base Health, capped by permanent Max Health.
- Rival evaluates Pass and legal items with the shared resolver against publicly possible responses, not the sealed selection. It favors improved capture/hold, survival or persistent Health and prefers Pass for an equal outcome. The existing pre-invasion policy is unchanged. A Rival invasion pauses for a real human defensive choice, then waits for result acknowledgement and mandatory settlement before proceeding. Restart invalidates all outstanding choices, reveal work and confirmations.

### Stage 4.2 acceptance

| Scope | Executed status |
| --- | --- |
| Stage 4.2 fixtures A–U | Not run |
| Stage 4.1 fixtures A–R (adapted to pass equipment) | Not run |
| Stage 1–3 browser regression | Not run |
| Ordinary Play at 1280×720 | Not run |

Open [the equipment checks](./stage4-equipment-checks.html) for A–U or use [Run All Tests](./verification.html) for all isolated suites. Use the live checklist on the equipment checks page for ordinary Play. No browser acceptance is claimed.

## Implemented: Stage 4, Increment 1 — Landing invasions and physical combat (historical)

- Enemy landings now wait for **Invade** or **Pay Toll**. Pay Toll freezes the current toll and uses the existing debt path without consuming the board action. Invasion validates an affordable, terrain-legal creature copy in the visitor's hand; `card_72` and `card_189` are Defensive and cannot invade. The preview is cancellable. Commit pays the printed cost once, removes that exact hand copy, spends the shared board action, and reserves the land until settlement.
- `combat.js` separates encounter preparation, physical strikes and survival settlement from presentation and Rival policy. Ordinary initiative ties favor the invader; a defeated defender does not retaliate. Both sides gain +10 Attack per owned ordinary circuit neighbor. Only a matching elemental defender gains `10 × level` terrain Health. Damage uses terrain, temporary, then exposed base Health. A survivor retains only the exposed base Health, capped at its permanent maximum. Terrain and adjacency are never written to permanent stats.
- Capture retains the terrain, level, and surviving invader's identity and Health; mutual defeat leaves vacant level-1 land. A surviving defender retains its persistent injuries. If both survive, the invader returns as a fresh card in hand (or spent if the hand is full). Confirmed deaths have a separate ledger and log. Only a defending hold creates a post-combat toll, derived once from the settled board. The result panel pauses further actions until **Continue**, without replaying settlement. Restart invalidates outstanding invasion and result controls and queued combat work.
- Rival uses the same resolution to predict captures from public hand and board information. It only invades when capture is predicted and its printed cost is no greater than the current toll, ranking lower cost, then higher surviving Health, then hand order. Otherwise it pays normally. Players can review and acknowledge a Rival result without making a defense choice.
- The 24-space circuit, rules profile, catalog and recipes are unchanged.

### Stage 4.1 acceptance

Open the combat checks on the development server or build preview to run A–R, or choose **Run All Tests** on the verification page for Stage 1–4 regressions. A separate 1280×720 Play checklist is on the combat check page. The Stage 3 toll regressions now explicitly choose Pay Toll where they used to assume automatic human payment. The owner deferred full Stage 3 browser execution. [Combat checks](./stage4-combat-checks.html) · [Verification](./verification.html)

| Case | Expected behavior | Executed status |
| --- | --- | --- |
| A | Defensive creatures cannot invade | Not run |
| B | Terrain and affordability rejection is atomic | Not run |
| C | Cancel preserves wallet and decision | Not run |
| D | Cost and exact-copy hand removal occur once | Not run |
| E | Matching level-3 defender gains 30 terrain Health | Not run |
| F | Neutral and mismatched defenders get zero terrain Health | Not run |
| G | Two friendly ordinary neighbors grant 20 Attack | Not run |
| H | Defeated defender never retaliates | Not run |
| I | Capture preserves level and costs no toll | Not run |
| J | Defender keeps injuries; one toll charged | Not run |
| K | Both survive; fresh card returns and one toll charged | Not run |
| L | Full hand sends fresh return to spent | Not run |
| M | Mutual defeat resets vacancy to level 1 | Not run |
| N | Combat bonuses do not become permanent | Not run |
| O | Failed invasion still spends board action | Not run |
| P | Post-combat toll can trigger release or bankruptcy | Not run |
| Q | Restart drops stale callbacks and confirmations | Not run |
| R | Ordinary toll, Rival turn loop and complete Stage 1–3 regression | Not run |
| Live | 1280×720 ordinary Play | Not run |

No browser or JavaScript execution was available during implementation; these statuses are not pass claims.

## Implemented: Stage 3, Increment 4 — Debt, liquidation, bankruptcy and lap healing

Stage 3 added summoning and ownership, terrain chains and Total Power, landing tolls, territory improvement/terrain change/exchange/movement, mandatory debt resolution, and qualified-lap healing. Stage 4.1 now routes an enemy landing through a choice first; its payment and debt handling still use the Stage 3 rules.

- **Economy:** unchained value is `100 × 2^(level − 1)`. Chain multipliers for 1/2/3/4/5+ owned same-element territories are `1.0/1.5/1.8/2.0/2.2`. Value is `floor(unchained × multiplier)`. Level 1–5 toll rates are `20/30/40/60/80%` of that value, floored. Total Power is wallet plus owned territory value, with zero share contribution. Improvement costs `100 × (2^(newLevel − 1) − 2^(oldLevel − 1))`; ordinary terrain conversion costs `100 × level + 200`; normal creature movement is free, and summon/exchange use the printed creature cost. Voluntary spending requires full affordability.
- **Mandatory toll:** only a completed enemy landing creates an obligation. The original amount, unique obligation and landing IDs, parties, and source space stay fixed; immutable record snapshots track paid and remaining amounts. Apply `min(wallet, remaining)` to the creditor immediately, then enter liquidation if a shortfall and assets remain. Optional actions and turn advancement are unavailable until resolution. The toll is never requoted for the same landing.
- **Liquidation:** any currently owned ordinary land is available, regardless of traversal. Quote the exact current chain-adjusted value before each release; preview affected chains, other values and tolls, payment, remaining debt and excess cash. Release the exact occupant into spent (not a destruction event), clear owner/status, reset to level 1, and keep current terrain. Credit the pre-release value and pay the frozen balance from it. The next release uses recalculated chains (e.g. two level-1 Fire lands produce 150 then 100). The board and inspector remain accessible alongside the human confirmation panel. Duplicate, superseded, or old-session confirmations cannot replay a release. A full payment keeps excess cash and resumes the prior phase without consuming the unused normal action. Released land is removed from command eligibility.
- **Bankruptcy:** with remaining debt but no cash or land, forgive only the shortfall. The creditor retains only actual payments; the debtor receives exactly 200 from the bank and relocates directly to Base facing clockwise. Clear checkpoints and existing player status; preserve laps, hand, draw pile and recipe. No arrival event, income, healing, or new draw for the bankrupt turn. An active debtor ends through normal turn cleanup; an inactive debtor does not end the active turn. The 200 grant cannot be collected on the forgiven debt. The match continues.
- **Qualified lap:** reaching or passing Base with both checkpoint markers increments lap `k`, pays `200 + 20 × (k − 1) + 20 × ownedTerritoryCount` (zero dividends), heals each owned deployed creature to `min(permanentMaxHealth, currentHealth + floor(permanentMaxHealth × 20 / 100))`, and clears the markers. No changes to Attack or Max Health. It runs once per qualified arrival; initial placement, unqualified visits and recovery do not heal. Checkpoint payments remain a separate 50 per first visit per lap. Regenerates is not processed.
- **Temporary Rival:** retain the existing discard and summon preferences. Optional improvements are one level, leave at least 200 crystals and rank affinity match, larger current chain, then lower space ID. For liquidation, prefer a single release that covers the remainder with the least loss to other holdings; otherwise choose most immediate proceeds, then least collateral loss. Lower space ID breaks remaining ties. Requote after every release. The human cannot direct Rival liquidation.

### Stage 3 verification handoff

**Acceptance remains pending.** No browser or JavaScript execution was available in the editing environment. All six automated suites, the independent Prompt 5 comparison, and the separate 1280×720 live checks are **Not run** here. Static validation is not a fixture run. No gameplay changes were made in this verification pass.

1. Start the Vite development server or build preview, then open `verification.html` on the same server as the game.
2. Click **Run All Tests**. Wait for all suites to report (the runner also includes Stage 4.1 and 4.2). Review the total and expand any case to see the expected and actual values; failures show details automatically. If a suite is incomplete, open its original page from the runner and inspect its status or browser console before treating the run as complete.
3. To run suites individually, open `stage1-checks.html`, `stage2-checks.html`, `stage3-checks.html`, `stage3-economy-checks.html`, `stage3-command-checks.html`, or `stage3-debt-checks.html` in place of `verification.html`. Each starts automatically. The isolated fixtures use the production gameplay modules and never connect to an active match. In debt cases C–F and M, review frozen debt, sequential chain revaluation, and bankruptcy continuation. Debt J–L and the command suite cover healing limits and persistent creature Health.
4. Open ordinary Play in a separate tab at a 1280×720 viewport, click **Play**, and follow the live checklists linked from the runner, especially [debt case R](./stage3-debt-checks.html#manual) for liquidation, board inspection, and restart. If the independent original Prompt 5 JSON is available, use the file picker on `stage2-checks.html` to run that separate comparison. These checks are not included in the automated totals.

Record actual fixture outcomes and the live result before accepting Stage 3. The owner subsequently deferred that execution and authorized Stage 4.1.

### Increment 4 acceptance and regression

[Stage 3 debt checks](./stage3-debt-checks.html) contains isolated A–Q fixtures plus the manual checklist for R and links to the earlier suites. Fixtures for exact 80/200/300 obligations adjust only the test source tile's base value; the shipped map and valuation table are untouched. Earlier fixtures that expected a full pause or no healing now assert the new behavior. Source review traced movement, settlement, card zones, turn handoff, and restart generation guards. It did not execute the browser fixtures or the 1280×720 preview. No concrete runtime defect was observed; runtime behavior and desktop layout remain unverified.

| Case | Fixture | Executed status |
| --- | --- | --- |
| A | Affordable 30-crystal toll | Not run |
| B | Cash first, liquidation with excess | Not run |
| C | Frozen 300-crystal obligation | Not run |
| D | Sequential Fire releases reprice to 150 then 100 | Not run |
| E | No-asset bankruptcy and normal handoff | Not run |
| F | Bankruptcy after last release | Not run |
| G | Duplicate, stale and render safety | Not run |
| H | Rival automatic liquidation and recovery | Not run |
| I | 240-crystal qualified first lap with two claims | Not run |
| J | Owned-only qualified-lap healing | Not run |
| K | Healing cap and pass-through Base | Not run |
| L | Unqualified Base arrival | Not run |
| M | Recovery without arrival effects; inactive debtor | Not run |
| N | Spent-zone identity and no destruction | Not run |
| O | Normal action survives successful settlement | Not run |
| P | Restart invalidates releases and Rival callbacks | Not run |
| Q | Both turn orders and full board/economy regression | Not run |
| R | Live 1280×720 controls and readability | Not run |

## Implemented: Stage 3, Increment 3 — Territory commands

- Each turn starts with an empty eligibility record. Movement records each entered occupied territory owned by the active participant, including the final space; a zero-step landing on owned land also qualifies. Only a final landing on Base (0), Checkpoint A (6), or Checkpoint B (18) grants access to every owned territory. Pass-through and the Exchange (12) never grant global access.
- After movement and any mandatory toll, the active participant can summon on a legal vacant landing, improve, change terrain, exchange, move, or pass with End Turn. The five successful board actions share one action slot. Rejections, previews, cancel and paid tolls leave it available; pending debt blocks it. Gold markings identify command-eligible spaces. Inspect a marked tile to open the command dialog. Quotes do not change match state, and commitment revalidates the action before spending. A discarded, superseded or old-session confirmation cannot commit; existing timer-generation checks also invalidate stale Rival callbacks.
- **Improve:** choose any higher level through 5 for `100 × (2^(newLevel − 1) − 2^(oldLevel − 1))`. Costs by starting level: L1→2/3/4/5 = 100/300/700/1500; L2→3/4/5 = 200/600/1400; L3→4/5 = 400/1200; L4→5 = 800. Chains do not affect price. The quote shows current/proposed level, wallet, value, toll and Total Power. Occupant and stats are unchanged.
- **Terrain:** choose another ordinary element for `100 × level + 200` (300/400/500/600/700); the cost branch for future non-chain source terrain is `100 × level`. No Neutral or multi-element terrain is added. Preview shows both chain counts and affected values/tolls plus wallet and Total Power. Ownership, level, occupant, affinity and stats remain unchanged even if that creature could not deploy onto the new terrain. The board now uses live terrain rather than the original map color and label for ordinary spaces.
- **Exchange:** validate the incoming creature from the active hand under the existing deployment checks and pay its printed cost only. The incoming instance leaves the hand before the outgoing instance returns; the incoming board stats start at printed values. The outgoing hand instance has no injury, permanent-stat or territory-status data, and uses its definition's printed stats. Ownership, terrain and level are unchanged; nothing is destroyed.
- **Move:** destination must be the actual adjacent space in either direction (±1 modulo 24), vacant, ordinary and legal under printed terrain restrictions. Occupied and special spaces and jumps are blocked. `card_72` Living Flame and `card_189` Stone Wall are Defensive and cannot use normal movement. Cost is zero; the same instance keeps permanent stats and current Health, loses its old territory status, and takes ownership of the destination without changing its level. The origin loses owner/occupant/status, resets to level 1 and retains terrain. No token movement, toll or income is triggered. No activated movement is implemented.
- Every completed command logs actor, affected space(s), and cost. Voluntary spending never creates debt. In the current foundation, command previews include changes to land values, tolls, share prices and Total Power. The catalog and both fixed recipes were not edited.
- **Temporary Rival policy:** keep the existing summon-first and discard behavior. If no legal summon is selected, consider only legal one-level improvements that leave at least 200 crystals. Prefer an affinity match, then higher current chain count, then lower space ID. Pass if none qualify. No Rival terrain changes, exchanges or creature moves. These reserve/level preferences do not constrain the human. Increment 4 adds mandatory liquidation and bankruptcy without expanding this optional-action policy.

### Acceptance results

Open `stage3-command-checks.html` on the project server. It reports Pass/Fail for each deterministic fixture. Source inspection checked rule wiring, expected fixture values, and use of the existing turn/session paths; it did not execute gameplay. None of the development pages or the live 1280×720 smoke check were run in this environment.

| Case | Fixture | Executed status |
| --- | --- | --- |
| A | Owned landing, highlight/inspector and zero-step access | Not run |
| B | Two entered lands and turn reset | Not run |
| C | Base and both checkpoint landings grant global access | Not run |
| D | Passing Base or either checkpoint does not | Not run |
| E | Exchange does not grant global access | Not run |
| F | L1→2: 100 cost, 200 value, 60 toll | Not run |
| G | L1→5: 1500 cost, plus all cumulative prices | Not run |
| H | Two-territory chain: 300 value, 90 toll | Not run |
| I | Maximum level and invalid targets rejected | Not run |
| J | Unaffordable improvement leaves state intact | Not run |
| K | Fire→Earth: 300 at level 1; both chains reprice | Not run |
| L | Living Flame retained on Water; Stone Wall on Air | Not run |
| M | Exchange clears injuries and retains level | Not run |
| N | Six-card exchange, restrictions and identity | Not run |
| O | Free move, level reset, stats and chain effects | Not run |
| P | No token movement or landing effects | Not run |
| Q | Both Defensive creatures blocked | Not run |
| R | Special, occupied and forbidden destinations blocked | Not run |
| S | Shared normal action limit across summon and commands | Not run |
| T | Paid toll leaves action; pending debt blocks | Not run |
| U | Pure preview/cancel and old confirmation invalidation | Not run |
| V | Rival summon priority, legal upgrades, reserve and ranking | Not run |
| W | Draw, discard, renewal, summon, toll and lap income regression | Not run |

## Implemented: Stage 3, Increment 2 — Territory economy and tolls

- Ownership requires an occupant on ordinary land. Vacant land starts at level 1 with base value 100 and contributes no owned value or toll; special spaces, including the Exchange at 12, remain unclaimable. Derive economy from current ownership, terrain, level and wallet rather than storing derived amounts on tiles.
- Chains are per owner and per Fire, Water, Earth or Air terrain across the entire map; creature affinity and adjacency do not count. Both actual chain size and the capped multiplier are displayed. Sizes 1/2/3/4/5+ use `10/15/18/20/22` tenths. Non-chain terrain uses 10 tenths.
- Levels 1–5 use `unchained = 100 × 2^(level − 1)` (100/200/400/800/1600). `value = floor(unchained × chainTenths / 10)` and `toll = floor(value × tollPercent / 100)`, with toll percentages 20/30/40/60/80 and no active extra modifiers. Total Power was originally wallet plus owned land value; the Exchange increment adds share market value as described above.
- Every completed landing has a unique ID. An opponent-owned final destination creates a single obligation from that landing's current toll; route pass-through never creates debt. Affordable payments move the exact amount and log payer, recipient, space and crystals. They do not consume the normal board action. Checkpoint income remains 50 on first visit per lap; qualified Base income at this stage was `200 + 20 × (lap − 1) + 20 × actualOwnedCount`. Later increments add lap healing and share dividends.
- **Historical temporary debt blocker:** Increment 2 froze the obligation but did not transfer partial payments. Increment 4 replaces it with cash-first liquidation and bankruptcy, described above.
- Increment 2 added the economy only; territory commands were added in Increment 3 above. No combat, equipment, spells, share trading or new cards/maps were added.

Open `stage3-economy-checks.html` on the same server as the game. It reports each of the 25 matrix cases and A–O separately. All are **Not run** at handoff: source and static review do not execute the browser fixtures or the 1280×720 live layout. Existing Stage 1–3 check pages are still available; the Increment 1 Rival landing fixture now expects the real 20-crystal toll.

## Post-Prompt 9 — Card-name migration
- Updated only the `name` field of each of the 32 authoritative card definitions. Card IDs, non-name fields, both immutable deck recipes, and instance allocation are unchanged. Hands, deck lists, inspectors, deployed creatures, and summon messages already resolve names from definitions by card ID. Draw and discard logs still omit card names. No gameplay conditions depended on old display names.
- Source comparison against the supplied table found no quantity discrepancies and no duplicate or unresolved IDs: 32 Common cards (18 creatures, 6 items, 8 spells); Player 50 copies across 26 IDs (28/9/13); Rival 50 copies across 18 IDs (36/6/8); 12 shared IDs. Rock (`card_308`) is a 40-crystal Tool with First strike, Attack+10 and Health+10, with two Rival copies. Leather Vest (`card_286`) is zero-cost Armor with Health+20, with two copies in each recipe.
- Updated the Stage 2 catalog and Stage 3 presentation fixtures for the renamed catalog. Browser check pages and live play were not run for this migration. No gameplay features were added.

## Post-v1.2 regression review

The JSON catalog was compared by ID against Prompt 9A's migration/quantity table. Both recipes match (including absent entries), with 50 cards each and 12 shared IDs. Reviewed the production setup, movement, income, turn/draw, summon, restart and rendering paths. No concrete production regression was identified, so production rules, UI and recipes were not changed. All new fixtures and injected values are confined to the development pages; ordinary Play still uses its regular decks, randomness and timers.

| Requested section | Browser status | Source finding and fixture coverage |
| --- | --- | --- |
| 1. Board and match setup | **Not run** | `stage1-checks.html`: exact clockwise coordinates, special spaces, starting wallets, shared tokens, half-threshold coin mapping and both fixed orders. `stage3-checks.html`: 20 vacant level-1 territories worth 100 each. |
| 2. Movement and income | **Not run** | Stage 1 now probes all six roll buckets and repeat arrivals at both checkpoints; existing fixtures cover lap qualification and 500 then 820 without land. Stage 3 adds two actual claims, separate checkpoint income, a 240-crystal first Base payment and unchanged damaged Health. Source has no dividend or healing path. |
| 3. Fixed decks and hands | **Not run** | Recipes match by source comparison. Stage 2 covers the deal, first normal draw, both discards, count-only pile display, and 6/0 → 7/49 → 6/49. Stage 3 additionally checks a full renewal shuffle and fresh IDs while retaining the exact deployed and held objects. |
| 4. Creature summoning | **Not run** | Stage 3 asserts the five named cards' printed and runtime stats, exact costs, off-affinity claims, both Defensive terrain restrictions, exact-copy transfer, and identical legality for Rival. Existing cases cover all special spaces; a new session fixture checks cancellation and repeat confirmation. |
| 5. State safety | **Not run** | Stages 1–3 cover duplicate roll, turn handoff/draw, discard and summon, plus both turn orders, read-only inspection (apart from selection), and stale restart callbacks and commands. |
| 6. Presentation | **Not run** | Source resolves names by card ID. Stage 2 checks names and numeric zeros in hands/card inspection; Stage 3 checks deployed names, attacks and summon log text. The Stage 3 page includes a manual 1280×720 checklist for ordinary Play, including View decks and action readability. |

Run the three development pages on the same project server as `index.html`; each reports its executed assertions. Then open ordinary Play at 1280×720 and follow the Stage 3 manual checklist. No tolls, territory commands, bankruptcy, healing, combat, spells, trading, victory handling or progression were added.

## Implemented: Stage 1
- Title, Play, Restart Prototype, and the exact Crystal Circuit: 24 clockwise perimeter spaces on a 7×7 grid, inspectable terrain, and two tokens that can share a space.
- Player and Rival start at Base with 200 crystals and Total Power, zero laps and unvisited checkpoints. Initial placement does not pay.
- A fresh coin flip sets a fixed turn order. A round advances after both turns. Draw and Spell are no-ops; Roll commits a single 1–6 result, then movement traverses each edge. End Turn is available after landing. The temporary Rival rolls, moves, passes its board action, and ends automatically.
- Arrivals award +50 per newly marked checkpoint. Both markers qualify the next Base arrival for `200 + 20 × (lap - 1) + 20 × ownedTerritoryCount`, then clear. The original Stage 1 route-only fixture has no ownership or trades (it now passes at the Exchange), so Total Power equals wallet. Expected first and second circuit totals: 500 and 820.
- Status, input hints, inspector, and scrollable event log are derived from state. Restart invalidates old animation and Rival callbacks.

## Stabilization and known defects
- Fixed title/board visibility rules that could override the `hidden` attribute. Fixed log scroll snapping during inspection/re-rendering and log resizing when the inspector changes. Space buttons retain focus across renders.
- No other concrete Stage 1 defects identified in review. Deterministic runtime and 1280×720 interaction checks were not run in the editing environment; browser behavior is unverified.
- To run deterministic checks, open `stage1-checks.html` on the same project server as `index.html`. It uses its own clock, rolls, and fixtures, and is not loaded by ordinary Play. For live checks, open normal Play at 1280×720: inspect Base for both tokens, double-click Roll and End Turn, restart mid-hop and before a Rival roll, and scroll a long log while inspecting spaces. Watch the board and controls stay in place. Random Rival-first restarts are supposed to start a new Rival turn.

## Source layout
`config.js` holds map and constants; `state.js` sets up participant and board state; `rules.js` processes authoritative actions and income; `session.js` schedules movement and the Rival; `main.js` wires the browser; `ui.js` renders state.

## Implemented: Fixed card reference
- `Power_Crystals_Fixed_Decks.json` preserves the records supplied as readable JSON. `fixed-decks.js` builds one immutable definition per ID and a separate immutable recipe for each participant. It checks definition fields, unique IDs, recipe references, the 1–4 copy range, and every quantity against the approved recipe by ID. Invalid records are reported, not corrected.
- Catalog: 32 cards (18 creatures, 6 items, 8 spells). Player (`starter_fire_earth`): 50 copies across 26 IDs (28/9/13). Rival (`rival_fixed`): 50 copies across 18 IDs (36/6/8).
- From the board, **View decks** opens a read-only Player/Rival reference with quantities, totals, and a card inspector. It does not build a draw pile, deal cards, execute rules text, or edit recipes. The board loop is unchanged.

## Implemented: Opening deal and public hands
- On Play and Restart, `opening-deal.js` expands each approved recipe into 50 distinct instances and applies Fisher–Yates independently to each pile. Four instances move to each owner's hand before the existing single coin flip starts the turn loop. The shared definitions and recipes are unchanged.
- A page namespace and monotonic allocator keep instance IDs distinct across both players and restarts; future refill code can reuse `expandRecipe` for new copies. Moving a copy does not change its ID.
- Both hands are face-up with counts, and any individual copy is inspectable regardless of ownership or cost. The interface gets the hand and remaining pile count only; View decks still shows fixed recipes. Inspection never plays a card or changes a turn.
- The opening deal itself is 4 in hand and 46 in pile for each side, before the first normal draw. Restart rebuilds both piles, clears board and hand selection, and invalidates old movement and Rival timers.

## Implemented: Normal draw and discards
- Every committed turn starts with one normal draw, including the first turn after the opening deal. An empty pile is rebuilt from the active participant's full original recipe, with 50 fresh instance IDs and a fresh shuffle, before drawing one. Drawing the last existing copy leaves the pile at zero until the next draw.
- At seven cards, the turn stays in Draw. The human can inspect all cards but can confirm only a copy from their own hand for the current pending draw. That copy moves to the spent list; stale and repeated confirmations cannot remove another card. The same turn then proceeds through the skipped Spell phase to Move.
- Rival uses only its own hand to select the most recently drawn copy among duplicates, or the newest copy if no duplicates exist, then follows its usual roll-and-pass routine. Draw and discard log entries do not reveal upcoming cards. Restart clears pending discards and prevents old callbacks or discard commands from affecting the new session.
- Live play check — the first actor shows 5 in hand / 45 in pile. On your third turn, inspect a Rival card (confirm stays disabled), then select any of your seven and confirm. You should have six cards and be able to Roll in the same turn without another draw. Try restarting with a discard pending. Live browser checks were not run during editing.

## Stage 2 verification

Open `stage2-checks.html` on the same server as the game. It reports Pass/Fail for each deterministic case and exercises the production deck loader, opening deal, turn and discard rules, session scheduling, hand inspector, and log renderer. Its fixed rolls and shuffle, fake clock, and near-empty pile fixture are not loaded by `index.html`. No production behavior changed in this verification pass.

| Requested check | Status at handoff | Evidence and next step |
| --- | --- | --- |
| 1. Card data | **Pass — source inspection** for both per-ID recipes against the loader’s approved quantity table, 32 definitions (18/6/8), 12 shared IDs, both 50-card totals, two Player Wayfarer Leathers, the five zero costs, zero Attack, Tool type, and Hearthfire restrictions. **Not run — independent full comparison.** | The original Prompt 5 text is not separately available in this revision. Paste its raw JSON body into a separate file, then select that file on the check page to compare all non-name fields of the 32 definitions and each quantity in both recipes. Current display names are checked separately against the migration table; the shipped JSON is not an independent baseline. |
| 2. Opening and first draw | **Not run — browser fixture.** | Captures 100 distinct IDs and 4/46 for each side before turn order, then 5/45 vs. 4/46 for each coin outcome before any scheduled Rival action. |
| 3. Overflow and duplicates | **Not run — browser fixture and live controls.** | Drives both participants to seven using normal turns. Checks blocked human actions, the exact duplicate instance spent, no extra draw/discard, and one completed Rival turn. |
| 4. Empty pile | **Not run — browser fixture.** | Leaves one copy in the Player pile at a normal turn boundary, then checks 6/0 → 7/49 → 6/49 and verifies original hand IDs, exact refill counts by definition, and 50 fresh IDs. |
| 5. Public hands and restart | **Not run — browser fixture and live UI.** | Exercises both hand inspectors, count-only pile display, Rival discard rejection, a restart during a pending discard, and old vs. new Rival callbacks. Source inspection confirms View decks reads fixed recipes, not runtime piles. |
| 6. Board regression | **Not run — browser fixture.** | Drives eight Player rolls of six through the live turn path with the Rival taking scheduled turns and overflow resolved. Checks 500 then 820, marker resets, Total Power, round advancement and handoff. |

Static validation found no blocking issues; it did not execute these tests. For the live smoke check at 1280×720, press Play and inspect both hands and View decks. On your third turn, check the seven-card hand, disabled Roll and End Turn, and Confirm discard only for a Player card. Confirm once and reopen the inspector: six cards, no extra draw, and Roll available. Restart during another pending discard and again just as the Rival becomes active; only the new session should draw or act.

## Implemented: Stage 3, Increment 1 — Summoning and ownership

- On landing on an empty ordinary territory, the Player can inspect any hand card, select a marked legal creature from their own hand, and click **Summon** to pay the displayed cost, or use **End Turn** to pass. A summon consumes one board action but does not move the token or end the turn. A rejected or unconfirmed choice does not change the hand, wallet, territory or action.
- Each ordinary space stores its terrain, level (1), base value (100), owner, and optional occupant. The occupant retains the exact original card instance and stores its own Attack, current Health and Max Health. The board shows cyan Player and coral Rival ownership borders, with owner initials, terrain, level, name and stats; the inspector also shows Max Health, affinity and printed text. Movement tokens are separate.
- Both actors share the same legality checks. Affinity is not a restriction by itself; Wandering Hearthfire cannot enter Water and Bedrock Bulwark cannot enter Air. There are no additional summon prerequisites or summon-discard costs in the shipped definitions. No separate Foundation GDD was available in this project revision, so legality for the shipped catalog is based on the supplied Stage 3 rules and fixed card definitions. The optional structured `summonRequirements` fields allow an owned-terrain prerequisite and a quoted discard cost without inferring costs from unrelated rules text or altering the catalog.
- Rival checks its hand after landing and picks a legal creature by matching element, higher printed Health, lower cost, then earlier hand slot. It passes if there is no legal summon. An enemy-occupied territory can be passed without toll; no replacement or invasion is allowed.
- Total Power is wallet plus the base values of owned territories. The unchanged lap formula already counts actual ownership, so every owned territory adds 20 crystals per completed lap.
- Static validation: no blocking issues. Browser checks were not executed here. Open `stage3-checks.html` for the deterministic summon/decline, identity, timing and legality, Rival, board rendering, restart, and lap-bonus checks. The Stage 1 and 2 check pages remain no-summoning regression fixtures. At 1280×720 in ordinary Play, verify the cost and eligibility before summoning, the resulting tile and inspector, the next turn's draw, and that Restart clears claims.
