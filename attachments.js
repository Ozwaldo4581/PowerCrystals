import { usesPhase40 } from './config.js';
import { checkEquipment, equipmentBonuses } from './equipment.js';
import { turnAllowanceReason } from './turn-allowances.js';

const reject = reason => ({ ok: false, reason });

export function quoteAttachment(state, actor, spaceId, instanceId, cardsById) {
  if (!usesPhase40(state)) return reject('Attachments are unavailable in this match.');
  const spent = turnAllowanceReason(state, 'equipment');
  if (spent) return reject(spent);
  const tile = state.territories[spaceId];
  if (!tile?.creature || tile.owner !== actor) return reject('Choose one of your deployed creatures.');
  const participant = state.participants[actor];
  const instance = participant.hand.find(copy => copy.instanceId === instanceId);
  const card = cardsById[instance?.cardId];
  if (card?.kind !== 'item' || card.itemType === 'Scroll') return reject('Choose a non-scroll item from your hand.');
  const choice = checkEquipment(participant, tile.creature.instance.cardId, instanceId, cardsById, state);
  if (!choice.ok) return choice;
  const { price, equipment: { category, cost } } = choice;
  return { ok: true, spaceId, instance, price, category, cost, bearer: tile.creature.instance,
    displaced: tile.creature.attachment ?? null };
}

export function attachmentOptions(state, actor, cardsById) {
  if (!usesPhase40(state) || turnAllowanceReason(state, 'equipment')) return [];
  const hand = state.participants[actor].hand.filter(({ cardId }) => {
    const card = cardsById[cardId];
    return card?.kind === 'item' && card.itemType !== 'Scroll';
  });
  return Object.entries(state.territories).flatMap(([id, tile]) => tile.owner === actor && tile.creature ?
    hand.map(copy => quoteAttachment(state, actor, Number(id), copy.instanceId, cardsById)).filter(option => option.ok) : []);
}

export function discardAttachment(state, creature) {
  const attachment = creature?.attachment;
  if (!attachment) return;
  state.participants[attachment.owner].spent.push(attachment.instance);
  delete creature.attachment;
}

export function compatibleAttachment(attachment, definition) {
  return Boolean(attachment && !definition?.forbiddenEquipment?.includes(attachment.category));
}

export function asCombatAttachment(attachment) {
  if (!attachment) return null;
  return Object.freeze({ ...attachment, attack: 0, health: 0, cost: 0, carried: true,
    ...equipmentBonuses(attachment.instance.cardId) });
}
