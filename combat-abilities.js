import { affinityLabel, matchesAnyAffinity } from './affinities.js';
import { usesPlaytestRules } from './config.js';
import { enteringCombatStatus, hasBareKnuckles, isParalyzed } from './status-rule-gates.js';
import { combatRoles } from './combat-events.js';

export const ABILITY = Object.freeze({ DEFENSIVE: 'defensive', FIRST_STRIKE: 'first_strike',
  INVASION_ATTACK: 'invasion_attack', CRITICAL_HIT: 'critical_hit', PHYSICAL_IMMUNITY: 'physical_immunity',
  OUTGOING_PHYSICAL_HALVING: 'outgoing_physical_halving',
  PHYSICAL_REDUCTION: 'physical_reduction', REGENERATES: 'regenerates', CREATURE_ASSIST: 'creature_assist',
  ACTIVATED_MOVE: 'activated_move', LAST_STRIKE: 'last_strike',
  ATTACKS_TWICE: 'attacks_twice', EQUIPMENT_CREATURE: 'equipment_creature', INTRINSIC_SCROLL: 'intrinsic_scroll',
  SCROLL_CRITICAL: 'scroll_critical', SCROLL_IMMUNITY: 'scroll_immunity', TERRAIN_BYPASS: 'terrain_bypass', BYPASS_IMMUNITY: 'bypass_immunity',
  SCROLL_REFLECTION: 'scroll_reflection', PHYSICAL_REFLECTION: 'physical_reflection', PAID_IMMUNITY: 'paid_immunity',
  PHYSICAL_HALF_REFLECTION: 'physical_half_reflection',
  ABSORPTION: 'absorption', TERRAIN_COMPATIBILITY: 'terrain_compatibility', NO_LAP_RECOVERY: 'no_lap_recovery',
  LAP_ATTACK_GROWTH: 'lap_attack_growth', ASSIST_MAX_HEALTH_GROWTH: 'assist_max_health_growth',
  BEFORE_COMBAT_EQUIPMENT: 'before_combat_equipment', EQUIPMENT_PROTECTION: 'equipment_protection',
  RETURN_EQUIPPED_ITEMS_TO_DECK: 'return_equipped_items_to_deck', EFFECT_FREE_COMBAT: 'effect_free_combat' });

export const INITIATIVE = Object.freeze({ LAST: -1, ORDINARY: 0, FIRST: 1 });

const ordinaryAffinities = ['Fire', 'Water', 'Earth', 'Air'];

export const opponentAffinities = (...affinities) => Object.freeze({ subject: 'opponent', affinities: Object.freeze(affinities) });
export const wearerAffinities = (...affinities) => Object.freeze({ subject: 'wearer', affinities: Object.freeze(affinities) });
export const opponentStat = (stat, comparison, value) => Object.freeze({ subject: 'opponent', stat, comparison, value });
export const beforeCombatEquipment = (operation, options) => Object.freeze([Object.freeze({ operation, ...options })]);

const abilitiesByCard = {
  card_1: { [ABILITY.EQUIPMENT_PROTECTION]: true },
  card_2: { [ABILITY.FIRST_STRIKE]: true, [ABILITY.PHYSICAL_IMMUNITY]: opponentAffinities('Neutral') },
  card_4: { [ABILITY.CREATURE_ASSIST]: true },
  card_5: { [ABILITY.DEFENSIVE]: true },
  card_6: { [ABILITY.SCROLL_IMMUNITY]: true },
  card_6_1: { [ABILITY.FIRST_STRIKE]: true, [ABILITY.SCROLL_IMMUNITY]: true },
  card_8: { [ABILITY.DEFENSIVE]: true },
  card_9: { [ABILITY.DEFENSIVE]: true },
  card_11: { [ABILITY.NO_LAP_RECOVERY]: true },
  card_15: { [ABILITY.DEFENSIVE]: true },
  card_17: { [ABILITY.DEFENSIVE]: true },
  card_18: { [ABILITY.FIRST_STRIKE]: true },
  card_20: { [ABILITY.DEFENSIVE]: true },
  card_21: { [ABILITY.DEFENSIVE]: true },
  card_22: { [ABILITY.DEFENSIVE]: true },
  card_23: { [ABILITY.CREATURE_ASSIST]: true, [ABILITY.SCROLL_IMMUNITY]: true },
  card_23_1: { [ABILITY.FIRST_STRIKE]: true, [ABILITY.CREATURE_ASSIST]: true, [ABILITY.SCROLL_IMMUNITY]: true },
  card_24: { [ABILITY.TERRAIN_COMPATIBILITY]: true },
  card_25: { [ABILITY.DEFENSIVE]: true },
  card_26: { [ABILITY.DEFENSIVE]: true },
  card_27: { [ABILITY.DEFENSIVE]: true },
  card_28: { [ABILITY.DEFENSIVE]: true },
  card_30: { [ABILITY.DEFENSIVE]: true },
  card_31: { [ABILITY.EQUIPMENT_CREATURE]: Object.freeze({ hitStatus: 'paralysis' }) },
  card_32: { [ABILITY.SCROLL_REFLECTION]: true, [ABILITY.EQUIPMENT_CREATURE]: Object.freeze({ scrollReflection: true }) },
  card_33: { [ABILITY.FIRST_STRIKE]: true, [ABILITY.EQUIPMENT_CREATURE]: Object.freeze({ firstStrike: true }) },
  card_34: { [ABILITY.INTRINSIC_SCROLL]: 20, [ABILITY.EQUIPMENT_CREATURE]: Object.freeze({ scrollAttack: 20 }) },
  card_35: { [ABILITY.EQUIPMENT_CREATURE]: Object.freeze({}) },
  card_36: { [ABILITY.EQUIPMENT_CREATURE]: Object.freeze({}) },
  card_38: { [ABILITY.DEFENSIVE]: true },
  card_40: { [ABILITY.CRITICAL_HIT]: opponentAffinities('Water', 'Earth'), [ABILITY.PHYSICAL_IMMUNITY]: opponentAffinities('Fire', 'Air') },
  card_42: { [ABILITY.SCROLL_CRITICAL]: true },
  card_43: { [ABILITY.DEFENSIVE]: true },
  card_47: { [ABILITY.FIRST_STRIKE]: true },
  card_49: { [ABILITY.DEFENSIVE]: true },
  card_50: { [ABILITY.REGENERATES]: true },
  card_51: { [ABILITY.FIRST_STRIKE]: true, [ABILITY.CREATURE_ASSIST]: true },
  card_52: { [ABILITY.DEFENSIVE]: true, [ABILITY.NO_LAP_RECOVERY]: true },
  card_53: { [ABILITY.BEFORE_COMBAT_EQUIPMENT]: beforeCombatEquipment('steal', { requiresEmptySlot: true }) },
  card_55: { [ABILITY.TERRAIN_BYPASS]: true, [ABILITY.CREATURE_ASSIST]: true },
  card_57: { [ABILITY.DEFENSIVE]: true, [ABILITY.PHYSICAL_IMMUNITY]: opponentAffinities(...ordinaryAffinities) },
  card_61: { [ABILITY.FIRST_STRIKE]: true },
  card_66: { [ABILITY.DEFENSIVE]: true },
  card_68: { [ABILITY.PHYSICAL_IMMUNITY]: opponentStat('permanentAttack', 'atLeast', 40) },
  card_69: { [ABILITY.FIRST_STRIKE]: true, [ABILITY.LAP_ATTACK_GROWTH]: Object.freeze({ amount: 10, max: 100 }) },
  card_71: { [ABILITY.SCROLL_CRITICAL]: true },
  card_72: { [ABILITY.DEFENSIVE]: true, [ABILITY.ACTIVATED_MOVE]: true },
  card_76: { [ABILITY.SCROLL_IMMUNITY]: true },
  card_76_1: { [ABILITY.FIRST_STRIKE]: true },
  card_78: { [ABILITY.CRITICAL_HIT]: opponentAffinities('Water') },
  card_79: { [ABILITY.PHYSICAL_REDUCTION]: true },
  card_80: { [ABILITY.CRITICAL_HIT]: opponentAffinities(...ordinaryAffinities) },
  card_83: { [ABILITY.OUTGOING_PHYSICAL_HALVING]: opponentAffinities('Water') },
  card_89: { [ABILITY.TERRAIN_BYPASS]: opponentAffinities('Water') },
  card_94: { [ABILITY.INVASION_ATTACK]: 20 },
  card_97: { [ABILITY.ABSORPTION]: opponentAffinities('Fire') },
  card_98: { [ABILITY.CREATURE_ASSIST]: true },
  card_99: { [ABILITY.INTRINSIC_SCROLL]: 20, [ABILITY.SCROLL_CRITICAL]: true },
  card_103: { [ABILITY.FIRST_STRIKE]: true, [ABILITY.PHYSICAL_IMMUNITY]: opponentAffinities('Fire'),
    [ABILITY.INTRINSIC_SCROLL]: 'baseAttack' },
  card_107: { [ABILITY.PHYSICAL_IMMUNITY]: opponentAffinities('Earth', 'Air') },
  card_108: { [ABILITY.PHYSICAL_IMMUNITY]: opponentStat('permanentMaxHealth', 'atMost', 30) },
  card_110: { [ABILITY.LAST_STRIKE]: true },
  card_111: { [ABILITY.CREATURE_ASSIST]: true, [ABILITY.ASSIST_MAX_HEALTH_GROWTH]: 100 },
  card_114: { [ABILITY.BYPASS_IMMUNITY]: true },
  card_115: { [ABILITY.PAID_IMMUNITY]: 2 },
  card_116: { [ABILITY.FIRST_STRIKE]: true },
  card_117: { [ABILITY.FIRST_STRIKE]: true, [ABILITY.PHYSICAL_IMMUNITY]: opponentAffinities('Water'),
    [ABILITY.INTRINSIC_SCROLL]: 'baseAttack' },
  card_118: { [ABILITY.TERRAIN_BYPASS]: true },
  card_121: { [ABILITY.DEFENSIVE]: true },
  card_122: { [ABILITY.PHYSICAL_IMMUNITY]: opponentAffinities('Fire', 'Earth') },
  card_123: { [ABILITY.CRITICAL_HIT]: opponentStat('permanentAttack', 'atMost', 20) },
  card_125: { [ABILITY.REGENERATES]: Object.freeze({ exceptTerrain: 'Fire' }) },
  card_128: { [ABILITY.FIRST_STRIKE]: true },
  card_129: { [ABILITY.FIRST_STRIKE]: true },
  card_133: { [ABILITY.PHYSICAL_IMMUNITY]: opponentAffinities('Fire', 'Water') },
  card_134: { [ABILITY.SCROLL_CRITICAL]: true },
  card_137: { [ABILITY.PHYSICAL_IMMUNITY]: opponentStat('permanentMaxHealth', 'atLeast', 50) },
  card_138: { [ABILITY.PHYSICAL_IMMUNITY]: opponentAffinities('Neutral') },
  card_139: { [ABILITY.DEFENSIVE]: true, [ABILITY.EFFECT_FREE_COMBAT]: true },
  card_142: { [ABILITY.CRITICAL_HIT]: opponentAffinities('Fire') },
  card_143: { [ABILITY.DEFENSIVE]: true },
  card_144: { [ABILITY.LAST_STRIKE]: true },
  card_146: { [ABILITY.PHYSICAL_IMMUNITY]: opponentAffinities('Water') },
  card_147: { [ABILITY.DEFENSIVE]: true },
  card_148: { [ABILITY.PHYSICAL_IMMUNITY]: opponentAffinities('Fire') },
  card_149: { [ABILITY.DEFENSIVE]: true },
  card_151: { [ABILITY.REGENERATES]: true },
  card_153: { [ABILITY.CREATURE_ASSIST]: true },
  card_154: { [ABILITY.ATTACKS_TWICE]: true },
  card_157: { [ABILITY.CREATURE_ASSIST]: true },
  card_159: { [ABILITY.FIRST_STRIKE]: true },
  card_162: { [ABILITY.CREATURE_ASSIST]: true },
  card_163: { [ABILITY.FIRST_STRIKE]: true, [ABILITY.PHYSICAL_IMMUNITY]: opponentAffinities('Earth') },
  card_164: { [ABILITY.REGENERATES]: true },
  card_168: { [ABILITY.DEFENSIVE]: true },
  card_171: { [ABILITY.DEFENSIVE]: true },
  card_172: { [ABILITY.SCROLL_CRITICAL]: true },
  card_173: { [ABILITY.CREATURE_ASSIST]: true },
  card_178: { [ABILITY.CREATURE_ASSIST]: true, [ABILITY.EQUIPMENT_PROTECTION]: true },
  card_181: { [ABILITY.PHYSICAL_HALF_REFLECTION]: true },
  card_183: { [ABILITY.CREATURE_ASSIST]: true },
  card_185: { [ABILITY.TERRAIN_BYPASS]: opponentAffinities('Air') },
  card_186: { [ABILITY.LAST_STRIKE]: true },
  card_187: { [ABILITY.FIRST_STRIKE]: true },
  card_188: { [ABILITY.DEFENSIVE]: true, [ABILITY.REGENERATES]: true },
  card_189: { [ABILITY.DEFENSIVE]: true },
  card_190: { [ABILITY.INVASION_ATTACK]: 30 },
  card_193: { [ABILITY.CREATURE_ASSIST]: true },
  card_195: { [ABILITY.CRITICAL_HIT]: opponentStat('permanentMaxHealth', 'atMost', 30) },
  card_196: { [ABILITY.FIRST_STRIKE]: true, [ABILITY.RETURN_EQUIPPED_ITEMS_TO_DECK]: true },
  card_199: { [ABILITY.PHYSICAL_IMMUNITY]: opponentAffinities('Earth') },
  card_202: { [ABILITY.DEFENSIVE]: true },
  card_204: { [ABILITY.BEFORE_COMBAT_EQUIPMENT]: beforeCombatEquipment('destroy') },
  card_206: { [ABILITY.FIRST_STRIKE]: true },
  card_208: { [ABILITY.CRITICAL_HIT]: opponentStat('permanentMaxHealth', 'atLeast', 50) },
  card_209: { [ABILITY.BEFORE_COMBAT_EQUIPMENT]: beforeCombatEquipment('gift') },
  card_211: { [ABILITY.FIRST_STRIKE]: true, [ABILITY.PHYSICAL_IMMUNITY]: opponentAffinities('Air') },
  card_214: { [ABILITY.FIRST_STRIKE]: true },
  card_216: { [ABILITY.FIRST_STRIKE]: true },
  card_217: { [ABILITY.TERRAIN_BYPASS]: true },
  card_218: { [ABILITY.FIRST_STRIKE]: true },
  card_219: { [ABILITY.CRITICAL_HIT]: opponentAffinities('Neutral'), [ABILITY.REGENERATES]: true },
  card_220: { [ABILITY.FIRST_STRIKE]: true, [ABILITY.SCROLL_IMMUNITY]: true },
  card_229: { [ABILITY.FIRST_STRIKE]: true },
  card_229_1: { [ABILITY.FIRST_STRIKE]: true, [ABILITY.CREATURE_ASSIST]: true },
  card_230: { [ABILITY.PHYSICAL_IMMUNITY]: opponentStat('permanentMaxHealth', 'atLeast', 40) },
  card_231: { [ABILITY.FIRST_STRIKE]: true, [ABILITY.SCROLL_CRITICAL]: true },
  card_232: { [ABILITY.ATTACKS_TWICE]: true },
  card_233: { [ABILITY.FIRST_STRIKE]: true, [ABILITY.DEFENSIVE]: true },
  card_234: { [ABILITY.DEFENSIVE]: true },
  card_236: { [ABILITY.SCROLL_CRITICAL]: true },
  card_237: { [ABILITY.FIRST_STRIKE]: true },
  card_242: { [ABILITY.PHYSICAL_REFLECTION]: opponentAffinities(...ordinaryAffinities) },
  card_243: { [ABILITY.FIRST_STRIKE]: true },
  card_244: { [ABILITY.LAST_STRIKE]: true },
  card_247: { [ABILITY.TERRAIN_BYPASS]: opponentAffinities('Water', 'Air') },
  card_248: { [ABILITY.SCROLL_CRITICAL]: true },
  card_293_1: { [ABILITY.FIRST_STRIKE]: true },
};

export const getCreatureAbility = (cardId, ability) => abilitiesByCard[cardId]?.[ability];
export const hasAbility = (cardId, ability) => Boolean(getCreatureAbility(cardId, ability));

export function combatSuppressionSource(battle) {
  for (const role of combatRoles) {
    const status = enteringCombatStatus(battle, role);
    if (hasBareKnuckles(status)) {
      return Object.freeze({ role, kind: 'status', statusId: status.id, cardId: status.sourceCardId ?? 'card_371', appliedBy: status.appliedBy });
    }
  }
  for (const role of combatRoles) {
    const fighter = battle[role];
    if (hasAbility(fighter.cardId, ABILITY.EFFECT_FREE_COMBAT) && !isParalyzed(enteringCombatStatus(battle, role)) && fighter.alive !== false) {
      return Object.freeze({ role, kind: 'creature', cardId: fighter.cardId });
    }
  }
  return null;
}

export function combatEffectSuppressed(fighter, source) {
  return Boolean(fighter.combatEffectsDisabled || (source === 'creature' && isParalyzed(fighter.combatStatus)));
}

export const combatEquipmentForEffects = fighter => combatEffectSuppressed(fighter, 'equipment') ? null : fighter.equipment;
export const combatEquipmentItems = fighter => fighter.combatItems ?? (fighter.equipment ? [fighter.equipment] : []);
export const activeCombatEquipment = fighter => combatEffectSuppressed(fighter, 'equipment') ? [] : combatEquipmentItems(fighter);
export const equipmentScroll = items => items.find(item => item.scrollStatus || item.scrollRelocation != null || item.scrollAttack != null);
export const addsPhysicalToScroll = (battle, item) => usesPlaytestRules(battle) &&
  item?.category === 'Scroll' && !item.carried && !item.scrollStatus && item.scrollRelocation == null && item.scrollAttack != null;
export const effectiveCreatureAbility = (fighter, ability) =>
  combatEffectSuppressed(fighter, 'creature') ? undefined : getCreatureAbility(fighter.cardId, ability);
export const combatAttackBlockReason = fighter =>
  !combatEffectSuppressed(fighter, 'status') && isParalyzed(fighter.combatStatus) ? 'paralysis' : null;

export function combatInitiative(cardId, equipment, { creatureStatusRank, playerStatusRank, defendingFirstStrike } = {}) {
  const intrinsicFirstStrike = hasAbility(cardId, ABILITY.FIRST_STRIKE);
  const intrinsicRank = intrinsicFirstStrike ? INITIATIVE.FIRST :
    hasAbility(cardId, ABILITY.LAST_STRIKE) ? INITIATIVE.LAST : null;
  const equipmentRank = equipment?.initiative ?? (equipment?.firstStrike ? INITIATIVE.FIRST : null);
  const [initiativeSource, initiative] = [
    ['defending-global', defendingFirstStrike ? INITIATIVE.FIRST : null],
    ['equipment', equipmentRank],
    ['player-status', playerStatusRank],
    ['creature-status', creatureStatusRank],
    ['intrinsic', intrinsicRank],
    ['ordinary', INITIATIVE.ORDINARY],
  ].find(([, rank]) => rank != null);
  const initiativeSourceCardId = initiativeSource === 'defending-global' && typeof defendingFirstStrike === 'string' ?
    defendingFirstStrike : null;
  return { initiative, initiativeSource, initiativeSourceCardId, intrinsicFirstStrike };
}

export const combatAttackCount = (cardId, equipment) =>
  hasAbility(cardId, ABILITY.ATTACKS_TWICE) || equipment?.attacksTwice ? 2 : 1;

export const blocksScrollPayload = fighter =>
  Boolean(effectiveCreatureAbility(fighter, ABILITY.SCROLL_IMMUNITY) || activeCombatEquipment(fighter).some(item => item.scrollImmunity));

export function combatScroll(fighter) {
  if (combatAttackBlockReason(fighter)) return null;
  const items = activeCombatEquipment(fighter);
  if (items.length) {
    const equipment = equipmentScroll(items);
    const sourceItem = fighter.combatItems && equipment ? { equipment } : {};
    if (!equipment) return null;
    const status = equipment.scrollStatus;
    if (status) return { status, source: 'equipment', ...sourceItem };
    const relocation = equipment.scrollRelocation;
    if (relocation != null) return { relocation, source: 'equipment', ...sourceItem };
    const attack = equipment.scrollAttack;
    return attack != null ? { attack, source: 'equipment', ...sourceItem } : null;
  }
  const intrinsic = effectiveCreatureAbility(fighter, ABILITY.INTRINSIC_SCROLL);
  if (intrinsic == null) return null;
  return { attack: intrinsic === 'baseAttack' ? fighter.currentBaseAttack ?? fighter.permanentAttack : intrinsic, source: 'intrinsic' };
}

const currentFormStat = { permanentAttack: 'currentBaseAttack', permanentMaxHealth: 'currentMaxHealth' };
const combatPredicateValue = (fighter, stat) => fighter[currentFormStat[stat]] ?? fighter[stat];

export function matchingCombatPredicate(predicates, wearer, opponent) {
  return predicates.find(predicate => {
    if (!predicate) return false;
    const fighter = predicate.subject === 'wearer' ? wearer : opponent;
    if (predicate.affinities) return matchesAnyAffinity(fighter, predicate.affinities);
    const value = combatPredicateValue(fighter, predicate.stat);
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
  const fighter = predicate.subject === 'wearer' ? wearer : opponent;
  const context = predicate.affinities ? `${affinityLabel(fighter)} affinity` :
    `${combatPredicateValue(fighter, predicate.stat)} ${statName(predicate.stat)}`;
  return predicate.subject === 'wearer' ? `with ${context} wearer` : `vs ${context}`;
}
