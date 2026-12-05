import { ABILITY, hasAbility, opponentAffinities, opponentStat, wearerAffinities } from './combat-abilities.js';

// Only items whose entire printed effect is supported are eligible.
const elementalShield = affinity => Object.freeze([opponentAffinities(affinity), wearerAffinities(affinity)]);

const EQUIPMENT_BONUSES = {
  card_254: { attack: 40 },
  card_259: { physicalImmunity: Object.freeze([opponentStat('permanentAttack', 'atMost', 30)]) },
  card_260: { attack: 30, health: 30 },
  card_261: { health: 30 },
  card_262: { attack: 50 },
  card_266: { attack: 30, health: 20 },
  card_271: { attack: 30, firstStrike: true },
  card_272: { physicalImmunity: elementalShield('Earth') },
  card_273: { physicalImmunity: elementalShield('Fire') },
  card_274: { scrollAttack: 30, scrollCriticalAffinities: Object.freeze(['Water', 'Air']) },
  card_277: { scrollAttack: 30, scrollCriticalAffinities: Object.freeze(['Fire', 'Earth']) },
  card_280: { attack: 20, health: 20 },
  card_284: { physicalImmunity: Object.freeze([opponentStat('permanentAttack', 'atLeast', 40)]) },
  card_286: { health: 20 },
  card_287: { attack: 20, health: 30 },
  card_288: { attack: 30 },
  card_289: { attack: 20 },
  card_291: { health: 20, physicalImmunity: Object.freeze([opponentAffinities('Fire', 'Earth')]) },
  card_292: { attack: 20, physicalCritical: wearerAffinities('Fire', 'Earth') },
  card_294: { attack: 30, health: 10 },
  card_297: { scrollAttack: 50 },
  card_299: { health: 50 },
  card_304: { health: 40 },
  card_308: { attack: 10, health: 10, firstStrike: true },
  card_315: { health: 20, physicalImmunity: Object.freeze([opponentAffinities('Water', 'Air')]) },
  card_316: { attack: 20, physicalCritical: wearerAffinities('Water', 'Air') },
  card_321: { physicalReduction: true },
  card_322: { attack: 40, health: 10 },
  card_324: { attack: 30, physicalCritical: opponentStat('permanentMaxHealth', 'atLeast', 40) },
  card_325: { physicalImmunity: elementalShield('Water') },
  card_326: { physicalImmunity: elementalShield('Air') },
};

for (const bonuses of Object.values(EQUIPMENT_BONUSES)) Object.freeze(bonuses);
export const equipmentBonuses = cardId => Object.hasOwn(EQUIPMENT_BONUSES, cardId) ? EQUIPMENT_BONUSES[cardId] : null;

// Shared by authoritative commitments, the private picker, and public-information AI.
export function checkEquipment(participant, creatureId, instanceId, cardsById) {
  if (instanceId === null) return { ok: true, equipment: null };
  const instance = participant.hand.find(copy => copy.instanceId === instanceId);
  if (!instance) return { ok: false, reason: 'Choose a card from your own hand.' };
  const card = cardsById[instance.cardId];
  const assist = card?.kind === 'creature';
  if (assist && !hasAbility(creatureId, ABILITY.CREATURE_ASSIST)) {
    return { ok: false, reason: 'Wrong card type: this combatant does not have Creature assist.' };
  }
  if (!assist && card?.kind !== 'item') return { ok: false, reason: 'Wrong card type: choose an equipment item or a legal Creature assist.' };
  // Supports are never deployed: use only printed stats and cost, not abilities or deployment rules.
  const bonuses = assist ? { assist: true, attack: card.attack, health: card.maxHealth } : equipmentBonuses(card.id);
  if (!bonuses) return { ok: false, reason: 'This equipment is unavailable in this version of the game.' };
  const forbidden = !assist && cardsById[creatureId]?.forbiddenEquipment.includes(card.itemType);
  const reasons = [];
  if (forbidden) reasons.push(`Forbidden equipment category: ${card.itemType}.`);
  if (participant.crystals < card.costCrystals) reasons.push(`Insufficient crystals: requires ${card.costCrystals} C; you have ${participant.crystals} C.`);
  if (reasons.length) return { ok: false, reason: reasons.join(' ') };
  return { ok: true, equipment: { instance, cost: card.costCrystals, attack: 0, health: 0, ...bonuses } };
}
