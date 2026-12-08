# Phase 40 playtest handoff

Phase 40 adds public dice selection, four independent post-movement allowances, readiness for new creatures, carried equipment and viewer-scoped private hands to Crystal Circuit. Both game modes use the same gameplay rules. The economy uses the new level table, owned-chain share prices, 15% per-element dividends and the 3,000 Total Power Base threshold. The working branch starts at the Phase 39 main commit `f0e91940e6df91f8bb6a70290bf9f5479c4afa3b`. [Proposal](PHASE_40_PROPOSAL.md) · [487-definition impact register](PHASE_40_CARD_REGISTER.md)

The proposal records the playtest decisions, including literal 8–12 Sprint faces, destination-indexed upgrade prices, the Sky Llama timing window, one extra selection, and carried-item use and conflict priority. Once a hand-targeting action is committed, an empty eligible subset resolves without changing cards. A carried weapon’s physical-only Attack bonus does not apply to the scroll’s attack. Twin Batons’ unqualified second strike applies to the chosen mode, including a scroll. [Examples and interpretations](PHASE_40_PROPOSAL.md#playtest-decisions) · [Card rulings](PHASE_40_CARD_REGISTER.md)

## Seeded pacing

Each column uses the same 100 consecutive seeds from 20270701 through 20270800, the original fixed decks, and the same legal setup-token policy over the original token pool. The scripted Player policy acts through the game session and the other seat uses the Rival. Phase 40 adds legal dice selection and attachment decisions. The Rival considers an attachment after its other optional actions and keeps 120 C available when buying gear. The recurring D4 setup choice is covered in dedicated checks and the regular setup UI. These are simulated round and turn measurements. Human session minutes require timed playtests.

| Measure | Phase 39 | Phase 40 |
| --- | ---: | ---: |
| Completed matches | 100 | 100 |
| Base victories, all Rival | 100 | 100 |
| Round-limit finishes in the sample | 0 | 0 |
| Final rounds, median | 29 | 23 |
| Final rounds, interquartile range | 25.5–34 | 20–26 |
| Final rounds, range | 19–47 | 16–41 |
| Turns started including the finishing turn, median | 58 | 45 |
| Turns started, interquartile range | 50.5–67 | 40–51 |
| Turns started, range | 37–93 | 32–81 |
| Qualifying laps, total | 841 | 683 |
| Qualifying laps, median per match | 8 | 7 |
| Toll outcomes including toll bankruptcies | 955 | 449 |
| Toll transfers including partial payments | 112,850 C | 20,239 C |
| Median toll transfers per match | 1,094 C | 142 C |
| Liquidations | 359 | 59 |
| Bankruptcies | 32 | 1 |
| Dividend income | 5,658 C | 9,903 C |
| Median dividend income per match | 30.5 C | 57.5 C |

The scripted round-100 case ended in an exact-tie draw in both versions. Phase 40 used 66 two-die commitments and spent 2,601 Summon, 269 Spell, 1,456 Territory and 626 Equipment allowances. Phase 39 used both its ordinary board action and its late spell 236 times. All Rival wins and the reduction in median toll transfers merit attention in human sessions.

Seed **20270734** has the largest reduction, from 45 to 22 rounds and 89 to 43 started turns. Toll transfers there fall from 1,522 to 230 C. Seed **20270716** has the largest increase, from 21 to 31 rounds and 42 to 62 started turns. Dividend income there rises from 0 to 410 C.

```sh
node scripts/phase-36-audit.mjs 20270701 100 --legacy --pacing-out=/tmp/phase39-pacing.json
node scripts/phase-36-audit.mjs 20270701 100 --pacing-out=/tmp/phase40-pacing.json
node scripts/phase-36-audit.mjs 20270734 1
node scripts/phase-36-audit.mjs 20270734 1 --legacy
```

## Verification

The untouched baseline passed catalog validation, 2,565 expansion tests, production build, 39 multiplayer engine tests, 33 pooled Worker tests, and all 12 two-browser tests. On Chromium, baseline `verification.html` reported 551 passes and 12 failures across 32 suites. The baseline randomized audit digest was `d5e50d7030c412277c3cfb198b5ce37e1ae2568bb9074ac31b17d288f375a4cd`.

The Phase 40 catalog validation confirmed 487 definitions, 471 ordinary collectibles, 11 Rival-only specials, five named forms and two 50-card fixed recipes. The production build, 2,610 expansion tests, 40 multiplayer engine tests, 35 Worker tests and all 14 production browser tests passed. A 12-match supplemental run through the multiplayer engine used rotating ordinary expansion recipes, executed 6,943 commands and finished 11 matches at Base and one at the round limit. The built `verification.html` passed 563 assertions across all 32 suites. Its browser simulation completed seed 20270701 in 20 rounds, with six laps, 54 C in dividends and five Equipment uses.

Both desktop and narrow Chromium views exercised public dice selection and cancellation through the title screen, D4 setup and standard match controls. Independent multiplayer contexts verified public attachment inspection, private Substitute choices, and reconnect into a sealed equipment decision. The complete two-browser run finished at Base in round 22 after 142 UI actions and also exercised reconnect, rematch and concession. The final Phase 40 audit digest was `2bff999421630fcd07a62d3c97ebc3611240e5915280f7ee89ae4ab5d18fce04`.

```sh
npm ci
npm run validate:catalog
npm run test:expansion
npm run build
node scripts/phase-36-audit.mjs 20270701 100

cd multiplayer
npm ci
npm run test:engine
npm test
npm run test:browser
```

Run `node --test --test-name-pattern='prepaid gear|scoped Substitute' test/browser-gameplay.test.js` from `multiplayer/` for the focused two-browser reproductions. The equipment scenario carries Returning Disc, casts Fire Scroll and checks the Disc’s explicit return and the Scroll’s final discard. The Substitute scenario reloads the caster before selecting the replacement and compares both seats’ snapshots and rendered choices. [Browser scenarios](../multiplayer/test/browser-gameplay.test.js)

## Human playtest list

- Compare liquidity and the timing of Base wins in the two pacing seeds. Record whether human players choose shares, improve land or hold cash and whether this changes the observed toll distribution.
- Carry Chainmail on a ready Mercenary. Move it one space into a Rat and play Fire Scroll as the fresh card. Verify the battle applies armor and the scroll attack, rejects a second physical item and settles each paid copy once. Repeat across a reconnect between battle commitments. [Worker scenario](../multiplayer/test/worker.test.js)
- Cast Substitute against an enemy Mercenary while the opponent holds Rat and Sword. The caster pays first and receives Rat as the sole candidate. The opponent sees their own hand and cannot submit the chooser’s handle. Reconnect as the caster before selecting Rat, then check the new defender’s readiness and the closed reveal. [Worker scenario](../multiplayer/test/worker.test.js)
- On a narrow viewport, select the D4 setup token, cancel the first dice preview, then commit a selection. Compare dice values with the other seat. Repeat with Drag, a second die and a fixed result to compare the displayed forecast with the final route.
- Log whether Quick, sickness expiry, item returns and the extra-selection timing are clear without consulting the proposal. Time complete human sessions if table duration matters.
