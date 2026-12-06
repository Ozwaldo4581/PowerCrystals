# Phase 35 completion

## Starting revision

Development used `codex/phase-35-persistent-economy` in `Ozwaldo4581/PowerCrystals`. The supplied `work` branch was clean at `6230c95110469641a67a81f59b94d65da601ea03`. Remote `main` pointed to `3fabc06e259a7eb9b95058d89908ab054f8c35ad`, the Phase 34 FINAL merge. Its history includes merged D3 at `3a1ecf1920781ab94d86005a1f25fba6c8f62e4f`. Phase 35 branched from the verified remote `main`, and the regression baseline used a detached checkout of that exact revision. [Phase 34 FINAL merge](https://github.com/Ozwaldo4581/PowerCrystals/pull/23) · [D3 merge](https://github.com/Ozwaldo4581/PowerCrystals/pull/22) · [Phase 34 completion](PHASE_34_FINAL_COMPLETION.md)

The exact replay comparisons used implementation checkpoint `2253c5ec74bb46de8837f97b1e8480363f1729f1`. The final development SHA is `3284b7f54786590220e9757ba577744c46c659d2`. It includes the IndexedDB menu fixture updates and the audio settings concurrency fix. The follow-up documentation commit records the executed checks in this report.

| Registered availability | Count |
| --- | ---: |
| Ordinary collectible | 471 |
| Named match-only forms | 5 |
| Reserved Rival Specials | 11 |
| Master definitions | 487 |

The ordinary pool reconciles to 170 Common, 155 Uncommon and 146 Rare. Validation checked 367 references, six aliases, the registered handler bindings and both original 50-card recipes. Eligibility is derived from registered ordinary cards. [Catalogue coverage](catalog/implementation-coverage.json) · [Validator](../scripts/validate-catalog.mjs) · [Original recipes](../Power_Crystals_Fixed_Decks.json)

## Economy and pack opening

| Profile event | Effect |
| --- | --- |
| New profile | Original starter collection and deck, 200 CS and two unopened standard packs |
| Player victory | 50 CS and one unopened standard pack |
| Loss, draw or concession | No reward |
| Confirmed pack purchase | Spend 200 CS and add one unopened standard pack |
| Destroy an eligible unprotected copy | Gain 5 CS for Common, 10 CS for Uncommon or 15 CS for Rare |

Crystal Shards (CS) are persistent profile currency. In-match crystals (C) continue to use the match economy. Standard pack opening independently draws five Common, three Uncommon and one Rare, with uniform sampling and replacement within each rarity. Production uses the browser's cryptographic random samples with rejection sampling for an unbiased pool index. Pack IDs, rewards and card draws use a separate random source from gameplay. [Profile store](../profile-store.js)

Opening commits the pack's nine card IDs and rarities, ownership additions, acquisition labels and opening revision together. A card is marked new when its owned count immediately before that draw is zero. Later copies of that card in the same pack are marked duplicates. The reveal uses the production card renderer, supports individual reveals and Reveal All, and follows the reduced-motion preference. Open Packs can show any saved opening after leaving or reloading. Recovered results show the committed cards without replaying the acquisition. [Pack presentation](../pack-view.js) · [Victory receipt](../reward-view.js)

For each stable card ID, protected copies equal the larger of its original starter quantity and the maximum quantity in a single saved deck. That maximum includes illegal recipes. Copies can serve multiple saved decks. The destruction confirmation shows ownership, the protection minimum, destructible copies and proceeds. Commitment rechecks the live recipe protection and removes the exact requested quantity in the same write as the CS credit. [Collection view](../collection-view.js) · [Protection and transactions](../profile-store.js)

## Persistence

The profile schema records its version, profile identity and revision, collection, decks, selected deck, settings, match rewards, Crystal Shards, pack inventory and transaction receipts. Each pack has a stable ID, type, source and state. A committed opening stores a snapshot of the ordered results. Records for purchases and destruction use request IDs. Match rewards use the stable match ID. [Profile schema](../profile.js) · [Profile store](../profile-store.js)

A version 1 profile migrates with zero Crystal Shards and zero unopened packs. Collection quantities, saved recipes and selection, settings, historical rewards and other stored fields carry forward. The version 2 document keeps the logical key `power-crystals.profile` in the `profiles` object store of the `power-crystals` IndexedDB database. An existing localStorage profile is removed only after its replacement commits. Failed reads and writes leave the authoritative record available for recovery where storage permits. [Migration and validation](../profile.js)

A browser transaction reads the live profile, validates its identity and any expected revision, and commits the complete updated document before success reaches the interface. A retry of the same opening returns its original receipt. A stale revision prompts the player to review the changed profile. Only the original profile identity can claim rewards for a match that profile launched. Cross-tab notifications refresh the menu and open profile views. An audio settings change commits its edited fields so another tab's open audio dialog can preserve them while changing a different setting.

During verification, two Chromium tabs each read the same old localStorage revision while opening one pack, even though both used the same Web Lock. One write survived and the two tabs displayed different draws. The final implementation makes IndexedDB the single write authority. In the same test both tabs now get the same nine card IDs, with one pack opening, one revision increment and nine cards added. A failed native IndexedDB write leaves the previous record intact, and a retry can commit the transaction once. [IndexedDB adapter](../profile-indexed-db.js)

The **Delete Profile** action lives under **Settings**. The first prompt explains the data loss. The final prompt has a separate destructive button. Both offer cancellation. The commit replaces the complete profile with a fresh identity, starter collection and recipe, 200 CS, two packs and default settings. Pending reward, pack and settings work for the old identity cannot write into the replacement. [Reset view](../profile-reset-view.js) · [Title and settings integration](../main.js)

Progress is local to the browser and origin. Clearing site data removes it. Storage permissions, quota, private-mode behavior and eviction are controlled by the browser. The game requires IndexedDB for writable progress. If IndexedDB is unavailable, the game leaves any legacy profile intact and offers a read-only practice profile. An older running game version can continue writing its legacy storage in isolation after migration. [Storage guidance](../README.md#persistent-storage)

## Deck management and sorting

Deck Management saves incomplete and oversized recipes, displays the exact count and size difference, and lists availability or ownership issues separately. Play Match and Rematch re-read the selected saved recipe and require exactly 50 legally owned, registered cards. A saved illegal recipe remains editable. If an active recipe becomes illegal or is deleted, choose a legal recipe before starting. The previous ownership-based per-ID limit still applies. [Deck validation](../profile.js) · [Match deck](../match-deck.js)

Copy Deck creates an independent recipe with its own ID and a nonconflicting name, keeps the playable selection, and opens the copy for editing. Custom deck deletion releases that recipe's protection without spending or awarding copies. The Starter Deck stays in the list and can still be edited. [Deck management](../deck-management.js) · [Deck selection](../deck-select-view.js)

The catalogue searches owned card names and IDs alongside the existing type and affinity filters. It sorts by name, numerical ID or printed base crystal cost in either direction. Name and cost ties use numerical ID order. Entries without a numerical cost are placed after the costed entries in either direction. [Collection view](../collection-view.js)

## Verification

### Repeatable commands

```sh
npm ci
npm run validate:catalog
npm run test:expansion
npm run build
npm run preview
```

Use the preview's `verification.html` for the carried browser suites and seeded simulations. The layout, inspection, deployment, layered combat and historical smoke routes are listed in the project verification instructions. [README verification](../README.md#verification) · [Phase 35 deterministic lifecycle tests](../scripts/expansion-phase-35-economy.test.mjs) · [Exact replay comparator](../scripts/compare-increment-10-b4-replays.mjs) · [Expansion simulator](../scripts/simulate-phase-34-final.mjs)

### Deterministic and carried browser checks

| Check | Exact Phase 34 baseline | Phase 35 |
| --- | ---: | ---: |
| Catalogue validation | Pass | Pass |
| Deterministic expansion suite | 2,398 passed | 2,416 passed |
| Production build, Vite 7.3.8 | 208 modules | 214 modules |
| Chromium regression, all 32 suites | 524 passed, 18 failed | 543 passed, 13 failed |
| Layout | 23 passed, 3 failed | 23 passed, same 3 failed |
| Inspection | 68 passed | 68 passed |
| Deployment cost | 4 passed | 4 passed |
| Layered combat | 80 passed | 80 passed |
| Carried historical production smoke | 186 groups, 188 individual passes | 186 groups, 188 individual passes |
| D3 / Phase 34 FINAL smoke | 22 / 24 passed | 22 / 24 passed |
| Live Play Match, spell and result paths | 9 passed | 9 passed |

The 18 new deterministic cases cover rarity eligibility and uniform intervals, initialization, migration, purchasing, opening and recovery, match rewards, failed writes, destruction, recipe protection, stale requests, reset, deck copying and legality, and match RNG isolation. In Chromium, the standalone profile fixture passed 13 checks and the reward fixture passed nine. The audio fixture passed 54 checks and retained its known registry failure. A real browser load under `/power-crystals/` successfully fetched production assets, opened and revealed a pack, and launched a match.

The regression restored `decks/6`, `card-collection/5`, `card-collection/8`, `deck-select/8` and `audio/20`. The Stage 2 overflow test regained its missing assertion import. The collection and selector fixtures exercise the new title and authoritative saved profile, and verify that viewing does not write. The modal audio fix plays the replacement open cue when a title button opens a dialog. The opening audio fixtures now exercise the separate pack reveal.

The remaining baseline regression failures are `summon/10`, `summon/11`, `summon/12`, `summon/14`, `commands/K`, `debt/I`, `battle-presentation/L`, `battle-presentation/N`, `battle-presentation/P`, `creature-assist/M`, `movement-status/O`, `token-movement/7` and `audio/1`. The remaining layout failures are seventh-slot discard controls at 1280×720 and 1920×1080, and the long turn prompt at 1920×1080. All 32 suites reported, with zero uncaught page errors.

### Fixed-recipe and obligation replays

All 200 fixed-recipe replays and all 48 obligation and protection replays matched exact Phase 34. The comparator checked committed gameplay records, winners, ending reasons, action and settlement metrics, and terminal state. It normalized generated match and copy IDs. The two 100-match Chromium fixed-recipe batches also matched every rendered row and both aggregate reports. All matches ended at Base. Persistent profile operations run outside the replayed game session.

| Start seed | Fixed Player / Rival wins | Obligation Player / Rival wins | Bank payments P / R | Spell Guard cancellations P / R | Liquidations P / R | Bankruptcies P / R |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `20270701` | 2 / 98 | 0 / 24 | 36 / 82 | 18 / 0 | 127 / 31 | 14 / 0 |
| `4294967246` | 4 / 96 | 1 / 23 | 43 / 78 | 26 / 0 | 131 / 46 | 16 / 0 |

### Ordinary and reserved expansion simulations

The two ordinary batches audited 480 matches and 5,606 battles across the established nine recipe pairings. All matches completed at Base. Both batches matched the recorded Phase 34 results. An independent rerun of the exact `main` baseline completed 40 ordinary audits per seed before giving the remaining CPU time to the full candidate batches. [Phase 34 ordinary baseline](PHASE_34_FINAL_COMPLETION.md#ordinary-expansion-simulations) · [Ordinary expansion simulator](../scripts/simulate-phase-34-final.mjs)

| Start seed | Matches | Battles | Player / Rival wins |
| --- | ---: | ---: | ---: |
| `20270701` | 240 | 2,783 | 6 / 234 |
| `4294967246` | 240 | 2,823 | 6 / 234 |

Across the two batches, 239 distinct Chaos Spawn results, 81 Skinwalker results, 241 Shifter Ring results and 230 Shapeshift results covered all 244 ordinary creature IDs. The reserved Special audit also matched the freshly run Phase 34 baseline exactly. Its 180 matches and 2,257 battles ended at Base with three Player and 177 Rival wins. [Reserved Special simulator](../scripts/simulate-phase-34-reserved-specials.mjs)

### Production economy workflows

Chromium 156.0.8078.79 passed 11 workflow groups at 1280×720 and 11 at 393×852 with zero uncaught page errors. The groups exercised menu navigation and balances, confirmation and insufficient CS, three openings from a fresh profile with the exact 15/9/3 acquisition total, individual reveal and reload recovery, all six sorting options with filters, destruction quote and commit, independent deck copying, saving a 51-card deck and restoring its eligibility at 50, and both reset cancellations and final reset. The victory check set up a near-Base state with the browser debugger and completed the win through Play Match controls on the unmodified production bundle. It verified the saved receipt, 50 CS and one unopened pack, then opened that pack. The production concession path left progress unchanged.

Separate Chromium checks covered reduced-motion and mobile landscape pack controls, one failed purchase write and one failed opening write with successful retries, and retrieval of an earlier opening from a second tab after a later one committed. The native two-tab tests covered creation, purchases, openings, stale reset and profile replacement. Two open audio dialogs preserved a volume change in one tab and a mute change in the other after reload. The title layout and second-confirmation cancellation also passed at 320×568 and 852×393. [Profile browser fixtures](../profile-checks.js) · [Reward browser fixtures](../reward-checks.js)

### Files changed

| Area | Paths |
| --- | --- |
| Profile, economy and reset | `profile.js`, `profile-store.js`, `profile-indexed-db.js`, `profile-reset-view.js` |
| Pack store, opening and victory | `pack-view.js`, `pack-view.css`, `reward-view.js` |
| Collection and deck management | `collection-view.js`, `collection-view.css`, `deck-management.js`, `deck-editor.js`, `deck-editor.css`, `deck-select-view.js`, `match-deck.js`, `session.js` |
| Title, layout and audio | `index.html`, `main.js`, `game-shell.css`, `match-layout.css`, `audio-settings-view.js`, `ui-sounds.js` |
| Browser verification | `audio-checks.js`, `collection-checks.html`, `collection-checks.js`, `deck-editor-checks.js`, `deck-select-checks.js`, `match-deck-checks.js`, `profile-checks.js`, `reward-checks.js`, `stage2-checks.js` |
| Deterministic verification | `scripts/expansion-phase-35-economy.test.mjs`, `scripts/expansion-catalog.test.mjs`, `scripts/expansion-increment-10-b5-combat-choices.test.mjs`, `scripts/expansion-obligation-lifecycle.test.mjs`, `scripts/legacy-reward-fixture.mjs` |
| Documentation | `AGENTS.md`, `AUDIO_ASSETS.md`, `PROJECT_NOTES.md`, `README.md`, `docs/PHASE_35_COMPLETION.md`, `docs/README.md`, `docs/RULES_OVERRIDES.md`, `docs/catalog/README.md` |

### Manual playtest checklist

Use a disposable browser profile or origin for the reset actions. The following checklist is separate from the executed automated results.

- From a new profile, verify 200 CS and two packs. Buy one pack, verify the new counts, then open all three and verify 27 acquired cards with a 15 Common, nine Uncommon and three Rare composition.
- In Open Packs, reveal an individual card, inspect it, and reload mid-reveal. Recover the same pack and use Reveal All on another pack. Open a pack in a second tab and verify that the earlier results remain available.
- In Card Collection, search and filter while exercising all six sort orders. Open a copy-management dialog, check the protection counts, cancel once, then destroy an eligible copy and verify its exact CS proceeds.
- Copy a legal deck, give the copy a name and save it above 50. Verify that Play Match excludes it. Edit it back to 50, select it, and start a match. Verify the original deck is still available.
- Win through Base or the round cap and verify one unopened pack and 50 CS. Open the earned pack from the title. Verify a concession leaves the economy unchanged.
- Change audio settings and create collection or deck progress. Cancel each Delete Profile confirmation in separate attempts. Complete both confirmations and verify the original starter collection, recipe and default settings after reload.
