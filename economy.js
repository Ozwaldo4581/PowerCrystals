import { MAP, SPACE_TYPES } from './config.js';
import { SHARE_ELEMENTS, deriveShareMarket, shareValue } from './shares.js';
import { territoryTollMultiplier } from './status-rule-gates.js';
import { hasParticipantStatus } from './shared-status.js';

export const CHAIN_ELEMENTS = SHARE_ELEMENTS;
const CHAIN_TENTHS = [10, 15, 18, 20, 22];
const TOLL_PERCENT = [20, 30, 40, 60, 80];

export function territoryOwner(state, spaceId) {
  const space = MAP.spaces[spaceId];
  const tile = state.territories[spaceId];
  return space && !SPACE_TYPES[space.type].special && tile?.creature ? tile.owner : null;
}

export function ownedTerritoryCount(state, participantId) {
  return Object.keys(state.territories).filter(id => territoryOwner(state, id) === participantId).length;
}

export function ownedTerrainCount(state, participantId, element) {
  if (!CHAIN_ELEMENTS.includes(element)) return 0;
  return Object.entries(state.territories).filter(([id, tile]) =>
    tile.element === element && territoryOwner(state, id) === participantId).length;
}

/** An effect condition can fail after a legal cast without changing the board. */
export function unmetOwnedTerrainThreshold(state, participantId, threshold) {
  if (!threshold) return null;
  const { terrains, count } = threshold;
  const owned = terrains.reduce((total, terrain) => total + ownedTerrainCount(state, participantId, terrain), 0);
  return owned >= count ? null : `No effect. Own at least ${count} ${terrains.join(' or ')} territories in total (${owned} owned).`;
}

/** Pure snapshot: no values are stored on a territory or carried forward between decisions. */
export function deriveEconomy(state) {
  const market = deriveShareMarket(state);
  const participants = Object.fromEntries(Object.entries(state.participants).map(([id, p]) => {
    const shares = shareValue(p.shares, market);
    return [id, { wallet: p.crystals, ownedValue: 0, shareValue: shares, totalPower: p.crystals + shares,
      chains: Object.fromEntries(CHAIN_ELEMENTS.map(element => [element, 0])) }];
  }));
  const territories = {};
  const owned = Object.entries(state.territories).flatMap(([id, tile]) => {
    const owner = territoryOwner(state, id);
    if (!owner) return [];
    const { chains } = participants[owner];
    if (Object.hasOwn(chains, tile.element)) chains[tile.element]++;
    return [[id, tile, owner]];
  });
  for (const [id, tile, owner] of owned) {
    const totals = participants[owner];
    const chainSize = Object.hasOwn(totals.chains, tile.element) ? totals.chains[tile.element] : 0;
    const multiplierTenths = CHAIN_TENTHS[Math.min(CHAIN_TENTHS.length, Math.max(1, chainSize)) - 1];
    const unchainedValue = tile.baseValue * 2 ** (tile.level - 1);
    const value = Math.floor(unchainedValue * multiplierTenths / 10);
    const tollPercent = TOLL_PERCENT[tile.level - 1];
    const toll = Math.floor(value * tollPercent * territoryTollMultiplier(state, tile, owner) / 100);
    territories[id] = { owner, chainSize, multiplierTenths, unchainedValue, value, tollPercent, toll };
    totals.ownedValue += value;
    totals.totalPower += value;
  }
  return { participants, territories, market };
}

/** Actual amount due from this visitor, including participant-specific exemptions. */
export function landingToll(state, visitor, spaceId, economy = deriveEconomy(state)) {
  const land = economy.territories[spaceId];
  const participant = state.participants[visitor];
  if (!land || land.owner === visitor || hasParticipantStatus(participant, 'truce') ||
      hasParticipantStatus(participant, 'open-roads')) return 0;
  return land.toll;
}
