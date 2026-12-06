import { MAP } from './config.js';
import { returnSpentToDrawPile } from './direct-hand-effects.js';
import { trainPermanentStats } from './permanent-stats.js';
import { applyStatus, clearStatus, makeStatus, statusDeadline, statusDefinition } from './shared-status.js';
import { checkStatusTarget, territoryProtectionReason } from './status-protections.js';

function apply(applyStatusId, scope, parameters = {}) {
  return Object.freeze({ effect: 'status', operation: 'apply', applyStatusId, scope, ...parameters });
}

function clear(scope, parameters) {
  return Object.freeze({ effect: 'status', operation: 'clear', scope, cleansing: true, ...parameters });
}

export const STATUS_SPELLS = Object.freeze({
  card_328: apply('terrain-break', 'creature'),
  card_329: apply('spell-guard', 'player'),
  card_335: apply('toll-lock', 'opposing-player'),
  card_336: apply('war-chant', 'player'),
  card_337: apply('hunger-curse', 'creature', { extraCast: true }),
  card_342: clear('creature', { extraCast: true }),
  card_344: apply('free-summons', 'caster'),
  card_351: apply('land-lock', 'area'),
  card_355: clear('player', { returnsToDeck: true }),
  card_357: apply('toll-share', 'caster'),
  card_358: apply('land-freeze', 'player'),
  card_365: apply('hand-stipend', 'player'),
  card_371: apply('bare-knuckles', 'territory', { extraCast: true }),
  card_373: apply('half-toll', 'territory'),
  card_382: apply('roll-one', 'all-players'),
  card_383: apply('heavy-toll', 'territory'),
  card_385: apply('curse-ward', 'player'),
  card_386: apply('sanctum', 'creature'),
  card_394: apply('bounty', 'player'),
  card_395: apply('battle-fervor', 'creature', { extraCast: true }),
  card_397: apply('fever', 'creature', { extraCast: true }),
  card_400: apply('truce', 'player'),
  card_405: apply('land-ward', 'territory'),
  card_406: apply('wild-form', 'creature'),
  card_412: apply('life-ward', 'area'),
  card_413: apply('beast-form', 'player'),
  card_414: apply('terrain-bond', 'creature', { extraCast: true }),
  card_416: apply('poison', 'creature', { growth: Object.freeze({ maxHealthDelta: 20, maxHealthCap: 100 }) }),
  card_418: apply('paralysis', 'creature', { extraCast: true }),
  card_419: apply('safe-haven', 'territory'),
  card_421: apply('life-ward', 'creature'),
  card_422: apply('poison', 'area'),
  card_429: apply('snare', 'territory'),
  card_432: apply('mirror-ward', 'creature'),
  card_439: apply('far-command', 'caster'),
  card_447: apply('death-sentence', 'creature'),
  card_449: apply('summon-ban', 'opposing-player'),
  card_450: apply('paid-shield', 'creature'),
  card_452: apply('gentle-chant', 'player'),
  card_455: apply('death-bounty', 'creature'),
  card_457: apply('long-march', 'creature'),
  card_461: apply('quick-command', 'caster', { returnsToDeck: true }),
  card_469: apply('guard-chant', 'player'),
  card_471: apply('bonus-share', 'caster'),
  card_472: apply('lap-boost', 'caster'),
  card_476: apply('double-cost', 'opposing-player'),
});

function statusChange(state, actor, spell, sourceCardId, scope, id) {
  const slot = scope === 'player' ? state.participants[id] : state.territories[id];
  const previousStatus = scope === 'area' ? state.areaStatuses?.[id] : slot?.status;
  return { scope, id, previousStatus,
    status: spell.applyStatusId ? makeStatus(spell.applyStatusId, sourceCardId, id, actor, state) : null };
}

function changeSummary(changes, state, spell, batch) {
  const { status, previousStatus } = changes[0] ?? {};
  const definition = status && statusDefinition(status.id);
  const replaces = changes.filter(change => change.previousStatus).length;
  if (spell.cleansing) {
    if (batch) return replaces ? `Remove ${replaces} existing ${replaces === 1 ? 'status' : 'statuses'}.` : 'No statuses to remove.';
    const previousName = statusDefinition(previousStatus?.id)?.name ?? previousStatus?.name ?? 'the status';
    return `Remove ${previousName}.${spell.returnsToDeck ? ' Return this copy to a random position in the caster’s draw pile.' : ''}`;
  }
  if (!definition) return 'No occupied territories receive a status.';
  const deadline = statusDeadline(status, state.participants, state);
  const replacement = batch ? (replaces ? ` Replaces ${replaces} existing ${replaces === 1 ? 'status' : 'statuses'}.` : '') :
    previousStatus ? ` Replaces ${statusDefinition(previousStatus.id)?.name ?? previousStatus.name ?? 'the existing status'}.` : '';
  const returns = spell.returnsToDeck ? ' Return this copy to a random position in the caster’s draw pile.' : '';
  return `${batch ? `Apply ${definition.name} to ${changes.length} targets. ` : ''}${definition.effect} ${deadline}.${replacement}${returns}`;
}

function statusTarget(state, spell, id, label, destination, changes, details = {}) {
  const batch = spell.scope === 'area' || spell.scope === 'all-players';
  const { growth } = details;
  const summary = changeSummary(changes, state, spell, batch);
  return { id, label, destination, statusChanges: changes, ...details,
    previousStatus: batch ? undefined : changes[0]?.previousStatus,
    commitKey: batch ? JSON.stringify(changes.map(change => [
      change.id, change.previousStatus, state.territories[change.id]?.creature?.instance?.instanceId,
    ])) : growth ? JSON.stringify(growth) : undefined,
    summary: growth ? `${growth.summary} ${summary}` : summary };
}

function quoteGrowth(state, id, modifiers, channel) {
  const { attack, health, maxHealth } = state.territories[id].creature;
  const before = { attack, health, maxHealth };
  const protection = territoryProtectionReason(state, id, 'max-health', { channel });
  const after = protection ? before : trainPermanentStats(before, modifiers);
  const summary = protection ?? (after.maxHealth === maxHealth ? `Max Health remains ${maxHealth}.` :
    `Permanent Max Health ${maxHealth} → ${after.maxHealth} and Health ${health} → ${after.health}.`);
  return { before, after, summary };
}

function territoryOptions(state, actor, spell, cardsById, sourceCardId, { onTargetBlocked, channel, instance: sourceInstance }) {
  return Object.entries(state.territories).flatMap(([key, tile]) => {
    if (!tile.owner || !tile.creature || (spell.cleansing && !tile.status)) return [];
    if (spell.ownedByActor && tile.owner !== actor) return [];
    const id = Number(key);
    const { instance } = tile.creature;
    if (spell.selfOnly && instance !== sourceInstance) return [];
    const creature = cardsById[instance.cardId];
    const area = spell.scope === 'area';
    const label = `Space ${id} · ${state.participants[tile.owner].name} · ${creature?.name ?? instance.cardId}`;
    const gate = checkStatusTarget({ state, target: id, kind: spell.scope === 'territory' ? 'territory' : 'creature',
      appliesStatus: !spell.cleansing, cleansing: spell.cleansing, area, channel });
    if (!gate.ok) {
      if (!area) onTargetBlocked?.(id, gate.reason, label);
      return [];
    }
    const growth = spell.growth && quoteGrowth(state, id, spell.growth, channel);
    return [statusTarget(state, spell, id, label, { kind: 'territory', id },
      [statusChange(state, actor, spell, sourceCardId, 'territory', id)],
      { instance, controller: tile.owner, ...(growth && { growth }) })];
  });
}

export function statusSpellTargets(state, actor, spell, cardsById, options = {}) {
  const { instance, spellPhase = state.phase } = options;
  if (spellPhase !== state.phase) state = { ...state, phase: spellPhase };
  const sourceCardId = instance.cardId;
  switch (spell.scope) {
    case 'area': {
      const changes = statusDefinition(spell.applyStatusId)?.scope === 'area'
        ? [statusChange(state, actor, spell, sourceCardId, 'area', spell.applyStatusId)]
        : territoryOptions(state, actor, spell, cardsById, sourceCardId, options).flatMap(target => target.statusChanges);
      return [statusTarget(state, spell, 'area', MAP.name, { kind: 'participant', id: actor }, changes)];
    }
    case 'all-players': {
      const changes = Object.keys(state.participants).map(id => statusChange(state, actor, spell, sourceCardId, 'player', id));
      return [statusTarget(state, spell, 'all', 'Both participants', { kind: 'participant', id: actor }, changes)];
    }
    case 'territory':
    case 'creature':
      return territoryOptions(state, actor, spell, cardsById, sourceCardId, options);
    default: {
      const targets = spell.scope === 'caster' ? [state.participants[actor]] : Object.values(state.participants);
      return targets.filter(({ id, status }) => (spell.scope !== 'opposing-player' || id !== actor) && (!spell.cleansing || status))
        .map(({ id, name }) => statusTarget(state, spell, id, name, { kind: 'token', id },
          [statusChange(state, actor, spell, sourceCardId, 'player', id)]));
    }
  }
}

export function applyStatusSpell(state, actor, spell, target, { instance, rng, project }) {
  const { growth } = target;
  if (growth) Object.assign(state.territories[target.id].creature, growth.after);
  for (const { scope, id, status } of target.statusChanges) {
    if (status) applyStatus(state, status);
    else clearStatus(state, scope, id, 'by status cleansing');
  }
  if (spell.returnsToDeck) returnSpentToDrawPile(state.participants[actor], instance, { rng, project });
  return { ok: true, summary: target.summary, statusChanges: target.statusChanges, ...(growth && { growth }) };
}
