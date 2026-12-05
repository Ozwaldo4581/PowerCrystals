// Shared public movement distributions; only commitRoll samples one.
export const MOVEMENT_SPELLS = Object.freeze({
  card_384: 'sprint', card_453: 'drag', card_389: 'roll-one', card_392: 'roll-six',
  card_372: 'roll-five', card_390: 'roll-two', card_391: 'roll-three', card_393: 'roll-eight',
});

function fixedRoll(value, rounds) {
  return Object.freeze({ name: `Roll ${value}`, results: Object.freeze([value]),
    effect: `${rounds ? 'Each roll is' : 'Next roll is'} exactly ${value}.`, rounds });
}

const MOVEMENT = Object.freeze({
  normal: Object.freeze({ name: 'Normal die', results: Object.freeze([1, 2, 3, 4, 5, 6]) }),
  sprint: Object.freeze({ name: 'Sprint', effect: 'Each roll is 6–8, equally likely.', rounds: 2, results: Object.freeze([6, 7, 8]) }),
  drag: Object.freeze({ name: 'Drag', effect: 'Each roll is 1–3, equally likely.', rounds: 2, results: Object.freeze([1, 2, 3]) }),
  'roll-one': fixedRoll(1),
  'roll-two': fixedRoll(2),
  'roll-three': fixedRoll(3),
  'roll-five': fixedRoll(5, 2),
  'roll-six': fixedRoll(6),
  'roll-eight': fixedRoll(8),
});

export function movementRule(id) {
  return (Object.hasOwn(MOVEMENT, id) && MOVEMENT[id]) || MOVEMENT.normal;
}

export function makeMovementStatus(id, sourceCardId, target, appliedBy, round, phase) {
  const { rounds } = movementRule(id);
  const expiry = rounds ? { kind: 'phase', round: round + rounds, phase, participant: appliedBy } : { kind: 'next-roll' };
  return Object.freeze({ id, sourceCardId, target, appliedBy, round, phase, expiry: Object.freeze(expiry) });
}

export function statusDeadline(status, participants) {
  const { expiry } = status;
  return expiry.kind === 'next-roll' ? 'Consumed on next roll' :
    `Expires before ${participants[expiry.participant].name}’s Round ${expiry.round} ${expiry.phase}`;
}
