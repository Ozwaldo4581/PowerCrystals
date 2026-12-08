import { getParticipantStatuses, makeStatus, statusDefinition } from './shared-status.js';
import { hasGlobalEffect } from './deployed-effects.js';
import { usesPhase40 } from './config.js';
import { movementDiceChoices } from './dice-bag.js';

export { statusDeadline } from './shared-status.js';

// Shared public movement distributions; only commitRoll samples one.
export const MOVEMENT_SPELLS = Object.freeze({
  card_332: 'reverse-step', card_388: 'roll-zero',
  card_384: 'sprint', card_453: 'drag', card_389: 'roll-one', card_392: 'roll-six',
  card_372: 'roll-five', card_390: 'roll-two', card_391: 'roll-three', card_393: 'roll-eight',
});

const normalRoll = Object.freeze({ id: 'normal', name: 'Normal die', results: Object.freeze([1, 2, 3, 4, 5, 6]) });
const strideRoll = Object.freeze({ id: 'stride', name: 'Stride Stone', results: Object.freeze([4, 5, 6]) });
const bagRoll = Object.freeze({ id: 'bag', name: 'Selected dice', results: normalRoll.results });
const strideFaces = Object.freeze([6, 7, 8]);
const bagStrideRoll = Object.freeze({ id: 'bag-stride', name: 'Stride Stone', results: strideFaces, firstDieFaces: strideFaces });

export function movementRule(id) {
  if (id === strideRoll.id) return strideRoll;
  if (id === bagRoll.id) return bagRoll;
  if (id === bagStrideRoll.id) return bagStrideRoll;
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

export function movementRollRule(state, actor, statuses, selectedDice) {
  const status = movementModifiers(state, actor, statuses).die.at(-1);
  if (status) return { ...movementRule(status.id), status };
  const stride = hasGlobalEffect(state, 'stride');
  if (!usesPhase40(state)) return stride ? strideRoll : normalRoll;
  const source = stride ? bagStrideRoll : bagRoll;
  const choices = selectedDice ? [selectedDice] : movementDiceChoices(state, actor);
  if (!choices.length) return source;
  const results = choices.flatMap(([first, second]) => (stride ? bagStrideRoll.results : [first.value])
    .map(value => value + (second?.value ?? 0)));
  return { ...source, results: [...new Set(results)].sort((a, b) => a - b) };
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
