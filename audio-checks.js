import { createCheckReport } from './check-report.js';
import { loadFixedDecks } from './fixed-decks.js';
import { createAudioManager, unlockOnFirstGesture } from './audio.js';
import { createAudioSettingsView } from './audio-settings-view.js';
import { BGM, SFX } from './audio-registry.js';
import { classifyControl, installUiSounds } from './ui-sounds.js';
import { diffCues, movementCue, createGameplayAudio } from './gameplay-audio.js';
import { createDiceRollView } from './dice-roll-view.js';
import { createPackViews } from './pack-view.js';
import { loadPlayableCatalog } from './playable-catalog.js';
import { createRewardView } from './reward-view.js';
import { createProfileStore } from './profile-store.js';
import { calculateReward, completedMatch } from './scripts/phase-39-reward-fixture.mjs';
import { createProfile, saveProfile, loadProfile, setAudioSettings, saveDeck, DEFAULT_AUDIO_SETTINGS,
  normalizeAudioSettings, STARTER_DECK_ID } from './profile.js';

const { check, assert, equal, finish, fail } = createCheckReport();
const KEY = 'audio-checks.profile';
const delay = ms => new Promise(r => setTimeout(r, ms));
function memory() {
  const data = new Map();
  return { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) };
}
// Fake HTMLAudioElement: records play/pause; `reject` simulates autoplay refusal.
function fakeFactory({ reject = false, throwOn = null } = {}) {
  const made = [];
  const create = src => {
    if (src === throwOn) throw new Error('boom');
    const listeners = {};
    const el = {
      src, volume: 1, loop: false, paused: true, preload: '', plays: 0, currentTime: 0,
      addEventListener: (e, f) => ((listeners[e] ??= []).push(f)),
      emit: e => (listeners[e] ?? []).forEach(f => f()),
      play() { this.plays++; if (reject) return Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' })); this.paused = false; return Promise.resolve(); },
      pause() { this.paused = true; }, load() {},
      cloneNode() { const c = create(src); return c; },
    };
    made.push(el);
    return el;
  };
  return { create, made };
}
const bgm = { 'bgm.a': { src: 'a.mp3', loop: true, gain: 1 }, 'bgm.b': { src: 'b.mp3', gain: 0.5 }, 'bgm.none': { src: null } };
const sfx = {
  'sfx.x': { src: 'x.mp3', gain: 1, preload: true, cooldownMs: 100, maxVoices: 2 },
  'sfx.none': { src: null, gain: 1 },
  'sfx.bad': { src: 'bad.mp3', gain: 1 },
};

async function run({ decksById }) {
  check('Registry uses stable namespaced IDs with valid fields', () => {
    assert(Object.keys(BGM).every(id => id.startsWith('bgm.')) && Object.keys(SFX).every(id =>
      id.startsWith('sfx.') || /^[a-z]+(_[a-z]+)+$/.test(id) || ['victory', 'defeat', 'draw'].includes(id)), 'ID prefixes');
    assert(Object.values(SFX).every(e => e.src === null || typeof e.src === 'string'), 'src is null or a path');
    assert(Object.values(SFX).every(e => (e.maxVoices ?? 1) >= 1 && (e.cooldownMs ?? 0) >= 0), 'voice and cooldown limits');
  });

  check('Nothing plays before a user gesture unlock; music starts on unlock', () => {
    const f = fakeFactory(); const m = createAudioManager({ bgm, sfx, createElement: f.create });
    m.playMusic('bgm.a');
    equal([m.state().musicPlaying, m.playSfx('sfx.x')], [false, false], 'locked');
    m.unlock();
    equal(m.state().musicId, 'bgm.a', 'requested track kept');
    assert(m.state().musicPlaying, 'music starts after unlock');
    assert(f.made.find(e => e.src === 'a.mp3').loop, 'loops');
  });

  check('Music never overlaps; same track does not restart', () => {
    const f = fakeFactory(); const m = createAudioManager({ bgm, sfx, createElement: f.create });
    m.unlock(); m.playMusic('bgm.a'); m.playMusic('bgm.a');
    equal(f.made.filter(e => e.src === 'a.mp3').length, 1, 'one element for repeated request');
    m.playMusic('bgm.b');
    const a = f.made.find(e => e.src === 'a.mp3' || e.src === '');
    assert(a.paused, 'old track stopped');
    equal(f.made.filter(e => !e.paused).length, 1, 'exactly one playing track');
  });

  check('Volume = master × channel × gain; mute silences and pauses music', () => {
    const f = fakeFactory(); const m = createAudioManager({ bgm, sfx, createElement: f.create });
    m.unlock(); m.playMusic('bgm.b');
    m.applySettings({ master: 0.5, music: 0.8, sfx: 0.4, muted: false });
    const el = f.made.find(e => e.src === 'b.mp3');
    equal(Math.round(el.volume * 1000), 200, '0.5 × 0.8 × 0.5 gain');
    equal(Math.round(m.effectiveVolumes().sfx * 100), 20, 'sfx 0.5 × 0.4');
    m.applySettings({ master: 0.5, music: 0.8, sfx: 0.4, muted: true });
    equal([el.volume, el.paused, m.playSfx('sfx.x')], [0, true, false], 'muted: silent, paused, no sfx');
    m.applySettings({ master: 0.5, music: 0.8, sfx: 0.4, muted: false });
    assert(!el.paused, 'unmute resumes the same track');
    m.applySettings({ master: 0, music: 1, sfx: 1, muted: false });
    equal(m.playSfx('sfx.x'), false, 'zero volume skips sfx');
  });

  check('Settings are clamped and normalized', () => {
    equal(normalizeAudioSettings({ master: 3, music: -1, sfx: 'x', muted: 'yes' }), { master: 1, music: 0, sfx: DEFAULT_AUDIO_SETTINGS.sfx, muted: false }, 'clamp and fallback');
    equal(normalizeAudioSettings(undefined), { ...DEFAULT_AUDIO_SETTINGS }, 'defaults');
  });

  check('SFX cooldown, per-ID voice cap and global cap', () => {
    let t = 0; const f = fakeFactory();
    const m = createAudioManager({ bgm, sfx: { ...sfx, 'sfx.y': { src: 'y.mp3', cooldownMs: 0, maxVoices: 5 } }, maxVoices: 3, createElement: f.create, now: () => t });
    m.unlock(); m.preload();
    equal([m.playSfx('sfx.x'), m.playSfx('sfx.x')], [true, false], 'second within 100 ms is skipped');
    t = 150; equal(m.playSfx('sfx.x'), true, 'after cooldown');
    t = 300; equal(m.playSfx('sfx.x'), false, 'maxVoices 2 reached');
    equal([m.playSfx('sfx.y'), m.playSfx('sfx.y')], [true, false], 'global cap 3 reached');
    f.made.filter(e => e.src === 'x.mp3' && e.plays).forEach(e => e.emit('ended'));
    t = 500; equal(m.playSfx('sfx.x'), true, 'voices released on ended');
  });

  check('Missing, unknown, failing and refused audio never throws', () => {
    const f = fakeFactory({ throwOn: 'bad.mp3' });
    const m = createAudioManager({ bgm, sfx, createElement: f.create });
    m.unlock();
    m.playMusic('bgm.none'); m.playMusic('bgm.unknown');
    equal([m.playSfx('sfx.none'), m.playSfx('sfx.unknown'), m.playSfx('sfx.bad')], [false, false, false], 'all skipped');
    assert(m.state().broken.includes('sfx.bad'), 'failure remembered');
    const r = fakeFactory({ reject: true });
    const m2 = createAudioManager({ bgm, sfx, createElement: r.create });
    m2.unlock(); m2.playMusic('bgm.a');
    equal(typeof m2.playSfx('sfx.x'), 'boolean', 'rejected play() is swallowed and returns synchronously');
  });

  check('Profile: audio settings persist and leave everything else untouched', () => {
    const store = memory();
    const base = saveProfile(createProfile(decksById), store, KEY);
    equal(base.audioSettings, { ...DEFAULT_AUDIO_SETTINGS }, 'new profile has defaults');
    const legacy = { ...base }; delete legacy.audioSettings;
    store.setItem(KEY, JSON.stringify(legacy));
    equal(loadProfile(store, KEY).profile.audioSettings, { ...DEFAULT_AUDIO_SETTINGS }, 'older profile without settings still loads');
    const next = setAudioSettings(loadProfile(store, KEY).profile, { master: 0.3, music: 0.2, sfx: 0.1, muted: true });
    saveProfile(next, store, KEY);
    const reloaded = loadProfile(store, KEY).profile;
    equal(reloaded.audioSettings, { master: 0.3, music: 0.2, sfx: 0.1, muted: true }, 'round trip (refresh)');
    equal([reloaded.collection, reloaded.decks, reloaded.selectedDeckId, reloaded.matchRewards],
      [base.collection, base.decks, base.selectedDeckId, base.matchRewards], 'collection, decks, selection, rewards unchanged');
    const deck = base.decks[STARTER_DECK_ID];
    equal(saveDeck(reloaded, { ...deck, name: 'Renamed' }).audioSettings, reloaded.audioSettings, 'deck saves keep audio settings');
  });

  // Modal
  const dialog = document.getElementById('audio-dialog');
  const f = fakeFactory(); const manager = createAudioManager({ bgm, sfx, createElement: f.create });
  const saves = [];
  const changedFields = [];
  const view = createAudioSettingsView({ dialog, manager, getSaveContext: () => 'test-profile', persist: async (settings, profileId, fields) => {
    saves.push(settings);
    changedFields.push([profileId, fields]);
  } });
  manager.applySettings({ master: 0.5, music: 0.5, sfx: 0.5, muted: false });
  view.open();
  const slider = dialog.querySelector('#audio-music');
  check('Modal opens showing current values', () => {
    assert(dialog.open, 'open');
    equal([slider.value, dialog.querySelector('#audio-music-value').textContent], ['50', '50%'], 'value and label');
  });
  slider.value = '20'; slider.dispatchEvent(new Event('input'));
  check('Slider input applies immediately', () => {
    equal(manager.getSettings().music, 0.2, 'manager updated without waiting for save');
    equal(dialog.querySelector('#audio-music-value').textContent, '20%', 'label');
  });
  await delay(320);
  check('Slider drag is persisted once (debounced)', () => {
    equal(saves.map(s => s.music), [0.2], 'one save');
    equal(changedFields, [['test-profile', ['music']]], 'only the edited setting is saved for this profile');
  });
  const mute = dialog.querySelector('#audio-mute');
  mute.checked = true; mute.dispatchEvent(new Event('change'));
  await delay(0);
  check('Mute applies and persists', () => {
    equal([manager.getSettings().muted, saves.at(-1).muted], [true, true], 'muted');
    equal(changedFields.at(-1), ['test-profile', ['muted']], 'other settings stay as persisted');
  });
  dialog.querySelector('#audio-defaults').click();
  await delay(0);
  check('Restore Defaults applies, renders and persists', () => {
    equal(manager.getSettings(), { ...DEFAULT_AUDIO_SETTINGS }, 'manager');
    equal([slider.value, mute.checked], [String(DEFAULT_AUDIO_SETTINGS.music * 100), false], 'controls');
    equal([slider.value, dialog.querySelector('#audio-music-value').textContent,
      dialog.querySelector('#audio-sfx').value, dialog.querySelector('#audio-sfx-value').textContent],
      ['60', '60%', '100', '100%'], 'new category values and labels');
    equal(saves.at(-1), { ...DEFAULT_AUDIO_SETTINGS }, 'saved');
    equal(changedFields.at(-1), ['test-profile', ['master', 'music', 'sfx', 'muted']], 'all settings are saved');
  });
  const failing = createAudioSettingsView({ dialog, manager, persist: async () => { throw new Error('disk'); } });
  await failing.flush();
  check('A failed save keeps the applied settings and explains', () => {
    assert(dialog.querySelector('#audio-status').textContent.includes('could not be saved'), 'message');
    equal(manager.getSettings(), { ...DEFAULT_AUDIO_SETTINGS }, 'still applied');
  });
  dialog.querySelector('#audio-close').click();
  check('Close closes the modal', () => assert(!dialog.open, 'closed'));

  // ---- Interface cues ----
  check('Every interface cue ID exists with a src or synth fallback; hover is quietest', () => {
    const ids = ['ui_hover', 'ui_click', 'ui_confirm', 'ui_cancel', 'ui_invalid', 'ui_card_select', 'ui_modal_open', 'ui_modal_close'];
    assert(ids.every(id => SFX[id] && (SFX[id].src || SFX[id].synth?.notes?.length)), 'all eight playable');
    assert(ids.filter(id => id !== 'ui_hover').every(id => SFX[id].gain > SFX.ui_hover.gain), 'hover quieter than all others');
    assert(ids.every(id => (SFX[id].synth?.notes ?? []).every(n => n.t + n.d <= 0.3)), 'every fallback ≤ 300 ms');
  });
  const host = document.createElement('div'); document.body.append(host);
  host.innerHTML = `<button id="x-play">Play Match</button><button id="x-cancel">Cancel</button><button id="x-plain">Restart Prototype</button>
    <button id="x-off" disabled>Roll</button><button class="hand-card" data-card-id="card_16"><span id="x-inner">Rat</span></button>
    <button id="x-mute" data-sfx="none">Quiet</button><form method="dialog"><button id="x-close">Close</button></form>
    <button id="x-opener">Open</button><dialog id="x-dlg"><button id="x-dlg-close">Close</button></dialog><dialog class="dice-roll" id="x-dice"></dialog>`;
  const $x = id => host.querySelector(`#${id}`);
  check('Controls are classified into confirm, cancel, card, click or silence', () => {
    equal(['x-play', 'x-cancel', 'x-plain', 'x-close', 'x-mute'].map(id => classifyControl($x(id))),
      ['ui_confirm', 'ui_cancel', 'ui_click', 'ui_cancel', null], 'classification');
    equal(classifyControl(host.querySelector('.hand-card')), 'ui_card_select', 'card');
  });
  const heard = [];
  const ui = installUiSounds({ playSfx: id => heard.push(id) }, document);
  const tick = () => delay(5);
  const over = (el, pointerType = 'mouse') => el.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType }));
  heard.length = 0;
  over($x('x-plain')); over($x('x-plain')); over($x('x-inner')); over($x('x-inner'));
  over($x('x-cancel'), 'touch'); over($x('x-off'));
  check('Hover: once per newly entered control, never for touch or disabled', () =>
    equal(heard, ['ui_hover', 'ui_hover'], 'plain + card only'));
  heard.length = 0;
  $x('x-play').click(); await tick();
  $x('x-off').click(); await tick();
  $x('x-mute').click(); await tick();
  $x('x-inner').click(); await tick();
  $x('x-play').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); $x('x-play').click(); await tick();
  check('Activation: one cue per click, keyboard included; disabled and opted-out silent', () =>
    equal(heard, ['ui_confirm', 'ui_card_select', 'ui_confirm'], 'cues'));
  heard.length = 0;
  $x('x-opener').addEventListener('click', () => $x('x-dlg').showModal());
  $x('x-opener').click(); await tick();
  $x('x-dlg-close').addEventListener('click', () => $x('x-dlg').close());
  $x('x-dlg-close').click(); await tick();
  $x('x-dlg').showModal(); await tick();
  $x('x-dlg').close(); await tick();
  $x('x-dice').showModal(); $x('x-dice').close(); await tick();
  check('Modals: open cue replaces the opener click; Close keeps cancel; programmatic opens chime; presentation modals silent', () =>
    equal(heard, ['ui_modal_open', 'ui_cancel', 'ui_modal_open', 'ui_modal_close'], 'no redundant pairs'));
  heard.length = 0;
  $x('x-play').click(); ui.invalid(); await tick();
  check('A rejected action plays only the invalid cue', () => equal(heard, ['ui_invalid'], 'invalid replaces confirm'));
  ui.disconnect(); host.remove();

  // ---- Gameplay cues (economy, territory, status) ----
  const gameplayIds = ['crystal_gain', 'crystal_loss', 'territory_claim', 'territory_upgrade', 'territory_loss', 'status_apply', 'status_expire',
    'combat_start', 'equipment_reveal', 'combat_attack', 'combat_damage', 'combat_scroll', 'combat_block', 'combat_critical',
    'combat_regenerate', 'card_destroy', 'combat_defend'];
  check('Every gameplay cue ID exists with a src or a short synth fallback', () => {
    assert(gameplayIds.every(id => SFX[id] && (SFX[id].src || SFX[id].synth?.notes?.length)), 'all playable');
    assert(gameplayIds.every(id => !SFX[id].synth || SFX[id].synth.notes.every(n => n.t + n.d <= 0.8)), 'no prolonged ringing');
  });
  const snap = ({ matchId = 'm', player = 100, rival = 100, owner = null, level = 1, ps = null, rs = null } = {}) => ({
    matchId, crystals: { player, rival }, territories: { 3: { owner, level } }, statuses: { 'p:player': ps, 'p:rival': rs } });
  const cases = [
    ['Player income → gain', {}, { player: 150 }, ['crystal_gain']],
    ['Rival income → gain', {}, { rival: 150 }, ['crystal_gain']],
    ['Player spends → loss', {}, { player: 60 }, ['crystal_loss']],
    ['Rival spends → loss', {}, { rival: 60 }, ['crystal_loss']],
    ['Toll Player→Rival → one loss cue', {}, { player: 60, rival: 140 }, ['crystal_loss']],
    ['Toll Rival→Player → one gain cue', {}, { player: 140, rival: 60 }, ['crystal_gain']],
    ['Player summon claims + pays', {}, { owner: 'player', player: 70 }, ['territory_claim', 'crystal_loss']],
    ['Rival summon claims + pays', {}, { owner: 'rival', rival: 70 }, ['territory_claim', 'crystal_loss']],
    ['Upgrade', { owner: 'rival' }, { owner: 'rival', level: 2, rival: 40 }, ['territory_upgrade', 'crystal_loss']],
    ['Territory abandoned → loss', { owner: 'player' }, { owner: null }, ['territory_loss']],
    ['Status applied to Rival', {}, { rs: '{"id":"slow"}' }, ['status_apply']],
    ['Status expires on Player', { ps: '{"id":"haste"}' }, {}, ['status_expire']],
    ['No change → silent', {}, {}, []],
    ['New match → silent baseline', {}, { matchId: 'n', player: 500 }, []],
  ];
  for (const [name, a, b, want] of cases) check(`Gameplay cue: ${name}`, () => equal(diffCues(snap(a), snap(b)), want, name));
  check('Combat window absorbs economy/territory changes (combat view voices them)', () =>
    equal(diffCues(snap(), snap({ owner: 'rival', player: 0 }), { combat: true }), [], 'silent'));
  check('Observer plays committed cues once and never on identical redraws', () => {
    const played = [];
    const ga = createGameplayAudio({ playSfx: id => played.push(id) }, { schedule: fn => fn() });
    const state = { matchId: 'm', participants: { player: { crystals: 100, statuses: [] }, rival: { crystals: 100, statuses: [] } }, territories: {} };
    ga.observe(state); ga.observe(state);
    state.participants.rival.crystals = 130;
    ga.observe(state); ga.observe(state);
    equal(played, ['match_start', 'crystal_gain'], 'one cue');
  });

  // ---- Card, dice and movement presentation cues ----
  const presentationIds = ['card_draw', 'card_discard', 'card_whoosh', 'creature_summon', 'spell_cast', 'dice_tick', 'dice_result',
    'token_depart', 'token_step', 'token_arrive'];
  check('Every card/dice/movement cue exists; repeated cues are short and quiet', () => {
    assert(presentationIds.every(id => SFX[id] && (SFX[id].src || SFX[id].synth?.notes?.length)), 'all playable');
    for (const id of ['dice_tick', 'token_step']) {
      assert(SFX[id].synth.notes.every(n => n.t + n.d <= 0.06), `${id} short`);
      assert(SFX[id].gain < SFX.dice_result.gain && SFX[id].maxVoices === 1 && SFX[id].cooldownMs > 0, `${id} quiet, capped`);
    }
  });
  check('Card cues: draw and discard log entries for either participant', () => {
    equal(diffCues(snap(), { ...snap(), newLogKinds: ['draw'] }), ['card_draw'], 'draw');
    equal(diffCues(snap(), { ...snap(), newLogKinds: ['discard', 'info'] }), ['card_discard'], 'discard');
    const played = [];
    const ga = createGameplayAudio({ playSfx: id => played.push(id) }, { schedule: fn => fn() });
    const state = { matchId: 'm', log: [], participants: { player: { crystals: 1, statuses: [] }, rival: { crystals: 1, statuses: [] } }, territories: {} };
    ga.observe(state);
    state.log.push({ kind: 'draw', text: 'Rival drew a card' });
    ga.observe(state); ga.observe(state);
    state.log.push({ kind: 'draw', text: 'Player drew a card' }, { kind: 'discard', text: 'Player discarded' });
    ga.observe(state);
    equal(played, ['match_start', 'card_draw', 'card_draw', 'card_discard'], 'once each, both participants');
  });
  check('Summon/spell payoff absorbs the duplicate territory/status cue', () => {
    const played = [];
    const ga = createGameplayAudio({ playSfx: id => played.push(id) }, { schedule: fn => fn() });
    const state = { matchId: 'm', log: [], participants: { player: { crystals: 100, statuses: [] }, rival: { crystals: 100, statuses: [] } },
      territories: { 3: { owner: null, level: 1 } } };
    ga.observe(state);
    ga.absorb('territory');
    state.territories[3].owner = 'rival'; state.participants.rival.crystals = 60;
    ga.observe(state);
    ga.absorb('status');
    state.participants.player.statuses = [{ id: 'drag' }]; state.participants.rival.crystals = 40;
    ga.observe(state);
    equal(played, ['match_start', 'crystal_loss', 'crystal_loss'], 'claim and status absorbed; cost still heard');
  });
  check('Movement cues: depart → steps → arrive, for Player and Rival', () => {
    for (const actor of ['player', 'rival']) {
      const played = [];
      const ga = createGameplayAudio({ playSfx: id => played.push(id) });
      const pos = { player: 0, rival: 0 };
      const st = movement => ({ matchId: 'm', movement, participants: { player: { position: pos.player }, rival: { position: pos.rival } } });
      const move = { participant: actor };
      ga.observeMovement(st(move));
      ga.observeMovement(st(move), Object.freeze({ actor, stage: 'departure' }));
      for (let i = 1; i <= 3; i++) { pos[actor] = i; ga.observeMovement(st(move)); }
      pos[actor] = 4; const arrival = Object.freeze({ actor, stage: 'arrival' });
      ga.observeMovement(st(move), arrival);
      ga.observeMovement(st(null)); ga.observeMovement(st(null));
      equal(played, ['token_depart', 'token_step', 'token_step', 'token_step', 'token_arrive'], actor);
    }
  });
  check('Movement: inspections/redraws and a new match are silent', () => {
    const a = { matchId: 'm', mover: null, positions: { player: 2, rival: 5 } };
    equal([movementCue(a, a, null, null), movementCue(a, { ...a, matchId: 'n', positions: { player: 0, rival: 0 } }, null, null)], [null, null], 'silent');
  });
  // Dice: drive the real view with an instant scheduler (no game RNG involved).
  async function rollSounds(source, participant = 'player', fast = false) {
    const heard = [];
    const view = createDiceRollView({}, { reducedMotion: () => false, fastRival: () => fast,
      schedule: fn => { queueMicrotask(fn); return 0; }, cancel: () => {}, sfx: id => heard.push(id) });
    await new Promise(resolve => view.play({ participant, name: participant, source, value: 1 }, resolve));
    return heard;
  }
  const normalRoll = await rollSounds('normal');
  check('Normal roll: one tick per number change, then one result', () =>
    equal([normalRoll.filter(id => id === 'dice_tick').length, normalRoll.at(-1), normalRoll.filter(id => id === 'dice_result').length], [13, 'dice_result', 1], 'ticks + result'));
  const sprintRoll = await rollSounds('sprint', 'rival');
  check('Modified roll (Sprint, Rival): same tick cadence and one result', () =>
    equal([sprintRoll.filter(id => id === 'dice_tick').length, sprintRoll.at(-1)], [13, 'dice_result'], 'modified'));
  for (const forced of ['roll-one', 'roll-six']) {
    const heard = await rollSounds(forced);
    check(`Forced roll (${forced}): no cycling, result only`, () => equal(heard, ['dice_result'], forced));
  }
  const fastRoll = await rollSounds('normal', 'rival', true);
  check('Fast Rival roll keeps the same cue order (registry cooldown thins playback)', () => equal(fastRoll.at(-1), 'dice_result', 'result last'));

  // ---- Match progression, results, rewards, decks ----
  const progressionIds = ['match_start', 'turn_start', 'checkpoint_reach', 'lap_complete', 'victory', 'defeat', 'draw',
    'reward_open', 'reward_reveal', 'deck_save', 'deck_select'];
  check('Every progression/reward cue exists; only results/rewards exceed 0.8 s and none exceed 1.8 s', () => {
    assert(progressionIds.every(id => SFX[id] && (SFX[id].src || SFX[id].synth?.notes?.length)), 'all playable');
    const len = id => Math.max(...SFX[id].synth.notes.map(n => n.t + n.d));
    assert(['match_start', 'turn_start', 'checkpoint_reach', 'deck_save', 'deck_select'].every(id => len(id) <= 0.8), 'milestones short');
    assert(progressionIds.every(id => len(id) <= 1.8), 'no long fanfares');
    assert(SFX.turn_start.gain < SFX.victory.gain && SFX.checkpoint_reach.gain < SFX.lap_complete.gain, 'milestones quieter than accomplishments');
  });
  const routeSnap = (r = {}, extra = {}) => ({ ...snap(), route: { player: { a: false, b: false, laps: 0, ...r.player }, rival: { a: false, b: false, laps: 0, ...r.rival } }, ...extra });
  check('Checkpoint (either participant) replaces its income chime', () => {
    equal(diffCues(routeSnap(), { ...routeSnap({ rival: { a: true } }), crystals: { player: 100, rival: 200 } }), ['checkpoint_reach'], 'rival');
    equal(diffCues(routeSnap(), routeSnap({ player: { b: true } })), ['checkpoint_reach'], 'player');
  });
  check('Qualified lap (markers clear) plays lap_complete only', () =>
    equal(diffCues(routeSnap({ player: { a: true, b: true } }), { ...routeSnap({ player: { laps: 1 } }), crystals: { player: 400, rival: 100 } }), ['lap_complete'], 'lap'));
  check('Turn start: Player only', () => {
    equal(diffCues(snap(), { ...snap(), active: 'player', newLogKinds: ['turn', 'draw'] }), ['card_draw', 'turn_start'], 'player turn');
    equal(diffCues(snap(), { ...snap(), active: 'rival', newLogKinds: ['turn'] }), [], 'rival turn silent');
  });
  check('Match start plays once per new match ID (Rematch too), never on redraws or results', () => {
    const played = [];
    const ga = createGameplayAudio({ playSfx: id => played.push(id) }, { schedule: fn => fn() });
    const mk = id => ({ matchId: id, log: [], participants: { player: { crystals: 1, statuses: [] }, rival: { crystals: 1, statuses: [] } }, territories: {} });
    const a = mk('a'); ga.observe(a); ga.observe(a);
    const b = mk('b'); ga.observe(b);
    ga.observe({ ...mk('c'), matchResult: { winner: 'player' } });
    equal(played, ['match_start', 'match_start'], 'two matches');
  });
  const catalog = await loadPlayableCatalog();
  const store = createProfileStore({ ...catalog, storage: memory(), rng: () => 0 });
  const { profile: beforeVictory } = await store.initialize();
  const award = calculateReward(completedMatch('audio-victory'));
  const victory = await store.claimMatchReward(beforeVictory.profileId, award);
  const packSounds = [];
  const victoryView = createRewardView();
  const victoryShown = victoryView.present(award, victory);
  await tick();
  const victoryReceiptQuiet = victoryView.dialog.dataset.sfx === 'none';
  victoryView.dialog.querySelector('.reward-continue').click();
  await victoryShown;
  victoryView.dialog.remove();

  const packViews = createPackViews(catalog.cardsById, {
    getProfile: () => store.read(),
    openPack: (profile, id) => store.openPack(profile, id),
    sfx: id => packSounds.push(id),
  });
  await packViews.openPacks();
  const packs = document.getElementById('open-packs-dialog');
  packs.querySelector('#open-pack-btn').click();
  for (let attempt = 0; attempt < 30 && !packs.querySelector('.pack-card-back'); attempt++) await delay(10);
  const beforeReveal = [...packSounds];
  packs.querySelector('.pack-card-back')?.click();
  packs.querySelector('#reveal-all-btn').click();
  check('Victory summary stays quiet, then opening and revealing a pack each sound once', () => {
    assert(victoryReceiptQuiet, 'victory summary is quiet');
    equal(beforeReveal, ['reward_open'], 'open cue follows acquisition');
    equal(packSounds, ['reward_open', 'reward_reveal'], 'only one reveal cue after individual reveal and Reveal All');
  });

  packViews.close();
  packSounds.length = 0;
  await packViews.openPacks();
  packs.querySelector('#pack-results-btn').click();
  check('Opening saved pack results is silent', () => {
    equal(packs.querySelectorAll('.pack-card-face').length, 9, 'all committed cards recovered');
    equal(packSounds, [], 'silent');
  });
  packViews.close();

  check('A fresh profile has the new mix, saved category values still load', () => {
    const storage = memory();
    const base = createProfile(decksById);
    equal(base.audioSettings, { master: 0.8, music: 0.6, sfx: 1, muted: false }, 'fresh profile');
    const saved = setAudioSettings(base, { master: 0.8, music: 0.6, sfx: 0.8, muted: false });
    saveProfile(saved, storage, KEY);
    equal(loadProfile(storage, KEY).profile, saved, 'saved previous defaults preserved');
  });

  check('The bundled music starts at zero, loops and shares playback across match and rematch', () => {
    const factory = fakeFactory();
    const manager = createAudioManager({ createElement: factory.create });
    const target = new EventTarget();
    unlockOnFirstGesture(manager, target);
    manager.playMusic('bgm.title');
    equal(factory.made.length, 0, 'gesture still needed');
    target.dispatchEvent(new Event('pointerdown'));
    const [track] = factory.made;
    equal([track.currentTime, track.loop, track.plays], [0, true, 1], 'start and native loop');
    equal(Math.round(track.volume * 1000), 192, 'default track gain');
    track.currentTime = 12;
    manager.playMusic('bgm.match');
    manager.playMusic('bgm.match');
    manager.playMusic('bgm.title');
    equal([factory.made.length, track.currentTime, track.plays], [1, 12, 1], 'one uninterrupted stream');
    equal(Math.round(track.volume * 1000), 192, 'title and match use the same gain');
  });

  check('An active file-backed cue follows master, category and mute', () => {
    const factory = fakeFactory();
    const manager = createAudioManager({ bgm: {},
      sfx: { 'sfx.file': { src: 'recorded.mp3', gain: 0.5, synth: {} } },
      createElement: factory.create });
    manager.unlock();
    assert(manager.playSfx('sfx.file'), 'the file takes precedence over the synth');
    const [cue] = factory.made;
    equal(cue.volume, 0.4, 'default master, category and cue gain');
    manager.applySettings({ master: 0.5, music: 1, sfx: 0.5, muted: false });
    equal(cue.volume, 0.125, 'master and SFX update, music is independent');
    manager.applySettings({ ...manager.getSettings(), muted: true });
    equal(cue.volume, 0, 'mute silences the active cue');
    manager.applySettings({ ...manager.getSettings(), muted: false });
    equal(cue.volume, 0.125, 'unmute restores the same voice at the saved level');
  });

  const synthPeaks = await renderSynthVolumeChanges();
  check('An active synthesized cue follows master, category and mute', () => {
    assert(synthPeaks.started, 'both synth voices started');
    equal(synthPeaks.relative, [1, 0.25, 0, 0.5], 'rendered gain across settings changes');
  });

  finish('Live: open Audio from the title and Match Menu, adjust, refresh, and confirm persistence.');
}

async function renderSynthVolumeChanges() {
  const sampleRate = 48000;
  const full = { master: 1, music: 1, sfx: 1, muted: false };
  const sfx = { 'sfx.synth': { gain: 0.5, synth: { notes: [{ f: 440, t: 0, d: 0.55 }] } } };
  const changes = [
    [0.1, { ...full, master: 0.5, sfx: 0.5 }],
    [0.2, { ...full, master: 0.5, sfx: 0.5, muted: true }],
    [0.3, { ...full, sfx: 0.5 }],
  ];
  async function render(updates) {
    const context = new OfflineAudioContext(1, sampleRate / 2, sampleRate);
    // An offline context needs its graph ready before it can render.
    Object.defineProperty(context, 'resume', { configurable: true, value: undefined });
    const manager = createAudioManager({ bgm: {}, sfx, createContext: () => context });
    manager.applySettings(full);
    manager.unlock();
    const scheduled = updates.map(([time, settings]) => ({ settings, paused: context.suspend(time) }));
    const started = manager.playSfx('sfx.synth');
    delete context.resume;
    const rendering = context.startRendering();
    for (const { settings, paused } of scheduled) {
      await paused;
      manager.applySettings(settings);
      await context.resume();
    }
    const samples = (await rendering).getChannelData(0);
    const peaks = [0.03, 0.13, 0.23, 0.33].map(start => {
      const segment = samples.subarray(start * sampleRate, (start + 0.03) * sampleRate);
      return segment.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);
    });
    return { started, peaks };
  }
  const [reference, adjusted] = await Promise.all([render([]), render(changes)]);
  const relative = adjusted.peaks.map((peak, i) => Math.round(100 * peak / reference.peaks[i]) / 100);
  return { started: reference.started && adjusted.started, relative };
}

loadFixedDecks().then(run).catch(fail);
