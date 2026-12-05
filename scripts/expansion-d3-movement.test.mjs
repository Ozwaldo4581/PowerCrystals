import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { applyCreatureRelocation, planCreatureRelocation } from '../creature-movement.js';
import { deriveEconomy } from '../economy.js';
import { checkEquipment } from '../equipment.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { createMatchCard, startingDecks } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { acknowledgeCombat, commitEquipment, completeInvasion, executeTerritoryCommand, PHASES,
  previewTerritoryCommand, summonCreature } from '../rules.js';
import { forkPublic, rivalPublicState } from '../rival-public.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(read('Power_Crystals_Fixed_Decks.json'));
const ordinary = readdirSync(new URL('../assets/', import.meta.url)).filter(name => /^power-crystals-expansion-[a-z]+\.json$/.test(name))
  .flatMap(name => validateExpansionCards(read(`assets/${name}`)));
const { cardsById } = createPlayableCatalog(fixed, { ordinary });
const leaveRngUntouched = () => assert.fail('Pollen Swarm movement requires no gameplay random sample');
const swarm = 'card_221';
const move = (spaceId = 1, target = 2) => ({ kind: 'move', spaceId, target });
const permanentStats = ({ attack, health, maxHealth }) => ({ attack, health, maxHealth });

function place(state, id, owner, cardId, stats = cardsById[cardId]) {
  const definitionStats = permanentStats(stats);
  const creature = { ...definitionStats, instance: createMatchCard(cardId) };
  return Object.assign(state.territories[id], { owner, creature });
}

function setup(actor, { attack = 1, defend = false, defenderAttack = 0, statusId = 'paralysis' } = {}) {
  const opponent = actor === 'player' ? 'rival' : 'player';
  const state = createInitialState();
  Object.assign(state, { phase: PHASES.LANDING, activeParticipant: actor, turnOrder: [actor, opponent],
    hasRolled: true, commandSpaces: [1] });
  state.participants[actor].position = 5;
  state.participants[opponent].position = 8;
  const origin = place(state, 1, actor, swarm, { attack, health: 7, maxHealth: 11 });
  Object.assign(origin, { level: 4, element: 'Air' });
  applyStatus(state, makeStatus(statusId, swarm, 1, opponent, state));
  const destination = state.territories[2];
  destination.element = 'Air';
  if (defend) {
    place(state, 2, opponent, 'card_19', { attack: defenderAttack, health: 40, maxHealth: 40 });
    destination.level = 3;
  }
  return { state, actor, opponent, origin, original: origin.creature, status: origin.status, destination };
}

function finishCombat(state) {
  for (const role of ['invader', 'defender']) {
    assert.equal(state.equipmentDecision.role, role);
    const result = commitEquipment(state, state.equipmentDecision.actor, state.equipmentDecision, null, cardsById, leaveRngUntouched);
    assert(result.ok, result.reason);
  }
  const encounter = state.combatEncounter;
  const result = completeInvasion(state, encounter, { cardsById, rng: leaveRngUntouched });
  assert(result.ok, result.reason);
  assert(!completeInvasion(state, encounter, { cardsById }).ok);
  return state.combatResult;
}

for (const actor of ['player', 'rival']) {
  test(`${actor} moves only a fresh Pollen Swarm copy into a vacancy and can multiply again`, () => {
    const { state, origin, original, status, destination } = setup(actor, { attack: 35 });
    const participant = state.participants[actor];
    participant.crystals = 0;
    const scroll = createMatchCard('card_307');
    participant.hand.push(scroll);
    const recipes = startingDecks(state, fixed.decksById);
    original.temporaryAttack = 99;
    original.temporaryEquipment = scroll;
    original.status = status;
    const before = JSON.stringify(state);
    const logStart = state.log.length;
    const quote = previewTerritoryCommand(state, actor, move(), cardsById);
    assert(quote.ok, quote.reason);
    assert.deepEqual(previewTerritoryCommand(state, actor, move(), cardsById), quote);
    assert.equal(JSON.stringify(state), before);
    assert.equal(quote.movement.retainsOrigin, true);
    assert.deepEqual([quote.before.participants[actor].chains.Air, quote.after.participants[actor].chains.Air], [1, 2]);

    const result = executeTerritoryCommand(state, actor, move(), cardsById, { expected: quote, rng: leaveRngUntouched });
    assert(result.ok, result.reason);
    const { creatureMovement } = result;
    const moving = destination.creature;
    assert.equal(origin.creature, original);
    assert.equal(origin.status, status);
    assert.equal(origin.level, 4);
    assert.equal(origin.creature.temporaryEquipment, scroll);
    assert.deepEqual(moving, { ...permanentStats(original), instance: moving.instance });
    assert.equal(destination.status, undefined);
    assert.equal(destination.owner, actor);
    assert.equal(moving.instance.cardId, swarm);
    assert.notEqual(original.instance.instanceId, moving.instance.instanceId);
    assert.equal(creatureMovement.originalInstance, original.instance);
    assert.equal(creatureMovement.movingInstance, moving.instance);
    assert.deepEqual(state.log.filter(row => row.creatureMovement).map(row => row.creatureMovement), [creatureMovement]);
    assert(!state.log.slice(logStart).some(row => ['summon', 'income', 'status-applied'].includes(row.kind)));
    assert.equal(state.quickAction, null);
    assert.deepEqual(state.participants[actor].hand, [scroll]);
    assert.deepEqual(state.participants[actor].spent, []);
    assert.equal(startingDecks(state), recipes);
    assert.equal(state.boardActionUsed, true);
    assert.deepEqual(deriveEconomy(state), quote.after);
    assert(!executeTerritoryCommand(state, actor, move(), cardsById, { expected: quote }).ok);

    Object.assign(state, { round: 2, boardActionUsed: false, commandSpaces: [2] });
    const later = executeTerritoryCommand(state, actor, move(2, 3), cardsById, { rng: leaveRngUntouched });
    assert(later.ok, later.reason);
    assert.equal(destination.creature, moving);
    assert.equal(later.creatureMovement.originalInstance, moving.instance);
    assert.equal(new Set([original, moving, state.territories[3].creature].map(c => c.instance.instanceId)).size, 3);
    assert.equal(state.log.filter(row => row.creatureMovement).length, 2);
  });

  for (const outcome of ['captured', 'retreat', 'discarded retreat', 'defended']) {
    test(`${actor} keeps Pollen Swarm's original throughout a ${outcome} invasion`, () => {
      const attack = outcome === 'captured' ? 70 : 1;
      const defenderAttack = outcome === 'defended' ? 90 : 0;
      const { state, opponent, original, origin, status, destination } = setup(actor, { attack, defend: true, defenderAttack });
      const defender = destination.creature.instance;
      const participant = state.participants[actor];
      if (outcome === 'discarded retreat') participant.hand = Array.from({ length: 6 }, () => createMatchCard('card_19'));
      const oldHand = [...participant.hand];
      const tokens = Object.values(state.participants).map(p => p.position);
      const preview = previewTerritoryCommand(state, actor, move(), cardsById);
      assert(preview.ok, preview.reason);
      assert.equal(preview.battle.invader.adjacencyAttack, 10);
      assert.equal(preview.battle.setupSnapshot.deployed.find(c => c.cardId === swarm).instanceId, original.instance.instanceId);
      const result = executeTerritoryCommand(state, actor, move(), cardsById, { expected: preview, rng: leaveRngUntouched });
      assert(result.ok, result.reason);
      const { battle } = result;
      const moving = battle.invader.instance;
      assert.equal(battle.invader.controller, actor);
      assert.equal(battle.defender.controller, opponent);
      assert.equal(battle.invader.adjacencyAttack, 10);
      assert.equal(battle.invader.permanentAttack, attack);
      assert.equal(battle.invader.permanentCurrentHealth, 7);
      assert.equal(battle.invader.permanentMaxHealth, 11);
      assert.equal(battle.setupSnapshot.deployed.filter(c => c.cardId === swarm).length, 1);
      assert.equal(battle.movement.originalInstance, original.instance);
      assert.equal(battle.movement.movingInstance, moving);
      assert.notEqual(moving.instanceId, original.instance.instanceId);
      assert.equal(origin.creature, original);
      assert.equal(origin.status, status);
      assert.equal(destination.creature.instance, defender);
      assert.equal(destination.level, 3);
      const settled = finishCombat(state);
      assert.equal(settled.outcome, outcome === 'discarded retreat' ? 'retreat' : outcome);
      assert.equal(settled.toll, null);
      assert.equal(origin.creature, original);
      assert.equal(origin.status, status);
      assert.equal(origin.level, 4);
      assert.equal(destination.level, 3);
      assert.equal(state.quickAction, null);
      assert.deepEqual(Object.values(state.participants).map(p => p.position), tokens);
      if (outcome === 'captured') {
        assert.equal(destination.creature.instance, moving);
        assert.equal(destination.owner, actor);
        assert.deepEqual(state.creatureDeaths.map(death => death.instance), [defender]);
      } else if (outcome === 'defended') {
        assert.equal(destination.creature.instance, defender);
        assert.deepEqual(state.creatureDeaths.map(death => death.instance), [moving]);
      } else {
        const discarded = outcome === 'discarded retreat';
        const returned = discarded ? participant.spent.at(-1) : participant.hand.at(-1);
        assert.equal(settled.returned, discarded ? 'spent' : 'hand');
        assert.equal(settled.returnedCopy.fromInstanceId, moving.instanceId);
        assert.equal(returned.cardId, swarm);
        assert(![original.instance.instanceId, moving.instanceId].includes(returned.instanceId));
        assert.equal(destination.creature.instance, defender);
        assert.equal(state.creatureDeaths.length, 0);
        assert.deepEqual(discarded ? participant.hand : participant.hand.slice(0, -1), oldHand);
      }
      assert(acknowledgeCombat(state, settled));
      assert(!acknowledgeCombat(state, settled));
    });
  }
}

test('structural movement forecasts use detached identities and reject stale and repeated application', () => {
  const { state, actor, origin, opponent } = setup('player', { defend: true, statusId: 'long-march' });
  const publicState = rivalPublicState(state);
  const projection = forkPublic(publicState);
  const before = JSON.stringify(state);
  const plan = planCreatureRelocation(projection, actor, 1, 2, cardsById, 'one-edge');
  const applied = applyCreatureRelocation(projection, plan, { project: true });
  assert(applied.ok, applied.reason);
  assert.match(applied.creature.instance.instanceId, /^projected:movement:/);
  assert.equal(JSON.stringify(state), before);
  assert.equal(projection.log.length, 0);
  assert(!planCreatureRelocation(state, actor, 1, 3, cardsById, 'one-edge').ok);
  assert(!planCreatureRelocation(state, actor, 1, 2, cardsById, 'two-edge').ok);
  assert(planCreatureRelocation(state, actor, 1, 3, cardsById, 'two-edge').ok);
  assert(!planCreatureRelocation(state, actor, 1, 0, cardsById, 'one-edge').ok);
  assert(!planCreatureRelocation(state, opponent, 1, 2, cardsById, 'one-edge').ok);
  const stale = planCreatureRelocation(state, actor, 1, 2, cardsById, 'one-edge');
  state.territories[2].creature.health--;
  assert(!applyCreatureRelocation(state, stale).ok);
  const legal = planCreatureRelocation(state, actor, 1, 2, cardsById, 'one-edge');
  const actual = applyCreatureRelocation(state, legal);
  assert(actual.ok, actual.reason);
  assert(!applyCreatureRelocation(state, legal).ok);
  assert.equal(origin.status.id, 'long-march');
  assert.equal(state.log.filter(entry => entry.creatureMovement).length, 1);
});

test('Pollen Swarm normal placement cannot multiply or equip a scroll', () => {
  const state = createInitialState();
  const actor = 'player', participant = state.participants[actor];
  Object.assign(state, { phase: PHASES.LANDING, activeParticipant: actor, hasRolled: true });
  participant.position = 1;
  const card = createMatchCard(swarm);
  const scroll = createMatchCard('card_307');
  participant.hand = [card, scroll];
  assert.match(checkEquipment(participant, swarm, scroll.instanceId, cardsById, state).reason, /Scroll/);
  const result = summonCreature(state, actor, card.instanceId, cardsById);
  assert(result.ok, result.reason);
  assert.equal(state.territories[1].creature.instance, card);
  assert.deepEqual(permanentStats(state.territories[1].creature), { attack: 1, health: 1, maxHealth: 1 });
  assert.equal(state.log.filter(entry => entry.creatureMovement).length, 0);
});

test('Wind Steed extends Pollen Swarm movement across a special space without a token arrival', () => {
  const { state, actor, original, origin, status } = setup('player');
  const command = { kind: 'activate', spaceId: 3, target: '1/23' };
  state.commandSpaces = [3];
  const steed = place(state, 3, actor, 'card_223').creature;
  const { crystals, position } = state.participants[actor];
  const quoted = previewTerritoryCommand(state, actor, command, cardsById);
  assert(quoted.ok, quoted.reason);
  assert.equal(quoted.cost, 60);
  const result = executeTerritoryCommand(state, actor, command, cardsById, { expected: quoted, rng: leaveRngUntouched });
  assert(result.ok, result.reason);
  assert.equal(state.participants[actor].crystals, crystals - 60);
  assert.equal(state.participants[actor].position, position);
  assert.equal(state.participants[actor].lapsCompleted, 0);
  assert.equal(origin.creature, original);
  assert.equal(origin.status, status);
  assert.equal(state.territories[3].creature, steed);
  assert.deepEqual(permanentStats(state.territories[23].creature), permanentStats(original));
  assert.equal(result.creatureMovement.source.cardId, steed.instance.cardId);
});
