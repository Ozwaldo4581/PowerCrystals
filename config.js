export const RULES_PROFILE = 'foundation_v0_1';
export const PHASE_40_RULES_VERSION = 40;
export const INITIAL_PLAYTEST_RULES_VERSION = 41;
export const PLAYTEST_RULES_VERSION = 42;
export const PHASE_40_VICTORY_TARGET = 3000;
export const DEFAULT_VICTORY_TARGET = 3000;
export const VICTORY_TARGETS = Object.freeze([DEFAULT_VICTORY_TARGET, 5000, 7000]);
export const SHARE_ELEMENTS = Object.freeze(['Fire', 'Water', 'Earth', 'Air']);

export function usesPhase40(state) {
  return state?.rulesVersion === PHASE_40_RULES_VERSION || usesPlaytestRules(state);
}

export function usesPlaytestRules(state) {
  return state?.rulesVersion === INITIAL_PLAYTEST_RULES_VERSION || usesPlaytestRevisions(state);
}

export function usesPlaytestRevisions(state) {
  return state?.rulesVersion === PLAYTEST_RULES_VERSION;
}

export function isVictoryTarget(value) {
  return VICTORY_TARGETS.includes(value);
}

export function victoryTarget(state) {
  if (isVictoryTarget(state?.victoryTarget)) return state.victoryTarget;
  return usesPhase40(state) ? PHASE_40_VICTORY_TARGET : CONFIG.victoryTarget;
}

const territoryLevel = (tollBase, upgradePrice, terrainHealth, tollNumerator, tollDenominator) =>
  Object.freeze({ tollBase, upgradePrice, terrainHealth, tollNumerator, tollDenominator });

export const PHASE_40_TERRITORY_LEVELS = Object.freeze([
  null,
  territoryLevel(100, 100, 10, 1, 5),
  territoryLevel(175, 200, 15, 3, 10),
  territoryLevel(300, 300, 20, 2, 5),
  territoryLevel(500, 400, 25, 3, 5),
  territoryLevel(850, 500, 30, 150, 187),
]);

export const PLAYTEST_TERRITORY_VALUES = Object.freeze([null, 100, 300, 600, 1000, 1500]);

export const CONFIG = {
  startingCrystals: 200,
  victoryTarget: 5000,
  roundLimit: 100,
  territoryBaseValue: 100,
  territoryStartLevel: 1,
  checkpointIncome: 50,
  lapBaseIncome: 200,
  lapIncrement: 20,      // per completed lap beyond the first
  perTerritoryLapBonus: 20,
};

export const SPACE_TYPES = {
  base: { label: 'Base', short: 'BASE', special: true, color: '#8a8f9c' },
  fire: { label: 'Fire', short: 'FIRE', special: false, color: '#b5473a' },
  water: { label: 'Water', short: 'WATER', special: false, color: '#3a6ea5' },
  earth: { label: 'Earth', short: 'EARTH', special: false, color: '#4f7d45' },
  air: { label: 'Air', short: 'AIR', special: false, color: '#c9a640' },
  checkpointA: { label: 'Checkpoint A', short: 'CP A', special: true, color: '#7c7396' },
  checkpointB: { label: 'Checkpoint B', short: 'CP B', special: true, color: '#7c7396' },
  exchange: { label: 'Exchange', short: 'EXCHANGE', special: true, color: '#316e71' },
};

// [id, row, col, type]: IDs increase clockwise; 23 wraps to 0.
const RAW_MAP = [
  [0, 0, 0, 'base'], [1, 0, 1, 'fire'], [2, 0, 2, 'water'], [3, 0, 3, 'earth'],
  [4, 0, 4, 'air'], [5, 0, 5, 'fire'], [6, 0, 6, 'checkpointA'], [7, 1, 6, 'water'],
  [8, 2, 6, 'earth'], [9, 3, 6, 'air'], [10, 4, 6, 'fire'], [11, 5, 6, 'water'],
  [12, 6, 6, 'exchange'], [13, 6, 5, 'earth'], [14, 6, 4, 'air'], [15, 6, 3, 'fire'],
  [16, 6, 2, 'water'], [17, 6, 1, 'earth'], [18, 6, 0, 'checkpointB'], [19, 5, 0, 'air'],
  [20, 4, 0, 'fire'], [21, 3, 0, 'water'], [22, 2, 0, 'earth'], [23, 1, 0, 'air'],
];

export const MAP = {
  name: 'Crystal Circuit',
  gridSize: 7,
  spaces: RAW_MAP.map(([id, row, col, type]) => ({ id, row, col, type })),
};

export function nextSpaceId(id, direction = 'clockwise') {
  const length = MAP.spaces.length;
  return (id + (direction === 'counterclockwise' ? -1 : 1) + length) % length;
}

export function circuitDistance(startId, endId) {
  const difference = Math.abs(startId - endId);
  return Math.min(difference, MAP.spaces.length - difference);
}
