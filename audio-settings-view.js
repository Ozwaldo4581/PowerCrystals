// Audio Settings modal: applies changes to the audio manager immediately and
// hands persistence to the caller (the profile owner). Never touches match state.
import { DEFAULT_AUDIO_SETTINGS } from './profile.js';

export function createAudioSettingsView({ dialog, manager, persist = async () => {}, getSaveContext = () => undefined }) {
  const $ = sel => dialog.querySelector(sel);
  const sliders = { master: $('#audio-master'), music: $('#audio-music'), sfx: $('#audio-sfx') };
  const outputs = { master: $('#audio-master-value'), music: $('#audio-music-value'), sfx: $('#audio-sfx-value') };
  const mute = $('#audio-mute');
  const status = $('#audio-status');
  let saveTimer = null;
  let pendingSave;

  const pct = v => `${Math.round(v * 100)}%`;
  function render(s = manager.getSettings()) {
    for (const key of Object.keys(sliders)) {
      sliders[key].value = String(Math.round(s[key] * 100));
      outputs[key].textContent = pct(s[key]);
      sliders[key].setAttribute('aria-valuetext', pct(s[key]));
    }
    mute.checked = s.muted;
    dialog.classList.toggle('audio-muted', s.muted);
  }
  function read() {
    return { master: Number(sliders.master.value) / 100, music: Number(sliders.music.value) / 100,
      sfx: Number(sliders.sfx.value) / 100, muted: mute.checked };
  }
  async function save({ settings = manager.getSettings(), context = getSaveContext() } = {}) {
    clearTimeout(saveTimer);
    saveTimer = null;
    pendingSave = null;
    try { await persist(settings, context); status.textContent = ''; }
    catch (error) { status.textContent = `Settings apply now but could not be saved: ${error?.message ?? error}`; }
  }
  // Coalesce rapid slider drags into one write.
  const scheduleSave = () => {
    clearTimeout(saveTimer);
    pendingSave = { settings: manager.getSettings(), context: getSaveContext() };
    saveTimer = setTimeout(() => save(pendingSave), 250);
  };
  function applyFromControls() { render(manager.applySettings(read())); }

  for (const slider of Object.values(sliders)) {
    slider.addEventListener('input', () => { applyFromControls(); scheduleSave(); });
    slider.addEventListener('change', () => { applyFromControls(); save(); });
  }
  mute.addEventListener('change', () => { applyFromControls(); save(); });
  $('#audio-defaults').addEventListener('click', () => { render(manager.applySettings(DEFAULT_AUDIO_SETTINGS)); save(); });
  $('#audio-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { if (pendingSave) save(pendingSave); });

  return {
    dialog,
    open() { render(); status.textContent = ''; if (!dialog.open) dialog.showModal(); },
    render,
    flush: save,
  };
}
