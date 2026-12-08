import { PHASE_40_TERRITORY_LEVELS, usesPhase40 } from './config.js';
import { SHARE_ELEMENTS, deriveShareMarket, shareValue } from './shares.js';
import { territoryTollMultiplier } from './status-rule-gates.js';
import { hasParticipantStatus } from './shared-status.js';
import { chainedLandAmount, deriveTerritoryValues, territoryOwner } from './territory-values.js';

export const CHAIN_ELEMENTS = SHARE_ELEMENTS;
const TOLL_PERCENT = [20, 30, 40, 60, 80];

export { territoryOwner };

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
  const { chains, territories } = deriveTerritoryValues(state);
  const market = deriveShareMarket(state, territories);
  const phase40 = usesPhase40(state);
  const participants = Object.fromEntries(Object.entries(state.participants).map(([id, p]) => {
    const shares = shareValue(p.shares, market);
    return [id, { wallet: p.crystals, ownedValue: 0, shareValue: shares, totalPower: p.crystals + shares,
      chains: chains[id] }];
  }));
  for (const [id, land] of Object.entries(territories)) {
    const tile = state.territories[id];
    const { owner, value } = land;
    const totals = participants[owner];
    const curve = phase40 ? PHASE_40_TERRITORY_LEVELS[tile.level] : null;
    const numerator = curve?.tollNumerator ?? TOLL_PERCENT[tile.level - 1];
    const denominator = curve?.tollDenominator ?? 100;
    const tollBasis = curve ? chainedLandAmount(curve.tollBase, land.multiplierTenths) : value;
    land.tollPercent = numerator * 100 / denominator;
    land.toll = Math.floor(tollBasis * numerator * territoryTollMultiplier(state, tile, owner) / denominator);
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
