// Central audio asset registry. Gameplay and UI code refer only to these stable IDs.
// For a file-backed sound, use a literal path in `new URL('./assets/...', import.meta.url).href`.
// `src: null` uses a synthesized cue when `synth` is present and is silent otherwise.
//
// BGM fields: src, loop (default true), gain (0–1 per-track trim).
// SFX fields: src, gain, preload (load at startup), cooldownMs (minimum gap between
// starts of the same ID), maxVoices (simultaneous copies of the same ID).

const menuMusic = new URL('./assets/gentlejammer-menu.mp3', import.meta.url).href;

export const BGM = Object.freeze({
  'bgm.title': { src: menuMusic, loop: true, gain: 0.4, startAt: 0 },
  'bgm.match': { src: menuMusic, loop: true, gain: 0.4, startAt: 0 },
});

const GAME_SFX = Object.freeze({
  'sfx.ui.click': { src: null, gain: 0.7, preload: true, cooldownMs: 60, maxVoices: 2 },
  'sfx.ui.open': { src: null, gain: 0.7, preload: true, cooldownMs: 120, maxVoices: 1 },
  'sfx.dice.roll': { src: null, gain: 0.9, preload: true, cooldownMs: 250, maxVoices: 1 },
  'sfx.card.flip': { src: null, gain: 0.8, preload: true, cooldownMs: 80, maxVoices: 3 },
  'sfx.crystal.chime': { src: null, gain: 0.8, preload: true, cooldownMs: 120, maxVoices: 2 },
  'sfx.token.step': { src: null, gain: 0.5, preload: true, cooldownMs: 90, maxVoices: 2 },
  'sfx.combat.hit': { src: null, gain: 0.9, preload: false, cooldownMs: 100, maxVoices: 2 },
  'sfx.match.victory': { src: null, gain: 1, preload: false, cooldownMs: 1000, maxVoices: 1 },
  'sfx.match.defeat': { src: null, gain: 1, preload: false, cooldownMs: 1000, maxVoices: 1 },
});

// Interface cues. `src: null` + `synth` = a short built-in Web Audio fallback, used only
// until a real file is supplied (setting `src` replaces it; `synth` is then ignored).
// Synth notes: { f: start Hz, to?: end Hz, t: start offset s, d: duration s, type?, level? }.
// `lowpass` (Hz) softens treble. Keep these short and quiet: they repeat constantly.
const tone = (f, t, d, extra = {}) => ({ f, t, d, type: 'sine', level: 1, ...extra });
export const UI_SFX = Object.freeze({
  ui_hover: { src: null, gain: 0.18, cooldownMs: 45, maxVoices: 1, synth: { lowpass: 5000, notes: [tone(2637, 0, 0.028, { level: 0.5 })] } },
  ui_click: { src: null, gain: 0.4, cooldownMs: 40, maxVoices: 2, synth: { lowpass: 6000, notes: [tone(1760, 0, 0.045, { to: 1320, type: 'triangle' }), tone(3520, 0, 0.022, { level: 0.25 })] } },
  ui_confirm: { src: null, gain: 0.64, cooldownMs: 90, maxVoices: 2, synth: { lowpass: 6000, notes: [tone(1047, 0, 0.14, { level: 0.8 }), tone(1568, 0.065, 0.2, { level: 0.7 })] } },
  ui_cancel: { src: null, gain: 0.4, cooldownMs: 90, maxVoices: 2, synth: { lowpass: 4500, notes: [tone(988, 0, 0.06, { type: 'triangle', level: 0.7 }), tone(740, 0.045, 0.09, { level: 0.6 })] } },
  ui_invalid: { src: null, gain: 0.44, cooldownMs: 160, maxVoices: 1, synth: { lowpass: 900, notes: [tone(220, 0, 0.16, { to: 185, type: 'triangle' })] } },
  ui_card_select: { src: null, gain: 0.68, cooldownMs: 40, maxVoices: 2, synth: { lowpass: 5000, notes: [tone(2093, 0, 0.03, { type: 'triangle', level: 0.6 }), tone(1319, 0.01, 0.06, { level: 0.5 })] } },
  ui_modal_open: { src: null, gain: 0.32, cooldownMs: 120, maxVoices: 1, synth: { lowpass: 4000, notes: [tone(660, 0, 0.2, { to: 990, level: 0.6 }), tone(1320, 0.06, 0.14, { level: 0.25 })] } },
  ui_modal_close: { src: null, gain: 0.32, cooldownMs: 120, maxVoices: 1, synth: { lowpass: 3500, notes: [tone(990, 0, 0.18, { to: 620, level: 0.55 })] } },
});

// Gameplay feedback cues (economy, territory, status, combat). Same `src`/`synth` rules as UI_SFX.
// Crystalline cues use soft sine partials (glass-bell character); combat hits pair a
// band-passed noise body (`type: 'noise'`) with a low tone for physical weight.
// All are short (≤ ~0.75 s) and low-passed to avoid harsh glass or long ringing.
const noise = (f, t, d, extra = {}) => ({ f, t, d, type: 'noise', level: 1, ...extra });
export const GAMEPLAY_SFX = Object.freeze({
  // Economy & territory
  crystal_gain: { src: null, gain: 0.6, cooldownMs: 110, maxVoices: 2, synth: { lowpass: 7000, notes: [
    tone(1568, 0, 0.22, { level: 0.6 }), tone(2093, 0.06, 0.24, { level: 0.55 }), tone(2637, 0.12, 0.3, { level: 0.45 }), tone(5274, 0.12, 0.12, { level: 0.08 })] } },
  crystal_loss: { src: null, gain: 0.55, cooldownMs: 110, maxVoices: 2, synth: { lowpass: 4500, notes: [
    tone(1760, 0, 0.18, { level: 0.5 }), tone(1319, 0.07, 0.22, { level: 0.5 }), tone(988, 0.14, 0.28, { to: 932, level: 0.45 })] } },
  territory_claim: { src: null, gain: 0.5, cooldownMs: 250, maxVoices: 1, synth: { lowpass: 6500, notes: [
    tone(523, 0, 0.5, { type: 'triangle', level: 0.35 }), tone(1047, 0, 0.3, { level: 0.5 }), tone(1319, 0.08, 0.32, { level: 0.5 }),
    tone(1568, 0.16, 0.36, { level: 0.5 }), tone(2093, 0.24, 0.5, { level: 0.45 }), tone(4186, 0.24, 0.16, { level: 0.08 })] } },
  territory_upgrade: { src: null, gain: 0.68, cooldownMs: 200, maxVoices: 1, synth: { lowpass: 6000, notes: [
    tone(784, 0, 0.45, { to: 1175, level: 0.45 }), tone(1568, 0.1, 0.4, { to: 2349, level: 0.3 }), tone(2349, 0.25, 0.3, { level: 0.25 })] } },
  territory_loss: { src: null, gain: 0.48, cooldownMs: 250, maxVoices: 1, synth: { lowpass: 1800, notes: [
    noise(260, 0, 0.12, { level: 0.5 }), tone(330, 0, 0.42, { to: 196, type: 'triangle', level: 0.6 }), tone(659, 0.03, 0.3, { to: 440, level: 0.25 })] } },
  status_apply: { src: null, gain: 0.62, cooldownMs: 200, maxVoices: 1, synth: { lowpass: 8000, notes: [
    tone(2637, 0, 0.16, { level: 0.3 }), tone(3136, 0.04, 0.16, { level: 0.3 }), tone(3951, 0.08, 0.2, { level: 0.28 }), tone(3520, 0.13, 0.28, { level: 0.22 })] } },
  status_expire: { src: null, gain: 0.3, cooldownMs: 200, maxVoices: 1, synth: { lowpass: 3500, notes: [
    tone(1976, 0, 0.4, { to: 1319, level: 0.35 }), tone(2960, 0.05, 0.3, { to: 1976, level: 0.15 })] } },
  // Combat
  combat_start: { src: null, gain: 0.66, cooldownMs: 800, maxVoices: 1, synth: { lowpass: 1600, notes: [
    noise(140, 0, 0.3, { level: 0.6, q: 0.8 }), tone(82, 0, 0.7, { to: 62, level: 1 }), tone(165, 0.02, 0.6, { level: 0.35 }), tone(988, 0.05, 0.45, { level: 0.08 })] } },
  equipment_reveal: { src: null, gain: 0.42, cooldownMs: 200, maxVoices: 1, synth: { lowpass: 7000, notes: [
    noise(3200, 0, 0.05, { level: 0.3, q: 3 }), tone(1865, 0, 0.22, { type: 'triangle', level: 0.35 }), tone(2794, 0.02, 0.26, { level: 0.25 })] } },
  combat_attack: { src: null, gain: 0.66, cooldownMs: 120, maxVoices: 2, synth: { lowpass: 5000, notes: [
    noise(1800, 0, 0.06, { to: 700, level: 0.8, q: 0.9 }), noise(380, 0.02, 0.1, { level: 0.6 }), tone(150, 0.02, 0.12, { to: 90, type: 'triangle', level: 0.6 })] } },
  combat_damage: { src: null, gain: 0.63, cooldownMs: 120, maxVoices: 2, synth: { lowpass: 1400, notes: [
    noise(220, 0, 0.18, { level: 0.9, q: 0.7 }), tone(98, 0, 0.22, { to: 60, level: 0.9 })] } },
  combat_scroll: { src: null, gain: 0.7, cooldownMs: 150, maxVoices: 1, synth: { lowpass: 6000, notes: [
    tone(440, 0, 0.32, { to: 1320, type: 'sawtooth', level: 0.18 }), tone(880, 0.02, 0.3, { to: 1760, level: 0.35 }),
    noise(2400, 0.18, 0.14, { to: 900, level: 0.45, q: 1.5 }), tone(1760, 0.2, 0.22, { to: 1320, level: 0.25 })] } },
  combat_block: { src: null, gain: 0.66, cooldownMs: 150, maxVoices: 1, synth: { lowpass: 3800, notes: [
    noise(900, 0, 0.07, { level: 0.6, q: 2 }), tone(523, 0, 0.36, { type: 'triangle', level: 0.5 }), tone(784, 0.01, 0.3, { level: 0.3 }), tone(1568, 0.01, 0.18, { level: 0.1 })] } },
  combat_critical: { src: null, gain: 0.72, cooldownMs: 150, maxVoices: 1, synth: { lowpass: 6500, notes: [
    noise(2200, 0, 0.07, { to: 800, level: 0.9, q: 0.9 }), noise(320, 0.02, 0.14, { level: 0.8 }), tone(120, 0.02, 0.18, { to: 70, type: 'triangle', level: 0.8 }),
    tone(2637, 0.03, 0.2, { level: 0.3 }), tone(3951, 0.05, 0.16, { level: 0.15 })] } },
  combat_regenerate: { src: null, gain: 0.45, cooldownMs: 200, maxVoices: 1, synth: { lowpass: 5000, notes: [
    tone(659, 0, 0.45, { level: 0.4 }), tone(988, 0.08, 0.45, { level: 0.4 }), tone(1319, 0.16, 0.5, { level: 0.35 })] } },
  card_destroy: { src: null, gain: 0.62, cooldownMs: 200, maxVoices: 1, synth: { lowpass: 5200, notes: [
    noise(260, 0, 0.14, { level: 0.7 }), noise(3600, 0.01, 0.16, { to: 1800, level: 0.35, q: 2.5 }),
    tone(2349, 0.02, 0.1, { level: 0.18 }), tone(3136, 0.06, 0.09, { level: 0.14 }), tone(1865, 0.1, 0.14, { level: 0.12 })] } },
  combat_defend: { src: null, gain: 0.45, cooldownMs: 300, maxVoices: 1, synth: { lowpass: 4000, notes: [
    tone(392, 0, 0.45, { type: 'triangle', level: 0.35 }), tone(784, 0.02, 0.38, { level: 0.4 }), tone(1175, 0.12, 0.42, { level: 0.35 })] } },
  // Cards: mostly physical paper sounds; only the summon/spell payoffs carry a magical tone.
  card_draw: { src: null, gain: 0.4, cooldownMs: 120, maxVoices: 1, synth: { lowpass: 6000, notes: [
    noise(2600, 0, 0.07, { to: 1800, level: 0.45, q: 0.7 }), noise(3400, 0.06, 0.09, { to: 2200, level: 0.35, q: 0.7 })] } },
  card_discard: { src: null, gain: 0.42, cooldownMs: 120, maxVoices: 1, synth: { lowpass: 7000, notes: [
    noise(4200, 0, 0.045, { to: 2400, level: 0.6, q: 1 }), noise(700, 0.02, 0.04, { level: 0.3 })] } },
  card_whoosh: { src: null, gain: 0.32, cooldownMs: 120, maxVoices: 1, synth: { lowpass: 5000, notes: [
    noise(700, 0, 0.32, { to: 2600, level: 0.5, q: 0.6 })] } },
  creature_summon: { src: null, gain: 0.68, cooldownMs: 300, maxVoices: 1, synth: { lowpass: 5000, notes: [
    noise(180, 0, 0.16, { level: 0.6, q: 0.8 }), tone(110, 0, 0.3, { to: 82, level: 0.7 }),
    tone(1047, 0.04, 0.4, { level: 0.35 }), tone(1568, 0.08, 0.42, { level: 0.3 }), tone(2093, 0.12, 0.4, { level: 0.2 })] } },
  spell_cast: { src: null, gain: 0.75, cooldownMs: 250, maxVoices: 1, synth: { lowpass: 8000, notes: [
    noise(5000, 0, 0.2, { to: 2500, level: 0.25, q: 2 }), tone(2349, 0, 0.22, { level: 0.3 }), tone(3136, 0.05, 0.24, { level: 0.28 }), tone(2794, 0.1, 0.3, { level: 0.22 })] } },
  // Dice: ticks fire up to ~18×/s, so they are tiny and quiet; the result is the payoff.
  dice_tick: { src: null, gain: 0.24, cooldownMs: 30, maxVoices: 1, synth: { lowpass: 7000, notes: [
    tone(3136, 0, 0.022, { type: 'triangle', level: 0.5 }), noise(5200, 0, 0.012, { level: 0.25, q: 3 })] } },
  dice_result: { src: null, gain: 0.72, cooldownMs: 300, maxVoices: 1, synth: { lowpass: 6000, notes: [
    noise(240, 0, 0.1, { level: 0.6 }), tone(196, 0, 0.18, { to: 150, type: 'triangle', level: 0.6 }),
    tone(1319, 0.03, 0.32, { level: 0.4 }), tone(1976, 0.07, 0.34, { level: 0.3 })] } },
  // Movement: steps repeat every hop, so they are soft taps; depart/arrive add light tone.
  token_depart: { src: null, gain: 0.24, cooldownMs: 250, maxVoices: 1, synth: { lowpass: 4000, notes: [
    tone(880, 0, 0.16, { to: 1175, level: 0.4 }), noise(1200, 0, 0.04, { level: 0.2 })] } },
  token_step: { src: null, gain: 0.23, cooldownMs: 70, maxVoices: 1, synth: { lowpass: 2500, notes: [
    noise(600, 0, 0.04, { level: 0.6, q: 1.5 }), tone(1568, 0, 0.05, { level: 0.12 })] } },
  token_arrive: { src: null, gain: 0.4, cooldownMs: 250, maxVoices: 1, synth: { lowpass: 6000, notes: [
    noise(400, 0, 0.06, { level: 0.5 }), tone(1175, 0.01, 0.28, { level: 0.4 }), tone(1760, 0.05, 0.3, { level: 0.3 })] } },
  // Match progression: ordinary milestones stay small; results are the only longer phrases.
  match_start: { src: null, gain: 0.45, cooldownMs: 1000, maxVoices: 1, synth: { lowpass: 6500, notes: [
    tone(784, 0, 0.3, { level: 0.45 }), tone(1175, 0.09, 0.3, { level: 0.42 }), tone(1568, 0.18, 0.5, { level: 0.4 }), tone(392, 0, 0.6, { type: 'triangle', level: 0.25 })] } },
  turn_start: { src: null, gain: 0.36, cooldownMs: 600, maxVoices: 1, synth: { lowpass: 5000, notes: [
    tone(1319, 0, 0.22, { level: 0.5 }), tone(1760, 0.12, 0.32, { level: 0.45 })] } },
  checkpoint_reach: { src: null, gain: 0.36, cooldownMs: 300, maxVoices: 1, synth: { lowpass: 7000, notes: [
    tone(2093, 0, 0.4, { level: 0.45 }), tone(4186, 0, 0.18, { level: 0.08 })] } },
  lap_complete: { src: null, gain: 0.46, cooldownMs: 500, maxVoices: 1, synth: { lowpass: 6500, notes: [
    tone(659, 0, 0.3, { level: 0.4 }), tone(988, 0.08, 0.3, { level: 0.42 }), tone(1319, 0.16, 0.34, { level: 0.42 }),
    tone(1976, 0.26, 0.5, { level: 0.38 }), tone(330, 0, 0.6, { type: 'triangle', level: 0.25 })] } },
  victory: { src: null, gain: 0.68, cooldownMs: 3000, maxVoices: 1, synth: { lowpass: 6500, notes: [
    tone(523, 0, 0.26, { level: 0.5 }), tone(659, 0.16, 0.26, { level: 0.5 }), tone(784, 0.32, 0.26, { level: 0.5 }),
    tone(1047, 0.5, 0.9, { level: 0.55 }), tone(1319, 0.52, 0.85, { level: 0.35 }), tone(1568, 0.54, 0.8, { level: 0.3 }),
    tone(262, 0.5, 0.9, { type: 'triangle', level: 0.35 }), tone(3136, 0.56, 0.3, { level: 0.06 })] } },
  defeat: { src: null, gain: 0.66, cooldownMs: 3000, maxVoices: 1, synth: { lowpass: 2600, notes: [
    tone(659, 0, 0.4, { level: 0.45 }), tone(587, 0.3, 0.4, { level: 0.42 }), tone(494, 0.6, 0.45, { level: 0.4 }),
    tone(440, 0.9, 0.9, { level: 0.42 }), tone(220, 0.9, 0.9, { type: 'triangle', level: 0.3 })] } },
  draw: { src: null, gain: 0.51, cooldownMs: 3000, maxVoices: 1, synth: { lowpass: 4000, notes: [
    tone(784, 0, 0.5, { level: 0.42 }), tone(1047, 0.2, 0.5, { level: 0.38 }), tone(784, 0.45, 0.8, { level: 0.38 }), tone(392, 0.45, 0.8, { type: 'triangle', level: 0.22 })] } },
  // Collection & decks
  reward_open: { src: null, gain: 0.45, cooldownMs: 2000, maxVoices: 1, synth: { lowpass: 7000, notes: [
    noise(1200, 0, 0.6, { to: 5000, level: 0.22, q: 0.8 }), tone(880, 0, 0.6, { to: 1760, level: 0.25 }),
    tone(2637, 0.58, 0.5, { level: 0.4 }), tone(3520, 0.6, 0.45, { level: 0.25 }), tone(1319, 0.58, 0.6, { level: 0.35 })] } },
  reward_reveal: { src: null, gain: 0.5, cooldownMs: 1000, maxVoices: 1, synth: { lowpass: 7500, notes: [
    tone(1568, 0, 0.5, { level: 0.42 }), tone(1976, 0.05, 0.5, { level: 0.38 }), tone(2349, 0.1, 0.55, { level: 0.36 }),
    tone(3136, 0.15, 0.55, { level: 0.3 }), tone(784, 0, 0.6, { type: 'triangle', level: 0.2 })] } },
  deck_save: { src: null, gain: 0.5, cooldownMs: 400, maxVoices: 1, synth: { lowpass: 5000, notes: [
    tone(880, 0, 0.2, { level: 0.45 }), tone(1319, 0.08, 0.35, { level: 0.42 })] } },
  deck_select: { src: null, gain: 0.38, cooldownMs: 300, maxVoices: 1, synth: { lowpass: 6500, notes: [
    tone(1760, 0, 0.18, { level: 0.4 }), tone(2637, 0.05, 0.28, { level: 0.32 })] } },
});

export const SFX = Object.freeze({ ...GAME_SFX, ...UI_SFX, ...GAMEPLAY_SFX });

/** Global cap on simultaneously playing sound effects across all IDs. */
export const MAX_SFX_VOICES = 8;
