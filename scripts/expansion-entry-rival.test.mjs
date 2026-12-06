import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { cardPriceExplanation, cardPriceLabel } from '../card-price-view.js';
import { resolveNormalEntry } from '../entry-actions.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { pickRival } from '../rival-evaluator.js';
import { rivalPublicState } from '../rival-public.js';
import { checkSummon, executeTerritoryCommand, PHASES } from '../rules.js';
import { makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const fixed = validateFixedDecks(read('../Power_Crystals_Fixed_Decks.json'));
const ordinary = [...'abcdef'].flatMap(wave => validateExpansionCards(read(`../assets/power-crystals-expansion-${wave}.json`)));
const { cardsById } = createPlayableCatalog(fixed, { ordinary });

function landing() {
  return Object.assign(createInitialState(), { activeParticipant: 'rival', turnOrder: ['rival', 'player'],
    phase: PHASES.LANDING, commandSpaces: [2, 3, 7], hasRolled: true });
}

function deploy(state, actor, spaceId, cardId) {
  const definition = cardsById[cardId];
  const [instance] = expandRecipe({ [cardId]: 1 });
  const { attack, health, maxHealth } = definition;
  Object.assign(state.territories[spaceId], { owner: actor, element: 'Earth', creature: { instance, attack, health, maxHealth } });
}

test('Rival only evaluates the new territory for Quick action and shares the live command quote', () => {
  const state = landing();
  const rival = state.participants.rival;
  rival.crystals = 500;
  rival.hand = expandRecipe({ card_16: 1 });
  rival.statuses = [makeStatus('far-command', 'card_439', 'rival', 'rival', state)];
  deploy(state, 'rival', 2, 'card_77');
  deploy(state, 'rival', 3, 'card_16');
  deploy(state, 'rival', 7, 'card_16');
  state.boardActionUsed = true;
  resolveNormalEntry(state, 'rival', 2, cardsById.card_77);
  const before = JSON.stringify(state);
  const publicState = rivalPublicState(state);
  const improve = action => action.type === 'pass' || action.command?.kind === 'improve';
  assert.notEqual(publicState.quickAction, state.quickAction);
  assert.equal(pickRival(publicState, 'board', cardsById), undefined);
  assert.equal(pickRival(publicState, 'quick', cardsById, action => action.command?.kind === 'exchange'), undefined);
  assert.equal(pickRival(publicState, 'quick', cardsById, action => action.command?.spaceId === 3), undefined);
  const action = pickRival(publicState, 'quick', cardsById, improve);
  assert.equal(action.command.spaceId, 2);
  assert.equal(JSON.stringify(state), before);
  assert(executeTerritoryCommand(state, 'rival', action.command, cardsById, { expected: action.quote }).ok);
  assert.equal(state.quickAction, null);
  assert.equal(rival.crystals, 500 - action.quote.cost);
});

test('Rival’s Quick activation candidate respects an opposing deployed Silence Stone', () => {
  const state = landing();
  state.boardActionUsed = true;
  deploy(state, 'rival', 2, 'card_10');
  resolveNormalEntry(state, 'rival', 2, cardsById.card_10);
  const activate = action => action.command?.kind === 'activate';
  const choose = () => pickRival(rivalPublicState(state), 'quick', cardsById, activate);
  assert.equal(choose().quote.cost, 30);
  deploy(state, 'player', 8, 'card_15');
  assert.equal(choose(), undefined);
  Object.assign(state.territories[8], { owner: null, creature: null });
  assert.equal(choose().quote.cost, 30);
});

test('Rival recognizes a legal Free Summons deployment and presents its effective price and sources', () => {
  const state = landing();
  const rival = state.participants.rival;
  rival.position = 2;
  rival.crystals = 0;
  rival.hand = expandRecipe({ card_77: 1 });
  deploy(state, 'player', 8, 'card_26');
  deploy(state, 'player', 9, 'card_101');
  const summon = action => action.type === 'summon';
  assert.equal(pickRival(rivalPublicState(state), 'board', cardsById, summon), undefined);
  rival.statuses = [makeStatus('free-summons', 'card_344', 'rival', 'rival', state)];
  const choice = pickRival(rivalPublicState(state), 'board', cardsById, summon);
  assert.equal(choice.quote.cost, 0);
  const quote = checkSummon(state, 'rival', choice.instanceId, cardsById);
  assert.deepEqual(choice.quote.price, quote.price);
  assert.equal(cardPriceLabel(quote.price, quote.definition.costCrystals), `0 C · printed ${quote.definition.costCrystals} C`);
  assert.match(cardPriceExplanation(quote.price), /Free Summons waives the crystal cost \(space 8/);
});
