import { getParticipantStatuses, makeStatus, statusDefinition } from './shared-status.js';
import { hasGlobalEffect } from './deployed-effects.js';

export { statusDeadline } from './shared-status.js';

// Shared public movement distributions; only commitRoll samples one.
export const MOVEMENT_SPELLS = Object.freeze({
  card_332: 'reverse-step', card_388: 'roll-zero',
  card_384: 'sprint', card_453: 'drag', card_389: 'roll-one', card_392: 'roll-six',
  card_372: 'roll-five', card_390: 'roll-two', card_391: 'roll-three', card_393: 'roll-eight',
});

const normalRoll = Object.freeze({ id: 'normal', name: 'Normal die', results: Object.freeze([1, 2, 3, 4, 5, 6]) });
const strideRoll = Object.freeze({ id: 'stride', name: 'Stride Stone', results: Object.freeze([4, 5, 6]) });

export function movementRule(id) {
  if (id === strideRoll.id) return strideRoll;
  const status = statusDefinition(id);
  if (status?.results) return status;
  return status?.routeDirection ? { ...status, results: normalRoll.results } : normalRoll;
}

export function movementModifiers(state, actor, statuses = getParticipantStatuses(state.participants[actor])) {
  const die = [], direction = [];
  for (const status of statuses ?? []) {
    const definition = statusDefinition(status.id);
    if (definition?.results) die.push(status);
    if (definition?.routeDirection) direction.push(status);
  }
  return { die, direction };
}

export function movementRollRule(state, actor, statuses) {
  const status = movementModifiers(state, actor, statuses).die.at(-1);
  if (status) return { ...movementRule(status.id), status };
  return hasGlobalEffect(state, 'stride') ? strideRoll : normalRoll;
}

export function movementDirectionStatus(state, actor, statuses) {
  return movementModifiers(state, actor, statuses).direction.at(-1);
}

const directions = Object.freeze(['clockwise', 'counterclockwise']);

export function movementDirectionOptions(direction, statusId) {
  const continuing = direction === directions[1] ? directions[1] : directions[0];
  switch (statusDefinition(statusId)?.routeDirection) {
    case 'reverse': return [directions.find(option => option !== continuing)];
    case 'choice': return [continuing, directions.find(option => option !== continuing)];
    default: return [continuing];
  }
}

export function makeMovementStatus(id, sourceCardId, target, appliedBy, round, phase) {
  return makeStatus(id, sourceCardId, target, appliedBy, { round, phase, activeParticipant: appliedBy });
}
