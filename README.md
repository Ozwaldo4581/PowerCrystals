# Power Crystals

Power Crystals is a board and card strategy game with single-player matches against the Rival and private online matches between friends. On the 24-space Crystal Circuit, summon creatures, build elemental chains, and trade shares at the Exchange. In setup, choose a Total Power target of 3,000 C, 5,000 C, or 7,000 C. Win by meeting that target and reaching or passing Base, or by finishing round 100 ahead. Between matches, open packs, manage your collection and build decks.

## Local development

Use a maintained Node.js release at version 22.12.0 or later, with npm 10 or later. The game uses vanilla JavaScript, HTML, and CSS. Vite is a development dependency and the built game runs on a static web server.

From the repository root, install the locked dependencies and start the development server.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite, normally `http://localhost:5173/`. Choose **Play Match** to start or **How to Play** for the complete rules.

## Starting a match

**Play Match** and **Rematch** validate your selected deck and shuffle five territories of each element around Crystal Circuit. Base, both checkpoints and the Exchange keep their positions. The coin flip sets who takes the first turn. The other participant places their setup token first.

- **+1 Fire, Water, Earth or Air** converts a random eligible territory to the chosen element. The first placer’s chosen element is protected from the second conversion across the circuit. Both participants can choose the same element.
- **D4** adds a recurring four-sided die to your three recurring D6s.
- **Skip** adds 50 C to your starting wallet. Each participant starts with 200 C, or 250 C if they Skip.
- **Reroll Board** is available to the second placer. It shuffles territory elements again and preserves their current counts.

Select a token to see its effect, then use **Confirm Token** to commit it. **Cancel Setup** returns to the title menu and leaves saved progress intact. After both tokens resolve, both sides receive four opening cards, and the coin-flip winner takes the first normal turn. Dice faces are public. Elemental shares open at 10 C and reprice as territory comes under ownership. [Private playtest rules](docs/RULES_OVERRIDES.md#crystal-circuit-private-playtest)

After the first spell window, choose movement. Select a die in the roll window and confirm, or use your pending setup Jump. Sprint adds two temporary dice, and Sky Llama can let you commit a second die. After settling the landing, use one Summon, Spell, Territory command and Equipment action in any legal order. New creatures can defend and receive equipment immediately. Quick Action creatures are also ready to move and activate immediately through legal Territory commands. Other creatures become ready on their controller's next turn. [Current playtest rules](docs/RULES_OVERRIDES.md#crystal-circuit-playtest-revisions)

### Private multiplayer

Choose **Multiplayer** to create a private room or join with a friend's invitation code. Select a legal saved deck and press **Ready**. Both players place one token after the shared board randomization and coin flip. Each player controls their own decisions, including defensive equipment and other choices that occur on the opponent's turn. The opposing hand displays its public count. An authorized card effect opens a private choice for its chooser.

Use **Reconnect** to reclaim a saved seat from the same browser profile. An unfinished room pauses when either player disconnects and expires after 24 hours without meaningful activity. Both players can agree to a rematch and use the same reward rules as single-player. Use the original browser profile and hosting origin to recover a pending reward. [Multiplayer reward recovery](multiplayer/README.md#match-rewards-and-recovery)

The itch.io frontend connects to the `power-crystals-pvp` Worker. The deployment guide includes Windows commands, exact iframe origin configuration, and the live checklist. [Multiplayer deployment](multiplayer/README.md) · [Phase 39 report](docs/PHASE_39_COMPLETION.md)

## Match rewards

After a normal Base or round-limit finish, each human participant earns one CR for every 100 points of their own final Total Power, rounded down. Total Power includes wallet crystals, owned territory value and share value. A victory also earns one unopened standard booster pack. Defeat and draw earn CR only. Concessions, incomplete matches and development shortcuts earn zero CR and zero packs.

**Match Rewards** shows your outcome, final Total Power, earnings and save status. A completed match can earn 0 CR and still save a receipt. If a save fails, choose **Retry**. The profile transaction credits each eligible match once even if you reconnect or retry. [Rewards and verification](docs/PHASE_39_COMPLETION.md)

## Taking a turn

Draw and resolve any required discard. Cast a first spell or choose **Pass**, then select **Roll** and resolve movement and the landing. You can take your ordinary board action and cast a second spell in either order. **Pass** gives up any remaining optional actions. Choose **End Turn** when your actions and mandatory decisions are complete. Each spell window has one ordinary cast plus any extra casts granted in that window.

Choose a card directly to highlight it and see its contextual actions in the Inspector. A mandatory discard still requires **Confirm Discard**. The Turn Controls show the actions available this turn even before you select a card or territory. After movement, **Summon** and **Cast Spell** stay in view, with unavailable actions dimmed. Open **Territory** for upgrades, creature exchanges, movement or activated abilities when those commands are legal. A committed territory upgrade highlights the space and shows who upgraded it and how far its level increased. [Phase 37A rules](docs/PHASE_37A_COMPLETION.md) · [Phase 37B rules and verification](docs/PHASE_37B_COMPLETION.md)

## Production build

```sh
npm run build
npm run preview
```

`npm run build` writes the game and verification pages to `dist/`. `npm run preview` serves that build locally, normally at `http://localhost:4173/`. To deploy, serve the contents of `dist/` from a static web host. The build uses relative asset links, so it can also be served from a subdirectory.

The original soundtrack is included in the build. See the provenance note before public distribution. [Audio Asset Reference](./AUDIO_ASSETS.md)

## Verification

Start the development server or preview the production build, then open these paths on that server.

| Page | How to use it |
| --- | --- |
| [`verification.html`](./verification.html) | Select **Run All Tests** for the 32 deterministic suites. Each fixture link also opens its own page with results and any live checklist. |
| [`layout-checks.html`](./layout-checks.html) | Runs desktop match assertions and participant panel checks across five desktop and mobile viewport sizes. |
| [`inspection-checks.html`](./inspection-checks.html) | Runs in-game inspection and card viewer checks at the same desktop sizes, with a separate live checklist. |
| [`deployment-cost-checks.html`](./deployment-cost-checks.html) | Exercises the exact discard picker in summon, landing invasion and hand exchange. |
| [`layered-combat-view-checks.html`](./layered-combat-view-checks.html) | Exercises setup previews, Health pools, initiative overrides, consecutive strikes and replay. |
| [`phase-34-final-smoke.html`](./phase-34-final-smoke.html) | Runs the final catalog's production smoke cases. Use `?gate=A`, `?gate=B`, `?gate=C` or `?gate=D` to run one cohort. |

On `verification.html`, use **Seeded match simulation** to exercise randomized setup and both post-movement action orders with a seeded Player policy. Choose a start seed and match count, then select **Run Simulation**. The default is ten matches starting at seed `20270701`. Replay a reported seed by setting the count to one. Run `node scripts/phase-36-audit.mjs 20270701 100` to audit the randomized production setup and participant status lifecycle with the fixed recipes. [Randomized audit commands](docs/PHASE_37B_COMPLETION.md#randomized-simulation)

The verification runner also links to the manual liquidation, Exchange, and match-ending checks. The independent catalog comparison on `stage2-checks.html` requires the original approved catalog JSON supplied by the tester.

Run `npm run validate:catalog` to verify the design catalog, reference IDs, and current playable definitions and recipes. Run `npm run test:expansion` for deterministic coverage of expanded abilities, prerequisites, the persistent economy, saved decks, pre-match setup, both spell phases and participant status interactions. [Design references](docs/README.md) · [Phase 37B verification](docs/PHASE_37B_COMPLETION.md#verification)

Run `node scripts/check-redeem-code-browser.mjs` against the production preview to verify promotional redemptions across tabs, reloads, sandboxed embeds, profile deletion and storage failures. Set `PLAYWRIGHT_MODULE` to use an existing Playwright installation and `CHROMIUM_PATH` to use an installed Chromium executable. The script accepts a preview URL and an optional screenshot directory.

Run `node scripts/simulate-expansion-a.mjs 20270701 100` to exercise the Prompt 33A additions in two test-only 50-card recipes. The simulator alternates recipes between the Player and Rival and reports which additions each participant draws and plays.

Run `node scripts/simulate-expansion-b.mjs 20270701 120` for the Increment 3 combat roster. It rotates the test recipes and reports observed deployments, attacks and equipment use separately for the Player and Rival.

Run `node scripts/simulate-expansion-c.mjs 20270701 240` to exercise the Increment 4 additions in six test-only recipes. The simulator records deployments, equipment use and spell resolutions separately for the Player and Rival.

Run `node scripts/simulate-expansion-d.mjs 20270701 240` to exercise the 48 Increment 5 additions. The test recipes rotate across both participants. [Increment 5 roster](docs/CARD_IMPLEMENTATION_STATUS.md#prompt-33d-activation)

Run `node scripts/simulate-expansion-e.mjs 20270701 240` to exercise the Increment 6 additions. Six test-only recipes rotate across both participants. The report includes ordinary card usage, creature movement commands, and activated abilities.

Run `node scripts/simulate-expansion-f.mjs 20270701 240` to exercise the Increment 7 additions with six rotating test recipes. The results report Player and Rival usage separately, including entry statuses, Quick actions, and deployed global effects. [Increment 7 report](docs/INCREMENT_7_COMPLETION.md)

Run `node scripts/simulate-expansion-g.mjs 20270701 240` to exercise the Increment 8 additions in six test-only recipes. Results report use by each participant and which combat follow-ups appeared in seeded play. [Increment 8 report](docs/INCREMENT_8_COMPLETION.md)

Use a separate browser profile or a different local origin when checking saved progress, rewards, or audio settings. The baseline results and outstanding checks are recorded in the [M02 project notes](./PROJECT_NOTES.md#m02--post-migration-verification).

## Status effects

The Player and Rival panels show how many statuses are active. Open **Details** to read each status's polarity, effect, source and expiration or consumption condition. Both participants can have several different statuses at once. Successfully applying an identical status replaces that instance with the new source and duration. Each occupied territory has a single status shown in the territory **Inspector**. Land Lock has its own slot for Crystal Circuit.

Lift Curse clears all statuses from the selected participant. Storyteller clears both participants' statuses. Purge Curse targets one occupied territory, and Seven Wishes' Clean Slate targets the caster's occupied territories. Cleansing previews list the affected statuses. Land Ward blocks individual targeting and allows explicit cleansing. Spell Guard keeps a participant selectable and negates one eligible effect after its caster pays. A protected territory may still be affected by an area spell. Direct Health protection and combat damage follow separate rules.

Truce, Safe Haven and Toll Lock affect landing choices and tolls. Far Command and Quick Command apply the same Remote command buff, which lets you use your normal Territory allowance on any land you currently own. Costs, invasion restrictions and readiness still apply. [Status rules](docs/RULES_OVERRIDES.md#phase-37b-participant-statuses)

Some creatures apply a printed entry Status when summoned from hand, exchanged from hand or placed by a successful landing invasion. Quick offers one immediate local command such as a legal land improvement. Decline to continue the turn with any remaining ordinary allowances. [Entry and command rules](docs/PHASE_40_PROPOSAL.md#turn-and-information)

The Inspector shows active global effects and their deployed sources. The hand and action previews show the effective crystal cost alongside the printed cost when a modifier applies. Tithe Stone changes prices by rarity, and Double Cost increases creature and item prices until Base. Free Summons waives the crystal price of a hand deployment when any deployed creature has a strictly higher printed cost. Terrain, ownership and discard conditions still apply unless a separate effect waives them. [Cost and global rules](docs/RULES_OVERRIDES.md#entry-actions-deployed-effects-and-prices)

## Combat follow-ups

Hit effects require a physical attack to deal damage. A surviving creature or wearer can resolve its After combat effects. Follow-up effects can change a creature's persistent stats, draw or destroy cards, apply statuses or change the contested land’s level. The combat result lists the effects that resolved. [Combat rules](docs/RULES_OVERRIDES.md#bounded-combat-follow-ups)

Poison damages exposed base Health before Regenerates in a battle. Death Sentence destroys its bearer at the end of a qualifying fight when it was already armed at that battle's start. The final survivors determine who holds the territory and whether a landing toll applies. A draw that creates a seventh hand card prompts its owner to discard before the original turn continues. [Status and battle timing](docs/Power_Crystals_GDD_v1_2.md#after-combat-resolution)

## Compulsory payments

Landing tolls and compulsory losses use available crystals first. If a balance remains, the debtor chooses a share sale or territory release through **Sell Assets**. The amount owed stays fixed. Each sale uses the current asset value, and any excess proceeds stay in the debtor's wallet. The decision shows the source, creditor and remaining balance. [Shortage and liquidation rules](docs/Power_Crystals_GDD_v1_2.md#shortage-liquidation-and-bankruptcy)

Releasing territory vacates and resets the land. If a debtor exhausts its assets, the bank forgives the shortfall and returns that participant to Base with 200 crystals. The active debtor finishes mandatory consequences before its turn ends. If the debtor is inactive, the active participant continues its turn. [Shared settlement rules](docs/RULES_OVERRIDES.md#compulsory-obligations-and-automatic-protection)

## Creature movement

The **Move creature** command ordinarily reaches an adjacent territory. Lynx can also reach any vacant territory. Grove Nymph can reach any vacant Earth territory, and Sky Llama and Sky Wyvern can reach any vacant Air territory. Raven Monk can invade a distant enemy Air territory. Long March adds any legal vacant territory to the affected creature's Move options. The normal ownership, terrain and invasion restrictions still apply.

Wind Steed's activated ability costs 60 crystals and moves a chosen allied creature exactly two circuit edges. The route may pass through Base, a checkpoint or the Exchange. Every creature destination must be a territory. Creature movement leaves the participant's token in place, resets the origin to vacant Level 1 and clears the moving creature's status. Movement invasions use combat without a landing toll.

Swap Allies exchanges two legal creatures on your territories, preserving their current stats and the land levels. The swap clears both territory statuses and returns the spell to your draw pile. [Territory commands](docs/Power_Crystals_GDD_v1_2.md#territory-commands)

## Architecture

| Area | Source |
| --- | --- |
| Entry point and presentation | `index.html` and `main.js` initialize the game. `ui.js` and view modules render the board, cards, dialogs, and animations. `game.css` loads the styles in cascade order, and `match-layout.css` handles desktop and mobile match layouts. |
| Game logic | `config.js` defines board geometry and constants. `state.js` creates match state, `prematch.js` owns randomized setup and token commitments, `rules.js` applies legal transitions, and `session.js` coordinates turns and presentation. `rival-setup.js` evaluates tokens using public setup and its own recipe. The normal Rival evaluator uses public state assembled by `rival-public.js` and the same rule gates as live actions. `shared-status.js` supplies status metadata, the participant collection helpers and scoped clocks. |
| Cards and decks | `Power_Crystals_Fixed_Decks.json` holds the foundation definitions and original Starter and Rival recipes. `playable-catalog.js` supplies the enabled cards and ordinary pack and deckbuilding pools. `match-deck.js` resolves the saved Player deck for a new match. The complete design catalog is under [`docs/catalog/`](docs/catalog/README.md). |
| Profile and audio | `profile.js` defines and migrates stored progress. `match-rewards.js` calculates rewards from committed results and `profile-store.js` credits them in the existing profile transaction. `audio-registry.js` defines the local soundtrack and synthesized cues, and `audio.js` applies saved settings and unlocks playback after the first gesture. [Audio Asset Reference](./AUDIO_ASSETS.md) |
| Verification | `verification.js` runs the fixture pages. `match-simulation.js` and `simulation-audit.js` drive and check seeded matches. |

Oxanium and Rajdhani are bundled locally with their SIL Open Font License notices. [Oxanium](./public/font-licenses/Oxanium-OFL.txt) · [Rajdhani](./public/font-licenses/Rajdhani-OFL.txt)

## Collection and deck management

The title shows your Crystal Shards (CR) and unopened packs. Match crystals (C) are spent on the board during a match. A fresh profile starts with 200 CR and two standard packs alongside the original starter collection and deck.

In **Pack Store**, confirm a purchase to spend 200 CR for one standard pack. From the title menu or match results, choose **Open Packs**, select an unopened pack, and reveal cards individually or use **Reveal All**. Each pack grants five Common, three Uncommon and one Rare card, sampled uniformly per rarity with replacement from the ordinary collectible catalog. Results are saved when you open a pack and can be revisited after leaving the reveal or reloading the game.

Use **Redeem Code** on the title menu to claim free standard packs from a promotional code. Each code can be used once per saved profile. Redeemed packs appear in **Open Packs**.

In **Card Collection**, filter owned cards, search by name or ID, and sort by name, numerical ID or printed crystal cost in either direction. You can destroy surplus copies for 5 CR per Common, 10 CR per Uncommon and 15 CR per Rare. The quantity protected for each ID is the larger of its original starter quantity and the greatest quantity in any one saved deck. Saved decks share the same collection, and illegal recipes still protect their copies.

In **Deck Management**, create, edit or copy saved decks. In **Edit Deck**, sort the collection by name, base crystal cost, element, rarity or card type. The deck statistics update as you edit and show card totals, type and element breakdowns, and the base cost curve. A playable deck has exactly 50 cards and uses available definitions within your owned quantities. **Select Deck** lists legal recipes. An illegal or deleted selection must be replaced with a legal deck before play.

## Persistent storage

The game stores a version 3 profile under `power-crystals.profile` in the browser's IndexedDB. It holds the collection, saved decks and selection, settings, match reward receipts, Crystal Shards, pack inventory, opening records and promotional code history. Existing localStorage profiles migrate after a successful database commit. Version 1 profiles keep their progress and start the persistent economy with zero CR and zero packs. Version 2 profiles keep their saved progress and start with an empty code history. When storage is unavailable, single-player can continue in read-only practice.

Storage belongs to the browser and origin, which includes the protocol, hostname, and port. A profile on the original hosted game stays there. Local development, build preview, and a new deployment each use their own profile whenever their origins differ.

Use **Settings → Delete Profile** to start over. Two confirmations precede the permanent replacement of your profile with a fresh starter profile, clearing its code redemption history along with other progress. Pending match rewards belong to the original profile. Pack openings, match reward credits and promotional redemptions are confirmed after the IndexedDB commit. [Profile schema](docs/PHASE_35_COMPLETION.md#persistence) · [Reward recovery limits](docs/PHASE_39_COMPLETION.md#compatibility-and-recovery-limits)
