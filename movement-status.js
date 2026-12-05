// Shared public movement distributions; only commitRoll samples one.
export const MOVEMENT_SPELLS = Object.freeze({
  card_384: 'sprint', card_453: 'drag', card_389: 'roll-one', card_392: 'roll-six',
});

const MOVEMENT = Object.freeze({
  normal: Object.freeze({ name: 'Normal die', results: Object.freeze([1, 2, 3, 4, 5, 6]) }),
  sprint: Object.freeze({ name: 'Sprint', effect: 'Each roll is 6–8, equally likely.', rounds: 2, results: Object.freeze([6, 7, 8]) }),
  drag: Object.freeze({ name: 'Drag', effect: 'Each roll is 1–3, equally likely.', rounds: 2, results: Object.freeze([1, 2, 3]) }),
  'roll-one': Object.freeze({ name: 'Roll 1', effect: 'Next roll is exactly 1.', results: Object.freeze([1]) }),
  'roll-six': Object.freeze({ name: 'Roll 6', effect: 'Next roll is exactly 6.', results: Object.freeze([6]) }),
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
