import { SHARE_ELEMENTS } from './shares.js';

const rewards = Object.freeze({
  creature: { cardId: 'card_47', amount: 5 },
  equipment: { cardId: 'card_263', amount: 10 },
});

/** Called only at a surviving combatant's victory checkpoint. */
export function resolveVictoryShareRewards(fighters, role, context, stage) {
  const fighter = fighters[role];
  const element = context.encounter.terrain;
  if (!fighter.alive || !SHARE_ELEMENTS.includes(element)) return;

  const { cardId, amount } = rewards[stage];
  const actual = stage === 'creature' ? fighter.cardId : fighter.equipment?.instance?.cardId;
  if (actual !== cardId || context.effectSuppressed?.(role, 'victory_effect', stage)) return;

  context.grantShares(role, element, amount);
  context.emit({ type: 'victory_effect', role, sourceCardId: cardId, effect: 'share-grant', element, amount });
}

/** Apply the same earned units to the authoritative or projected standings. */
export function applyCombatShareGrants(participants, grants = []) {
  let result = participants;
  for (const { controller, element, amount } of grants) {
    const participant = result[controller];
    const shares = { ...participant.shares, [element]: participant.shares[element] + amount };
    result = { ...result, [controller]: { ...participant, shares } };
  }
  return result;
}

export function combatShareRewardText(event, fighters, cardNameById) {
  if (event.effect !== 'share-grant') return '';
  const fighter = fighters[event.role];
  const name = fighter.cardId === event.sourceCardId ? fighter.cardName :
    cardNameById?.(event.sourceCardId) ?? 'Victory Coin';
  return `${name} earned its controller ${event.amount} ${event.element} shares on victory.`;
}
