import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { pickRival } from '../rival-evaluator.js';
import { rivalPublicState } from '../rival-public.js';
import { chooseMovementDirection, commitRoll, commitSpell, PHASES, previewSpell, previewTerritoryCommand, stepMovement } from '../rules.js';
import { makeStatus, statusAtProjectedRoll } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(read('../Power_Crystals_Fixed_Decks.json'));
const ordinary = [...validateExpansionCards(read('../assets/power-crystals-expansion-e.json')),
  ...validateExpansionCards(read('../assets/power-crystals-expansion-b.json')).filter(card => card.id === 'card_87')];
const { cardsById } = createPlayableCatalog(fixed, { ordinary });

function fixture(phase = PHASES.SPELL) {
  return Object.assign(createInitialState(), { phase, activeParticipant: 'rival', turnOrder: ['rival', 'player'] });
}

function place(state, space, owner, cardId, health = cardsById[cardId].health) {
  const { attack, maxHealth } = cardsById[cardId];
  const [instance] = expandRecipe({ [cardId]: 1 });
  return Object.assign(state.territories[space], { owner, creature: { instance, attack, health, maxHealth } });
}

test('Rival forecasts a zero-result Base arrival as an immediate path to victory', () => {
  const state = fixture();
  const rival = state.participants.rival;
  rival.crystals = 5200;
  rival.hand = expandRecipe({ card_388: 1 });
  const before = JSON.stringify(state);
  const choice = pickRival(rivalPublicState(state), 'spell', cardsById);
  assert.deepEqual([choice.type, choice.quote.definition.id, choice.targetId], ['spell', 'card_388', 'rival']);
  assert.equal(JSON.stringify(state), before);
});

test('Rival compares tied transportation destinations using projected checkpoint arrival', () => {
  const state = fixture();
  const rival = state.participants.rival;
  rival.position = 9;
  rival.hand = expandRecipe({ card_463: 1 });
  const choice = pickRival(rivalPublicState(state), 'spell', cardsById, action => action.type === 'spell');
  assert.deepEqual([choice.quote.definition.id, choice.targetId], ['card_463', 6]);
  assert.deepEqual([rival.position, rival.crystals, rival.checkpoints.A], [9, 200, false]);
});

test('Rival evaluates Base Recall after movement using the shared discard quote without touching live state', () => {
  const state = fixture(PHASES.SECOND_SPELL);
  state.hasRolled = true;
  state.boardActionUsed = true;
  const rival = state.participants.rival;
  const [recall, discard] = expandRecipe({ card_480: 1, card_94: 1 });
  Object.assign(rival, { position: 4, crystals: 5500, hand: [recall, discard] });
  const before = JSON.stringify(state);

  const choice = pickRival(rivalPublicState(state), 'spell', cardsById);
  assert.deepEqual([choice.type, choice.instanceId, choice.targetId, choice.discardInstanceIds],
    ['spell', recall.instanceId, 'rival', [discard.instanceId]]);
  assert.equal(JSON.stringify(state), before);

  const quote = previewSpell(state, 'rival', choice.instanceId, choice.targetId, cardsById, choice.discardInstanceIds);
  assert.equal(quote.cost, choice.quote.cost);
  const result = commitSpell(state, 'rival', recall.instanceId, 'rival', cardsById, quote,
    { rng: () => assert.fail('Base Recall should not sample RNG.') });
  assert(result.ok);
  assert.deepEqual([state.matchResult?.winner, rival.position, rival.crystals, state.hasRolled, state.boardActionUsed],
    ['rival', 0, 5420, true, true]);
  assert.deepEqual(rival.spent, [recall, discard]);
});

test('Projected roll timing skips the completed movement window without consuming a next-roll status', () => {
  const state = fixture(PHASES.SECOND_SPELL);
  const nextRoll = makeStatus('roll-one', 'card_389', 'rival', 'rival', state);
  const endingNow = { ...nextRoll, expiry: { kind: 'phase', participant: 'rival', round: 1, phase: PHASES.SECOND_SPELL } };
  assert.strictEqual(statusAtProjectedRoll(state, 'rival', endingNow), endingNow);
  assert.equal(statusAtProjectedRoll(state, 'rival', endingNow, 0, true), null);
  assert.strictEqual(statusAtProjectedRoll(state, 'rival', nextRoll, 0, true), nextRoll);
  assert.equal(statusAtProjectedRoll(state, 'rival', nextRoll, 1, true), null);
});

test('Rival picks a legal direction that avoids Water Horse and gains a checkpoint', () => {
  const state = fixture(PHASES.MOVE);
  const rival = state.participants.rival;
  rival.position = 7;
  rival.statuses = [makeStatus('direction-choice', 'card_10', 'rival', 'player', state)];
  place(state, 8, 'player', 'card_126');
  assert.equal(commitRoll(state, 'rival', () => .34).value, 3);
  const choice = pickRival(rivalPublicState(state), 'direction', cardsById);
  assert.equal(choice.direction, 'counterclockwise');
  assert.deepEqual(chooseMovementDirection(state, 'rival', choice.direction).path, [6, 5, 4]);
  while (state.movement) stepMovement(state);
  assert.deepEqual([rival.position, rival.crystals, rival.direction], [4, 250, 'clockwise']);
});

test('Rival finds a remote ability target with the shared legality and cost quote', () => {
  const state = fixture(PHASES.LANDING);
  const rival = state.participants.rival;
  rival.position = 7;
  rival.crystals = 30;
  place(state, 4, 'rival', 'card_202');
  place(state, 8, 'player', 'card_94', 10);
  place(state, 9, 'player', 'card_94', 10).status = makeStatus('land-ward', 'card_405', 9, 'player', state);
  const activate = action => action.command?.kind === 'activate';
  assert.equal(pickRival(rivalPublicState(state), 'board', cardsById, activate), undefined);
  rival.statuses = [makeStatus('far-command', 'card_439', 'rival', 'rival', state)];
  const choice = pickRival(rivalPublicState(state), 'board', cardsById, activate);
  assert.deepEqual(choice.command, { kind: 'activate', spaceId: 4, target: 8 });
  assert.equal(previewTerritoryCommand(state, 'rival', choice.command, cardsById).cost, 30);
  assert.deepEqual([rival.crystals, state.territories[8].creature.health], [30, 10]);
});

test('Rival values Long March when a distant vacancy can extend a strong chain', () => {
  const state = fixture();
  state.participants.rival.position = 0;
  state.participants.rival.hand = expandRecipe({ card_457: 1 });
  for (const space of [1, 3, 5, 10, 15]) place(state, space, 'rival', 'card_94');
  const choice = pickRival(rivalPublicState(state), 'spell', cardsById);
  assert.deepEqual([choice.type, choice.quote.definition.id, choice.targetId], ['spell', 'card_457', 3]);
  assert.ok(choice.score > 0);
  assert.equal(state.territories[3].status, undefined);
});

test('Rival values Queen Bee’s known card creation without adding a live card during evaluation', () => {
  const state = fixture(PHASES.LANDING);
  state.commandSpaces = [1];
  state.participants.rival.crystals = 75;
  place(state, 1, 'rival', 'card_86');
  const choice = pickRival(rivalPublicState(state), 'board', cardsById,
    action => action.type === 'pass' || action.command?.kind === 'activate');
  assert.equal(choice.command.kind, 'activate');
  assert.equal(choice.quote.effectResult.created, 1);
  assert.deepEqual(state.participants.rival.hand, []);
});
