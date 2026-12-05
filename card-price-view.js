export function cardPriceLabel(price, printedCost) {
  if (!price || (!price.multipliers.length && !price.freeSummons.length && !price.freeCasting)) return `${printedCost} C`;
  return `${price.cost} C · printed ${price.printedCost} C`;
}

export function cardPriceExplanation(price) {
  if (!price) return '';
  const rules = price.multipliers.map(({ label, factor, sourceSpaceIds }) =>
    `${label} ×${factor}${sourceSpaceIds?.length ? ` (space ${sourceSpaceIds.join(', ')})` : ''}`);
  if (price.freeSummons.length) rules.push(`Free Summons waives the crystal cost (space ${price.freeSummons.join(', ')})`);
  if (price.freeCasting) rules.push('Free Casting waives the crystal cost');
  return rules.join(' · ');
}
