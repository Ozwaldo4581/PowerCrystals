import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { describeLandingCombat, prepareCombat, resolveCombat } from '../combat.js';
import { deriveEconomy } from '../economy.js';
import { checkEquipment } from '../equipment.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { candidates } from '../rival-candidates.js';
import { equipmentPlan, pickRival } from '../rival-evaluator.js';
import { publicBattle, rivalPublicState } from '../rival-public.js';
import { PHASES } from '../rules.js';
import { makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const fixed = validateFixedDecks(read('../Power_Crystals_Fixed_Decks.json'));
const ordinary = [...'abcdefghij'].flatMap(wave => validateExpansionCards(read(`../assets/power-crystals-expansion-${wave}.json`)));
const { cardsById: cards } = createPlayableCatalog(fixed, { ordinary });
const copy = id => expandRecipe({ [id]: 1 })[0];
const spaceId = 3;

function board(visitor, phase = PHASES.LANDING_DECISION) {
  const state = createInitialState();
  Object.assign(state, { activeParticipant: visitor, phase, hasRolled: phase !== PHASES.SPELL,
    lastLanding: { id: 1, visitor, spaceId } });
  state.participants[visitor].position = spaceId;
  for (const actor of ['player', 'rival']) state.participants[actor].crystals = 500;
  return state;
}

function occupy(state, actor, id, stats, position = spaceId) {
  const { attack, health, maxHealth } = cards[id];
  const creature = { instance: copy(id), attack, health, maxHealth, ...stats };
  return Object.assign(state.territories[position], { owner: actor, creature, element: 'Water', level: 5 });
}

function battle(state, id = 'card_16', stats) {
  return publicBattle(describeLandingCombat(state, state.lastLanding, copy(id), { ...cards[id], ...stats }, cards, cards[id].costCrystals));
}

test('Rival equips First strike to prevent Winged Duelist from taking away its attack', () => {
  const state = board('rival');
  occupy(state, 'player', 'card_218');
  const rapier = copy('card_271');
  state.participants.rival.hand = [rapier];
  const encounter = battle(state, 'card_16', { attack: 20 });
  const unequipped = resolveCombat(prepareCombat(encounter));
  assert.equal(unequipped.invader.combatStatus?.id, 'paralysis');
  assert.deepEqual(unequipped.strikes.map(({ role }) => role), ['defender']);

  const choice = equipmentPlan(rivalPublicState(state), encounter, 'invader', cards);
  assert.equal(choice.instanceId, rapier.instanceId);
  const fight = resolveCombat(prepareCombat(encounter, { invader: choice.equipment }));
  assert.deepEqual(fight.strikes.map(({ role }) => role), ['invader']);
  assert.equal(fight.defender.alive, false);
});

test('Rival forecasts a support Flying Claw preventing the opposing counterattack', () => {
  const state = board('rival');
  occupy(state, 'player', 'card_16', { attack: 90, health: 70, maxHealth: 70 });
  const claw = copy('card_31');
  state.participants.rival.hand = [claw];
  const encounter = battle(state);
  const unequipped = resolveCombat(prepareCombat(encounter));
  assert.equal(unequipped.invader.alive, false);

  const choice = equipmentPlan(rivalPublicState(state), encounter, 'invader', cards);
  assert.equal(choice.instanceId, claw.instanceId);
  const live = resolveCombat(prepareCombat(encounter, { invader: choice.equipment }));
  assert.equal(live.invader.alive, true);
  assert.equal(live.defender.combatStatus?.id, 'paralysis');
});

test('Rival passes on a scroll that would inflict lethal Confusion recoil without sampling RNG', () => {
  const state = board('player');
  const tile = occupy(state, 'rival', 'card_16', { attack: 20, health: 10 });
  tile.status = makeStatus('confusion', 'card_226', spaceId, 'player', state);
  const scroll = copy('card_297');
  state.participants.rival.hand = [scroll];
  const encounter = battle(state, 'card_16', { attack: 0, health: 100, maxHealth: 100 });
  const withoutScroll = resolveCombat(prepareCombat(encounter));
  assert.equal(withoutScroll.defender.alive, true);
  const quote = checkEquipment(state.participants.rival, encounter.defender.cardId, scroll.instanceId, cards, state);
  const withScroll = resolveCombat(prepareCombat(encounter, { defender: quote.equipment }));
  assert.equal(withScroll.defender.alive, false);
  assert.equal(withScroll.defeats[0].source.kind, 'combat-recoil');

  const snapshot = rivalPublicState(state);
  const before = structuredClone(snapshot);
  const random = Math.random;
  Math.random = () => assert.fail('Rival forecast sampled match randomness');
  try {
    assert.equal(equipmentPlan(snapshot, encounter, 'defender', cards).instanceId, null);
  } finally {
    Math.random = random;
  }
  assert.deepEqual(snapshot, before);
});

test('Rival spends for reflection when it can save the territory and passes under Bare Knuckles or Paralysis', () => {
  const state = board('player');
  const tile = occupy(state, 'rival', 'card_16', { attack: 0 });
  const pendant = copy('card_265');
  state.participants.rival.hand = [pendant];
  const choose = () => equipmentPlan(rivalPublicState(state), battle(state), 'defender', cards).instanceId;
  assert.equal(choose(), pendant.instanceId);
  tile.status = makeStatus('bare-knuckles', 'card_371', spaceId, 'player', state);
  assert.equal(choose(), null);
  tile.status = makeStatus('paralysis', 'card_418', spaceId, 'player', state);
  assert.equal(choose(), null);
});

test('Rival passes on equipment when Sea Monk would suppress its benefits', () => {
  const state = board('rival');
  const tile = occupy(state, 'player', 'card_139', { health: 50, maxHealth: 50 });
  tile.element = 'Air';
  const rapier = copy('card_271');
  state.participants.rival.hand = [rapier];
  const choose = () => equipmentPlan(rivalPublicState(state), battle(state), 'invader', cards).instanceId;
  assert.equal(choose(), null);
  tile.status = makeStatus('paralysis', 'card_418', spaceId, 'rival', state);
  assert.equal(choose(), rapier.instanceId);
});

test('Rival enumerates Stun Curse and Alchemist using shared legal targeting and ability restrictions', () => {
  const state = board('rival', PHASES.SPELL);
  const stun = copy('card_418');
  state.participants.rival.hand = [stun];
  occupy(state, 'player', 'card_68', {}, 1);
  occupy(state, 'player', 'card_16', { attack: 180 }, 2);
  const options = kind => {
    const snapshot = rivalPublicState(state);
    return [...candidates(snapshot, kind, cards, { economy: deriveEconomy(snapshot) })];
  };
  const targets = options('spell').filter(action => action.instanceId === stun.instanceId).map(action => action.targetId);
  assert.deepEqual(targets, [2]);
  assert.equal(pickRival(rivalPublicState(state), 'spell', cards).targetId, 2);

  Object.assign(state, { phase: PHASES.LANDING, hasRolled: true, commandSpaces: [spaceId] });
  const alchemist = occupy(state, 'rival', 'card_124');
  const activations = () => options('board').filter(action => action.command?.kind === 'activate');
  assert(activations().some(action => action.command.target === 2 && action.quote.cost === 50));
  assert(activations().every(action => action.command.target !== 1));
  alchemist.status = makeStatus('paralysis', 'card_418', spaceId, 'player', state);
  assert.deepEqual(activations(), []);
});
