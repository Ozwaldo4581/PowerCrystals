# Phase 37C completion

## Starting revision

The supplied checkout was at `c8fab5ab19292fe63ce78839b0d7b8ade9fc6c2f`, the Phase 37A merge. The branch starts from `744e58c212069224c92a43777049c4a230ee5336`, which matched the latest merged GitHub `main` before implementation. [Phase 37B merge](https://github.com/Ozwaldo4581/PowerCrystals/pull/28) · [Phase 37B verification](PHASE_37B_COMPLETION.md#verification)

## Turn Controls

The primary labels are **Roll**, **Summon**, **Cast Spell**, **Territory**, **Pass** and **End Turn**. **Territory** opens the existing command dialog for a single eligible territory or the currently selected eligible territory. With multiple eligible territories and no eligible selection, it opens the territory picker first. The dialog offers every legal command for that site, including upgrades, terrain changes, exchanges, movement and activated abilities. Movement or an activated ability can enable the button on its own. **Territory** stays visible and disabled in the ordinary post-movement phase when the board action has been used or no command is legal. The Inspector continues to offer contextual shortcuts. Discard, invasion, toll and Quick action controls keep their dedicated entry points. [Match controls](../main.js) · [Command options](../territory-view.js)

## Audio settings

New profiles use 80% Master, 100% Sound Effects, 60% Music and mute off. Existing saved preferences take precedence. To apply and save the new defaults to an existing profile, open **Audio** on the title screen or **Match Menu → Audio Settings** during a match, then select **Restore Defaults**. This also restores Master and mute. Collection, decks, profile identity and progression are preserved. [Profile settings](../profile.js) · [Audio Settings](../audio-settings-view.js)

### Effective gain

Playback multiplies Master × category × cue or track gain and applies zero gain when muted. For synthesized cues, this scales the mixed waveform from the individual note envelopes and filters. The live output gain of an active synth now follows the controls, as recorded voices already did through their media volume. The cooldowns, per-cue limits and global cap of eight simultaneous SFX remain in effect. The registry has 46 active synthesized cues. The file-backed SFX path is exercised with a test fixture. Both music IDs share the existing recording at time zero and loop on the same element across title, match and rematch. [Playback manager](../audio.js) · [Audio registry](../audio-registry.js) · [Audio asset reference](../AUDIO_ASSETS.md)

| Signal | Phase 37B default | Phase 37C default |
| --- | ---: | ---: |
| Music | `0.8 × 0.6 × 0.70 = 0.336` | `0.8 × 0.6 × 0.40 = 0.192` |
| Dice result | `0.8 × 0.8 × 0.50 = 0.320` | `0.8 × 1.0 × 0.72 = 0.576` |
| Spell impact | `0.8 × 0.8 × 0.40 = 0.256` | `0.8 × 1.0 × 0.75 = 0.600` |
| UI click | `0.8 × 0.8 × 0.50 = 0.320` | `0.8 × 1.0 × 0.40 = 0.320` |

The soundtrack plays 4.86 dB lower at defaults. The roll result and spell impact gain 5.11 dB and 7.40 dB, respectively. Routine UI and token cues have lower entry trims to offset the new category setting and stay near their former effective levels. [Cue definitions](../audio-registry.js)

| Cue IDs | Entry gain changes |
| --- | --- |
| `bgm.title`, `bgm.match` | Both `0.70 → 0.40` |
| `ui_hover`, `ui_click`, `ui_cancel`, `ui_invalid`, `ui_modal_open`, `ui_modal_close` | `0.22 → 0.18`, `0.50 → 0.40`, `0.50 → 0.40`, `0.55 → 0.44`, `0.40 → 0.32`, `0.40 → 0.32` |
| `ui_confirm`, `ui_card_select`, `deck_save` | `0.55 → 0.64`, `0.50 → 0.68`, `0.40 → 0.50` |
| `crystal_gain`, `crystal_loss`, `territory_upgrade`, `status_apply` | `0.42 → 0.60`, `0.38 → 0.55`, `0.45 → 0.68`, `0.34 → 0.62` |
| `combat_start`, `combat_attack`, `combat_damage`, `combat_scroll` | `0.55 → 0.66`, `0.55 → 0.66`, `0.55 → 0.63`, `0.50 → 0.70` |
| `combat_block`, `combat_critical`, `card_destroy` | `0.52 → 0.66`, `0.60 → 0.72`, `0.50 → 0.62` |
| `creature_summon`, `spell_cast`, `dice_tick`, `dice_result` | `0.50 → 0.68`, `0.40 → 0.75`, `0.22 → 0.24`, `0.50 → 0.72` |
| `token_depart`, `token_step` | `0.30 → 0.24`, `0.28 → 0.23` |
| `victory`, `defeat`, `draw` | `0.55 → 0.68`, `0.48 → 0.66`, `0.45 → 0.51` |

### Digital measurements

Chromium's offline Web Audio renderer generated all 46 active cues through the playback manager at 48 kHz, using the same seeded noise on both revisions. FFmpeg measured the soundtrack and representative cues. Momentary loudness uses a K-weighted 400 ms window. Short transients can have high peaks and modest momentary loudness. Soundtrack peaks are true peaks in dBTP. Cue peaks are sample peaks in dBFS.

| Signal | Peak, Phase 37B → 37C | Maximum momentary loudness, Phase 37B → 37C |
| --- | ---: | ---: |
| Soundtrack | −11.0 → −15.8 dBTP | −23.2 → −28.1 LUFS |
| Hover | −32.5 → −32.3 dBFS | −49.9 → −49.7 LUFS |
| Card selection | −25.4 → −20.8 dBFS | −40.7 → −36.1 LUFS |
| Confirmation | −21.4 → −18.2 dBFS | −32.9 → −29.7 LUFS |
| Dice result | −24.8 → −19.7 dBFS | −35.5 → −30.4 LUFS |
| Summon | −23.5 → −18.9 dBFS | −33.8 → −29.1 LUFS |
| Spell impact | −30.5 → −23.1 dBFS | −38.4 → −31.0 LUFS |
| Combat start | −18.1 → −14.6 dBFS | −30.6 → −27.1 LUFS |
| Territory upgrade | −28.2 → −22.6 dBFS | −35.8 → −30.3 LUFS |
| Crystal gain | −25.7 → −20.6 dBFS | −33.1 → −28.1 LUFS |
| Crystal loss | −28.0 → −22.9 dBFS | −36.6 → −31.4 LUFS |
| Status applied | −32.6 → −25.5 dBFS | −39.0 → −31.8 LUFS |
| Victory | −19.3 → −15.5 dBFS | −29.0 → −25.2 LUFS |
| Defeat | −25.1 → −20.4 dBFS | −35.0 → −30.3 LUFS |

Soundtrack integrated loudness moved from −25.2 to −30.1 LUFS. The peak of each of seven representative SFX overlaps, plus the highest decoded music sample, stayed at or below −9.7 dBFS at defaults and −5.3 dBFS at maximum sliders. A stress case with eight distinct simultaneous voices reached upper bounds of −3.8 and −0.5 dBFS respectively. These measurements cover the tested combinations. Perceived balance and harshness on physical speakers and headphones remain listening checks.

## Exact gameplay replays

All 48 randomized production-setup replays matched the detached Phase 37B build. The comparison used the `fixed` and `obligations` recipes, each with 12 matches starting at each of seeds `20270701` and `4294967246`, with flexible post-movement ordering. The existing comparator canonicalizes generated IDs and compares gameplay logs, status and combat events, results, settlements and terminal state. These captures include 558 battles, 456 upgrades, 180 status applications and both optional action orders for both participants. [Replay comparator](../scripts/compare-increment-10-b4-replays.mjs)

```sh
node scripts/compare-increment-10-b4-replays.mjs capture CHECKOUT PROFILE SEED 12 OUTPUT.gz randomized --flexible-post-movement
node scripts/compare-increment-10-b4-replays.mjs compare-exact BASELINE.gz CANDIDATE.gz
node scripts/simulate-phase-37b-statuses.mjs 20270701 12
```

The separate 12-match status-heavy audit also matched byte for byte between checkouts, with up to four simultaneous statuses on one participant, 271 applications and 46 cleanses. The reported match digest was `7ea0e0c7e8ca0369d5161c6ed5511e7d6d80dadb9ad638840ede749748acd576`. [Status-heavy audit](../scripts/simulate-phase-37b-statuses.mjs)

## Regression verification

Node.js 24.22.3 and npm 11.19.1 installed the locked dependencies. Catalogue validation passed for 471 ordinary playable cards, five named generated forms, eleven Rival Specials and both fixed recipes. All 2,557 deterministic tests passed. Vite 7.3.8 built all 220 modules. [Catalogue validator](../scripts/validate-catalog.mjs) · [Development commands](../README.md#verification)

```sh
npm ci
npm run validate:catalog
npm run test:expansion
npm run build
npm run preview
PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs CHROMIUM_PATH=/usr/bin/chromium \
  node scripts/check-phase-36-browser.mjs PREVIEW_URL SUBDIRECTORY_URL
PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs CHROMIUM_PATH=/usr/bin/chromium \
  node scripts/check-phase-37-browser.mjs PREVIEW_URL
```

The production build and the detached Phase 37B build ran in headless Chromium 156.0.8078.79. The comparison found zero new failures and zero uncaught page errors. Layered combat and production smoke counts include both 1280×720 and 1920×1080 runs. [Browser suite runner](../verification.html) · [Phase 37B results](PHASE_37B_COMPLETION.md#production-browser-checks)

| Browser suite | Phase 37B | Phase 37C |
| --- | ---: | ---: |
| Main verification, all 32 suites | 544 passed, 12 historical failures | 548 passed, same 12 historical failures |
| Layout | 33 passed | 33 passed |
| Inspection | 68 passed | 68 passed |
| Deployment cost | 4 passed | 4 passed |
| Layered combat | 80 passed | 80 passed |
| Historical production smoke | 188 passed | 188 passed |
| D3 production smoke | 22 passed | 22 passed |
| Phase 34 FINAL production smoke | 24 passed | 24 passed |
| Standalone profile and reward | 13 and 9 passed | 13 and 9 passed |
| Standalone audio | 54 passed, 1 historical failure | 58 passed, same historical failure |
| Phase 36, including subdirectory deployment | 14 passed | 14 passed |
| Focused Phase 37 through 37C workflows | 22 passed | 26 passed |

The carried failure IDs are `summon/10`, `summon/11`, `summon/12`, `summon/14`, `commands/K`, `debt/I`, `battle-presentation/L`, `battle-presentation/N`, `battle-presentation/P`, `creature-assist/M`, `token-movement/7` and `audio/1`. The audio registry assertion rejects three established IDs (`victory`, `defeat` and `draw`) because they lack a namespace or underscore. Four new audio checks account for the increase in both pass counts. They cover saved defaults, the bundled music, and live volume and mute for file-backed and synthesized cues. [Audio fixture](../audio-checks.html)

The focused production workflows verified the move-only and ability-only cases, all five territory command kinds, the picker on a 320×568 layout, direct opening for a selected site, contextual Inspector movement, and the dedicated Quick and invasion controls. They also verified both post-movement action orders and large simultaneous status collections on small portrait and landscape viewports. [Phase 36 runner](../scripts/check-phase-36-browser.mjs) · [Phase 37 through 37C runner](../scripts/check-phase-37-browser.mjs)

A separate production browser smoke verified the real media element and IndexedDB. With Chromium's gesture-required policy, the track stayed paused at zero until a trusted gesture, then used the default gain of `0.192`. The smoke checked the effective gain after live Master and Music changes, mute, custom settings across reload, and restoration of all four defaults while preserving the other saved profile fields. One native element kept playing through match entry, rematch and return to title. Seeking near the end exercised the native loop back to the start.

## Manual listening checklist

- On the title screen, check that the first gesture starts music at the beginning. Play a match, rematch and return to the title. Listen for continuous music across transitions and a clean loop back to the opening.
- At the default mix, listen for the roll cadence and result, card selection, summon, spell impact and status application. Check that the dice result and confirmations are easy to hear over the soundtrack while hover, card movement and repeated token steps stay subdued.
- Compare a territory upgrade, crystal gain and crystal loss in quick succession. During combat, listen for the initial impact, strikes, damage and resolution. Finish matches with a victory and a defeat and check that each result phrase plays once and stays clear over the soundtrack.
- During a sustained cue, adjust Master and toggle mute. Check both channels, then adjust Sound Effects and Music independently. Reload to check the saved values, and select **Restore Defaults** to return to the default mix.
