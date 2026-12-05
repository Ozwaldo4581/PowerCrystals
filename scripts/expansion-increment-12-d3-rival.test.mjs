import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { describeMovementCombat } from '../combat.js';
import { deriveEconomy } from '../economy.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { createMatchCard } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { candidates } from '../rival-candidates.js';
import { equipmentPlan, forecastCombatChoiceValue, pickRival } from '../rival-evaluator.js';
import { publicBattle, rivalPublicState } from '../rival-public.js';
import { commitSpell, PHASES, previewSpell } from '../rules.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const ordinary = readdirSync(new URL('../assets/', import.meta.url))
  .filter(name => /^power-crystals-expansion-[a-z]+\.json$/.test(name))
  .flatMap(name => validateExpansionCards(read(`assets/${name}`)));
const { cardsById: cards } = createPlayableCatalog(validateFixedDecks(read('Power_Crystals_Fixed_Decks.json')), { ordinary });
const mercenary = 'card_16', pollen = 'card_221', scatter = 'card_257', cart = 'card_341', ambush = 'card_402', nudge = 'card_462';
const noRng = () => assert.fail('Rival forecast sampled live randomness.');

function fixture(phase = PHASES.SPELL) {
  const state = createInitialState();
  Object.assign(state, { phase, activeParticipant: 'rival', turnOrder: ['rival', 'player'] });
  Object.assign(state.participants.rival, { crystals: 2000, position: 6 });
  Object.assign(state.participants.player, { crystals: 2000, position: 18 });
  return state;
}

function creature(cardId, stats = {}) {
  const { attack, health, maxHealth } = cards[cardId];
  return { instance: createMatchCard(cardId), attack, health, maxHealth, ...stats };
}

function place(state, spaceId, controller, cardId, { level = 1, ...stats } = {}) {
  return Object.assign(state.territories[spaceId], { owner: controller, creature: creature(cardId, stats), level });
}

function pureForecast(state, run) {
  const projection = rivalPublicState(state);
  const before = structuredClone([state, projection]);
  const random = Math.random;
  Math.random = noRng;
  let result;
  try {
    result = run(projection);
  } finally {
    Math.random = random;
  }
  assert.deepEqual([state, projection], before);
  return result;
}

function pickSpell(state, cardId, originId, optionId) {
  return pureForecast(state, projection => pickRival(projection, 'spell', cards, action =>
    action.quote?.definition.id === cardId && action.targetId === originId && action.choiceSelection?.optionId === optionId));
}

test('Rival prices Pollen Swarm retaining the original during ordinary movement without allocating a match instance', () => {
  const state = fixture(PHASES.LANDING);
  state.hasRolled = true;
  state.commandSpaces = [2];
  const origin = place(state, 2, 'rival', pollen, { level: 3, attack: 43, health: 19, maxHealth: 27 });
  const pick = () => pureForecast(state, projection => pickRival(projection, 'board', cards, action =>
    action.command?.kind === 'move' && action.command.target === 3));
  const firstId = Number(createMatchCard(pollen).instanceId.split('-').at(-1));
  const pollenMove = pick();
  const nextId = Number(createMatchCard(pollen).instanceId.split('-').at(-1));
  assert.equal(nextId, firstId + 1);
  assert.equal(pollenMove.quote.movement.retainsOrigin, true);
  origin.creature.instance = createMatchCard(mercenary);
  assert.ok(pollenMove.score > pick().score);
});

test('Rival prices Cart Ride with its legal range, retained origin, and public pile count', () => {
  const state = fixture();
  const ride = createMatchCard(cart);
  state.participants.rival.hand = [ride];
  const origin = place(state, 2, 'rival', pollen, { level: 3 });
  place(state, 8, 'player', mercenary);
  const shortPile = pickSpell(state, cart, 2, '4');
  assert.equal(shortPile.quote.cost, 50);
  assert.equal(shortPile.quote.target.movementPlan.movement.retainsOrigin, true);
  assert.equal(pickSpell(state, cart, 2, '3'), undefined);
  assert.equal(pickSpell(state, cart, 8, '10'), undefined);
  state.participants.rival.drawPile = [createMatchCard(mercenary), createMatchCard(nudge)];
  const longerPile = pickSpell(state, cart, 2, '4');
  assert.ok(shortPile.score > longerPile.score);
  state.participants.rival.drawPile.reverse();
  assert.deepEqual(pickSpell(state, cart, 2, '4'), longerPile);
  origin.creature.instance = createMatchCard(mercenary);
  assert.ok(longerPile.score > pickSpell(state, cart, 2, '4').score);
});

test('Rival evaluates Ambush using the actual affordable invader and committed spell and creature costs', () => {
  const state = fixture();
  const [spell, merc, conditioned] = [ambush, mercenary, 'card_2'].map(createMatchCard);
  state.participants.rival.hand = [spell, merc, conditioned];
  place(state, 3, 'player', mercenary, { level: 5, attack: 0, health: 1 });
  state.participants.rival.crystals = 219;
  assert.equal(pickSpell(state, ambush, 3, merc.instanceId), undefined);
  state.participants.rival.crystals = 220;
  const plan = pickSpell(state, ambush, 3, merc.instanceId);
  assert.equal(plan.quote.cost, 180);
  assert.equal(plan.quote.target.deployment.cost, 40);
  assert.equal(plan.quote.target.deployment.instance.instanceId, merc.instanceId);
  assert.ok(plan.score > 0);
  state.participants.rival.crystals = 2000;
  assert.equal(pickSpell(state, ambush, 3, conditioned.instanceId), undefined);
  const result = commitSpell(state, 'rival', plan.instanceId, plan.targetId, cards, undefined,
    { choiceSelection: plan.choiceSelection, rng: noRng });
  assert.ok(result.ok, result.reason);
  assert.equal(state.participants.rival.crystals, 1780);
  assert.equal(state.equipmentDecision.battle.invader.instanceId, merc.instanceId);
});

test('Rival distinguishes caster and combat roles when Nudge sends the opposing creature into its land', () => {
  const state = fixture();
  state.participants.rival.hand = [createMatchCard(nudge)];
  const mover = place(state, 2, 'player', mercenary, { attack: 0, health: 1 });
  place(state, 3, 'rival', mercenary, { level: 5, attack: 50, health: 10 });
  const weakInvader = pickSpell(state, nudge, 2, '3');
  assert.equal(weakInvader.quote.target.movementPlan.movement.controller, 'player');
  assert.equal(pickSpell(state, nudge, 2, '4'), undefined);
  Object.assign(mover.creature, { attack: 100, health: 40 });
  const strongInvader = pickSpell(state, nudge, 2, '3');
  assert.ok(weakInvader.score > strongInvader.score);
  assert.ok(strongInvader.score < 0);
  const view = rivalPublicState(state);
  const legal = [...candidates(view, 'spell', cards, { economy: deriveEconomy(view) })];
  assert.ok(legal.some(action => action.targetId === 3 && action.choiceSelection?.optionId === '2'));
});

test('Rival chooses its own Scroll as Nudge invader during the Player turn', () => {
  const state = fixture();
  state.activeParticipant = 'player';
  state.turnOrder.reverse();
  const spell = createMatchCard(nudge);
  const scroll = createMatchCard(scatter);
  state.participants.player.hand = [spell];
  state.participants.rival.hand = [scroll];
  place(state, 2, 'rival', mercenary, { attack: 0 });
  place(state, 3, 'player', mercenary, { level: 5, attack: 0 });
  const preview = previewSpell(state, 'player', spell.instanceId, 2, cards);
  const choiceSelection = { decisionId: preview.decision.id, optionId: '3' };
  const result = commitSpell(state, 'player', spell.instanceId, 2, cards, undefined, { choiceSelection, rng: noRng });
  assert.ok(result.ok, result.reason);
  const plan = pureForecast(state, projection => {
    assert.equal(projection.activeParticipant, 'player');
    assert.equal(projection.equipmentDecision.actor, 'rival');
    assert.equal(projection.equipmentDecision.battle.spellCombat.caster, 'player');
    return pickRival(projection, 'equipment', cards);
  });
  assert.equal(plan.instanceId, scroll.instanceId);
});

test('Rival enumerates relocation destinations uniformly inside a reached chance branch', () => {
  const outcomes = [20, 80];
  for (const [controller, expected] of [['player', 30], ['rival', 35]]) {
    const value = forecastCombatChoiceValue(({ checkChance, chooseCombatOption, chooseRelocationSpace }) => {
      if (!checkChance(50)) return 0;
      const result = chooseRelocationSpace(outcomes);
      return result + chooseCombatOption({ controller, options: [{ id: 10 }, { id: 20 }] });
    }, score => score);
    assert.equal(value, expected);
  }
});

test('Rival prefers Scatter Scroll with valuable relocation capture and passes when reflection preserves the defender', () => {
  const state = fixture();
  const scroll = createMatchCard(scatter);
  state.participants.rival.hand = [scroll];
  const defender = place(state, 3, 'player', mercenary, { level: 5, attack: 0 });
  const invader = creature(mercenary, { attack: 0 });
  const forecast = () => pureForecast(state, projection => {
    const battle = publicBattle(describeMovementCombat(state, 2, 3, 'rival', invader, cards));
    return equipmentPlan(projection, battle, 'invader', cards);
  });
  const open = forecast();
  assert.equal(open.instanceId, scroll.instanceId);
  defender.creature.instance = createMatchCard('card_32');
  const reflected = forecast();
  assert.equal(reflected.instanceId, null);
  assert.ok(open.score > reflected.score);
  defender.creature.instance = createMatchCard(mercenary);
  for (const [spaceId, tile] of Object.entries(state.territories)) {
    if (!tile.creature) place(state, Number(spaceId), 'player', mercenary, { attack: 0 });
  }
  assert.equal(forecast().instanceId, null);
});
