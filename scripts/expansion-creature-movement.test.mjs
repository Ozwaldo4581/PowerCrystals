import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ABILITY, hasAbility } from '../combat-abilities.js';
import { expandRecipe } from '../opening-deal.js';
import { creatureMovementActivationOptions } from '../creature-movement.js';
import { acknowledgeCombat, checkSpell, commitEquipment, commitSpell, completeInvasion,
  creatureMovementTargets, executeTerritoryCommand, PHASES, previewSpell, previewTerritoryCommand } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const cards = Object.fromEntries(['../Power_Crystals_Fixed_Decks.json',
  ...['a', 'b', 'c', 'd', 'e'].map(wave => `../assets/power-crystals-expansion-${wave}.json`)]
  .flatMap(path => read(path).cards.map(card => [card.id, card])));
const copy = cardId => expandRecipe({ [cardId]: 1 })[0];
const noRng = () => { throw new Error('This action has no random choice.'); };
const opponent = actor => actor === 'player' ? 'rival' : 'player';

function fixture(actor, origin = 1) {
  const state = createInitialState();
  state.activeParticipant = actor;
  state.turnOrder = [actor, opponent(actor)];
  state.phase = PHASES.LANDING;
  state.hasRolled = true;
  state.commandSpaces = [origin];
  state.participants[actor].crystals = 500;
  state.participants[actor].position = origin;
  return state;
}

function deploy(state, owner, id, cardId, stats = {}) {
  const { attack, health, maxHealth } = cards[cardId];
  const creature = { instance: copy(cardId), attack, health, maxHealth, ...stats };
  Object.assign(state.territories[id], { owner, creature });
  return creature;
}

function spellInHand(state, actor, cardId) {
  state.phase = PHASES.SPELL;
  state.hasRolled = false;
  const instance = copy(cardId);
  state.participants[actor].hand.push(instance);
  return instance;
}

function commit(state, actor, spell, target, rng = noRng) {
  const quote = previewSpell(state, actor, spell.instanceId, target, cards);
  assert.equal(quote.ok, true, quote.reason);
  const result = commitSpell(state, actor, spell.instanceId, target, cards, quote, { rng });
  assert.equal(result.ok, true, result.reason);
  return result;
}

function status(state, id, space, actor) {
  applyStatus(state, makeStatus(id, 'fixture', space, actor, state));
}

const move = (spaceId, target) => ({ kind: 'move', spaceId, target });
const activate = (spaceId, target) => ({ kind: 'activate', spaceId, target });

function resolveBattle(state, actor) {
  assert.equal(commitEquipment(state, actor, state.equipmentDecision, null, cards, noRng).ok, true);
  const result = commitEquipment(state, opponent(actor), state.equipmentDecision, null, cards, noRng);
  assert.equal(result.ok, true, result.reason);
  const settled = completeInvasion(state, result.encounter);
  assert.equal(settled.ok, true);
  assert.equal(settled.toll, null);
  assert.equal(state.tollObligation, null);
  assert.equal(completeInvasion(state, result.encounter).ok, false);
  return state.combatResult;
}

for (const actor of ['player', 'rival']) {
  const enemy = opponent(actor);
  for (const [id, distant, excluded] of [['card_150', 15, 14], ['card_157', 13, 14],
    ['card_207', 14, 13], ['card_237', 14, 13]]) {
    test(`${actor}: ${cards[id].name} adds its vacant range without losing ordinary adjacent moves`, () => {
      const state = fixture(actor);
      const creature = deploy(state, actor, 1, id, { attack: 55, health: 12 });
      state.territories[1].level = 4;
      if (id === 'card_150') deploy(state, enemy, excluded, 'card_16');
      status(state, 'heavy-toll', 1, actor);
      const options = creatureMovementTargets(state, actor, 1, cards);
      assert.equal(options.find(option => option.id === 2).ok, true);
      assert.equal(options.find(option => option.id === 0).ok, false);
      assert.equal(options.find(option => option.id === excluded).ok, false);
      assert.equal(options.find(option => option.id === distant).ok, true);
      assert.equal(previewTerritoryCommand(state, actor, move(1, excluded), cards).ok, false);
      if (id === 'card_237') {
        state.territories[2].element = 'Earth';
        assert.match(previewTerritoryCommand(state, actor, move(1, 2), cards).reason, /cannot occupy Earth terrain/);
      }
      const result = executeTerritoryCommand(state, actor, move(1, distant), cards);
      assert.equal(result.ok, true, result.reason);
      assert.deepEqual(state.territories[1], { owner: null, element: 'Fire', level: 1, baseValue: 100, creature: null });
      assert.deepEqual(state.territories[distant].creature, creature);
      assert.equal(state.territories[distant].status, undefined);
      assert.equal(state.participants[actor].crystals, 500);
      assert.equal(state.participants[actor].position, 1);
      assert.equal(state.boardActionUsed, true);
      assert(!state.commandSpaces.includes(1));
      assert.equal(executeTerritoryCommand(state, actor, move(1, distant), cards).ok, false);
    });
  }

  test(`${actor}: a still-legal movement destination change invalidates the quoted outcome`, () => {
    const state = fixture(actor);
    const mover = deploy(state, actor, 1, 'card_16');
    const command = move(1, 2);
    const expected = previewTerritoryCommand(state, actor, command, cards);
    assert.equal(expected.ok, true);
    const defender = deploy(state, enemy, 2, 'card_16');
    assert.match(executeTerritoryCommand(state, actor, command, cards, { expected }).reason, /changed/);
    assert.equal(state.territories[1].creature, mover);
    assert.equal(state.territories[2].creature, defender);
    assert.equal(state.boardActionUsed, false);
    const fresh = previewTerritoryCommand(state, actor, command, cards);
    assert.equal(fresh.ok, true);
    assert.equal(executeTerritoryCommand(state, actor, command, cards, { expected: fresh }).ok, true);
    assert.equal(state.equipmentDecision.battle.originId, 1);
  });

  test(`${actor}: Raven Monk invades remote enemy Air, using normal combat without a landing toll`, () => {
    const state = fixture(actor);
    const monk = deploy(state, actor, 1, 'card_231', { attack: 150 });
    deploy(state, enemy, 13, 'card_16');
    deploy(state, enemy, 14, 'card_16');
    state.territories[14].level = 3;
    status(state, 'safe-haven', 14, enemy);
    assert.match(previewTerritoryCommand(state, actor, move(1, 14), cards).reason, /Safe Haven/);
    delete state.territories[14].status;
    status(state, 'truce', actor, actor);
    assert.match(previewTerritoryCommand(state, actor, move(1, 14), cards).reason, /Truce/);
    state.participants[actor].status = null;
    assert.equal(previewTerritoryCommand(state, actor, move(1, 13), cards).ok, false);
    assert.equal(previewTerritoryCommand(state, actor, move(1, 19), cards).ok, false);
    assert.equal(previewTerritoryCommand(state, actor, move(1, 14), cards).battle.originId, 1);
    assert.equal(executeTerritoryCommand(state, actor, move(1, 14), cards).ok, true);
    assert.equal(state.territories[1].creature, null);
    const result = resolveBattle(state, actor);
    assert.equal(result.outcome, 'captured');
    assert.deepEqual(result.fight.attackOrder, ['invader', 'defender']);
    assert.equal(state.territories[14].creature.instance, monk.instance);
    assert.equal(state.territories[14].owner, actor);
    assert.equal(state.territories[14].level, 3);
    assert.equal(state.participants[actor].position, 1);
    assert.equal(state.participants[actor].crystals, 500);
    assert.equal(acknowledgeCombat(state, result), true);
    assert.equal(state.phase, PHASES.LANDING);
  });

  test(`${actor}: Long March permits vacant destinations for the next legal command, then clears`, () => {
    const state = fixture(actor, 5);
    deploy(state, actor, 5, 'card_16');
    deploy(state, enemy, 20, 'card_16');
    const spell = spellInHand(state, actor, 'card_457');
    commit(state, actor, spell, 5);
    assert.equal(state.territories[5].status.id, 'long-march');
    assert.equal(state.territories[5].status.expiry.kind, 'persistent');
    assert.equal(state.boardActionUsed, false);
    assert.equal(state.participants[actor].crystals, 480);
    state.phase = PHASES.LANDING;
    state.hasRolled = true;
    assert.equal(previewTerritoryCommand(state, actor, move(5, 6), cards).ok, false);
    assert.equal(previewTerritoryCommand(state, actor, move(5, 20), cards).ok, false);
    assert.equal(executeTerritoryCommand(state, actor, move(5, 7), cards).ok, true);
    assert.equal(state.territories[5].status, undefined);
    assert.equal(state.territories[7].status, undefined);
    assert.equal(state.participants[actor].position, 5);
  });

  test(`${actor}: Long March cannot move a Defensive creature or target a protected Lynx`, () => {
    const state = fixture(actor);
    deploy(state, actor, 1, 'card_72');
    deploy(state, actor, 2, 'card_150');
    const spell = spellInHand(state, actor, 'card_457');
    assert.match(previewSpell(state, actor, spell.instanceId, 2, cards).reason, /cannot be selected/);
    commit(state, actor, spell, 1);
    state.phase = PHASES.LANDING;
    assert.match(previewTerritoryCommand(state, actor, move(1, 15), cards).reason, /Defensive/);
    assert.equal(previewTerritoryCommand(state, actor, activate(1, 15), cards).ok, false);
  });

  test(`${actor}: Wind Steed moves another owned creature two edges across Base for the printed activation cost`, () => {
    const state = fixture(actor, 9);
    deploy(state, actor, 9, 'card_223');
    const mover = deploy(state, actor, 23, 'card_16', { health: 17 });
    deploy(state, actor, 2, 'card_150');
    deploy(state, actor, 10, 'card_16');
    deploy(state, enemy, 21, 'card_16');
    state.territories[23].level = 3;
    status(state, 'heavy-toll', 23, actor);
    status(state, 'safe-haven', 21, enemy);
    const options = creatureMovementActivationOptions(state, actor, 9, cards);
    assert(options.some(option => option.id === '23/1'));
    assert(options.every(option => !option.id.startsWith('2/')));
    assert.match(previewTerritoryCommand(state, actor, activate(9, '23/21'), cards).reason, /Safe Haven/);
    assert.match(previewTerritoryCommand(state, actor, activate(9, '23/22'), cards).reason, /two circuit edges/);
    assert.match(previewTerritoryCommand(state, actor, activate(9, '2/0'), cards).reason, /cannot be selected/);
    assert.match(previewTerritoryCommand(state, actor, activate(9, '10/12'), cards).reason, /special spaces/);
    assert.match(previewTerritoryCommand(state, actor, activate(9, '21/23'), cards).reason, /your occupied territories/);
    state.participants[actor].crystals = 59;
    assert.equal(executeTerritoryCommand(state, actor, activate(9, '23/1'), cards).ok, false);
    state.participants[actor].crystals = 60;
    const command = activate(9, '23/1');
    const quote = previewTerritoryCommand(state, actor, command, cards);
    assert.equal(quote.ok, true, quote.reason);
    assert.equal(quote.cost, 60);
    assert.equal(executeTerritoryCommand(state, actor, command, cards).ok, true);
    assert.equal(executeTerritoryCommand(state, actor, command, cards).ok, false);
    assert.equal(state.participants[actor].crystals, 0);
    assert.equal(state.participants[actor].position, 9);
    assert.equal(state.territories[9].creature.instance.cardId, 'card_223');
    assert.equal(state.territories[23].creature, null);
    assert.equal(state.territories[23].level, 1);
    assert.equal(state.territories[23].status, undefined);
    assert.deepEqual(state.territories[1].creature, mover);
    assert.equal(state.boardActionUsed, true);
  });

  test(`${actor}: a surviving Wind Steed mover returns to hand when its invasion fails`, () => {
    const state = fixture(actor, 9);
    deploy(state, actor, 9, 'card_223');
    const mover = deploy(state, actor, 5, 'card_16', { attack: 1, health: 40 });
    deploy(state, enemy, 7, 'card_16', { attack: 1 });
    const command = activate(9, '5/7');
    assert.equal(previewTerritoryCommand(state, actor, command, cards).battle.originId, 5);
    assert.equal(executeTerritoryCommand(state, actor, command, cards).ok, true);
    const result = resolveBattle(state, actor);
    assert.equal(result.outcome, 'retreat');
    assert.equal(state.territories[5].creature, null);
    assert.equal(state.territories[7].owner, enemy);
    const returned = state.participants[actor].hand.at(-1);
    assert.equal(returned.cardId, mover.instance.cardId);
    assert.notEqual(returned.instanceId, mover.instance.instanceId);
    assert.equal(state.participants[actor].position, 9);
    assert.equal(state.participants[actor].crystals, 440);
    assert.equal(acknowledgeCombat(state, result), true);
    assert.equal(state.boardActionUsed, true);
  });

  test(`${actor}: Swap Allies exchanges allied board creatures once and returns the same spell to its draw pile`, () => {
    const state = fixture(actor);
    const first = deploy(state, actor, 1, 'card_16', { attack: 63, health: 10 });
    const second = deploy(state, actor, 13, 'card_157', { attack: 26, health: 22 });
    deploy(state, actor, 14, 'card_16');
    deploy(state, actor, 17, 'card_150');
    deploy(state, enemy, 15, 'card_16');
    state.territories[1].level = 4;
    state.territories[13].level = 3;
    status(state, 'terrain-bond', 1, actor);
    status(state, 'heavy-toll', 13, actor);
    const spell = spellInHand(state, actor, 'card_437');
    const drawPile = [copy('card_16'), copy('card_18')];
    state.participants[actor].drawPile.push(...drawPile);
    const choice = checkSpell(state, actor, spell.instanceId, cards);
    assert(choice.targets.some(target => target.id === '1/13'));
    assert(choice.targets.every(target => !['13/14', '1/15', '1/17'].includes(target.id)));
    assert.match(previewSpell(state, actor, spell.instanceId, '13/14', cards).reason, /cannot occupy Air terrain/);
    const old = previewSpell(state, actor, spell.instanceId, '1/13', cards);
    state.territories[13].creature.health--;
    assert.equal(commitSpell(state, actor, spell.instanceId, '1/13', cards, old, { rng: noRng }).ok, false);
    assert.equal(state.participants[actor].crystals, 500);
    commit(state, actor, spell, '1/13', () => 0.5);
    assert.equal(commitSpell(state, actor, spell.instanceId, '1/13', cards, undefined, { rng: noRng }).ok, false);
    assert.deepEqual(state.territories[13].creature, first);
    assert.deepEqual(state.territories[1].creature, second);
    assert.deepEqual([state.territories[1].level, state.territories[13].level], [4, 3]);
    assert.deepEqual([state.territories[1].status, state.territories[13].status], [undefined, undefined]);
    assert.deepEqual(state.participants[actor].drawPile, [drawPile[0], spell, drawPile[1]]);
    assert(!state.participants[actor].spent.includes(spell));
    assert.equal(state.participants[actor].crystals, 470);
    assert.equal(state.boardActionUsed, false);
    assert.equal(state.phase, PHASES.MOVE);
  });
}

test('Expanded movers retain their printed supporting and combat abilities', () => {
  assert(hasAbility('card_157', ABILITY.CREATURE_ASSIST));
  assert(hasAbility('card_231', ABILITY.FIRST_STRIKE));
  assert(hasAbility('card_231', ABILITY.SCROLL_CRITICAL));
  assert(hasAbility('card_237', ABILITY.FIRST_STRIKE));
});
