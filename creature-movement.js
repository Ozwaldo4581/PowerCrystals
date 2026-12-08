import { activatedAbility } from './activated-abilities.js';
import { ABILITY, hasAbility } from './combat-abilities.js';
import { creatureNeighbors } from './combat.js';
import { circuitDistance, CONFIG, MAP, SPACE_TYPES } from './config.js';
import { creatureTerrainReason, isLegalVacantCreatureTerritory } from './creature-placement.js';
import { createMatchCard } from './opening-deal.js';
import { clearStatus } from './shared-status.js';
import { checkStatusTarget } from './status-protections.js';
import { invasionBlockReason } from './status-rule-gates.js';
import { markCreatureEntry } from './turn-allowances.js';

export { creatureTerrainReason };

const rangedMovement = Object.freeze({
  card_150: { ownership: 'vacant' },
  card_157: { ownership: 'vacant', element: 'Earth' },
  card_207: { ownership: 'vacant', element: 'Air' },
  card_231: { ownership: 'enemy', element: 'Air' },
  card_237: { ownership: 'vacant', element: 'Air' },
});

export const hasCreatureMovementRange = cardId => Object.hasOwn(rangedMovement, cardId);
export const multipliesWhenMoving = cardId => cardId === 'card_221';
const reject = reason => ({ ok: false, reason });
const permanentStats = ({ attack, health, maxHealth }) => ({ attack, health, maxHealth });
const usedRelocations = new WeakSet();

function extensionsFor(origin) {
  const innate = rangedMovement[origin.creature?.instance.cardId];
  return [innate, origin.status?.id === 'long-march' && { ownership: 'vacant' }].filter(Boolean);
}

function matchesExtension(extension, destination, actor) {
  if (!destination || (extension.element && extension.element !== destination.element)) return false;
  return extension.ownership === 'vacant' ? !destination.owner && !destination.creature :
    Boolean(destination.creature && destination.owner && destination.owner !== actor);
}

function endpointKey(state, originId, destinationId) {
  return JSON.stringify([originId, state.territories[originId], destinationId, state.territories[destinationId]]);
}

function projectedMovementCopy(state, creature, originId, destinationId) {
  const { cardId, instanceId } = creature.instance;
  const prefix = `projected:movement:${instanceId}:${originId}:${destinationId}`;
  const deployed = Object.values(state.territories).map(tile => tile.creature?.instance.instanceId);
  let id = prefix;
  for (let sequence = 2; deployed.includes(id); sequence++) id = `${prefix}:${sequence}`;
  return { ...permanentStats(creature), instance: Object.freeze({ cardId, instanceId: id }) };
}

export function planCreatureRelocation(state, actor, originId, target, cardsById, mode = 'normal') {
  const origin = state.territories[originId];
  const destination = state.territories[target];
  if (!Number.isInteger(originId) || !origin?.creature || origin.owner !== actor) return reject('Choose one of your occupied territories.');
  const { creature } = origin;
  const { cardId } = creature.instance;
  const definition = cardsById?.[cardId];
  if (definition?.kind !== 'creature') return reject('Creature definition not found.');
  if (mode !== 'living-flame' && hasAbility(cardId, ABILITY.DEFENSIVE)) {
    return reject(`${definition.name} is Defensive and cannot use normal movement.`);
  }
  if (!Number.isInteger(target) || !MAP.spaces[target] || target === originId) return reject('Choose a different territory.');
  const distance = circuitDistance(originId, target);
  if (mode === 'two-edge' && distance !== 2) return reject('Choose a destination exactly two circuit edges away.');
  if (mode !== 'two-edge' && distance !== 1) {
    const extensions = mode === 'normal' ? extensionsFor(origin) : [];
    if (!extensions.some(extension => matchesExtension(extension, destination, actor))) {
      return reject(extensions.length ? 'This territory does not match the creature’s extended movement range.' : 'Choose an immediately adjacent space.');
    }
  }
  if (!destination || SPACE_TYPES[MAP.spaces[target].type].special) return reject('Creatures cannot move onto special spaces.');
  if (destination.creature && destination.owner === actor) return reject('That land is occupied by your creature.');
  const terrainReason = creatureTerrainReason(definition, destination.element);
  if (terrainReason) return reject(terrainReason);
  if (!destination.creature && !isLegalVacantCreatureTerritory(destination, definition)) return reject('Choose a vacant ordinary territory.');

  // Multiplication is structural and precedes departure. Paralysis suppresses
  // ordinary combat abilities and activations, so the original can retain it.
  const retainsOrigin = multipliesWhenMoving(cardId);
  const movement = { originId, destinationId: target, retainsOrigin, controller: actor, originalInstance: creature.instance };
  const moved = retainsOrigin ? markCreatureEntry(state, actor, projectedMovementCopy(state, creature, originId, target)) : { ...creature };
  delete moved.status;
  const changes = retainsOrigin ? {} : { [originId]: { owner: null, creature: null, level: CONFIG.territoryStartLevel } };
  let invasion;
  let description;
  if (destination.creature) {
    const reason = invasionBlockReason(state, actor, target);
    if (reason) return reject(reason);
    invasion = { originId, spaceId: target, creature: moved };
    description = mode === 'living-flame' ? `activated ${definition.name} at space ${originId} to invade space ${target}` :
      `sent ${definition.name} from space ${originId} to invade space ${target}`;
  } else {
    changes[target] = { owner: actor, creature: moved };
    description = mode === 'living-flame' ? `activated ${definition.name} to move from space ${originId} to space ${target}` :
      `moved ${definition.name} from space ${originId} to space ${target}`;
  }
  const relocationKey = endpointKey(state, originId, target);
  const commitKey = retainsOrigin || mode === 'one-edge' || mode === 'two-edge' ?
    JSON.stringify([relocationKey, state.matchId, state.round, state.turnIndex, state.phase, state.activeParticipant]) : relocationKey;
  return { ok: true, cost: 0, changes, invasion, description, clearsStatus: true, movement, relocationKey, commitKey };
}

/** Apply the movement already quoted and checked by the command or spell coordinator. */
export function applyCreatureRelocation(state, plan, { project = false, source } = {}) {
  if (!plan?.ok || !plan.movement || (!project && usedRelocations.has(plan))) return reject('Choose a current creature movement.');
  const { originId, destinationId, retainsOrigin, controller, originalInstance } = plan.movement;
  if (plan.relocationKey !== endpointKey(state, originId, destinationId)) return reject('The movement changed. Choose it again.');

  const plannedCreature = plan.invasion?.creature ?? plan.changes[destinationId].creature;
  const creature = retainsOrigin && !project ?
    { ...plannedCreature, instance: createMatchCard(originalInstance.cardId, state) } : plannedCreature;
  if (!project) usedRelocations.add(plan);
  for (const [id, change] of Object.entries(plan.changes)) {
    clearStatus(state, 'territory', id, 'when the creature left');
    Object.assign(state.territories[id], change.creature ? { ...change, creature } : change);
  }
  if (!retainsOrigin) state.commandSpaces = state.commandSpaces.filter(id => id !== originId);

  const movement = Object.freeze({ ...plan.movement, movingInstance: creature.instance, stats: Object.freeze(permanentStats(creature)),
    activeTurnOwner: state.activeParticipant, ...(source && { source: Object.freeze({ ...source }) }) });
  if (!project && (retainsOrigin || source?.kind === 'spell')) {
    const text = retainsOrigin ? `The original Pollen Swarm remained at space ${originId} while its new copy moved to space ${destinationId}.` :
      `${state.participants[controller].name} ${plan.description}.`;
    state.log.push({ round: state.round, text, kind: 'creature-movement', creatureMovement: movement });
  }
  return { ok: true, creature, movement };
}

function labelDestination(state, actor, origin, id, direction) {
  const tile = state.territories[id];
  const distance = circuitDistance(origin, id);
  const route = direction ?? `${distance} ${distance === 1 ? 'edge' : 'edges'}`;
  const terrain = tile?.element ?? SPACE_TYPES[MAP.spaces[id].type].label;
  const invasion = tile?.creature && tile.owner !== actor ? ' · Invade' : '';
  return `${route} · ${id} · ${terrain}${invasion}`;
}

/** Include nearby blocked endpoints so command selection can explain their restrictions. */
export function creatureMovementOptions(state, actor, origin, cardsById) {
  const tile = state.territories[origin];
  if (!tile?.creature) return [];
  const nearby = creatureNeighbors(origin);
  const extensions = extensionsFor(tile);
  const extended = extensions.length ? MAP.spaces.map(space => space.id)
    .filter(id => id !== origin && !nearby.includes(id) && state.territories[id]) : [];
  return [...nearby, ...extended].map((id, index) => {
    const { ok, reason } = planCreatureRelocation(state, actor, origin, id, cardsById);
    const direction = ['Clockwise', 'Counterclockwise'][index];
    return { id, label: labelDestination(state, actor, origin, id, direction), destination: { kind: 'territory', id }, ok, reason };
  });
}

function movementActivation(state, sourceId) {
  const ability = activatedAbility(state.territories[sourceId]?.creature?.instance.cardId);
  return ability?.family === 'movement' ? ability : null;
}

export function planCreatureMovementActivation(state, actor, sourceId, target, cardsById) {
  const ability = movementActivation(state, sourceId);
  if (!ability) return null;
  const { cost, scope } = ability;
  const livingFlame = scope === 'adjacent';
  const coordinates = !livingFlame && typeof target === 'string' && /^(0|[1-9][0-9]*)\/(0|[1-9][0-9]*)$/.exec(target);
  if (!livingFlame && !coordinates) return reject('Choose a creature and its destination two circuit edges away.');
  const [originId, destinationId] = livingFlame ? [sourceId, target] : coordinates.slice(1).map(Number);
  if (!livingFlame) {
    const selection = checkStatusTarget({ state, target: originId, kind: 'creature', channel: 'activated' });
    if (!selection.ok) return selection;
  }
  const plan = planCreatureRelocation(state, actor, originId, destinationId, cardsById, livingFlame ? 'living-flame' : 'two-edge');
  if (!plan.ok) return plan;
  if (livingFlame) return { ...plan, cost };
  const mover = cardsById[state.territories[originId].creature.instance.cardId].name;
  const effect = plan.invasion ? 'to invade' : 'to move to';
  return { ...plan, cost,
    description: `activated Wind Steed at space ${sourceId} to send ${mover} from space ${originId} ${effect} space ${destinationId}` };
}

export function creatureMovementActivationOptions(state, actor, sourceId, cardsById) {
  const ability = movementActivation(state, sourceId);
  if (!ability) return [];
  const livingFlame = ability.scope === 'adjacent';
  const origins = livingFlame ? [sourceId] : Object.keys(state.territories).map(Number)
    .filter(id => state.territories[id].owner === actor && state.territories[id].creature);
  return origins.flatMap(originId => {
    const { creature } = state.territories[originId];
    const name = cardsById?.[creature.instance.cardId]?.name ?? creature.instance.cardId;
    const destinations = livingFlame ? creatureNeighbors(originId) : MAP.spaces.map(space => space.id)
      .filter(destination => circuitDistance(originId, destination) === 2);
    return destinations.flatMap((destinationId, index) => {
      const id = livingFlame ? destinationId : `${originId}/${destinationId}`;
      const plan = planCreatureMovementActivation(state, actor, sourceId, id, cardsById);
      if (!plan.ok && !livingFlame) return [];
      const direction = livingFlame ? ['Clockwise', 'Counterclockwise'][index] : undefined;
      const destination = labelDestination(state, actor, originId, destinationId, direction);
      const label = livingFlame ? destination : `${name} at Space ${originId} → ${destination}`;
      const destinationTarget = { kind: 'territory', id: destinationId };
      return [{ id, label, destination: destinationTarget, ok: plan.ok, reason: plan.reason,
        ...(!livingFlame && { destinations: [{ kind: 'territory', id: originId }, destinationTarget] }),
        summary: plan.ok ? `Move ${name} from Space ${originId} to Space ${destinationId}${plan.invasion ? ' and invade' : ''}.` : plan.reason }];
    });
  });
}
