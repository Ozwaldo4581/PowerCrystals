import { PHASE_40_TERRITORY_LEVELS, usesPhase40 } from './config.js';

export function territoryUpgradeCost(state, level, destination) {
  if (!usesPhase40(state)) return 100 * (2 ** (destination - 1) - 2 ** (level - 1));
  let cost = 0;
  for (let next = level + 1; next <= destination; next++) cost += PHASE_40_TERRITORY_LEVELS[next].upgradePrice;
  return cost;
}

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
