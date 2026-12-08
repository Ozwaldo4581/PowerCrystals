import { combatEquipmentItems } from './combat-abilities.js';
import { applySharePriceChange, applyShareReduction, deriveShareMarket, quoteSharePriceChange, SHARE_ELEMENTS } from './shares.js';

const rewards = Object.freeze({
  creature: { cardId: 'card_47', amount: 5 },
  equipment: { cardId: 'card_263', amount: 10 },
});

const choiceEffects = Object.freeze({
  creature: { cardId: 'card_175', kind: 'share-loss' },
  equipment: { cardId: 'card_281', kind: 'share-price' },
});

export function hasCombatVictoryShareEffect(cardId) {
  return [...Object.values(rewards), ...Object.values(choiceEffects)].some(effect => effect.cardId === cardId);
}

function victorySource(fighter, stage, cardId) {
  return stage === 'creature' ? fighter : combatEquipmentItems(fighter).find(item => item.instance?.cardId === cardId)?.instance;
}

export function victoryShareChoiceSource(fighter, role, context, stage) {
  const { cardId, kind } = choiceEffects[stage];
  const source = victorySource(fighter, stage, cardId);
  if (fighter.alive && source?.cardId === cardId && !context.effectSuppressed(role, 'victory_effect', stage)) {
    return { kind, sourceCardId: cardId, sourceInstanceId: source.instanceId };
  }
}

export function quoteVictoryShareOptions(state, kind, targetController, defeated) {
  if (kind === 'share-price') {
    const elements = SHARE_ELEMENTS.filter(element => defeated.affinities.includes(element));
    return quoteSharePriceChange(state, 1, 2, elements).map(quote => ({ id: quote.element, ...quote }));
  }
  const shares = state.participants[targetController]?.shares ?? {};
  const highest = Math.max(0, ...SHARE_ELEMENTS.map(element => shares[element] ?? 0));
  if (!highest) return [];
  const market = deriveShareMarket(state);
  return SHARE_ELEMENTS.filter(element => shares[element] === highest).map(element => ({
    id: element, element, quantity: highest, amount: Math.floor(highest * 30 / 100), price: market[element].price,
  }));
}

export function combatShareChangeForOption(decision, option) {
  const { id, battleId, eventIndex, kind, role, controller, targetController, sourceCardId, sourceInstanceId, defeated, options } = decision;
  const { id: optionId, ...outcome } = option;
  return Object.freeze({ type: 'victory_effect', effect: kind, role, controller, targetController,
    sourceCardId, sourceInstanceId, defeated, options, optionId, ...outcome,
    battleId, eventIndex, ...(options.length > 1 && { decisionId: id }) });
}

/** Apply a resolved victory effect to live or projected holdings using the shared market rules. */
export function applyCombatShareChange(state, change) {
  if (change.effect === 'share-price') {
    applySharePriceChange(state, [change]);
  } else if (change.effect === 'share-loss' && change.amount) {
    const { targetController: playerId, element, amount } = change;
    applyShareReduction(state, { playerId, element, after: state.participants[playerId].shares[element] - amount });
  }
}

/** Called only at a surviving combatant's victory checkpoint. */
export function resolveVictoryShareRewards(fighters, role, context, stage) {
  const fighter = fighters[role];
  const element = context.encounter.terrain;
  if (!fighter.alive || !SHARE_ELEMENTS.includes(element)) return;

  const { cardId, amount } = rewards[stage];
  const source = victorySource(fighter, stage, cardId);
  const actual = source?.cardId;
  if (actual !== cardId || context.effectSuppressed?.(role, 'victory_effect', stage)) return;

  if (stage === 'equipment') context.useEquipment?.(source.instanceId);
  context.grantShares(role, element, amount);
  context.emit({ type: 'victory_effect', role, sourceCardId: cardId, effect: 'share-grant', element, amount });
}

/** Apply the same earned units to the authoritative or projected standings. */
export function applyCombatShareGrants(participants, grants = []) {
  let result = participants;
  for (const { controller, element, amount } of grants) {
    const participant = result[controller];
    const shares = { ...participant.shares, [element]: (participant.shares[element] ?? 0) + amount };
    result = { ...result, [controller]: { ...participant, shares } };
  }
  return result;
}

export function combatShareRewardText(event, fighters, cardNameById, actorName) {
  if (!['share-grant', 'share-loss', 'share-price'].includes(event.effect)) return '';
  const fighter = fighters[event.role];
  const name = fighter.cardId === event.sourceCardId ? fighter.cardName :
    cardNameById?.(event.sourceCardId) ?? (event.effect === 'share-price' ? 'Tithe Pike' : 'Victory Coin');
  if (event.effect === 'share-grant') return `${name} earned its controller ${event.amount} ${event.element} shares on victory.`;
  const controller = actorName?.(event.controller) ?? (event.controller === 'player' ? 'Player' : 'Rival');
  const owner = controller === 'You' ? 'Your' : `${controller}’s`;
  if (event.effect === 'share-loss') {
    return `${owner} ${name} destroyed ${event.amount} ${event.element} shares from the opposing controller (${event.quantity} → ${event.quantity - event.amount}) without compensation.`;
  }
  if (event.price === event.priceAfter) return `${owner} ${name} left the ${event.element} share price at the ${event.priceAfter} C minimum.`;
  return `${owner} ${name} reduced the ${event.element} share price from ${event.price} C to ${event.priceAfter} C.`;
}
