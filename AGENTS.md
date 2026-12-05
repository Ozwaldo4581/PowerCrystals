# AGENTS.md

## Project and development

Power Crystals is a vanilla JavaScript, HTML, and CSS strategy game for one Player and one Rival. The 24-space Crystal Circuit supports dice movement, territory commands, elemental shares, combat, and 32 implemented cards in the `foundation_v0_1` rules profile. The implemented rules and catalog are authoritative for maintenance. `FOUNDATION_GDD.md` describes the design and `PROJECT_NOTES.md` records its evolution.

Use a maintained Node.js release at version 22.12.0 or later and npm 10 or later. Run `npm ci` to install dependencies, `npm run dev` for local development, and `npm run build` followed by `npm run preview` to check the static build. Keep Vite as a development dependency and keep assets local. Reference bundled files from JavaScript with an import or a static `new URL('./path', import.meta.url)` so they resolve from both builds and subdirectory deployments.

## Gameplay and presentation

`config.js` defines the map and constants, `state.js` creates match state, `rules.js` owns legal transitions, and `session.js` orchestrates turns and timed decisions. The Rival evaluator receives only the public projection built by `rival-public.js`. Keep that information boundary and use the same rules for both participants.

`Power_Crystals_Fixed_Decks.json` defines the implemented catalog and fixed recipes. `fixed-decks.js` validates the data. `match-deck.js` loads the selected Player recipe for each new match, with the fixed Rival recipe. Preserve the stable `card_N` IDs and the existing deck recipe IDs.

`index.html` and `main.js` provide the shell and bootstrap. `ui.js`, the view modules, and CSS handle presentation. The title stage scales to fit and `match-layout.css` reflows the match between landscape and portrait. Test changes to dialogs and animations during relevant pending decisions as well as at rest. Keep audio registrations in `audio-registry.js` and preserve the first-gesture playback behavior.

To exercise the core loop, choose **Play Match**, resolve any required discard, cast or pass, then roll. A landing on space 12 offers an Exchange trade or pass. Inspect spaces or public hand cards, take an available board action, and end the turn. Reach 5,000 Total Power and reach or pass Base, or finish round 100 ahead. **Concede Match** requires confirmation, and **Rematch** creates a fresh session.

## Profile

`profile.js` owns the version 1 `power-crystals.profile` key in `localStorage`. Keep the collection, saved decks, deck selection, reward history, and audio settings separate from match state. Preserve existing data and stable saved deck IDs. Initialize a stored Starter Deck profile only when the key is missing. Use `migrateProfile` for any future schema upgrade and preserve unreadable or newer stored data.

## Verification

Run the suites from `verification.html` using **Run All Tests** and use **Run Simulation** there for seeded end-to-end checks. `layout-checks.html` and `inspection-checks.html` are separate browser pages. Preserve the suite pages and their fixture behavior in the production build. Play through the affected flows and record what actually ran. See [README.md](./README.md) for commands, routes, and separate manual checks.
