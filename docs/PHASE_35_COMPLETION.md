# Phase 35 completion

## Starting revision

Development used `codex/phase-35-persistent-economy` in `Ozwaldo4581/PowerCrystals`. The supplied `work` branch was clean at `6230c95110469641a67a81f59b94d65da601ea03`. Remote `main` pointed to `3fabc06e259a7eb9b95058d89908ab054f8c35ad`, the Phase 34 FINAL merge. Its history includes merged D3 at `3a1ecf1920781ab94d86005a1f25fba6c8f62e4f`. Phase 35 branched from the verified remote `main`, and the regression baseline used a detached checkout of that exact revision. [Phase 34 FINAL merge](https://github.com/Ozwaldo4581/PowerCrystals/pull/23) · [D3 merge](https://github.com/Ozwaldo4581/PowerCrystals/pull/22) · [Phase 34 completion](PHASE_34_FINAL_COMPLETION.md)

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

A browser transaction reads the live profile, validates its identity and any expected revision, and commits the complete updated document before success reaches the interface. A retry of the same opening returns its original receipt. A stale revision prompts the player to review the changed profile. Only the original profile identity can claim rewards for a match that profile launched. Cross-tab notifications refresh the menu and open profile views.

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

### Manual playtest checklist

Use a disposable browser profile or origin for the reset actions. The following checklist is separate from the executed automated results.

- From a new profile, verify 200 CS and two packs. Buy one pack, verify the new counts, then open all three and verify 27 acquired cards with a 15 Common, nine Uncommon and three Rare composition.
- In Open Packs, reveal an individual card, inspect it, and reload mid-reveal. Recover the same pack and use Reveal All on another pack. Open a pack in a second tab and verify that the earlier results remain available.
- In Card Collection, search and filter while exercising all six sort orders. Open a copy-management dialog, check the protection counts, cancel once, then destroy an eligible copy and verify its exact CS proceeds.
- Copy a legal deck, give the copy a name and save it above 50. Verify that Play Match excludes it. Edit it back to 50, select it, and start a match. Verify the original deck is still available.
- Win through Base or the round cap and verify one unopened pack and 50 CS. Open the earned pack from the title. Verify a concession leaves the economy unchanged.
- Change audio settings and create collection or deck progress. Cancel each Delete Profile confirmation in separate attempts. Complete both confirmations and verify the original starter collection, recipe and default settings after reload.
