// Centralized audio playback. Fire-and-forget: no method returns a promise that
// gameplay could await, and every failure (missing ID, null src, load error,
// autoplay refusal) is swallowed so audio can never block or break a match.
import { BGM, SFX, MAX_SFX_VOICES } from './audio-registry.js';
import { DEFAULT_AUDIO_SETTINGS, normalizeAudioSettings } from './profile.js';

const clamp = v => Math.max(0, Math.min(1, v));

export function createAudioManager({
  bgm = BGM, sfx = SFX, maxVoices = MAX_SFX_VOICES,
  createElement = src => new Audio(src), now = () => performance.now(),
  createContext = () => { const C = globalThis.AudioContext ?? globalThis.webkitAudioContext; return C ? new C() : null; },
} = {}) {
  let ctx = null; // Web Audio context for synthesized fallbacks, created on unlock (user gesture)
  let noiseBuffer = null;
  function synthesize(spec, volume) {
    if (!ctx) return null;
    try {
      if (ctx.state === 'suspended') ctx.resume?.();
      const t0 = ctx.currentTime + 0.005;
      const out = ctx.createGain();
      out.gain.value = volume;
      let node = out;
      if (spec.lowpass) {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass'; lp.frequency.value = spec.lowpass;
        lp.connect(ctx.destination); out.connect(lp); node = lp;
      } else out.connect(ctx.destination);
      let end = 0;
      for (const n of spec.notes ?? []) {
        const env = ctx.createGain();
        const s = t0 + n.t, e = s + n.d;
        let osc;
        if (n.type === 'noise') {
          // Band-passed noise burst: physical thud/strike body. `f` = band centre Hz.
          if (!noiseBuffer) {
            noiseBuffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate);
            const data = noiseBuffer.getChannelData(0);
            for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
          }
          osc = ctx.createBufferSource();
          osc.buffer = noiseBuffer;
          const band = ctx.createBiquadFilter();
          band.type = 'bandpass'; band.Q.value = n.q ?? 1.2;
          band.frequency.setValueAtTime(n.f, s);
          if (n.to) band.frequency.exponentialRampToValueAtTime(n.to, e);
          osc.connect(band);
          band.connect(env); env.connect(out);
          env.gain.setValueAtTime(0.0001, s);
          env.gain.linearRampToValueAtTime(0.3 * (n.level ?? 1), s + Math.min(0.004, n.d / 4));
          env.gain.exponentialRampToValueAtTime(0.0001, e);
          osc.start(s); osc.stop(e + 0.02);
          end = Math.max(end, n.t + n.d);
          continue;
        }
        osc = ctx.createOscillator();
        osc.type = n.type ?? 'sine';
        osc.frequency.setValueAtTime(n.f, s);
        if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to, e);
        env.gain.setValueAtTime(0.0001, s);
        env.gain.linearRampToValueAtTime(0.3 * (n.level ?? 1), s + Math.min(0.006, n.d / 4));
        env.gain.exponentialRampToValueAtTime(0.0001, e);
        osc.connect(env); env.connect(out);
        osc.start(s); osc.stop(e + 0.02);
        end = Math.max(end, n.t + n.d);
      }
      setTimeout(() => { try { out.disconnect(); node.disconnect(); } catch { /* ignore */ } }, (end + 0.1) * 1000);
      return { gain: out.gain, duration: end };
    } catch { return null; }
  }
  let settings = { ...DEFAULT_AUDIO_SETTINGS };
  let unlocked = false;
  let musicId = null; // requested track, even while locked or missing
  let musicEl = null;
  const broken = new Set(); // IDs whose asset failed to load
  const warned = new Set();
  const preloaded = new Map(); // sfx ID -> template element
  const lastStart = new Map();
  const voices = new Set(); // playing recorded and synthesized SFX, with writable volume

  const warnOnce = (id, why) => {
    if (warned.has(id)) return;
    warned.add(id);
    console.warn(`Audio "${id}" unavailable (${why}); continuing silently.`);
  };
  const musicVolume = id => (settings.muted ? 0 : clamp(settings.master * settings.music * (bgm[id]?.gain ?? 1)));
  const sfxVolume = id => (settings.muted ? 0 : clamp(settings.master * settings.sfx * (sfx[id]?.gain ?? 1)));

  function makeElement(id, src) {
    try {
      const el = createElement(src);
      el.preload = 'auto';
      el.addEventListener?.('error', () => { if (el.__stopped) return; broken.add(id); warnOnce(id, 'load error'); });
      return el;
    } catch (error) { broken.add(id); warnOnce(id, error?.message ?? 'create failed'); return null; }
  }
  const createElementSafe = (id, src) => makeElement(id, src);
  function safePlay(el, id) {
    try {
      const p = el.play();
      if (p && typeof p.catch === 'function') p.catch(error => { if (error?.name !== 'NotAllowedError' && error?.name !== 'AbortError') warnOnce(id, error?.name ?? 'play failed'); });
    } catch (error) { warnOnce(id, error?.message ?? 'play failed'); }
  }

  function stopMusicElement() {
    if (!musicEl) return;
    // Mark first so the 'error' fired by clearing src isn't mistaken for a broken asset.
    musicEl.__stopped = true;
    try { musicEl.pause(); musicEl.removeAttribute?.('src'); musicEl.load?.(); } catch { /* ignore */ }
    musicEl = null;
  }
  function startMusic(force = false) {
    const entry = bgm[musicId];
    if (!entry?.src || broken.has(musicId) || (!unlocked && !force)) return;
    if (!musicEl) {
      const id = musicId;
      const el = createElementSafe(id, entry.src);
      if (!el) return;
      musicEl = el;
      el.__src = entry.src;
      const startAt = Math.max(0, entry.startAt ?? 0);
      const loop = entry.loop !== false;
      // Native loop would restart at 0; with an offset we loop manually back to startAt.
      el.loop = loop && startAt === 0;
      if (startAt > 0) {
        const seek = () => { try { if (el.currentTime < startAt) el.currentTime = startAt; } catch { /* ignore */ } };
        el.addEventListener?.('loadedmetadata', seek);
        if (loop) el.addEventListener?.('ended', () => { if (el.__stopped) return; try { el.currentTime = startAt; } catch { /* ignore */ } safePlay(el, id); });
        seek();
      }
    }
    musicEl.volume = musicVolume(musicId);
    // Muted music stays paused so it costs nothing; unmuting resumes it.
    if (musicEl.volume === 0) { try { musicEl.pause(); } catch { /* ignore */ } return; }
    if (musicEl.paused) safePlay(musicEl, musicId);
  }

  const api = {
    /** Request a looping track. Same ID: no restart. Different ID: replaces the old one (never overlaps). */
    playMusic(id) {
      if (id === musicId && musicEl) { startMusic(); return; }
      // Different ID but same file: keep the current element so playback continues seamlessly.
      if (musicEl && bgm[id]?.src && bgm[id].src === musicEl.__src) { musicId = id; startMusic(); return; }
      if (id && !bgm[id]) warnOnce(id, 'unknown BGM ID');
      stopMusicElement();
      musicId = bgm[id] ? id : null;
      startMusic();
    },
    stopMusic() { stopMusicElement(); musicId = null; },
    /** Try starting requested music before any gesture; browsers may refuse, then unlock() retries. */
    tryAutoplay() { startMusic(true); },
    /** Play a one-shot. Returns true if a sound actually started; never throws. */
    playSfx(id) {
      const entry = sfx[id];
      if (!entry) { warnOnce(id, 'unknown SFX ID'); return false; }
      const useSynth = !entry.src && entry.synth;
      if ((!entry.src && !useSynth) || broken.has(id) || !unlocked) return false;
      const volume = sfxVolume(id);
      if (volume === 0) return false;
      const t = now();
      if (t - (lastStart.get(id) ?? -Infinity) < (entry.cooldownMs ?? 0)) return false;
      const same = [...voices].filter(v => v.__audioId === id);
      if (same.length >= (entry.maxVoices ?? 1) || voices.size >= maxVoices) return false;
      if (useSynth) {
        const output = synthesize(entry.synth, volume);
        if (!output?.duration) return false;
        const voice = {
          __audioId: id,
          set volume(value) { output.gain.value = value; },
        };
        voices.add(voice);
        lastStart.set(id, t);
        setTimeout(() => voices.delete(voice), output.duration * 1000 + 20);
        return true;
      }
      const template = preloaded.get(id);
      let el;
      try { el = template ? template.cloneNode(true) : makeElement(id, entry.src); } catch { el = null; }
      if (!el) return false;
      el.__audioId = id;
      el.volume = volume;
      const release = () => voices.delete(el);
      el.addEventListener?.('ended', release);
      el.addEventListener?.('error', release);
      voices.add(el);
      lastStart.set(id, t);
      safePlay(el, id);
      return true;
    },
    /** Call from a user gesture. Enables playback and starts any requested music. */
    unlock() {
      if (unlocked) return;
      unlocked = true;
      try { ctx = createContext(); } catch { ctx = null; }
      startMusic();
    },
    preload() {
      for (const [id, entry] of Object.entries(sfx)) {
        if (entry.preload && entry.src && !preloaded.has(id)) {
          const el = makeElement(id, entry.src);
          if (el) { try { el.load?.(); } catch { /* ignore */ } preloaded.set(id, el); }
        }
      }
    },
    applySettings(next) {
      settings = normalizeAudioSettings(next);
      if (musicEl || musicId) startMusic();
      for (const v of voices) v.volume = sfxVolume(v.__audioId);
      return { ...settings };
    },
    getSettings: () => ({ ...settings }),
    // Diagnostics for checks.
    state: () => ({ unlocked, musicId, musicPlaying: Boolean(musicEl && !musicEl.paused), voices: voices.size, broken: [...broken] }),
    effectiveVolumes: () => ({ music: musicId ? musicVolume(musicId) : 0, sfx: settings.muted ? 0 : clamp(settings.master * settings.sfx) }),
  };
  return api;
}

/** Install a one-time gesture listener that unlocks audio (browser autoplay rules). */
export function unlockOnFirstGesture(manager, target = window) {
  const events = ['pointerdown', 'keydown', 'touchstart'];
  const handler = () => { manager.unlock(); for (const e of events) target.removeEventListener(e, handler, true); };
  for (const e of events) target.addEventListener(e, handler, true);
}
