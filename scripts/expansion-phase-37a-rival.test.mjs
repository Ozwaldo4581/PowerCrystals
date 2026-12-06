import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { validateFixedDecks } from '../fixed-decks.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { pickRival } from '../rival-evaluator.js';
import { rivalPublicState } from '../rival-public.js';
import { canEndTurn, checkSummon, chooseTurnOrder, commitRoll, commitSpell, executeTerritoryCommand,
  passPostMovement, passSpell, PHASES, stepMovement, summonCreature } from '../rules.js';
import { createInitialState } from '../state.js';

const assets = new URL('../assets/', import.meta.url);
const read = file => JSON.parse(readFileSync(new URL(file, assets), 'utf8'));
const fixed = validateFixedDecks(read('../Power_Crystals_Fixed_Decks.json'));
const ordinary = readdirSync(assets).filter(file => /^power-crystals-expansion-[a-z]+\.json$/.test(file)).sort()
  .flatMap(file => validateExpansionCards(read(file)));
const { cardsById: cards } = createPlayableCatalog(fixed, { ordinary });
const actor = 'rival';
const copy = (cardId, instanceId) => ({ cardId, instanceId });
const pick = (state, kind = 'post-movement') => pickRival(rivalPublicState(state), kind, cards);

function fixture(crystals, hand) {
  const state = createInitialState({ postMovementActions: true });
  chooseTurnOrder(state, () => .9);
  Object.assign(state.participants[actor], { crystals, hand });
  assert(passSpell(state, actor).ok);
  return state;
}

function land(state) {
  assert(commitRoll(state, actor, () => 0).ok);
  assert(stepMovement(state).ok);
  assert.equal(state.phase, PHASES.POST_MOVE);
}

function occupy(state, spaceId, instance, level = 1) {
  const { attack, health, maxHealth } = cards[instance.cardId];
  Object.assign(state.territories[spaceId], { owner: actor, level, creature: { instance, attack, health, maxHealth } });
}

function cast(state, action) {
  assert(commitSpell(state, actor, action.instanceId, action.targetId, cards).ok);
}

test('Rival deploys before a spell whose value rises with territory ownership', t => {
  t.mock.method(Math, 'random', () => assert.fail('The Rival forecast sampled gameplay randomness.'));
  const rat = copy('card_18', 'rat');
  const harvest = copy('card_369', 'harvest');
  const state = fixture(400, [rat, harvest]);
  land(state);
  const { rival, player } = state.participants;
  rival.drawPile.push(copy('card_16', 'private-rival'));
  player.drawPile.push(copy('card_409', 'private-player'));
  const snapshot = structuredClone(state);
  const projected = rivalPublicState(state);

  assert.equal(pick(state, 'spell').type, 'pass');
  const first = pick(state);
  assert.equal(first.type, 'summon');
  assert.deepEqual(first, pick(state));
  assert.deepEqual(state, snapshot);
  player.drawPile[0] = copy('card_16', 'different-private-player');
  assert.deepEqual(rivalPublicState(state), projected);
  assert.deepEqual(pick(state), first);

  assert(summonCreature(state, actor, first.instanceId, cards, first.discardInstanceIds, first.quote).ok);
  const second = pick(state);
  assert.equal(second.type, 'spell');
  assert.equal(second.instanceId, harvest.instanceId);
  cast(state, second);
  assert.equal(rival.crystals, 430);
  assert.equal(state.territories[1].creature.instance, rat);
  assert.equal(pick(state).type, 'pass');
  assert(canEndTurn(state, actor, cards));
});

test('Rival casts a wallet spell to fund its ordinary summon', () => {
  const mercenary = copy('card_16', 'mercenary');
  const harvest = copy('card_369', 'harvest');
  const state = fixture(25, [mercenary, harvest]);
  occupy(state, 10, copy('card_18', 'guard'));
  land(state);

  assert.equal(checkSummon(state, actor, mercenary.instanceId, cards).ok, false);
  const first = pick(state);
  assert.equal(first.type, 'spell');
  assert.equal(first.instanceId, harvest.instanceId);
  cast(state, first);
  assert.equal(state.participants.rival.crystals, 55);

  const second = pick(state);
  assert.equal(second.type, 'summon');
  assert.equal(second.instanceId, mercenary.instanceId);
  assert(summonCreature(state, actor, second.instanceId, cards, second.discardInstanceIds, second.quote).ok);
  assert.equal(state.participants.rival.crystals, 15);
  assert(canEndTurn(state, actor, cards));
});

test('Rival forecasts an upgrade before a more valuable immediate spell', () => {
  const state = fixture(400, [copy('card_366', 'income')]);
  occupy(state, 1, copy('card_16', 'guard'), 2);
  land(state);

  const spell = pick(state, 'spell');
  const command = pick(state, 'board');
  assert.equal(spell.type, 'spell');
  assert.equal(command.type, 'command');
  assert(spell.score > command.score);
  assert.deepEqual(pick(state), command);
  assert.deepEqual(command.command, { kind: 'improve', spaceId: 1, target: 3 });
  assert(executeTerritoryCommand(state, actor, command.command, cards).ok);
  assert.equal(pick(state).type, 'spell');
});

test('Rival passes an unfavorable optional choice only while its turn is open', () => {
  const state = fixture(100, [copy('card_369', 'harvest')]);
  land(state);
  assert.equal(pick(state).type, 'pass');
  assert(passPostMovement(state, actor, cards).ok);
  assert.equal(pick(state), undefined);
  assert(canEndTurn(state, actor, cards));
});
