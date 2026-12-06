// Gameplay audio for committed economy, territory and status changes.
// Observes each fully committed state passed to the session render callback and compares it
// with the previous committed snapshot, so redraws, inspections and derived Total Power
// changes never make sound. Presentation-only: never edits or awaits gameplay.
//
// One cue per category per commit, even when both participants are affected:
//   territory (claim > loss > upgrade) → crystal (local participant first) → status.
// While a combat window is active (equipment choice, reveal or result), economy and territory
// changes are absorbed silently: the combat view voices them in sync with its presentation.

import { getParticipantStatuses } from './shared-status.js';

const CUE_GAP_MS = 150;

function statusKey(status) {
  if (status == null) return null;
  try { return JSON.stringify(status); } catch { return String(status); }
}

function snapshot(state) {
  const crystals = {}, statuses = {}, territories = {};
  const route = {};
  for (const [id, p] of Object.entries(state.participants)) {
    crystals[id] = p.crystals;
    route[id] = { a: Boolean(p.checkpoints?.A), b: Boolean(p.checkpoints?.B), laps: p.lapsCompleted ?? 0 };
    for (const status of getParticipantStatuses(p)) {
      // Online snapshots recreate status objects even when their values are unchanged.
      statuses[`p:${id}:${status.identity ?? status.id}`] = state.localParticipant ? statusKey(status) : status;
    }
  }
  for (const [id, t] of Object.entries(state.territories)) {
    territories[id] = { owner: t.owner, level: t.level };
    statuses[`t:${id}`] = statusKey(t.status ?? t.creature?.status);
  }
  for (const [id, status] of Object.entries(state.areaStatuses ?? {})) statuses[`a:${id}`] = statusKey(status);
  return { matchId: state.matchId, active: state.activeParticipant ?? null, localParticipant: state.localParticipant,
    crystals, statuses, territories, route };
}

export const inCombat = state => Boolean(state.equipmentDecision || state.combatEncounter || state.combatResult);

/** Pure: which cues a committed transition should produce (in play order). Exported for fixtures. */
export function diffCues(prev, next, { combat = false } = {}) {
  if (!prev || prev.matchId !== next.matchId) return [];
  const cues = [];
  // Card cues come from committed log entries ('draw' / 'discard'), for either participant.
  const kinds = next.newLogKinds ?? [];
  const local = next.localParticipant ?? 'player';
  const opponent = local === 'player' ? 'rival' : 'player';
  if (kinds.includes('draw')) cues.push('card_draw');
  if (kinds.includes('discard')) cues.push('card_discard');
  if (kinds.includes('turn') && next.active === local) cues.push('turn_start');
  // Route milestones (either participant). A lap/checkpoint cue stands in for its income chime.
  let lap = false, checkpoint = false;
  for (const [id, r] of Object.entries(next.route ?? {})) {
    const before = prev.route?.[id];
    if (!before) continue;
    if (r.laps > before.laps) lap = true;
    else if ((r.a && !before.a) || (r.b && !before.b)) checkpoint = true;
  }
  const routeCue = lap ? 'lap_complete' : checkpoint ? 'checkpoint_reach' : null;
  if (routeCue) cues.push(routeCue);
  if (!combat) {
    let claim = false, loss = false, upgrade = false;
    for (const [id, t] of Object.entries(next.territories)) {
      const before = prev.territories[id];
      if (!before) continue;
      if (t.owner !== before.owner) { if (t.owner) claim = true; else loss = true; }
      else if (t.owner && t.level > before.level) upgrade = true;
    }
    const territory = claim ? 'territory_claim' : loss ? 'territory_loss' : upgrade ? 'territory_upgrade' : null;
    if (territory) cues.push(territory);
    const delta = id => (next.crystals[id] ?? 0) - (prev.crystals[id] ?? 0);
    const lead = delta(local) || delta(opponent);
    if (lead > 0) { if (!routeCue) cues.push('crystal_gain'); }
    else if (lead < 0) cues.push('crystal_loss');
  }
  let applied = Boolean(next.localParticipant && kinds.includes('status-applied')), expired = false;
  for (const key of new Set([...Object.keys(prev.statuses), ...Object.keys(next.statuses)])) {
    const before = prev.statuses[key] ?? null;
    const status = next.statuses[key] ?? null;
    if (status === before) continue;
    if (status) applied = true; else expired = true;
  }
  if (applied) cues.push('status_apply');
  else if (expired) cues.push('status_expire');
  return cues;
}

const TERRITORY_CUES = ['territory_claim', 'territory_loss', 'territory_upgrade'];
const STATUS_CUES = ['status_apply', 'status_expire'];

/**
 * Pure: movement cue for one render. `pulse` is the session token pulse (or null).
 * Departure/arrival pulses voice depart/arrive (arrival replaces that hop's step);
 * other position changes during a movement voice a step. Exported for fixtures.
 */
export function movementCue(prev, next, pulse, lastPulse) {
  if (!prev || prev.matchId !== next.matchId) return null;
  if (pulse && pulse !== lastPulse) return pulse.stage === 'departure' ? 'token_depart' : pulse.stage === 'arrival' ? 'token_arrive' : null;
  const mover = next.mover ?? prev.mover;
  if (mover && next.positions[mover] !== prev.positions[mover]) return 'token_step';
  return null;
}

export function createGameplayAudio(audio, { schedule = setTimeout } = {}) {
  let prev = null, moves = null, lastPulse = null;
  let absorbed = null; // one-shot: { skip: Set<cue>, delay } set by a presentation payoff cue
  let cueGeneration = 0;
  function play(cues, offset = 0) {
    const generation = cueGeneration;
    cues.forEach((id, i) => {
      const at = offset + i * CUE_GAP_MS;
      if (at === 0) audio.playSfx(id);
      else schedule(() => { if (generation === cueGeneration) audio.playSfx(id); }, at);
    });
  }
  return {
    observe(state, { quiet = false } = {}) {
      const next = snapshot(state);
      const first = state.logStart ?? 0;
      next.logEnd = first + (state.log?.length ?? 0);
      next.newLogKinds = prev && prev.matchId === next.matchId ? (state.log ?? []).slice(Math.max(0, prev.logEnd - first)).map(e => e.kind) : [];
      let cues = state.matchResult || quiet ? [] : diffCues(prev, next, { combat: inCombat(state) });
      // A new match ID (first match, Rematch, Restart) is a silent baseline plus one flourish.
      if (!quiet && !state.matchResult && prev?.matchId !== next.matchId) cues = ['match_start'];
      if (quiet) cueGeneration++;
      prev = next;
      const pending = absorbed;
      absorbed = null;
      if (pending) cues = cues.filter(id => !pending.skip.has(id));
      play(cues, pending?.delay ?? 0);
      return cues;
    },
    /** Movement presentation: call on every render, including token-arrival frames. */
    observeMovement(state, pulse = null, { quiet = false } = {}) {
      const next = { matchId: state.matchId, mover: state.movement?.participant ?? null,
        positions: Object.fromEntries(Object.entries(state.participants).map(([id, p]) => [id, p.position])) };
      const cue = quiet || (state.matchResult && !pulse) ? null : movementCue(moves, next, pulse, lastPulse);
      moves = next;
      lastPulse = pulse;
      if (cue) audio.playSfx(cue);
      return cue;
    },
    /**
     * A summon/spell payoff cue just played: the next committed diff drops the territory
     * or status cue it already represents and delays the rest so they don't stack on it.
     */
    absorb(kind) {
      absorbed = { skip: new Set(kind === 'territory' ? TERRITORY_CUES : kind === 'status' ? STATUS_CUES : []), delay: 220 };
    },
    reset() { prev = moves = lastPulse = absorbed = null; },
  };
}
