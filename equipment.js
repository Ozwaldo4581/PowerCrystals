import { ABILITY, hasAbility } from './combat.js';

// Only items whose entire printed effect is supported are eligible.
const EQUIPMENT_BONUSES = {
  card_261: { attack: 0, health: 30 },
  card_286: { attack: 0, health: 20 },
  card_288: { attack: 30, health: 0 },
  card_289: { attack: 20, health: 0 },
  card_308: { attack: 10, health: 10, firstStrike: true },
  card_274: { attack: 0, health: 0, scrollAttack: 30, scrollCriticalAffinities: Object.freeze(['Water', 'Air']) },
};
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
  const bonuses = assist ? { assist: true, attack: card.attack, health: card.maxHealth } :
    EQUIPMENT_BONUSES[card.id];
  if (!bonuses) return { ok: false, reason: 'Not a foundation equipment item.' };
  const forbidden = !assist && cardsById[creatureId]?.forbiddenEquipment.includes(card.itemType);
  const reasons = [];
  if (forbidden) reasons.push(`Forbidden equipment category: ${card.itemType}.`);
  if (participant.crystals < card.costCrystals) reasons.push(`Insufficient crystals: requires ${card.costCrystals} C; you have ${participant.crystals} C.`);
  if (reasons.length) return { ok: false, reason: reasons.join(' ') };
  return { ok: true, equipment: { instance, cost: card.costCrystals, ...bonuses } };
}
