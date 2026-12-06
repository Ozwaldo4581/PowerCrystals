# Phase 37A completion

## Starting and implementation revisions

GitHub `main` and the implementation checkout agreed on `d4878697049152368333401de4fd633459f23623`, the Phase 37 merge. The supplied clean checkout pointed to the Phase 35 merge `275653fab4169a33fb27f4dbd0a165ca47d3aeac`. A separate checkout based on Phase 37 carries `codex/phase-37a-flexible-post-roll-actions`. [Phase 37 report](PHASE_37_COMPLETION.md)

The implementation revision is `ba7acc67e58305b4df1a87c9d4b0ac2c39067b7b`. [Implementation](https://github.com/Ozwaldo4581/PowerCrystals/commit/ba7acc67e58305b4df1a87c9d4b0ac2c39067b7b)

## Turn sequence and action allowances

1. Start the active participant's turn, draw, and resolve mandatory decisions.
2. Cast a first spell or choose **Pass**. Resolve any card-granted extra casts and decisions from this spell window.
3. Choose **Roll Die** when available, or resolve the movement that replaces the roll. Settle the landing, Exchange, combat, tolls and other obligations.
4. Use the ordinary board action and second spell in either order. Summoning, ordinary territory commands and qualifying landing invasions share one board-action allowance. The second spell has an independent allowance. Quick actions and extra casts follow their printed timing.
5. Choose **Pass** to forfeit any legal optional actions that remain. Choose **End Turn** after passing or when no legal optional action remains. Mandatory continuations take priority over both controls.

The rules check live hand, board, wallet, targets and payment on each commitment. Opening or canceling either action dialog leaves the allowances available. A summon can create a spell target. A spell can fund a summon, alter its deployment conditions or move the caster to a legal summon site. Used allowances carry through all continuations and reset when a new turn starts. [Rules overrides](RULES_OVERRIDES.md#phase-37a-turn-and-spell-timing)

## Movement, combat and status timing

A committed spell keeps its first or second spell context through discard, targeting, protection, private pile choices, movement, equipment selection, combat choices, **Continue**, obligations and liquidation. Second spells return control to the combined action phase after settlement. The first spell window retains its established progression to movement and any card-granted extra casts.

Late transportation keeps the earlier normal roll or its spell-granted replacement and resolves the applicable arrival effects. Summon checks use the new position. For the caster's own relocation, command reach refreshes from the destination and uses the usual Base, checkpoint and Remote command rules. An eligible landing invasion can use the remaining ordinary board action. Base Recall targeting the other participant applies that relocation to the other participant and preserves the caster's command reach. Structural spells use their documented creature movement and remote combat rules.

The second-spell status clock runs once when the combined phase opens, after the normal landing and its pending decisions settle. A continuation returns to the same phase without running the clock again. A forced end through bankruptcy processes any due second-spell expiration if the turn skipped the combined phase. First-spell, next-roll, next-complete-turn and other turn clocks retain their existing timing. Base victory and round 100 settlement still use the committed result path.

## Rival policy

The Rival evaluates the currently legal spell and board candidates with its existing scores and chooses among those actions and Pass. For the highest-scored candidate in each category, it can project one legal follow-up from the opposite category and compare the resulting scores. Public projections use visible hands, board and economy and keep private information and authoritative randomness outside evaluation. The Rival evaluates the live state again after each commitment and its mandatory continuations.

## Turn Controls and Inspector

**Summon** and **Cast Spell** stay visible during the combined phase and are disabled when unavailable. Available territory commands and abilities are shown in Turn Controls. **Pass** gives way to **End Turn** when optional actions end, and mandatory choices retain their own controls. The Inspector presents actions for the currently selected card or territory. Both entry points use the same dialogs and commitments. Direct selection retains its highlight and pressed state. Territory upgrades still trigger participant-colored notices and board highlights, and the fixed Player and Rival HUD panels keep Wallet and Total Power visible.

## Verification

### Commands

```sh
npm ci --cache /tmp/power-crystals-phase37a-npm
npm run validate:catalog
npm run test:expansion
npm run build
npm run preview
```

```sh
PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs CHROMIUM_PATH=/usr/bin/chromium \
  node scripts/check-phase-36-browser.mjs PREVIEW_URL SUBDIRECTORY_URL
PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs CHROMIUM_PATH=/usr/bin/chromium \
  node scripts/check-phase-37-browser.mjs PREVIEW_URL
```

### Deterministic suites and build

Node.js 24.22.3, npm 11.19.1 and Vite 7.3.8 ran the locked build. The production build transformed 220 modules. Catalog validation verified all 471 ordinary collectibles, five named generated forms, eleven reserved Rival Specials, and both original 50-card recipes.

All 2,539 deterministic cases passed. Phase 37's 2,499 cases carry forward. The 40 added cases cover symmetric action order, optional and mandatory decisions, both spell windows and extra casts, Quick actions, transportation and both combat orders, off-turn discards, private piles, obligations and liquidation, status boundaries, temporary legality, invalid and repeated commitments, the draw and roll limits, and match settlement. The Rival fixtures check public information, RNG isolation, Pass and an action order chosen by lookahead.

### Chromium comparison

The exact Phase 37 checkout was built separately. Headless Chromium 156.0.8078.79 ran `verification.html` via **Run All Tests**, the independent fixture pages and the focused production runners.

| Check | Phase 37 baseline | Phase 37A |
| --- | ---: | ---: |
| Chromium regression, 32 suites | 543 passed, 13 failed | 543 passed, 13 failed |
| Layout | 33 passed | 33 passed |
| Inspection | 68 passed | 68 passed |
| Deployment cost | 4 passed | 4 passed |
| Layered combat | 80 passed | 80 passed |
| Historical production smoke | 188 passed | 188 passed |
| D3 smoke | 22 passed | 22 passed |
| Phase 34 FINAL smoke | 24 passed | 24 passed |
| Standalone profile and reward | 13 and 9 passed | 13 and 9 passed |
| Standalone audio | 54 passed, 1 failed | 54 passed, 1 failed |
| Phase 36 focused, including subdirectory deployment | 14 passed | 14 passed |
| Phase 37 and 37A focused production scenarios | 10 passed | 15 passed |

The carried regression reproduced the same 13 case IDs. The standalone audio failure is `audio/1`. Both seventh-slot discard checks and the wrapped 1920×1080 turn prompt pass.

- Summon and territory cases `summon/10`, `summon/11`, `summon/12`, `summon/14`, `commands/K`, `debt/I`.
- Combat and assist cases `battle-presentation/L`, `battle-presentation/N`, `battle-presentation/P`, `creature-assist/M`.
- Movement and audio cases `movement-status/O`, `token-movement/7`, `audio/1`.

The 15 focused production scenarios reported zero uncaught browser errors. They exercise `1280×720` desktop, `393×852` and `320×568` portrait, and `852×393` landscape. Coverage includes **Roll Die** and **Pass**, simultaneous action controls and disabled styling, optional action exhaustion, explicit turn handoff, both action orders for the Player and Rival, exact card selection, shared Inspector and Turn Controls dialogs, movement and combat continuations, upgrade notices, and fixed participant panels. The layout route also covers `1920×1080`.

### Replays

The single-phase flow matched exact Phase 36 for 200 fixed-recipe, 48 obligation and 16 randomized-board matches. The historical two-spell flow matched exact Phase 37 for 16 randomized-board matches. The comparator checks normalized logs, metrics, settlements, results and terminal state. The historical captures are independent of the Phase 37A policy. Two independent Phase 37A captures matched all eight games at each of the two seeds for 16 exact reproductions.

Use `node scripts/compare-increment-10-b4-replays.mjs capture CHECKOUT PROFILE SEED COUNT OUTPUT.gz` to produce a capture. Add `randomized` for production setup, `--two-spell-phases` for the historical Phase 37 flow or `--flexible-post-movement` for Phase 37A. Compare two captures with `node scripts/compare-increment-10-b4-replays.mjs compare-exact BASELINE.gz CANDIDATE.gz`. The two start seeds used here were `20270701` and `4294967246`.

### Randomized simulation

```sh
node scripts/phase-36-audit.mjs 20270701 100
node scripts/phase-36-audit.mjs 4294967246 100
node scripts/simulate-phase-34-final.mjs 20270701 120 0 --randomized
node scripts/simulate-phase-34-final.mjs 20270701 120 120 --randomized
node scripts/simulate-phase-34-final.mjs 4294967246 120 0 --randomized
node scripts/simulate-phase-34-final.mjs 4294967246 120 120 --randomized
node scripts/simulate-phase-34-reserved-specials.mjs 60 20270701 --randomized
```

| Cohort and start seed | Completed | Failed | Player wins | Rival wins | Base endings |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fixed recipes · `20270701` | 100 | 0 | 0 | 100 | 100 |
| Fixed recipes · `4294967246` | 100 | 0 | 2 | 98 | 100 |
| Ordinary expansion · `20270701` | 240 | 0 | 4 | 236 | 240 |
| Ordinary expansion · `4294967246` | 240 | 0 | 5 | 235 | 240 |
| Reserved Rival Specials · `20270701` | 180 | 0 | 9 | 171 | 180 |
| **Total** | **860** | **0** | **20** | **840** | **860** |

The seeded Player policy alternates its preferred action category and reevaluates legality after each effect. The Rival uses the production evaluator. The audit recorded both orders within the combined phase for both participants and checked that each commitment matched its ordinary or card-granted allowance.

| Participant | Board action then spell | Spell then board action | Board action only | Spell only | Neither | Combined Pass | Direct End Turn |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Player | 788 | 709 | 13,536 | 884 | 10,783 | 2,330 | 24,036 |
| Rival | 345 | 161 | 17,240 | 186 | 9,174 | 8,186 | 18,080 |

Direct ends include turns with exhausted allowances and turns with no legal optional action. Second-window spell passes count explicit passes while a cast was still available under the allowance. A combined Pass can also close the board allowance after the final second-window cast.

| Participant | Spell window | Casts | Passes | Extra casts included | Participant moves | Creature moves | Combats |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Player | First | 4,344 | 23,031 | 35 | 0 | 123 | 162 |
| Player | Second | 2,401 | 2,239 | 20 | 0 | 111 | 143 |
| Rival | First | 2,048 | 25,284 | 8 | 0 | 60 | 78 |
| Rival | Second | 692 | 8,161 | 0 | 0 | 26 | 24 |

The audit recorded 10,036 battles, 8,300 obligations and 3,710 liquidations. Bankruptcy shortened 314 Player turns. The entitlement, draw, roll, settlement and final-state checks reported zero violations and zero unresolved decisions or continuations.

Two randomized double-Skip fixtures also settled as draws after 100 complete rounds. A supplemental, transport-heavy recipe ran both sides on seeds `20270701` through `20270712`. All 12 matches reached Base victory. A repeat run produced the same full per-match summary. Among second spells it observed 39 Player and 19 Rival participant relocations, 30 Player and nine Rival creature moves, and 19 Player and six Rival combats. For that recipe each side used four copies each of `card_16`, `card_18`, `card_19`, `card_94`, `card_96`, `card_161`, three each of `card_341`, `card_363`, `card_402`, `card_480`, and two each of `card_375`, `card_403`, `card_415`, `card_423`, `card_438`, `card_462`, `card_463`.

### Known limitations

The Chromium results come from scripted headless runs. Physical touch devices, audible playback and assistive technology remain manual checks. Seeded win counts describe the recipes and policies used in the audit.

### Manual playtesting checklist

- Start a normal match. Cast a first spell, roll, then play a summon and a second spell in both orders across two turns. Cancel both dialogs once and check that each action remains available.
- Cast a wallet or deployment spell before summoning. Summon a legal spell target, then cast on it. Confirm that a used action stays dim while another legal action remains enabled.
- Pass immediately and after one action. Confirm that the current participant stays active until **End Turn** and that a turn with zero legal actions offers **End Turn** directly.
- Try relocation before and after summoning. Enter enemy land and resolve an invasion or toll, including equipment and **Continue** where offered. Check the remaining allowances and live command reach.
- Observe Rival turns, both colors of upgrade notification, reduced motion and fast Rival playback. In mobile portrait and landscape, select the seventh card during a mandatory discard and read the full Wallet and Total Power values for both participants.
