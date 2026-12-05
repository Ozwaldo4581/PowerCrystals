# AGENTS.md

## Project summary and core loop
Power Crystals is a desktop board-and-card strategy game for one Player and one Rival. The 24-space circuit supports dice movement, route income, territory commands, elemental share trading at the Exchange, combat, and all 32 foundation cards in two fixed 50-copy decks.

## How to play / controls
Click Play Match, resolve any mandatory draw discard, cast or pass spells, then Roll. Buy, sell or pass only when movement ends on the Exchange at space 12. Click a space or a public hand card to inspect it. Take an available board action or end the turn; choose equipment or Pass when prompted during combat. Reach 5,000 Total Power and return to Base to win, or finish round 100 ahead on Total Power. Concede Match requires confirmation. Restart Prototype starts a fresh match and invalidates old decisions.

## Important files
- `/index.html` — entry point: importmap, canvas/DOM shell, script bootstrap
- `/rosebud/game-defaults.css` — project file
- `/rosebud/game-defaults.js` — game module
- `/art_direction.md` — visual direction used for generated art
- `/sound_direction.md` — audio direction used for generated sound
- `/PROJECT_NOTES.md` — project notes
- `/config.js` — game module
- `/state.js` — game module
- `/ui.js` — HUD and menus
- `/main.js` — game bootstrap and main loop

## Assets and audio
Images: `assets/261.jpg`
Sound direction: - There is no audio in increment foundation_v0_1. - Later: a calm, mysterious ambient loop, plus a crystal chime, a dice roll and a card flip.
Playback note: reference media as `assets/...`; browsers start audio only after the first user gesture.

## Notes for future edits
Rules profile `foundation_v0_1`. `config.js` holds the map and constants. `state.js` initializes the match, `rules.js` owns legal transitions, `session.js` orchestrates turns, and `ui.js` renders state. The layout is a fixed 1920×1080 stage scaled to fit. The Rival evaluator is in `rival-evaluator.js`; it only receives the public projection built by `rival-public.js`. Stage 7 match endings, title references, result navigation and fresh rematches are implemented. A hidden local player profile (collection, saved decks, selected deck, match reward records) lives in `profile.js` and is created once at startup; never overwrite existing progress, and keep it separate from match state (see `PROJECT_NOTES.md`).

## Verification status
Static validation found no blocking issues. Browser execution and the 1280×720 Play check were not run here; the fixtures are available in `verification.html`.
