export function hasSummoningConditions(definition) {
  const requirements = definition?.summonRequirements ?? definition?.requirements;
  return Boolean(requirements?.ownedTerrains?.length || requirements?.discardCount);
}

/** Quote required ownership and exact additional hand copies without changing any zones. */
export function quoteCardUseRequirements(requirements, hand, played, ownedTerrainCount, discardInstanceIds) {
  const { ownedTerrains = [], discardCount = 0 } = requirements ?? {};
  const needed = new Map();
  for (const element of ownedTerrains) needed.set(element, (needed.get(element) ?? 0) + 1);
  for (const [element, count] of needed) {
    if (ownedTerrainCount(element) < count) return { ok: false, reason: `Requires owned terrain: ${ownedTerrains.join(', ')}.` };
  }

  const discardOptions = Object.freeze(discardCount ? hand.filter(copy => copy !== played) : []);
  if (discardOptions.length < discardCount) return { ok: false, reason: `Requires discarding ${discardCount} other hand card(s).` };
  if (discardInstanceIds === undefined) {
    return { ok: true, discardCount, discardOptions, discards: Object.freeze([]), awaitingDiscards: discardCount > 0 };
  }
  if (!Array.isArray(discardInstanceIds) || discardInstanceIds.length !== discardCount ||
      new Set(discardInstanceIds).size !== discardCount) {
    return { ok: false, reason: `Choose exactly ${discardCount} distinct other hand card(s) to discard.` };
  }
  const discards = discardInstanceIds.map(id => discardOptions.find(copy => copy.instanceId === id));
  if (discards.includes(undefined)) return { ok: false, reason: 'Choose other cards still in your hand.' };
  return { ok: true, discardCount, discardOptions, discards: Object.freeze(discards), awaitingDiscards: false };
}
