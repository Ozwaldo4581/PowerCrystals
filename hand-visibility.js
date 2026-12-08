export const handSize = participant => participant.handCount ?? participant.hand.length;

export function visibleHand(participant, viewer, privateHands, copyCard) {
  if (privateHands && participant.id !== viewer) return { hand: [], handCount: handSize(participant) };
  return { hand: copyCard ? participant.hand.map(copyCard) : participant.hand };
}

export function visibleDiscard(discard, viewer, privateHands) {
  if (!discard || !privateHands) return discard;
  const { actor, resumePhase, drawId } = discard;
  return { actor, resumePhase, ...(actor === viewer && { drawId }) };
}

const publicLogEntries = new WeakMap();

export function visibleLogEntry(entry) {
  if (publicLogEntries.has(entry)) return publicLogEntries.get(entry);
  const { round, kind, text, actor, action, sourceCardId, spellActor, spellEvent, spellMovement, spellGain, creatureMovement, turnAllowance } = entry;
  const publicEntry = { round, kind, text, actor, action, sourceCardId, spellActor, spellEvent, spellMovement, creatureMovement, turnAllowance,
    ...(spellGain !== undefined && { spellGain }) };
  publicLogEntries.set(entry, publicEntry);
  return publicEntry;
}
