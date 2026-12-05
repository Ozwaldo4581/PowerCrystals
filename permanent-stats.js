export function changePermanentStat(value, delta, cap = Infinity) {
  return delta > 0 ? Math.max(value, Math.min(cap, value + delta)) : Math.max(0, value + delta);
}

export function trainPermanentStats({ attack, health, maxHealth }, training) {
  const nextMax = training.maxHealth ?? changePermanentStat(maxHealth, training.maxHealthDelta ?? 0, training.maxHealthCap);
  const nextHealth = nextMax >= maxHealth ? health + nextMax - maxHealth : Math.min(health, nextMax);
  return { attack: changePermanentStat(attack, training.attackDelta ?? 0, training.attackCap), health: nextHealth, maxHealth: nextMax };
}
