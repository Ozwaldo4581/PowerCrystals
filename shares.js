import { MAP, SHARE_ELEMENTS, SPACE_TYPES, usesPhase40 } from './config.js';
import { deriveTerritoryValues } from './territory-values.js';

export { SHARE_ELEMENTS };
export const MAX_SHARE_PURCHASE = 50;
// Default for old snapshots and matches before their first price effect.
export const MARKET_ADJUSTMENTS = Object.freeze(emptyHoldings());

export function emptyHoldings() {
  return Object.fromEntries(SHARE_ELEMENTS.map(element => [element, 0]));
}

export function deriveShareMarket(state, ownedValues) {
  const values = emptyHoldings();
  if (usesPhase40(state)) {
    const owned = ownedValues ?? deriveTerritoryValues(state).territories;
    for (const [id, { value }] of Object.entries(owned)) {
      const { element } = state.territories[id];
      if (SHARE_ELEMENTS.includes(element)) values[element] += value;
    }
  } else {
    for (const space of MAP.spaces) {
      if (SPACE_TYPES[space.type].special) continue;
      const tile = state.territories[space.id];
      if (tile && SHARE_ELEMENTS.includes(tile.element)) values[tile.element] += 100 * 2 ** (tile.level - 1);
    }
  }
  return Object.fromEntries(SHARE_ELEMENTS.map(element => {
    const structuralPrice = 10 + Math.floor(values[element] / 100);
    const marketAdjustment = state.marketAdjustments?.[element] ?? MARKET_ADJUSTMENTS[element];
    return [element, { structuralPrice, marketAdjustment, price: Math.max(1, structuralPrice + marketAdjustment) }];
  }));
}

/** Price effects set the difference from current structural value, preserving later land revaluation. */
export function quoteSharePriceChange(state, numerator, denominator, elements = SHARE_ELEMENTS) {
  const market = deriveShareMarket(state);
  return elements.map(element => {
    const { price, structuralPrice } = market[element];
    const priceAfter = Math.max(1, Math.floor(price * numerator / denominator));
    return { element, price, priceAfter, adjustmentAfter: priceAfter - structuralPrice };
  });
}

export function applySharePriceChange(state, changes) {
  const adjustments = { ...MARKET_ADJUSTMENTS, ...state.marketAdjustments };
  for (const { element, adjustmentAfter } of changes) adjustments[element] = adjustmentAfter;
  state.marketAdjustments = Object.freeze(adjustments);
}

export function applyShareReduction(state, { playerId, element, after }) {
  state.participants[playerId].shares[element] = after;
}

export function shareQuantity(holdings) {
  return SHARE_ELEMENTS.reduce((sum, element) => sum + holdings[element], 0);
}

export function shareValue(holdings, market) {
  return SHARE_ELEMENTS.reduce((sum, element) => sum + holdings[element] * market[element].price, 0);
}

export function qualifyingShareDividend(state, actor, market = deriveShareMarket(state)) {
  const { shares } = state.participants[actor];
  if (usesPhase40(state)) {
    return SHARE_ELEMENTS.reduce((sum, element) => sum + Math.floor(shares[element] * market[element].price * 15 / 100), 0);
  }
  const opponent = Object.values(state.participants).find(p => p.id !== actor).shares;
  return SHARE_ELEMENTS.reduce((sum, element) => sum + (shares[element] > opponent[element] ?
    Math.floor(shares[element] * market[element].price * 10 / 100) : 0), 0);
}

export function quoteShareTrade(participant, market, trade) {
  const { kind, element, quantity } = trade ?? {};
  const reject = reason => ({ ok: false, reason });
  if (!SHARE_ELEMENTS.includes(element)) return reject('Choose an elemental share.');
  if (!Number.isSafeInteger(quantity)) return reject('Enter a whole share quantity.');
  const price = market[element].price;
  const amount = price * quantity;
  if (kind === 'buy') {
    if (quantity < 0 || quantity > MAX_SHARE_PURCHASE) return reject('Buy 0 to 50 shares per visit.');
    if (amount > participant.crystals) return reject(`Requires ${amount} C; your wallet has ${participant.crystals} C.`);
  } else if (kind === 'sell') {
    if (quantity < 1 || quantity > participant.shares[element]) return reject(`Sell 1 to ${participant.shares[element]} shares you own.`);
  } else return reject('Choose Buy or Sell.');
  return { ok: true, kind, element, quantity, price, amount, walletAfter: participant.crystals + (kind === 'sell' ? amount : -amount),
    quantityAfter: participant.shares[element] + (kind === 'sell' ? -quantity : quantity) };
}
