import { ABILITY, INITIATIVE, beforeCombatEquipment, getCreatureAbility, hasAbility, opponentAffinities, opponentStat,
  wearerAffinities } from './combat-abilities.js';
import { equipmentStatModifiers } from './combat-stat-abilities.js';
import { creatureCardUseReason, equipmentSelectionBlockReason } from './status-rule-gates.js';
import { CARD_USE, quoteCardCost } from './card-costs.js';
import { generalCreaturePoolIssue } from './general-creature-pool.js';
import { SHARE_ELEMENTS } from './shares.js';

// Only items whose entire printed effect is supported are eligible.
const elementalShield = affinity => Object.freeze([opponentAffinities(affinity), wearerAffinities(affinity)]);

const EQUIPMENT_BONUSES = {
  card_249: {},
  card_250: { attack: 20, terrainBypass: opponentAffinities('Fire', 'Water') },
  card_251: {},
  card_253: { attack: 20 },
  card_254: { attack: 40 },
  card_255: { attack: 20, terrainBypass: opponentAffinities('Air', 'Earth') },
  card_256: { attack: 40, health: 40 },
  card_257: { scrollRelocation: 50 },
  card_258: { attack: 20, health: 10, returnToHand: true },
  card_259: { physicalImmunity: Object.freeze([opponentStat('permanentAttack', 'atMost', 30)]) },
  card_260: { attack: 30, health: 30 },
  card_261: { health: 30 },
  card_262: { attack: 50 },
  card_263: {},
  card_264: {},
  card_265: { physicalReflection: true },
  card_266: { attack: 30, health: 20 },
  card_267: {},
  card_268: { attack: 30, terrainBypass: true, selfDestructAfterCombat: true },
  card_269: { initiative: INITIATIVE.LAST },
  card_270: { attack: 20 },
  card_271: { attack: 30, firstStrike: true },
  card_272: { physicalImmunity: elementalShield('Earth') },
  card_273: { physicalImmunity: elementalShield('Fire') },
  card_274: { scrollAttack: 30, scrollCriticalAffinities: Object.freeze(['Water', 'Air']) },
  card_277: { scrollAttack: 30, scrollCriticalAffinities: Object.freeze(['Fire', 'Earth']) },
  card_278: { physicalImmunityAll: true },
  card_279: {},
  card_280: { attack: 20, health: 20 },
  card_281: { attack: 20 },
  card_282: { beforeCombatEquipment: beforeCombatEquipment('destroy', { categories: Object.freeze(['Weapon', 'Scroll', 'Tool']) }) },
  card_283: { beforeCombatEquipment: beforeCombatEquipment('destroy', { categories: Object.freeze(['Armor', 'Tool', 'Supporting creature']) }) },
  card_284: { physicalImmunity: Object.freeze([opponentStat('permanentAttack', 'atLeast', 40)]) },
  card_285: { attack: 30, equipmentProtection: true },
  card_286: { health: 20 },
  card_287: { attack: 20, health: 30 },
  card_288: { attack: 30 },
  card_289: { attack: 20 },
  card_291: { health: 20, physicalImmunity: Object.freeze([opponentAffinities('Fire', 'Earth')]) },
  card_292: { attack: 20, physicalCritical: wearerAffinities('Fire', 'Earth') },
  card_293: { temporaryFormId: 'card_293_1' },
  card_294: { attack: 30, health: 10 },
  card_295: {},
  card_296: { affinityOverride: 'Neutral' },
  card_297: { scrollAttack: 50 },
  card_299: { health: 50 },
  card_301: { randomCreatureForm: true },
  card_302: {},
  card_303: { firstStrike: true },
  card_304: { health: 40 },
  card_306: {},
  card_307: { scrollStatus: 'sleep' },
  card_308: { attack: 10, health: 10, firstStrike: true },
  card_309: { scrollImmunity: true, bypassImmunity: true },
  card_310: { scrollAttack: 30, returnToHand: true },
  card_312: { physicalHalfReflection: true },
  card_315: { health: 20, physicalImmunity: Object.freeze([opponentAffinities('Water', 'Air')]) },
  card_316: { attack: 20, physicalCritical: wearerAffinities('Water', 'Air') },
  card_317: { scrollAttack: 30, scrollCriticalWearerAffinities: SHARE_ELEMENTS, equipmentProtection: true },
  card_318: { beforeCombatEquipment: beforeCombatEquipment('steal') },
  card_319: {},
  card_320: { attacksTwice: true },
  card_321: { physicalReduction: true },
  card_322: { attack: 40, health: 10 },
  card_323: { health: 30, equipmentProtection: true },
  card_324: { attack: 30, physicalCritical: opponentStat('permanentMaxHealth', 'atLeast', 40) },
  card_325: { physicalImmunity: elementalShield('Water') },
  card_326: { physicalImmunity: elementalShield('Air') },
};

for (const bonuses of Object.values(EQUIPMENT_BONUSES)) Object.freeze(bonuses);
export function equipmentBonuses(cardId) {
  const bonuses = Object.hasOwn(EQUIPMENT_BONUSES, cardId) ? EQUIPMENT_BONUSES[cardId] : null;
  const statModifiers = equipmentStatModifiers(cardId);
  return statModifiers ? { ...bonuses, statModifiers } : bonuses;
}

// Shared by authoritative commitments, the private picker, and public-information AI.
export function checkEquipment(participant, creatureId, instanceId, cardsById,
  state = { participants: { [participant.id]: participant }, territories: {} }, creatureStatus, attachment) {
  if (instanceId === null) return { ok: true, equipment: null };
  const blocked = equipmentSelectionBlockReason(creatureStatus);
  if (blocked) return { ok: false, reason: blocked };
  const instance = participant.hand.find(copy => copy.instanceId === instanceId);
  if (!instance) return { ok: false, reason: 'Choose a card from your own hand.' };
  const card = cardsById[instance.cardId];
  const supportingCreature = card?.kind === 'creature';
  if (attachment && card?.kind === 'item' && card.itemType !== 'Scroll') {
    return { ok: false, reason: 'This creature is already carrying an item. Choose a legal scroll or creature assist.' };
  }
  const creatureUseReason = supportingCreature && creatureCardUseReason(participant);
  if (creatureUseReason) return { ok: false, reason: creatureUseReason };
  const transfer = supportingCreature && getCreatureAbility(card.id, ABILITY.EQUIPMENT_CREATURE);
  if (supportingCreature && !transfer && !hasAbility(creatureId, ABILITY.CREATURE_ASSIST)) {
    return { ok: false, reason: 'Wrong card type: this combatant does not have Creature assist.' };
  }
  if (!supportingCreature && card?.kind !== 'item') return { ok: false, reason: 'Wrong card type: choose equipment or a legal Creature assist.' };
  // Both types of support use printed stats and bypass deployment requirements.
  const bonuses = supportingCreature ? {
    attack: card.attack, health: card.maxHealth, ...(transfer ? { equipmentCreature: true, ...transfer } : { assist: true }),
  } : equipmentBonuses(card.id);
  if (!bonuses) return { ok: false, reason: 'This equipment is unavailable in this version of the game.' };
  const poolIssue = bonuses.randomCreatureForm && generalCreaturePoolIssue(cardsById);
  if (poolIssue) return { ok: false, reason: poolIssue };
  const forbidden = !supportingCreature && cardsById[creatureId]?.forbiddenEquipment.includes(card.itemType);
  const price = quoteCardCost(state, participant.id, card, cardsById, CARD_USE.EQUIPMENT);
  const { cost } = price;
  const reasons = [];
  if (forbidden) reasons.push(`Forbidden equipment category: ${card.itemType}.`);
  if (participant.crystals < cost) reasons.push(`Insufficient crystals: requires ${cost} C; you have ${participant.crystals} C.`);
  if (reasons.length) return { ok: false, reason: reasons.join(' '), price };
  const category = supportingCreature ? 'Supporting creature' : card.itemType;
  return { ok: true, price, equipment: { instance, cost, category, attack: 0, health: 0, ...bonuses } };
}
