import assert from 'node:assert/strict';
import test from 'node:test';
import { CONFIG, INITIAL_PLAYTEST_RULES_VERSION } from '../../config.js';
import { initializeDiceBags } from '../../dice-bag.js';
import { startingDecks } from '../../opening-deal.js';
import { PHASES, chooseTurnOrder, commitRoll, commitSpell, endTurn, getPrivatePileDecision,
  previewSpell, stepMovement, summonCreature } from '../../rules.js';
import { applyStatus, makeStatus } from '../../shared-status.js';
import { createInitialState } from '../../state.js';
import { decodeMatchState, encodeMatchState } from '../engine-state.js';
import { applyMatchAction, initializeMatch } from '../runtime.js';
import { authoritativeTwin, cardsById, constantRandomness, decksById, insertCard, occupy, other } from './engine-fixtures.js';

function fixture(matchId, actor = 'player', rulesVersion) {
  const state = createInitialState({ matchId, postMovementActions: true, rulesVersion });
  chooseTurnOrder(state, () => actor === 'player' ? 0 : 0.75);
  startingDecks(state, decksById);
  for (const participant of Object.values(state.participants)) {
    Object.assign(participant, { crystals: 1000, lapsCompleted: 1 });
  }
  return state;
}

function twin(state) {
  const restore = constantRandomness();
  return authoritativeTwin(state, restore(), restore);
}

function pauseAt(game, kind, actor) {
  assert.equal(game.decision()?.kind, kind);
  if (actor !== undefined) assert.equal(game.decision()?.actor, actor);
  game.reconstruct();
}

function enterPostMovement(game, actor) {
  game.play(actor, { type: 'pass-spell' });
  game.play(actor, { type: 'roll' });
  assert.equal(game.state.phase, PHASES.POST_MOVE);
}

function selectedSpell(state, actor, instanceId, targetId, optionId) {
  const quote = previewSpell(state, actor, instanceId, targetId, cardsById);
  assert.equal(quote.awaitingChoice, true, quote.reason);
  return { type: 'spell', instanceId, targetId, choiceSelection: { decisionId: quote.decision.id, optionId } };
}

function continueCombat(game, first) {
  pauseAt(game, 'combat-continue');
  game.play(first, { type: 'continue-combat' });
  pauseAt(game, 'combat-continue', other(first));
  game.reject(first, { type: 'continue-combat' });
  game.play(other(first), { type: 'continue-combat' });
}

for (const [first, sample] of [['player', 0], ['rival', 0.75]]) {
  test('recovery during both setup placements with ' + first + ' winning the coin', () => {
    const restore = constantRandomness({ setup: sample });
    const randomness = restore();
    const state = initializeMatch({ matchId: 'setup-' + first, ...randomness, decksById, cardsById });
    const game = authoritativeTwin(state, randomness, restore);
    const second = other(first);
    assert.deepEqual(state.setup.placementOrder, [second, first]);
    pauseAt(game, 'setup-token', second);
    game.reject(first, { type: 'setup-token', tokenId: 'skip' });
    game.reject(second, { type: 'setup-token', tokenId: 'reroll' });
    game.play(second, { type: 'setup-token', tokenId: 'fire' });
    pauseAt(game, 'setup-token', first);
    assert.deepEqual(state.setup.choices.map(choice => choice.actor), [second]);
    game.play(first, { type: 'setup-token', tokenId: 'reroll' });
    game.compare();
    assert.equal(state.activeParticipant, first);
    assert.equal(state.phase, PHASES.SPELL);
    assert.equal(state.setup.status, 'finalized');
    assert.equal(state.participants[first].hand.length, 5);
    assert.equal(state.participants[second].hand.length, 4);
    for (const { hand, drawPile } of Object.values(state.participants)) assert.equal(hand.length + drawPile.length, 50);
  });
}

for (const actor of ['player', 'rival']) {
  test(actor + ' recovers an opposing spell discard and its remaining board action', () => {
    const enemy = other(actor);
    const state = fixture('off-turn-discard-' + actor, actor);
    const creature = insertCard(state, actor, 'card_18', 'summon');
    const windfall = insertCard(state, actor, 'card_379', 'windfall');
    const held = Array.from({ length: 6 }, (_, i) => insertCard(state, enemy, 'card_18', 'held-' + i));
    const drawn = insertCard(state, enemy, 'card_16', 'drawn', 'drawPile');
    const game = twin(state);
    enterPostMovement(game, actor);
    game.play(actor, { type: 'spell', instanceId: windfall, targetId: enemy });
    pauseAt(game, 'discard', enemy);
    assert.equal(state.pendingDiscard.drawId, drawn);
    game.reject(actor, { type: 'discard', instanceId: held[0] });
    game.reject(actor, { type: 'end-turn' });
    game.play(enemy, { type: 'discard', instanceId: held[0] });
    assert.equal(state.phase, PHASES.POST_MOVE);
    assert.equal(state.activeParticipant, actor);
    assert.deepEqual(state.participants[enemy].spent.map(card => card.instanceId), [held[0]]);
    assert.equal(state.participants[enemy].hand.length, 6);
    game.play(actor, { type: 'summon', instanceId: creature });
    game.play(actor, { type: 'end-turn' });
    game.compare();
    assert.equal(state.activeParticipant, enemy);
    assert.equal(state.territories[1].creature.instance.instanceId, creature);
  });
}

test('private Fate Cut restores the exact inspected copies and its post-movement extra cast', () => {
  const actor = 'rival';
  const enemy = other(actor);
  const state = fixture('private-pile-extra-cast', actor);
  const pile = [insertCard(state, enemy, 'card_16', 'first', 'drawPile'), insertCard(state, enemy, 'card_16', 'second', 'drawPile')];
  const fateCut = insertCard(state, actor, 'card_424', 'fate-cut');
  const lapBonus = insertCard(state, actor, 'card_410', 'lap-bonus');
  const creature = insertCard(state, actor, 'card_18', 'summon');
  const game = twin(state);
  enterPostMovement(game, actor);
  game.play(actor, { type: 'spell', instanceId: fateCut, targetId: enemy });
  pauseAt(game, 'private-pile', actor);
  assert.equal(getPrivatePileDecision(state, enemy), null);
  assert.deepEqual(getPrivatePileDecision(state, actor).cards.map(card => card.instanceId), [...pile].reverse());
  game.reject(enemy, { type: 'private-pile', instanceId: pile[0] });
  game.reject(actor, { type: 'private-pile', instanceId: 'forged-copy' });
  game.play(actor, { type: 'private-pile', instanceId: pile[0] });
  assert.deepEqual(state.participants[enemy].spent.map(card => card.instanceId), [pile[0]]);
  assert.deepEqual(state.participants[enemy].drawPile.map(card => card.instanceId), [pile[1]]);
  assert.equal(state.postMovementExtraCast, true);
  pauseAt(game, 'post-movement', actor);
  game.play(actor, { type: 'summon', instanceId: creature });
  game.play(actor, { type: 'spell', instanceId: lapBonus, targetId: actor });
  assert.equal(state.postMovementExtraCast, false);
  game.play(actor, { type: 'end-turn' });
  game.compare();
});

test('a version-41 Raider resumes its Quick action and charges once for the upgrade', () => {
  const actor = 'rival';
  const state = fixture('quick-command', actor, INITIAL_PLAYTEST_RULES_VERSION);
  const raider = insertCard(state, actor, 'card_62', 'raider');
  initializeDiceBags(state, [], () => 0);
  const dieIds = [state.participants[actor].diceBag.dice[0].id];
  const game = twin(state);
  game.play(actor, { type: 'pass-spell' });
  game.play(actor, { type: 'roll', dieIds });
  game.play(actor, { type: 'summon', instanceId: raider });
  pauseAt(game, 'quick-action', actor);
  assert.equal(state.quickAction.instanceId, raider);
  const before = state.participants[actor].crystals;
  const action = { type: 'command', command: { kind: 'improve', spaceId: 1, target: 2 } };
  game.reject(other(actor), action);
  game.play(actor, action);
  game.reject(actor, action);
  assert.equal(state.quickAction, null);
  assert.equal(state.territories[1].level, 2);
  assert.equal(state.participants[actor].crystals, before - 200);
  assert.equal(state.turnAllowances.territory, false);
  assert.equal(state.territories[1].creature.readiness.controller, actor);
});

for (const spellFirst of [true, false]) {
  const order = spellFirst ? 'spell first' : 'summon first';
  test('Nudge combat recovers equipment, intermediate choice and both Continue decisions with ' + order, () => {
    const actor = 'player';
    const enemy = other(actor);
    const state = fixture('nudge-' + order, actor);
    const moving = occupy(state, 8, actor, 'card_175');
    const defeated = occupy(state, 9, enemy, 'card_248', { attack: 0, health: 5, maxHealth: 5 });
    Object.assign(state.participants[enemy].shares, { Fire: 10, Water: 10 });
    const creature = insertCard(state, actor, 'card_18', 'summon');
    const nudge = insertCard(state, actor, 'card_462', 'nudge');
    const sword = insertCard(state, actor, 'card_288', 'sword');
    const game = twin(state);
    enterPostMovement(game, actor);
    if (!spellFirst) game.play(actor, { type: 'summon', instanceId: creature });
    game.play(actor, selectedSpell(state, actor, nudge, 8, '9'));
    pauseAt(game, 'equipment', actor);
    const wallet = state.participants[actor].crystals;
    game.play(actor, { type: 'equip', instanceId: sword });
    pauseAt(game, 'equipment', enemy);
    assert(state.participants[actor].hand.some(card => card.instanceId === sword));
    assert.equal(state.participants[actor].crystals, wallet);
    game.reject(actor, { type: 'equip', instanceId: null });
    game.play(enemy, { type: 'equip', instanceId: null });
    pauseAt(game, 'combat-choice', actor);
    assert.equal(state.combatChoice.defeated.instanceId, defeated);
    game.reject(enemy, { type: 'combat-choice', optionId: 'Water' });
    game.play(actor, { type: 'combat-choice', optionId: 'Water' });
    assert.equal(state.participants[enemy].shares.Water, 7);
    assert.equal(state.participants[enemy].shares.Fire, 10);
    assert.equal(state.combatResult.outcome, 'captured');
    continueCombat(game, enemy);
    assert.equal(state.phase, PHASES.POST_MOVE);
    assert.equal(state.boardActionUsed, !spellFirst);
    if (spellFirst) game.play(actor, { type: 'summon', instanceId: creature });
    assert.equal(state.territories[1].creature.instance.instanceId, creature);
    assert.equal(state.territories[9].creature.instance.instanceId, moving);
    assert.equal(state.battleHistory.length, 1);
    assert.equal(state.creatureDeaths.filter(death => death.instance.instanceId === defeated).length, 1);
    assert.equal(state.participants[actor].spent.filter(card => card.instanceId === sword).length, 1);
    game.play(actor, { type: 'end-turn' });
    game.compare();
  });
}

test('Cart Ride returns its original spell only after off-turn liquidation following combat Continue', () => {
  const actor = 'player';
  const enemy = other(actor);
  const state = fixture('cart-ride-debt', actor);
  Object.assign(state.participants[actor], { position: 15, crystals: 400 });
  Object.assign(state.participants[enemy], { position: 19, crystals: 0 });
  occupy(state, 1, actor, 'card_16');
  const ferryman = occupy(state, 3, enemy, 'card_115', { level: 3 });
  const source = insertCard(state, actor, 'card_341', 'cart-ride');
  const deck = ['card_16', 'card_10', 'card_221'].map((cardId, i) => insertCard(state, actor, cardId, 'deck-' + i, 'drawPile'));
  const game = twin(state);
  game.play(actor, selectedSpell(state, actor, source, 1, '3'));
  game.play(actor, { type: 'equip', instanceId: null });
  game.play(enemy, { type: 'equip', instanceId: null });
  assert.equal(state.combatResult.outcome, 'retreat');
  continueCombat(game, actor);
  pauseAt(game, 'liquidation', enemy);
  assert.deepEqual(state.participants[actor].drawPile.map(card => card.instanceId), deck);
  game.reject(actor, { type: 'liquidate', spaceId: 3 });
  game.play(enemy, { type: 'liquidate', spaceId: 3 });
  assert.equal(state.phase, PHASES.MOVE);
  assert.equal(state.activeParticipant, actor);
  assert.equal(state.participants[actor].crystals, 350);
  assert.deepEqual(state.participants[actor].drawPile.map(card => card.instanceId), [source, ...deck]);
  assert.deepEqual(state.participants[enemy].spent.map(card => card.instanceId), [ferryman]);
  assert.equal(state.log.filter(entry => entry.action === 'spell-returned').length, 1);
  assert.equal(state.log.filter(entry => entry.action === 'spell-combat-resolved').length, 1);
  game.compare();
});

test('defeated Oracle resumes from a combat overflow discard before the next mandatory combat decision', () => {
  const actor = 'player';
  const enemy = other(actor);
  const state = fixture('combat-overflow', actor);
  const destination = 9;
  Object.assign(state, { phase: PHASES.LANDING_DECISION, hasRolled: true,
    lastLanding: Object.freeze({ id: 1, visitor: actor, spaceId: destination }) });
  Object.assign(state.participants[actor], { position: destination });
  Object.assign(state.participants[enemy].shares, { Fire: 10, Water: 10 });
  occupy(state, 3, actor, 'card_16');
  const defender = occupy(state, destination, enemy, 'card_119', { attack: 0, health: 5 });
  const invader = insertCard(state, actor, 'card_175', 'rakshasa');
  const pike = insertCard(state, actor, 'card_281', 'pike');
  const drawn = insertCard(state, enemy, 'card_18', 'oracle-draw', 'drawPile');
  for (let i = 0; i < 6; i++) insertCard(state, enemy, 'card_16', 'held-' + i);
  assert(applyStatus(state, makeStatus('bounty', 'card_394', actor, actor, state)));
  const game = twin(state);
  game.play(actor, { type: 'invade', instanceId: invader });
  game.play(actor, { type: 'equip', instanceId: pike });
  game.play(enemy, { type: 'equip', instanceId: null });
  pauseAt(game, 'discard', enemy);
  assert.equal(state.pendingDiscard.resumePhase, PHASES.COMBAT);
  assert.equal(state.pendingDiscard.drawId, drawn);
  assert.equal(state.battleHistory.length, 0);
  game.reject(actor, { type: 'discard', instanceId: drawn });
  game.play(enemy, { type: 'discard', instanceId: drawn });
  while (state.combatChoice) {
    const { controller, options } = state.combatChoice;
    pauseAt(game, 'combat-choice', controller);
    game.play(controller, { type: 'combat-choice', optionId: options[0].id });
  }
  assert.equal(state.combatResult.outcome, 'captured');
  assert.equal(state.battleHistory.length, 1);
  assert.equal(state.creatureDeaths.filter(death => death.instance.instanceId === defender).length, 1);
  assert.equal(state.participants[enemy].spent.filter(card => card.instanceId === drawn).length, 1);
  assert.equal(state.combatResult.record.events.filter(event => event.type === 'timed_bounty').length, 1);
  assert.equal(state.combatResult.record.events.filter(event => event.type === 'defeat_effect' && event.effect === 'draw').length, 1);
  continueCombat(game, actor);
  game.compare();
});

test('combat recovery retains a committed random hand destruction before a Tithe Pike decision', () => {
  const actor = 'player';
  const enemy = other(actor);
  const state = fixture('combat-random-hit', actor);
  const destination = 9;
  Object.assign(state, { phase: PHASES.LANDING_DECISION, hasRolled: true,
    lastLanding: Object.freeze({ id: 1, visitor: actor, spaceId: destination }) });
  state.participants[actor].position = destination;
  occupy(state, 3, actor, 'card_16');
  occupy(state, destination, enemy, 'card_248', { attack: 0, health: 5 });
  const midge = insertCard(state, actor, 'card_116', 'blood-midge');
  const pike = insertCard(state, actor, 'card_281', 'pike');
  const held = ['first', 'second'].map(label => insertCard(state, enemy, 'card_16', label));
  const restore = constantRandomness({ game: 0.75 });
  const randomness = restore();
  const game = authoritativeTwin(state, randomness, restore);
  game.play(actor, { type: 'invade', instanceId: midge });
  game.play(actor, { type: 'equip', instanceId: pike });
  game.play(enemy, { type: 'equip', instanceId: null });
  pauseAt(game, 'combat-choice', actor);
  assert.equal(randomness.checkpoint().game, 1);
  assert.deepEqual(state.participants[enemy].hand.map(card => card.instanceId), [held[0]]);
  assert.deepEqual(state.participants[enemy].spent.map(card => card.instanceId), [held[1]]);
  const decision = state.combatChoice;
  game.play(actor, { type: 'combat-choice', optionId: decision.options[0].id });
  continueCombat(game, enemy);
  game.compare();
  assert.equal(randomness.checkpoint().game, 1);
  assert.deepEqual(state.participants[enemy].spent.map(card => card.instanceId), [held[1]]);
  const [battle] = state.battleHistory;
  assert.deepEqual(battle.events.filter(event => event.effect === 'destroy-hand-card').map(event => event.instanceId), [held[1]]);
});

test('a recovered direction choice reaches Exchange with the original die result', () => {
  const actor = 'rival';
  const state = fixture('direction-exchange', actor);
  state.participants[actor].position = 11;
  assert(applyStatus(state, makeStatus('direction-choice', 'card_10', actor, actor, state)));
  const game = twin(state);
  game.play(actor, { type: 'pass-spell' });
  game.play(actor, { type: 'roll' });
  pauseAt(game, 'direction', actor);
  assert.equal(state.lastRoll.value, 1);
  game.reject(other(actor), { type: 'direction', direction: 'clockwise' });
  game.play(actor, { type: 'direction', direction: 'clockwise' });
  pauseAt(game, 'exchange', actor);
  const before = state.participants[actor].crystals;
  game.play(actor, { type: 'exchange', trade: { kind: 'buy', element: 'Fire', quantity: 1 } });
  assert.equal(state.participants[actor].position, 12);
  assert.equal(state.participants[actor].shares.Fire, 1);
  assert(state.participants[actor].crystals < before);
  assert.equal(state.log.filter(event => event.kind === 'roll').length, 1);
  game.compare();
});

test('a recovered roll wins at Base through the ordinary power threshold', () => {
  const actor = 'rival';
  const state = fixture('base-victory', actor);
  Object.assign(state.participants[actor], { position: 23, crystals: CONFIG.victoryTarget });
  const game = twin(state);
  game.play(actor, { type: 'pass-spell' });
  pauseAt(game, 'roll', actor);
  game.play(actor, { type: 'roll' });
  assert.equal(state.participants[actor].position, 0);
  assert.equal(state.matchResult.reason, 'base-victory');
  assert.equal(state.matchResult.winner, actor);
  assert.equal(game.decision(), null);
  game.reconstruct();
});

test('a recovered turn ends the last round with an authoritative draw when power is tied', () => {
  const actor = 'player';
  const state = fixture('round-limit-draw', actor);
  Object.assign(state, { round: CONFIG.roundLimit, turnOrder: [other(actor), actor], turnIndex: 1 });
  insertCard(state, actor, 'card_410', 'passable-spell');
  const game = twin(state);
  enterPostMovement(game, actor);
  game.play(actor, { type: 'pass-post-movement' });
  game.reconstruct();
  game.play(actor, { type: 'end-turn' });
  assert.equal(state.matchResult.reason, 'round-limit');
  assert.equal(state.matchResult.finalRound, CONFIG.roundLimit);
  assert.equal(state.matchResult.winner, null);
  assert.equal(state.matchResult.participants.player.totalPower, state.matchResult.participants.rival.totalPower);
  game.reconstruct();
});

for (const actor of ['player', 'rival']) {
  test(actor + ' authoritative turns retain exact state and random parity with direct shared rule transitions', () => {
    const state = fixture('shared-rules-' + actor, actor);
    const beforeRoll = insertCard(state, actor, 'card_410', 'first-spell');
    const afterRoll = insertCard(state, actor, 'card_410', 'second-spell');
    const creature = insertCard(state, actor, 'card_18', 'summon');
    const restore = constantRandomness();
    const liveOptions = { ...restore(), cardsById, decksById };
    const directOptions = { ...restore(), cardsById, decksById };
    const direct = decodeMatchState(encodeMatchState(state, liveOptions), directOptions);
    let applied = 0;

    function execute(action, sharedTransition) {
      const result = applyMatchAction(state, actor, action, liveOptions);
      assert.equal(result.ok, true, result.reason);
      sharedTransition();
      const { onlineActionSequence, presentation, ...gameplay } = state;
      assert.equal(onlineActionSequence, ++applied);
      assert.deepEqual(gameplay, { ...direct });
      assert.deepEqual(liveOptions.checkpoint(), directOptions.checkpoint());
      return presentation;
    }

    const firstSpell = execute({ type: 'spell', instanceId: beforeRoll, targetId: actor }, () => {
      assert(commitSpell(direct, actor, beforeRoll, actor, cardsById, undefined, directOptions).ok);
    });
    assert.deepEqual(firstSpell.card, { instanceId: beforeRoll, cardId: 'card_410' });
    assert.deepEqual(firstSpell.destination, { kind: 'participant', id: actor });
    const from = state.participants[actor].position;
    const roll = execute({ type: 'roll' }, () => {
      assert(commitRoll(direct, actor, directOptions.rng).ok);
      const movement = stepMovement(direct);
      assert(movement.ok && movement.done);
    });
    assert.deepEqual(roll.hops, [{ actor, from, to: direct.participants[actor].position }]);
    assert.equal(roll.roll.value, direct.lastRoll.value);
    assert.notEqual(roll.id, firstSpell.id);
    execute({ type: 'spell', instanceId: afterRoll, targetId: actor }, () => {
      assert(commitSpell(direct, actor, afterRoll, actor, cardsById, undefined, directOptions).ok);
    });
    const summon = execute({ type: 'summon', instanceId: creature }, () => {
      assert(summonCreature(direct, actor, creature, cardsById).ok);
    });
    assert.deepEqual(summon.card, { instanceId: creature, cardId: 'card_18' });
    assert.deepEqual(summon.destination, { kind: 'territory', id: direct.participants[actor].position });
    assert.equal(execute({ type: 'end-turn' }, () => assert(endTurn(direct, actor, directOptions).ok)), summon);
  });
}
