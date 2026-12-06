# Power Crystals — Audio Asset Reference

Reference for replacing temporary sounds with final production audio.

- **Registry** — `audio-registry.js` is the only place audio files are named. For a new file under `assets/audio/`, set the entry's `src` to a Vite-resolvable URL such as `new URL('./assets/audio/crystal_gain.mp3', import.meta.url).href`. That file takes precedence over the `synth` fallback.
- **Current state** — both BGM entries use the bundled `assets/gentlejammer-menu.mp3`. The active SFX below use synthesized Web Audio cues (`synth`).
- **Soundtrack provenance** — `gentlejammer-menu.mp3` comes from the original source and its embedded title reads `Music: menu music - Envato - Google Chrome`. The repository has no author credit or license for the track. Verify redistribution rights before publishing a build that includes it.
- **Volume:** effective level = Master × channel (BGM or SFX) × entry `gain`. Mute silences everything and pauses music. Settings persist in the profile (`audioSettings`).
- The **default mix** uses 80% master volume, 60% music volume and 100% SFX volume with mute off. Both music entries have a track gain of 0.4, for an effective gain of 0.192 at defaults. Existing profiles keep their saved levels. To apply these settings, open **Audio Settings** and choose **Restore Defaults**.
- **Limits:** per-ID `cooldownMs` and `maxVoices`, plus a global cap of 8 simultaneous SFX (`MAX_SFX_VOICES`). Missing, failing or refused files are swallowed with one console warning per ID and never affect gameplay.
- The first user gesture unlocks sound effects and retries music if the browser refused autoplay. Gameplay never awaits audio.
- **Palette:** crystalline fantasy. This means soft glass bells, layered chimes, warm tonal resonance and airy magical texture. Physical events (combat, cards, steps) keep a real impact or paper body, with light crystal accents. Repeated cues are short and quiet; only results and rewards are allowed longer phrases (≤ 1.8 s).

Each table below lists the ID, its current source and gain, its trigger and the intended direction.

## Background music (`BGM`)

| ID | Current | Trigger | Direction |
|---|---|---|---|
| `bgm.title` | `gentlejammer-menu.mp3`, gain 0.4, starts at 0 s | Title screen, Return to Title, invalid-deck return | Calm, mysterious crystalline ambient loop |
| `bgm.match` | `gentlejammer-menu.mp3`, gain 0.4, starts at 0 s | Match start (continues across Rematch) | Understated ambient loop that leaves room for SFX |

## Interface (`UI_SFX`, via `ui-sounds.js`)

| ID | Current | Trigger | Direction |
|---|---|---|---|
| `ui_hover` | synth, gain 0.18 | Mouse/pen enters an enabled control | Barely-there glass tick |
| `ui_click` | synth, 0.4 | Generic button activation | Short glass tap |
| `ui_confirm` | synth, 0.64 | Confirm/Save/Play/Roll/End Turn-type buttons | Two-note rising chime |
| `ui_cancel` | synth, 0.4 | Cancel/Close/Back/Pass | Two-note falling tick |
| `ui_invalid` | synth, 0.44 | `aria-disabled` control; rejected action (`uiSounds.invalid()`) | Low muted thud, never harsh |
| `ui_card_select` | synth, 0.68 | Hand/collection card face clicked | Light card tick with a glint |
| `ui_modal_open` | synth, 0.32 | Dialog opens (dice, summon, reward and in-combat dialogs are silent) | Soft upward swell |
| `ui_modal_close` | synth, 0.32 | Dialog closes | Soft downward swell |

## Economy, territory and status (`gameplay-audio.js`, committed state diffs)

| ID | Current | Trigger | Direction |
|---|---|---|---|
| `crystal_gain` | synth, 0.6 | Wallet increase: income, toll received, Exchange sale. Player's direction first, else Rival's | Pleasant ascending glass chime |
| `crystal_loss` | synth, 0.55 | Wallet decrease: costs, tolls paid, Exchange purchase; in-combat landing toll | Soft descending crystalline tone |
| `territory_claim` | synth, 0.5 | Territory ownership acquired; combat capture | Warm positive crystalline flourish |
| `territory_upgrade` | synth, 0.68 | Territory level increases | Gentle ascending resonance |
| `territory_loss` | synth, 0.48 | Ownership lost; combat leaves the space vacant | Muted descending impact |
| `status_apply` | synth, 0.62 | Movement or other status applied | Delicate magical shimmer |
| `status_expire` | synth, 0.3 | Status expires or is cleared | Soft fading tonal texture |

## Combat (`combat-view.js`, synced to battle frames; voiced once per battle)

| ID | Current | Trigger | Direction |
|---|---|---|---|
| `combat_start` | synth, 0.66 | Combat window first enters combat | Low resonant dramatic impact |
| `equipment_reveal` | synth, 0.42 | Reveal screen/frame, only if something was equipped | Subtle metallic/crystal accent |
| `combat_attack` | synth, 0.66 | Physical strike (non-critical) | Short, clean physical strike |
| `combat_damage` | synth, 0.63 | Strike dealt damage (200 ms after the strike) | Muted, weighty impact |
| `combat_scroll` | synth, 0.7 | Scroll attack | Focused magical energy discharge |
| `combat_block` | synth, 0.66 | Physical immunity or damage reduction | Firm resonant shield impact |
| `combat_critical` | synth, 0.72 | Critical Hit | Emphasized strike with sharp tonal accent |
| `combat_regenerate` | synth, 0.45 | Regeneration frame | Warm restorative chime |
| `card_destroy` | synth, 0.62 | Creature defeated | Short controlled crystal shatter (not harsh glass) |
| `combat_defend` | synth, 0.45 | Defender holds (retreat/defended) | Restrained positive resolution |

## Cards, dice and movement

| ID | Current | Trigger | Direction |
|---|---|---|---|
| `card_draw` | synth, 0.4 | `draw` log entry (either participant) | Soft card shuffle |
| `card_discard` | synth, 0.42 | `discard` log entry | Short clean card flick |
| `card_whoosh` | synth, 0.32 | Each summon/spell card flight (to and away from the modal) | Gentle airy whoosh |
| `creature_summon` | synth, 0.68 | Summon presentation completes on the territory (absorbs `territory_claim`) | Soft magical impact with crystal resonance |
| `spell_cast` | synth, 0.75 | Spell impact (absorbs `status_*`) | Brief delicate shimmer |
| `dice_tick` | synth, 0.24 (cooldown 30 ms) | Each face change of the roll cadence; never on forced rolls | Tiny glass percussion tick |
| `dice_result` | synth, 0.72 | Final result pulse (only cue for forced rolls) | Satisfying tonal impact with soft chime |
| `token_depart` | synth, 0.24 | Departure token pulse | Subtle tonal cue |
| `token_step` | synth, 0.23 (cooldown 70 ms) | Moving token advances a space | Soft tactile tap |
| `token_arrive` | synth, 0.4 | Arrival token pulse (replaces the last step) | Slightly emphasized crystal landing |

## Match progression, results, collection

| ID | Current | Trigger | Direction |
|---|---|---|---|
| `match_start` | synth, 0.45 | New match ID first rendered (first match or Rematch) | Brief elegant crystalline flourish |
| `turn_start` | synth, 0.36 | `turn` log entry with the human Player active | Soft recognizable two-tone chime |
| `checkpoint_reach` | synth, 0.36 | Checkpoint A/B marker set (either participant); replaces that commit's `crystal_gain` | Delicate glass bell |
| `lap_complete` | synth, 0.46 | `lapsCompleted` increases (qualified lap); replaces `crystal_gain` | Warm ascending crystalline flourish |
| `victory` | synth, 0.68 (~1.4 s) | Player wins, once per match ID | Triumphant but restrained fanfare |
| `defeat` | synth, 0.66 (~1.8 s) | Rival wins (incl. concession); once per match ID | Subdued descending phrase |
| `draw` | synth, 0.51 (~1.25 s) | Match drawn; once per match ID | Gentle neutral resolution |
| `reward_open` | synth, 0.45 | The Open Packs screen presents a newly committed opening | Crystalline build-up and release |
| `reward_reveal` | synth, 0.5 | First card reveal or Reveal All for a newly opened pack | Layered glass chime |
| `deck_save` | synth, 0.5 | Deck editor save succeeded | Soft positive confirmation |
| `deck_select` | synth, 0.38 | Selected deck successfully changed | Delicate selection chime |

## Legacy placeholders (registered, currently unused)

`sfx.ui.click`, `sfx.ui.open`, `sfx.dice.roll`, `sfx.card.flip`, `sfx.crystal.chime`, `sfx.token.step`, `sfx.combat.hit`, `sfx.match.victory`, `sfx.match.defeat`.

These come from the first audio pass. They have no `src` and no synth, and nothing triggers them. The IDs above superseded them. Remove them, or fold them into the IDs above, when final assets arrive.
