const standardPackRewards = Object.freeze({
  PENTA: 5,
  OZWALDO: 10,
});

export const normalizePromotionCode = value => typeof value === 'string' ? value.trim().toUpperCase() : '';

export function getPromotionPackCount(code) {
  return Object.hasOwn(standardPackRewards, code) ? standardPackRewards[code] : 0;
}
