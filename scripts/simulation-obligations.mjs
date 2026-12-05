import assert from 'node:assert/strict';

const sides = ['player', 'rival'];
const spellRecipes = {
  starter_fire_earth: { card_329: 3, card_345: 2, card_354: 3, card_417: 4, card_443: 1 },
  rival_fixed: { card_329: 2, card_345: 1, card_354: 2, card_417: 2, card_443: 1 },
};

export function obligationRecipes({ decksById, cardsById }) {
  return Object.fromEntries(Object.entries(decksById).map(([id, deck]) => {
    const nonSpells = Object.entries(deck.recipe).filter(([cardId]) => cardsById[cardId].kind !== 'spell');
    const recipe = { ...Object.fromEntries(nonSpells), ...spellRecipes[id] };
    assert.equal(Object.values(recipe).reduce((total, quantity) => total + quantity, 0), 50);
    return [id, { ...deck, recipe }];
  }));
}

export function createObligationAudit() {
  let logIndex = 0;
  const queued = new Set();
  const counts = Object.fromEntries(sides.map(id => [id, {
    bankPayments: 0, guardCancellations: 0, liquidations: 0, bankruptcies: 0,
  }]));
  return {
    observe(state) {
      for (const obligation of state.pendingObligations) queued.add(obligation.id);
      for (; logIndex < state.log.length; logIndex++) {
        const { kind, text } = state.log[logIndex];
        const side = /^(Player|Rival)\b/.exec(text)?.[1].toLowerCase();
        if (kind === 'debt' && / paid \d+ C to the bank for /.test(text)) counts[side].bankPayments++;
        if (kind === 'spell' && text.includes('Spell Guard negated the effect.')) counts[side].guardCancellations++;
      }
    },
    result({ stats }) {
      for (const side of sides) {
        counts[side].liquidations = stats[side].liquidations;
        counts[side].bankruptcies = stats[side].bankruptcies;
      }
      return { queuedObligations: queued.size, counts };
    },
  };
}
