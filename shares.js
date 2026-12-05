import { MAP, SPACE_TYPES } from './config.js';

export const SHARE_ELEMENTS = Object.freeze(['Fire', 'Water', 'Earth', 'Air']);
export const MAX_SHARE_PURCHASE = 50;
// No foundation cards or transactions can modify the market adjustment.
export const MARKET_ADJUSTMENTS = Object.freeze(emptyHoldings());

export function emptyHoldings() {
  return Object.fromEntries(SHARE_ELEMENTS.map(element => [element, 0]));
}

export function deriveShareMarket(state) {
  const values = emptyHoldings();
  for (const space of MAP.spaces) {
    if (SPACE_TYPES[space.type].special) continue;
    const tile = state.territories[space.id];
    if (tile && SHARE_ELEMENTS.includes(tile.element)) values[tile.element] += 100 * 2 ** (tile.level - 1);
  }
  return Object.fromEntries(SHARE_ELEMENTS.map(element => {
    const structuralPrice = 10 + Math.floor(values[element] / 100);
    const marketAdjustment = MARKET_ADJUSTMENTS[element];
    return [element, { structuralPrice, marketAdjustment, price: Math.max(1, structuralPrice + marketAdjustment) }];
  }));
}

export function shareValue(holdings, market) {
  return SHARE_ELEMENTS.reduce((sum, element) => sum + holdings[element] * market[element].price, 0);
}

export function qualifyingShareDividend(state, actor, market = deriveShareMarket(state)) {
  const { shares } = state.participants[actor];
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
