// Recorded only after a live level change. IDs are ordered within a single match.
export function recordTerritoryUpgrade(state, actor, spaceId, previousLevel, { cost, level } = {}) {
  const tile = state.territories[spaceId];
  const newLevel = level ?? tile.level;
  if (newLevel <= previousLevel) return;
  const history = state.territoryUpgrades ?? [];
  const event = Object.freeze({ id: history.length + 1, actor, spaceId: Number(spaceId), element: tile.element,
    previousLevel, level: newLevel, ...(cost !== undefined && { cost }) });
  state.territoryUpgrades = [...history, event];
}
