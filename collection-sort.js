import { affinitiesOf } from './affinities.js';
import { KIND_LABEL } from './card-detail.js';
import { CARD_RARITY_ORDER } from './playable-catalog.js';

const otherType = 'Other';
const names = new Intl.Collator('en', { sensitivity: 'base' });
const ids = new Intl.Collator('en', { numeric: true });

export const CATALOG_CARD_TYPES = Object.freeze([...Object.values(KIND_LABEL), otherType]);
export const catalogCardType = card => KIND_LABEL[card?.kind] ?? otherType;
export const cardElementGroup = card => [...affinitiesOf(card)].sort(names.compare).join(' + ') || 'Unassigned';

function compareIds(a, b) {
  if (a.id === b.id) return 0;
  return ids.compare(a.id, b.id) || (a.id < b.id ? -1 : 1);
}

function rarityRank(card) {
  const rank = CARD_RARITY_ORDER.indexOf(card.rarity);
  return rank === -1 ? CARD_RARITY_ORDER.length : rank;
}

const compareField = {
  name: (a, b) => names.compare(a.name, b.name),
  element: (a, b) => names.compare(cardElementGroup(a), cardElementGroup(b)),
  rarity: (a, b) => rarityRank(a) - rarityRank(b),
  type: (a, b) => names.compare(catalogCardType(a), catalogCardType(b)),
};

export function createCollectionCardComparator(order, { tieByName = false } = {}) {
  const [field, direction] = order.split('-');
  const sign = direction === 'desc' ? -1 : 1;
  const tie = (a, b) => (tieByName && names.compare(a.name, b.name)) || compareIds(a, b);
  if (field === 'cost') return (a, b) => {
    const aHasCost = Number.isFinite(a.costCrystals);
    const bHasCost = Number.isFinite(b.costCrystals);
    if (aHasCost !== bHasCost) return aHasCost ? -1 : 1;
    return (aHasCost && sign * (a.costCrystals - b.costCrystals)) || tie(a, b);
  };
  if (Object.hasOwn(compareField, field)) return (a, b) => sign * compareField[field](a, b) || tie(a, b);
  return (a, b) => sign * compareIds(a, b);
}
