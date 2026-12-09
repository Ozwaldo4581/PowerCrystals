# AGENTS.md

## Project and development

Power Crystals is a vanilla JavaScript, HTML, and CSS strategy game for one Player and one Rival. The 24-space Crystal Circuit supports dice movement, territory commands, elemental shares and combat in the `foundation_v0_1` rules profile. The catalog contains 471 ordinary collectible cards, five named match forms and eleven Specials reserved for explicit Rival recipes.

Use a maintained Node.js release at version 22.12.0 or later and npm 10 or later. Run `npm ci` to install dependencies, `npm run dev` for local development, and `npm run build` followed by `npm run preview` to check the static build. Keep Vite as a development dependency and keep assets local. Reference bundled files from JavaScript with an import or a static `new URL('./path', import.meta.url)` so they resolve from both builds and subdirectory deployments.

## Design authority

Apply these sources in order.

1. Explicit user-authorized design decisions.
2. Current repository implementation for established gameplay and minor discrepancies in the playable rules or definitions.
3. GDD v1.2 for unimplemented mechanics, remaining card definitions, and interaction rulings. Apply explicit card-specific rulings before interpreting printed shorthand.
4. Earlier design documents for historical context.

Record verified implementation differences in `docs/RULES_OVERRIDES.md`. Raise substantial conflicts for user review before changing established rules. Keep the v1.2 transcription faithful to its source and record any new decisions separately. [Design references](docs/README.md) · [Project history](PROJECT_NOTES.md)

## Gameplay and presentation

`config.js` defines the map and constants, `state.js` creates match state, `rules.js` owns legal transitions, and `session.js` orchestrates turns and timed decisions. The Rival evaluator receives only the public projection built by `rival-public.js`. Keep that information boundary and use the same rules for both participants.

`multiplayer/runtime.js` dispatches both human seats' commands through the shared rules. `multiplayer/match.js` commits accepted commands to versioned checkpoints, and `multiplayer/projection.js` controls which information each authenticated seat sees. Preserve canonical participant IDs across the network and apply the local perspective in the browser. Keep future draws, recipes, sealed choices, and engine continuations private. Use `npm run test:engine`, `npm test` and `npm run test:browser` in `multiplayer/` to verify recovery, the actual Worker and room, and the built game in independent browser contexts. [Phase 38 report](docs/PHASE_38_FINAL_COMPLETION.md) · [Worker guide](multiplayer/README.md)

Production setup owns the randomized territory arrangement, committed coin flip and one token per participant. Use static map space data for geometry and special spaces, and live territory state for elemental rules and rendering. Keep setup, gameplay, deck-shuffle and profile randomness independent. Commit both tokens and validate the profile and recipe before dealing opening hands or starting a turn. Keep the fixed-board initializer available for historical fixtures and replay comparisons. [Phase 36 rules](docs/RULES_OVERRIDES.md#phase-36-match-setup)

`combat-preparation.js` uses a public snapshot for layered stats, ranked initiative and setup rolls. Capture terrain qualification before temporary affinity changes. Use sampled setup only after live equipment reveal and public outcomes for Rival forecasts. `combat.js` resolves attacks and writes surviving persistent Health from exposed and suppressed base Health. Check active Hush Stone and Renewal Stone sources at the relevant combat event. The general transformation manifest must match the complete ordinary creature set.

The direct board, economy and hand registries quote effects from current state and apply them through `commitSpell`. Capture exact casting discards and targets before payment. Use authoritative match RNG for live effects and public estimates for Rival forecasts. Keep the match’s starting recipes private and immutable, and use `destruction.js` to record qualifying creature deaths independently of the resettable count.

`spell-effects.js` dispatches published spell definitions to the direct board, economy and hand operations. These build deterministic public quotes. Commit-only deck randomness and pending decisions stay with the authoritative session. `destruction.js` keeps the resettable creature count separate from immutable death records.

`shared-status.js` owns the participant status collection, canonical replacement identities, polarity, and scoped lifecycle and clocks. Read and change participant statuses through its helpers. Each occupied territory keeps its single status slot. `status-spell-effects.js` builds public application and cleansing quotes that bind the affected instances. `status-protections.js` separates target selection, automatic negation and typed stat protection. `status-rule-gates.js` supplies the toll, territory, deployment and action gates shared by live checks and Rival forecasts. [Phase 37B rules](docs/RULES_OVERRIDES.md#phase-37b-participant-statuses)

`Power_Crystals_Fixed_Decks.json` and `fixed-decks.js` preserve the foundation definitions and both fixed recipes. `playable-catalog.js` loads the verified expansion definitions and supplies the runtime definition map, starting-deck map, reward pool, and separate Rival-only and named generated availability. `match-deck.js` resolves the saved Player recipe. Preserve stable IDs, including generated IDs such as `card_23_1`, and the existing deck recipe IDs.

`index.html` and `main.js` provide the shell and bootstrap. `ui.js`, the view modules, and CSS handle presentation. The title menu and match layout reflow between landscape and portrait. Test changes to dialogs and animations during relevant pending decisions as well as at rest. Keep audio registrations in `audio-registry.js` and preserve the first-gesture playback behavior.

To exercise the core loop, choose **Play Match** and confirm a setup token. Resolve any required discard, then cast a first spell or choose **Pass**. Select and commit an available public die, then resolve the landing. Landing on space 12 offers an Exchange trade or pass. Use one Summon, Spell, Territory command and Equipment action in any legal order. Use **Pass** to forfeit remaining optional actions and choose **End Turn**. Reach 3,000 Total Power and reach or pass Base, or finish round 100 ahead. **Concede Match** requires confirmation. **Rematch** creates a fresh board and setup. Preserve the rules version on historical checkpoint and reward recovery. [Phase 40 proposal](docs/PHASE_40_PROPOSAL.md)

## Expanding playable cards

1. Look up the stable ID, printed fields, explicit rulings, and referenced cards in the master catalog. Enforce timing and precedence in the appropriate rule module.
2. Bind the stable ID to executable handlers separately from its printed definition. Reuse handlers and pass explicit parameters for differences such as amounts, targets, durations, and affinity predicates. Verify commitments, previews, Rival choices, and logs through the applicable entry points.
3. Register a card for play after its complete behavior and dependencies pass verification. Use the appropriate ordinary, Rival-only Special, or named generated registration. Use explicit supported targets for transformations and generation. Validate the target pool before enabling the originating card.
4. Run `npm run validate:catalog`, `npm run test:expansion`, the production build, the existing browser regression suites, and seeded simulations using the newly supported cards. Update `PROJECT_NOTES.md` with actual results and update the activation expectations when the playable set changes.

The master catalog is design data and stays outside the game bundle. [Catalog organization and activation](docs/catalog/README.md)

## Profile

`profile.js` defines version 3 of `power-crystals.profile`. The browser uses IndexedDB and imports earlier localStorage profiles. Route profile writes through `profile-store.js` so currency, pack inventory, opening results, collection, decks, selection and settings commit together where required. Keep active promotions in `promotion-codes.js` and commit their pack awards and redemption history together. Capture the profile identity at match launch and the expected revision when quoting a player transaction. Keep profile randomness and match randomness independent. Initialize starter grants only when creating a fresh profile. Use `migrateProfile` for schema upgrades and preserve unreadable or newer saved data. [Phase 35 completion](docs/PHASE_35_COMPLETION.md)

Use `match-rewards.js` for both game modes. Calculate eligibility and amounts from the committed final participant snapshot and versioned rules. Grant CR and packs in the same IndexedDB transaction as the match receipt, including eligible zero-value outcomes. Preserve historical reward entries and pack references. Use CR in persistent economy displays and C for in-match crystals. Bind a multiplayer reward to the locally verified profile before readiness and acknowledge the seat's entitlement after the local commit. [Phase 39 rules](docs/RULES_OVERRIDES.md#phase-39-match-rewards) · [Phase 39 completion](docs/PHASE_39_COMPLETION.md)

## Verification

Run the suites from `verification.html` using **Run All Tests** and use **Run Simulation** there for seeded end-to-end checks. `layout-checks.html` and `inspection-checks.html` are separate browser pages. Preserve the suite pages and their fixture behavior in the production build. Play through the affected flows and record what actually ran. See [README.md](./README.md) for commands, routes, and separate manual checks.
