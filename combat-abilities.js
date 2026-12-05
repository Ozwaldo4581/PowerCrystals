export const ABILITY = Object.freeze({ DEFENSIVE: 'defensive', FIRST_STRIKE: 'first_strike',
  INVASION_ATTACK: 'invasion_attack', CRITICAL_HIT: 'critical_hit', PHYSICAL_IMMUNITY: 'physical_immunity',
  PHYSICAL_REDUCTION: 'physical_reduction', REGENERATES: 'regenerates', CREATURE_ASSIST: 'creature_assist',
  ACTIVATED_MOVE: 'activated_move' });

const ordinaryAffinities = ['Fire', 'Water', 'Earth', 'Air'];

export const opponentAffinities = (...affinities) => Object.freeze({ subject: 'opponent', affinities: Object.freeze(affinities) });
export const wearerAffinities = (...affinities) => Object.freeze({ subject: 'wearer', affinities: Object.freeze(affinities) });
export const opponentStat = (stat, comparison, value) => Object.freeze({ subject: 'opponent', stat, comparison, value });

const abilitiesByCard = {
  card_18: { [ABILITY.FIRST_STRIKE]: true },
  card_40: { [ABILITY.CRITICAL_HIT]: opponentAffinities('Water', 'Earth'), [ABILITY.PHYSICAL_IMMUNITY]: opponentAffinities('Fire', 'Air') },
  card_50: { [ABILITY.REGENERATES]: true },
  card_57: { [ABILITY.DEFENSIVE]: true, [ABILITY.PHYSICAL_IMMUNITY]: opponentAffinities(...ordinaryAffinities) },
  card_72: { [ABILITY.DEFENSIVE]: true, [ABILITY.ACTIVATED_MOVE]: true },
  card_78: { [ABILITY.CRITICAL_HIT]: opponentAffinities('Water') },
  card_79: { [ABILITY.PHYSICAL_REDUCTION]: true },
  card_80: { [ABILITY.CRITICAL_HIT]: opponentAffinities(...ordinaryAffinities) },
  card_94: { [ABILITY.INVASION_ATTACK]: 20 },
  card_108: { [ABILITY.PHYSICAL_IMMUNITY]: opponentStat('permanentMaxHealth', 'atMost', 30) },
  card_122: { [ABILITY.PHYSICAL_IMMUNITY]: opponentAffinities('Fire', 'Earth') },
  card_123: { [ABILITY.CRITICAL_HIT]: opponentStat('permanentAttack', 'atMost', 20) },
  card_125: { [ABILITY.REGENERATES]: Object.freeze({ exceptTerrain: 'Fire' }) },
  card_129: { [ABILITY.FIRST_STRIKE]: true },
  card_142: { [ABILITY.CRITICAL_HIT]: opponentAffinities('Fire') },
  card_183: { [ABILITY.CREATURE_ASSIST]: true },
  card_189: { [ABILITY.DEFENSIVE]: true },
  card_190: { [ABILITY.INVASION_ATTACK]: 30 },
  card_193: { [ABILITY.CREATURE_ASSIST]: true },
  card_195: { [ABILITY.CRITICAL_HIT]: opponentStat('permanentMaxHealth', 'atMost', 30) },
  card_206: { [ABILITY.FIRST_STRIKE]: true },
  card_208: { [ABILITY.CRITICAL_HIT]: opponentStat('permanentMaxHealth', 'atLeast', 50) },
  card_219: { [ABILITY.CRITICAL_HIT]: opponentAffinities('Neutral'), [ABILITY.REGENERATES]: true },
};

export const getCreatureAbility = (cardId, ability) => abilitiesByCard[cardId]?.[ability];
export const hasAbility = (cardId, ability) => Boolean(getCreatureAbility(cardId, ability));

export function matchingCombatPredicate(predicates, wearer, opponent) {
  return predicates.find(predicate => {
    if (!predicate) return false;
    const fighter = predicate.subject === 'wearer' ? wearer : opponent;
    if (predicate.affinities) return predicate.affinities.includes(fighter.affinity);
    const value = fighter[predicate.stat];
    return predicate.comparison === 'atMost' ? value <= predicate.value : value >= predicate.value;
  });
}

const statName = stat => stat === 'permanentAttack' ? 'base ATK' : 'Max HP';

export function combatPredicateText(predicate) {
  const subject = predicate.subject === 'wearer' ? 'wearer' : 'opponent';
  if (predicate.affinities) return `${subject} is ${predicate.affinities.join(' or ')}`;
  const comparator = predicate.comparison === 'atMost' ? '≤' : '≥';
  return `${subject} has ${statName(predicate.stat)} ${comparator} ${predicate.value}`;
}

export function combatMatchText(predicate, wearer, opponent) {
  const context = predicate.affinities ? `${predicate.subject === 'wearer' ? wearer.affinity : opponent.affinity} affinity` :
    `${opponent[predicate.stat]} ${statName(predicate.stat)}`;
  return predicate.subject === 'wearer' ? `with ${context} wearer` : `vs ${context}`;
}
