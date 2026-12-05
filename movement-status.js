import { makeStatus, statusDefinition } from './shared-status.js';

export { statusDeadline } from './shared-status.js';

// Shared public movement distributions; only commitRoll samples one.
export const MOVEMENT_SPELLS = Object.freeze({
  card_384: 'sprint', card_453: 'drag', card_389: 'roll-one', card_392: 'roll-six',
  card_372: 'roll-five', card_390: 'roll-two', card_391: 'roll-three', card_393: 'roll-eight',
});

const normalRoll = Object.freeze({ id: 'normal', name: 'Normal die', results: Object.freeze([1, 2, 3, 4, 5, 6]) });

export function movementRule(id) {
  const status = statusDefinition(id);
  return status?.results ? status : normalRoll;
}

export function makeMovementStatus(id, sourceCardId, target, appliedBy, round, phase) {
  return makeStatus(id, sourceCardId, target, appliedBy, { round, phase, activeParticipant: appliedBy });
}
