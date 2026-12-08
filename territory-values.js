import { MAP, PHASE_40_TERRITORY_LEVELS, PLAYTEST_TERRITORY_VALUES, SHARE_ELEMENTS, SPACE_TYPES, usesPhase40, usesPlaytestRules } from './config.js';

const CHAIN_TENTHS = [10, 15, 18, 20, 22];

export function territoryOwner(state, spaceId) {
  const space = MAP.spaces[spaceId];
  const tile = state.territories[spaceId];
  return space && !SPACE_TYPES[space.type].special && tile?.creature ? tile.owner : null;
}

export function chainedLandAmount(base, multiplierTenths) {
  return Math.floor(base * multiplierTenths / 10);
}

export function deriveTerritoryValues(state) {
  const phase40 = usesPhase40(state);
  const playtest = usesPlaytestRules(state);
  const chains = Object.fromEntries(Object.keys(state.participants).map(id =>
    [id, Object.fromEntries(SHARE_ELEMENTS.map(element => [element, 0]))]));
  const owned = Object.entries(state.territories).flatMap(([id, tile]) => {
    const owner = territoryOwner(state, id);
    if (!owner || !chains[owner]) return [];
    if (Object.hasOwn(chains[owner], tile.element)) chains[owner][tile.element]++;
    return [[id, tile, owner]];
  });
  const territories = Object.fromEntries(owned.map(([id, tile, owner]) => {
    const chainSize = Object.hasOwn(chains[owner], tile.element) ? chains[owner][tile.element] : 0;
    const multiplierTenths = CHAIN_TENTHS[Math.min(5, Math.max(1, chainSize)) - 1];
    const unchainedValue = playtest ? PLAYTEST_TERRITORY_VALUES[tile.level] :
      phase40 ? PHASE_40_TERRITORY_LEVELS[tile.level].tollBase : tile.baseValue * 2 ** (tile.level - 1);
    const value = chainedLandAmount(unchainedValue, multiplierTenths);
    return [id, { owner, chainSize, multiplierTenths, unchainedValue, value }];
  }));
  return { chains, territories };
}
