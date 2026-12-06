import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { expandRecipe } from '../opening-deal.js';
import {
  PHASES, chooseTurnOrder, commitRoll, commitSpell, endTurn, executeTerritoryCommand, finishBoardActions, lapPayment, passSpell,
  previewTerritoryCommand, processArrival, stepMovement,
} from '../rules.js';
import { applyStatus, clearStatus, consumeStatus, makeStatus, statusDeadline, statusDefinition } from '../shared-status.js';
import { createInitialState } from '../state.js';

const players = ['player', 'rival'];
const other = id => id === 'player' ? 'rival' : 'player';
const deckData = await Promise.all(['Power_Crystals_Fixed_Decks.json', 'assets/power-crystals-expansion-c.json',
  'assets/power-crystals-expansion-d.json'].map(async path =>
  JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), 'utf8'))));
const cards = Object.fromEntries(deckData.flatMap(deck => deck.cards).map(card => [card.id, card]));

function start(first = 'player') {
  const state = createInitialState();
  chooseTurnOrder(state, () => first === 'player' ? 0 : .9);
  return state;
}

function place(state, id, owner, level = 1) {
  const { attack, health, maxHealth } = cards.card_16;
  const [instance] = expandRecipe({ card_16: 1 });
  return Object.assign(state.territories[id], { owner, level, creature: { attack, health, maxHealth, instance } });
}

function give(state, actor, card) {
  const [instance] = expandRecipe({ [card]: 1 });
  state.participants[actor].hand.push(instance);
  return instance;
}

function status(state, id, card, target) {
  const status = makeStatus(id, card, target, state.activeParticipant, state);
  assert(applyStatus(state, status));
  return status;
}

function arrive(state) {
  const actor = state.activeParticipant;
  if (state.phase === PHASES.SPELL) assert(passSpell(state, actor).ok);
  assert(commitRoll(state, actor, () => 0).ok);
  while (state.movement) assert(stepMovement(state).ok);
}

function completeTurn(state) {
  arrive(state);
  endBoardTurn(state, state.activeParticipant);
}

function endBoardTurn(state, actor) {
  assert(finishBoardActions(state, actor).ok);
  assert(passSpell(state, actor).ok);
  assert(endTurn(state, actor).ok);
}

test('Shared status records keep scope, source, clock and target with independent participant collections', () => {
  const state = start();
  const tile = place(state, 8, 'rival');
  const war = status(state, 'war-chant', 'card_336', 'player');
  const stipend = status(state, 'hand-stipend', 'card_365', 'rival');
  const terrain = status(state, 'terrain-bond', 'card_414', 8);
  const area = status(state, 'land-lock', 'card_351', 'land-lock');
  assert.deepEqual(war, { id: 'war-chant', identity: 'war-chant', sourceCardId: 'card_336', target: 'player', appliedBy: 'player', round: 1,
    phase: PHASES.SPELL, expiry: { kind: 'phase', round: 5, phase: PHASES.SPELL, participant: 'player' } });
  assert(Object.isFrozen(war) && Object.isFrozen(war.expiry));
  assert.deepEqual([war, terrain, area].map(value => statusDefinition(value.id).scope), ['player', 'territory', 'area']);
  assert.equal(statusDefinition(war.id).classification, 'combat');
  const life = status(state, 'life-ward', 'card_421', 8);
  assert.equal(tile.status, life);
  assert.deepEqual([state.participants.player.statuses, state.participants.rival.statuses, state.areaStatuses['land-lock']], [[war], [stipend], area]);
  assert.equal(applyStatus(state, makeStatus('life-ward', 'card_421', 9, 'player', state)), false);
  assert.equal(clearStatus(state, 'territory', 8, 'by cleansing'), life);
  assert.equal(clearStatus(state, 'territory', 8, 'by cleansing'), null);
  assert.match(state.log.find(event => event.text.includes('replaced')).text, /Terrain Bond was replaced by Life Ward/);
  assert.equal(state.log.filter(event => event.text.includes('by cleansing')).length, 1);
  assert.deepEqual(createInitialState().areaStatuses, {});
});

for (const first of players) {
  for (const caster of players) {
    const target = other(caster);
    test(`Round clocks anchor to ${caster}'s Spell boundary when ${first} starts`, () => {
      const state = start(first);
      if (caster !== first) completeTurn(state);
      const truce = status(state, 'truce', 'card_400', target);
      const area = status(state, 'land-lock', 'card_351', 'land-lock');
      // Round-based statuses do not influence or consume the recipient's ordinary rolls.
      for (let pass = 0; pass < 4; pass++) {
        assert.equal((state.participants[target].statuses[0] ?? null), truce);
        assert.equal(state.areaStatuses['land-lock'], area);
        completeTurn(state);
        assert.equal(state.lastRoll.source, 'normal');
      }
      assert.deepEqual([state.activeParticipant, state.round, state.phase], [caster, 3, PHASES.SPELL]);
      assert.deepEqual(state.participants[target].statuses, []);
      assert.deepEqual(state.areaStatuses, {});
      assert.equal(state.log.filter(event => event.text.includes('expired')).length, 2);
    });

    test(`Next-complete-turn expiry follows ${target}'s full turn when ${first} starts and ${caster} applies`, () => {
      const state = start(first);
      if (caster !== first) completeTurn(state);
      const command = status(state, 'quick-command', 'card_461', target);
      const expiryRound = first === caster ? 1 : 2;
      assert.equal(command.expiry.round, expiryRound);
      assert.match(statusDeadline(command, state.participants), /end of/);
      completeTurn(state);
      assert.equal((state.participants[target].statuses[0] ?? null), command);
      assert.deepEqual([state.activeParticipant, state.round], [target, expiryRound]);
      arrive(state);
      assert.equal((state.participants[target].statuses[0] ?? null), command);
      endBoardTurn(state, target);
      assert.deepEqual(state.participants[target].statuses, []);
      assert.equal(state.log.filter(event => event.text.includes('Remote command expired')).length, 1);
    });
  }
}

test('A participant applying its own next-complete-turn status keeps it through its following turn', () => {
  const state = start();
  const command = status(state, 'quick-command', 'card_461', 'player');
  completeTurn(state);
  completeTurn(state);
  assert.equal(state.round, 2);
  assert.equal((state.participants.player.statuses[0] ?? null), command);
  completeTurn(state);
  assert.deepEqual(state.participants.player.statuses, []);
});

test('Until-Base expiry happens on real arrival after any qualifying payout', () => {
  for (const qualifies of [false, true]) {
    const state = start();
    const player = state.participants.player;
    const stipend = status(state, 'hand-stipend', 'card_365', 'player');
    const otherStatus = status(state, 'hand-stipend', 'card_365', 'rival');
    player.position = 23;
    player.checkpoints = { A: true, B: qualifies };
    assert(passSpell(state, 'player').ok && commitRoll(state, 'player', () => 0).ok);
    assert.equal((player.statuses[0] ?? null), stipend);
    assert(stepMovement(state).ok);
    assert.deepEqual(player.statuses, []);
    assert.equal((state.participants.rival.statuses[0] ?? null), otherStatus);
    assert.equal(player.crystals, 200 + (qualifies ? lapPayment(1, 0) : 0));
    const arrival = state.log.findIndex(event => /at Base|passed Base/.test(event.text));
    const expiry = state.log.findIndex(event => event.kind === 'status-consumed');
    assert(arrival >= 0 && expiry > arrival);
  }
});

test('Single-event status consumption ignores unrelated events and happens only once', () => {
  const state = start();
  const guard = status(state, 'spell-guard', 'card_329', 'player');
  assert.equal(consumeStatus(state, 'player', 'player', 'untouched-area-effect'), false);
  assert.equal((state.participants.player.statuses[0] ?? null), guard);
  assert.equal(consumeStatus(state, 'player', 'player', 'negated-target-effect'), true);
  assert.equal(consumeStatus(state, 'player', 'player', 'negated-target-effect'), false);
  assert.equal(state.log.filter(event => event.kind === 'status-consumed').length, 1);
});

test('All Roll 1 is consumed independently by the real roll of each participant', () => {
  for (const caster of players) {
    const state = start(caster);
    const second = other(caster);
    const spell = give(state, caster, 'card_382');
    const result = commitSpell(state, caster, spell.instanceId, 'all', cards);
    assert(result.ok, result.reason);
    for (const id of players) assert.equal(state.participants[id].statuses[0].sourceCardId, 'card_382');
    processArrival(state, second, 0, { forcedRelocation: true });
    assert.equal(state.participants[second].statuses[0].expiry.kind, 'next-roll');
    const failRng = () => assert.fail('A fixed roll must not draw randomness');
    assert.equal(commitRoll(state, caster, failRng).value, 1);
    assert.deepEqual(state.participants[caster].statuses, []);
    assert.equal(state.participants[second].statuses[0].id, 'roll-one');
    assert(stepMovement(state).ok);
    endBoardTurn(state, caster);
    assert(passSpell(state, second).ok);
    assert.equal(commitRoll(state, second, failRng).value, 1);
    assert.deepEqual(state.participants[second].statuses, []);
    assert.equal(state.log.filter(event => event.kind === 'status-consumed').length, 2);
  }
});

test('Ownership-only trade preserves the status record and creature identity', () => {
  const state = start();
  const playerTile = place(state, 1, 'player', 4);
  const rivalTile = place(state, 2, 'rival', 4);
  const creature = playerTile.creature;
  const original = status(state, 'life-ward', 'card_421', 1);
  const trade = give(state, 'player', 'card_470');
  const result = commitSpell(state, 'player', trade.instanceId, '1:2', cards);
  assert(result.ok, result.reason);
  assert.deepEqual([playerTile.owner, playerTile.creature, playerTile.level, playerTile.status, rivalTile.owner],
    ['rival', creature, 4, original, 'player']);
});

test('Move previews retain live status and a committed move clears it despite Land Lock', () => {
  const state = start();
  const tile = place(state, 1, 'player', 3);
  const creature = tile.creature;
  const original = status(state, 'half-toll', 'card_373', 1);
  const lock = status(state, 'land-lock', 'card_351', 'land-lock');
  arrive(state);
  const command = { kind: 'move', spaceId: 1, target: 2 };
  const quote = previewTerritoryCommand(state, 'player', command, cards);
  assert(quote.ok, quote.reason);
  assert.equal(tile.status, original);
  assert(executeTerritoryCommand(state, 'player', command, cards).ok);
  assert.deepEqual([tile.owner, tile.level, tile.status, state.territories[2].creature.instance, state.territories[2].status,
    state.areaStatuses['land-lock']], [null, 1, undefined, creature.instance, undefined, lock]);
});

test('Movement invasion forecast clears the defender status only on its projected capture', () => {
  const state = start();
  place(state, 1, 'player');
  const tile = place(state, 2, 'rival');
  const oldStatus = status(state, 'half-toll', 'card_373', 2);
  arrive(state);
  const quote = previewTerritoryCommand(state, 'player', { kind: 'move', spaceId: 1, target: 2 }, cards);
  assert(quote.ok, quote.reason);
  assert.deepEqual([quote.before.territories[2].toll, quote.ifCaptured.territories[2].toll, tile.status], [10, 20, oldStatus]);
});

test('Exchanging the occupied creature clears status and preserves level', () => {
  const state = start();
  const tile = place(state, 1, 'player', 3);
  const outgoing = tile.creature.instance;
  const replacement = give(state, 'player', 'card_16');
  status(state, 'terrain-break', 'card_328', 1);
  arrive(state);
  const result = executeTerritoryCommand(state, 'player', { kind: 'exchange', spaceId: 1, target: replacement.instanceId }, cards);
  assert(result.ok, result.reason);
  assert.deepEqual([tile.owner, tile.level, tile.status, tile.creature.instance, state.participants.player.hand[0]],
    ['player', 3, undefined, replacement, outgoing]);
});
