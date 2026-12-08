import assert from 'node:assert/strict';
import test from 'node:test';
import { PHASE_40_RULES_VERSION, PLAYTEST_RULES_VERSION, SHARE_ELEMENTS } from '../config.js';
import { hasParticipantStatus, makeStatus, applyStatus } from '../shared-status.js';
import { createMatchCard } from '../opening-deal.js';
import { commitMatchSetupToken, finalizeMatchSetup, flipMatchSetupCoin, getPublicSetup, SETUP_TOKENS, startMatchSetup } from '../prematch.js';
import { checkActivatedAbility, chooseMovementDirection, commitExchange, commitRoll, commitSpell, endTurn, executeTerritoryCommand,
  passSpell, PHASES, previewDiceMovement, previewSetupJump, previewSpell, previewTerritoryCommand, stepMovement } from '../rules.js';
import { createInitialState } from '../state.js';
import { markCreatureEntry } from '../turn-allowances.js';
import { sampleDiceIndex } from '../dice-bag.js';
import { catalog } from '../multiplayer/catalog.js';
import { applyAction, createMatch, restoreMatch } from '../multiplayer/match.js';
import { projectMatch } from '../multiplayer/projection.js';
import { describeMatchDecision } from '../multiplayer/runtime.js';
import { chooseMovementDice } from '../rival-evaluator.js';
import { rivalPublicState } from '../rival-public.js';

const { cardsById, decksById } = catalog;
const options = { cardsById };
const noRandomness = () => assert.fail('This action must not sample gameplay randomness.');
const diceFor = (state, actor) => state.participants[actor].diceBag.dice;
const ids = dice => dice.map(die => die.id);

test('dice sampling rejects an incomplete bucket without biasing the first or final face', () => {
  const faces = [(2 ** 32 - 1) / 2 ** 32, .5];
  assert.equal(sampleDiceIndex(3, () => faces.shift()), 1);
  assert.equal(faces.length, 0);
  assert.equal(sampleDiceIndex(5, () => 0), 0);
  assert.equal(sampleDiceIndex(5, () => .99), 4);
});

function setup({ d4 = true, token = d4 ? 'd4' : 'skip', faces = .36, rulesVersion = PHASE_40_RULES_VERSION } = {}) {
  const state = createInitialState({ postMovementActions: true, rulesVersion });
  assert.ok(startMatchSetup(state, () => .5).ok);
  const setupId = state.setup.id;
  assert.ok(flipMatchSetupCoin(state, setupId, () => 0).ok);
  assert.ok(getPublicSetup(state).legalTokens.some(token => token.id === 'd4'));
  let samples = 0;
  assert.ok(commitMatchSetupToken(state, setupId, 'rival', 'skip', noRandomness).ok);
  assert.ok(commitMatchSetupToken(state, setupId, 'player', token, noRandomness).ok);
  assert.equal(samples, 0);
  assert.ok(finalizeMatchSetup(state, setupId, { setupRng: () => { samples++; return faces; }, rng: noRandomness }).ok);
  assert.equal(samples, token === 'd4' ? 7 : 6);
  return state;
}

function cast(state, cardId, target, rng) {
  const actor = state.activeParticipant;
  const card = createMatchCard(cardId, state);
  const discards = Array.from({ length: cardsById[cardId].spellRequirements?.discardCount ?? 0 }, () => createMatchCard('card_10', state));
  state.participants[actor].hand.push(card, ...discards);
  const quote = previewSpell(state, actor, card.instanceId, target, cardsById, discards.map(copy => copy.instanceId));
  assert.ok(quote.ok, quote.reason);
  const result = commitSpell(state, actor, card.instanceId, target, cardsById, quote, { rng });
  assert.ok(result.ok, result.reason);
  return { quote, result };
}

function occupy(state, spaceId, owner, cardId) {
  const { attack, health, maxHealth } = cardsById[cardId];
  const creature = { instance: createMatchCard(cardId, state), attack, health, maxHealth };
  Object.assign(state.territories[spaceId], { owner, creature });
  return creature;
}

function finishMovement(state) {
  while (state.movement) {
    const step = state.exchangeVisit ? commitExchange(state, state.activeParticipant, state.exchangeVisit, null) : stepMovement(state);
    assert.ok(step.ok, step.reason);
  }
}

test('public dice stay in their bags until an explicit commit; only the next empty selection refills', () => {
  const state = setup({ d4: true, faces: 0 });
  const player = state.participants.player;
  assert.deepEqual(player.diceBag.recipe, [6, 6, 6, 4]);
  assert.deepEqual(diceFor(state, 'rival').map(die => die.sides), [6, 6, 6]);
  const initial = structuredClone(diceFor(state, 'player'));
  for (const expected of initial) {
    assert.ok(passSpell(state, 'player', { rng: noRandomness }).ok);
    const start = structuredClone(player.diceBag);
    assert(!previewDiceMovement(state, 'player', []).ok);
    assert(!commitRoll(state, 'player', noRandomness).ok);
    assert(!commitRoll(state, 'player', noRandomness, [expected.id, expected.id]).ok);
    assert(!commitRoll(state, 'player', noRandomness, ['rival-die-1']).ok);
    const quote = previewDiceMovement(state, 'player', [expected.id]);
    assert.deepEqual(quote.selectedDice, [expected]);
    assert.deepEqual(quote.possibleDistances, [1]);
    assert.deepEqual(player.diceBag, start);
    assert.equal(commitRoll(state, 'player', noRandomness, [expected.id]).value, 1);
    assert(!commitRoll(state, 'player', noRandomness, [expected.id]).ok);
    finishMovement(state);
    assert.ok(endTurn(state, 'player', options).ok);
    assert.ok(passSpell(state, 'rival', { rng: () => 0 }).ok);
    assert.ok(commitRoll(state, 'rival', noRandomness, [diceFor(state, 'rival')[0].id]).ok);
    finishMovement(state);
    assert.ok(endTurn(state, 'rival', options).ok);
  }
  assert.equal(player.diceBag.dice.length, 0);
  let refills = 0;
  assert.ok(passSpell(state, 'player', { rng: () => { refills++; return .9; } }).ok);
  assert.equal(refills, 4);
  assert.deepEqual(player.diceBag.dice.map(die => die.value), [6, 6, 6, 4]);
  assert.ok(diceFor(state, 'player').every(die => !ids(initial).includes(die.id) && !die.temporary));
});

for (const target of ['player', 'rival']) {
  test(`Drag rerolls only ${target} and preserves the current die identities, then later grants and refills use the usual definitions`, () => {
    const state = setup();
    const nonTarget = target === 'player' ? 'rival' : 'player';
    cast(state, 'card_384', 'player', () => .99);
    state.phase = PHASES.SPELL;
    cast(state, 'card_384', 'rival', () => .01);
    const before = structuredClone(diceFor(state, target));
    const unchanged = structuredClone(diceFor(state, nonTarget));
    assert.equal(before.at(-1).temporary, true);
    assert.equal(unchanged.at(-1).temporary, true);
    state.participants.player.crystals = 200;
    state.phase = PHASES.SPELL;
    let samples = 0;
    const { quote } = cast(state, 'card_453', target, () => { samples++; return .99; });
    assert.match(quote.summary, /reroll/);
    const converted = diceFor(state, target);
    assert.equal(samples, before.length);
    assert.deepEqual(diceFor(state, nonTarget), unchanged);
    assert.deepEqual(converted, before.map(die => ({ ...die, sides: 4, faceMin: 1, value: 4 })));
    assert(!hasParticipantStatus(state.participants[target], 'drag'));
    state.phase = PHASES.SPELL;
    state.participants.player.crystals = 200;
    cast(state, 'card_384', target, () => .61);
    assert.deepEqual(diceFor(state, target).slice(0, -1), converted);
    assert.equal(diceFor(state, target).at(-1).value, 11);

    const beneficiary = state.participants[target];
    while (beneficiary.diceBag.dice.length) {
      state.hasRolled = false;
      state.phase = PHASES.MOVE;
      state.activeParticipant = target;
      assert.ok(commitRoll(state, target, noRandomness, [beneficiary.diceBag.dice[0].id]).ok);
      finishMovement(state);
    }
    state.hasRolled = false;
    state.phase = PHASES.SPELL;
    assert.ok(passSpell(state, target, { rng: () => .99 }).ok);
    assert.deepEqual(beneficiary.diceBag.dice.map(die => die.sides), beneficiary.diceBag.recipe);
    assert.ok(beneficiary.diceBag.dice.every(die => !die.temporary && die.faceMin === 1));
  });
}

test('Sprint and a ready Sky Llama add separate dice but only one extra selection; Roll 0 overrides Stride and both faces', () => {
  const state = setup({ faces: .8 });
  const actor = 'player';
  const player = state.participants[actor];
  player.position = 2;
  const llama = occupy(state, 2, actor, 'card_207');
  occupy(state, 9, 'rival', 'card_25');
  const command = { kind: 'activate', spaceId: 2, target: actor };
  assert.match(cast(state, 'card_384', actor, () => .99).quote.summary, /two dice/);
  assert.equal(diceFor(state, actor).at(-1).value, 12);
  markCreatureEntry(state, actor, llama);
  assert.match(checkActivatedAbility(state, actor, 2, cardsById).reason, /Summoning sickness/);
  player.turnsStarted++;
  player.position = 7;
  assert(!checkActivatedAbility(state, actor, 2, cardsById).ok);
  applyStatus(state, makeStatus('far-command', 'card_439', actor, actor, state));
  assert.ok(checkActivatedAbility(state, actor, 2, cardsById).ok);
  player.position = 2;
  const quote = previewTerritoryCommand(state, actor, command, cardsById);
  assert.ok(quote.ok, quote.reason);
  const preActivation = structuredClone(player.diceBag);
  assert.deepEqual(player.diceBag, preActivation);
  assert.match(quote.summary, /two dice/);
  assert.match(checkActivatedAbility(state, actor, 2, cardsById).targets.find(({ id }) => id === 'rival').summary, /without gaining a selection/);
  assert.equal(quote.cost, 30);
  const result = executeTerritoryCommand(state, actor, command, cardsById, { expected: quote, rng: () => .5 });
  assert.ok(result.ok, result.reason);
  assert.equal(diceFor(state, actor).at(-1).value, 4);
  assert.equal(state.turnAllowances.territory, true);
  assert(!executeTerritoryCommand(state, actor, command, cardsById, { rng: noRandomness }).ok);
  const chosen = diceFor(state, actor).slice(-2);
  assert(!commitRoll(state, actor, noRandomness, ids(diceFor(state, actor).slice(0, 3))).ok);
  assert.deepEqual(previewDiceMovement(state, actor, ids(chosen)).possibleDistances, [10, 11, 12]);
  assert.deepEqual(previewDiceMovement(state, actor, ids([...chosen].reverse())).possibleDistances, [18, 19, 20]);
  applyStatus(state, makeStatus('roll-zero', 'card_388', actor, 'rival', state));
  const planned = previewDiceMovement(state, actor, ids(chosen));
  assert.deepEqual(planned.possibleDistances, [0]);
  assert.equal(planned.routes[0].destination, 2);
  assert.equal(commitRoll(state, actor, noRandomness, ids(chosen)).value, 0);
  assert.equal(diceFor(state, actor).length, preActivation.dice.length - 1);
  assert(!hasParticipantStatus(player, 'roll-zero'));
  finishMovement(state);
  assert.equal(state.log.filter(entry => entry.kind === 'land').length, 1);
  assert.equal(state.lastLanding.spaceId, 2);
  assert.equal(state.turnAllowances.territory, true);
});

test('skipped roll preserves the bag and fixed effect; a reversed roll and one forced stop resolve once', () => {
  const state = setup();
  const actor = 'player';
  const player = state.participants[actor];
  const rival = state.participants.rival;
  rival.position = 15;
  rival.crystals = 3_500;
  rival.checkpoints = { A: true, B: true };
  const before = structuredClone(diceFor(state, actor));
  applyStatus(state, makeStatus('roll-one', 'card_389', actor, 'rival', state));
  cast(state, 'card_480', 'rival', noRandomness);
  assert.equal(state.movement.kind, 'skipped');
  finishMovement(state);
  assert.deepEqual(diceFor(state, actor), before);
  assert.ok(hasParticipantStatus(player, 'roll-one'));
  assert.equal(state.log.filter(entry => entry.kind === 'income').length, 0);
  assert.equal(rival.position, 0);
  assert.deepEqual(rival.checkpoints, { A: true, B: true });
  assert.equal(rival.crystals, 3_500);
  assert.equal(state.matchResult, null);

  state.phase = PHASES.SPELL;
  player.position = 1;
  occupy(state, 23, actor, 'card_10');
  applyStatus(state, makeStatus('snare', 'card_429', 23, actor, state));
  applyStatus(state, makeStatus('roll-six', 'card_392', actor, 'rival', state));
  cast(state, 'card_332', actor, noRandomness);
  const result = commitRoll(state, actor, noRandomness, [before[0].id]);
  assert.equal(result.direction, 'counterclockwise');
  assert.deepEqual(result.path, [0, 23]);
  finishMovement(state);
  assert.equal(state.lastLanding.spaceId, 23);
  assert.equal(state.territories[23].status, undefined);
  assert.equal(state.log.filter(entry => entry.text.includes('Snare stopped')).length, 1);
  assert(!hasParticipantStatus(player, 'roll-six'));
  assert(!hasParticipantStatus(player, 'roll-one'));
});

test('choosing just one die keeps the grant and the selection permission expires at the turn boundary', () => {
  const state = setup({ d4: false, faces: 0 });
  const actor = 'player';
  cast(state, 'card_384', actor, () => .51);
  const grant = diceFor(state, actor).at(-1);
  const chosen = diceFor(state, actor)[0];
  assert.equal(commitRoll(state, actor, noRandomness, [chosen.id]).value, 1);
  finishMovement(state);
  assert.ok(endTurn(state, actor, options).ok);
  assert.equal(state.extraDieFor, null);
  assert.deepEqual(diceFor(state, actor).at(-1), grant);
  assert.ok(passSpell(state, 'rival', { rng: noRandomness }).ok);
  assert.ok(commitRoll(state, 'rival', noRandomness, [diceFor(state, 'rival')[0].id]).ok);
  finishMovement(state);
  assert.ok(endTurn(state, 'rival', options).ok);
  assert.ok(passSpell(state, actor, { rng: noRandomness }).ok);
  assert(!commitRoll(state, actor, noRandomness, ids(diceFor(state, actor).slice(-2))).ok);
  assert.equal(commitRoll(state, actor, noRandomness, [grant.id]).value, 10);
  assert(!ids(diceFor(state, actor)).includes(grant.id));
});

test('two dice with multiple Stride Stones sample once and a direction choice resolves checkpoint and Base passage once', () => {
  const state = setup({ d4: false, faces: .2 });
  const actor = 'player';
  const player = state.participants[actor];
  player.position = 17;
  player.checkpoints.B = true;
  occupy(state, 8, 'rival', 'card_25');
  occupy(state, 9, 'rival', 'card_25');
  applyStatus(state, makeStatus('direction-choice', 'card_10', actor, actor, state));
  cast(state, 'card_384', actor, () => .99);
  const chosen = [diceFor(state, actor)[0], diceFor(state, actor).at(-1)];
  const before = player.crystals;
  const quote = previewDiceMovement(state, actor, ids(chosen));
  assert.deepEqual(quote.firstDieFaces, [6, 7, 8]);
  assert.deepEqual(quote.possibleDistances, [18, 19, 20]);
  assert.equal(quote.routes.length, 6);
  let samples = 0;
  const received = commitRoll(state, actor, () => { samples++; return .5; }, ids(chosen));
  assert.ok(received.directionChoice);
  assert.equal(samples, 1);
  assert.equal(received.value, 19);
  assert(!commitRoll(state, actor, noRandomness, ids(chosen)).ok);
  assert.ok(chooseMovementDirection(state, actor, 'counterclockwise').ok);
  finishMovement(state);
  assert.equal(player.position, 22);
  assert.equal(player.direction, 'clockwise');
  assert.equal(player.lapsCompleted, 1);
  assert.equal(player.crystals - before, 250);
  assert.equal(state.log.filter(entry => entry.kind === 'land').length, 1);
});

test('a late Waypoint Jump honors nearest ties and gives one final Exchange landing without refunding committed dice', () => {
  const state = setup({ d4: false, faces: .2 });
  const actor = 'player';
  const player = state.participants[actor];
  player.position = 7;
  assert.ok(passSpell(state, actor, { rng: noRandomness }).ok);
  assert.ok(commitRoll(state, actor, noRandomness, [diceFor(state, actor)[0].id]).ok);
  finishMovement(state);
  assert.equal(player.position, 9);
  const bag = structuredClone(player.diceBag);
  const roll = structuredClone(state.lastRoll);
  const { result } = cast(state, 'card_463', 12, noRandomness);
  assert.deepEqual(result.effectResult.transport, { participant: actor, from: 9, to: 12 });
  const visit = stepMovement(state).exchangeVisit;
  assert.equal(visit.spaceId, 12);
  assert.ok(commitExchange(state, actor, visit, null).ok);
  assert(!commitExchange(state, actor, visit, null).ok);
  finishMovement(state);
  assert.deepEqual(state.lastRoll, roll);
  assert.deepEqual(player.diceBag, bag);
  assert.equal(state.lastLanding.spaceId, 12);
  assert.equal(state.log.filter(entry => entry.kind === 'land').length, 2);
});

test('Spell Guard consumes its protection without sampling or changing the targeted bag', () => {
  const state = setup();
  const target = state.participants.rival;
  const before = structuredClone(target.diceBag);
  applyStatus(state, makeStatus('spell-guard', 'card_329', target.id, target.id, state));
  const { quote, result } = cast(state, 'card_453', target.id, noRandomness);
  assert.ok(quote.negated);
  assert.ok(result.effectResult.negated);
  assert.deepEqual(target.diceBag, before);
  assert(!hasParticipantStatus(target, 'spell-guard'));
});

test('private room reconnect restores both public bags and forecasts; invalid selections leave the checkpoint untouched', () => {
  let checkpoint = createMatch({ matchId: 'phase-40-dice-reconnect', decksById });
  function play(action) {
    const state = restoreMatch(checkpoint);
    const { actor, id } = describeMatchDecision(state);
    const next = applyAction(checkpoint, actor, action, { decisionId: id });
    assert.ok(next.ok, next.reason);
    checkpoint = next.checkpoint;
    return restoreMatch(checkpoint);
  }
  play({ type: 'setup-token', tokenId: 'd4' });
  play({ type: 'setup-token', tokenId: 'skip' });
  const state = play({ type: 'pass-spell' });
  const actor = state.activeParticipant;
  const playerView = projectMatch(state, 'player').state;
  const rivalView = projectMatch(restoreMatch(checkpoint), 'rival').state;
  for (const seat of ['player', 'rival']) {
    assert.deepEqual(playerView.participants[seat].diceBag, rivalView.participants[seat].diceBag);
    assert.equal('nextId' in playerView.participants[seat].diceBag, false);
  }
  const dieIds = [diceFor(state, actor)[0].id];
  assert.deepEqual(previewDiceMovement(playerView, actor, dieIds), previewDiceMovement(rivalView, actor, dieIds));
  const decision = describeMatchDecision(state);
  const frozen = JSON.stringify(checkpoint);
  assert(!applyAction(checkpoint, actor, { type: 'roll' }, { decisionId: decision.id }).ok);
  assert(!applyAction(checkpoint, actor, { type: 'roll', dieIds: [dieIds[0], dieIds[0]] }, { decisionId: decision.id }).ok);
  assert.equal(JSON.stringify(checkpoint), frozen);
  const next = play({ type: 'roll', dieIds });
  assert.deepEqual(ids(diceFor(next, actor)), ids(diceFor(state, actor)).slice(1));
  assert.deepEqual(next.lastRoll.selectedDice, diceFor(state, actor).slice(0, 1));
  assert.equal(projectMatch(next, actor).state.lastRoll.possibleDistances[0], next.lastRoll.value);
  assert(!applyAction(checkpoint, actor, { type: 'roll', dieIds }, { decisionId: decision.id }).ok);
});

test('all Jump elements are offered in legal randomized arrangements and version 40 keeps the old choices', () => {
  assert.equal(SETUP_TOKENS.d4.label, 'Add D4 to your bag;');
  for (const rulesVersion of [PHASE_40_RULES_VERSION, PLAYTEST_RULES_VERSION]) {
    for (let seed = 20270701; seed < 20270801; seed++) {
      let entropy = seed;
      const rng = () => (entropy = (Math.imul(1664525, entropy) + 1013904223) >>> 0) / 2 ** 32;
      const state = createInitialState({ rulesVersion });
      const setupId = state.matchId;
      assert.ok(startMatchSetup(state, rng).ok);
      assert.ok(flipMatchSetupCoin(state, setupId, rng).ok);
      function checkOffered() {
        const { legalTokens, counts } = getPublicSetup(state);
        const elements = legalTokens.filter(token => token.jumpElement).map(token => token.jumpElement);
        assert.deepEqual(elements, rulesVersion === PLAYTEST_RULES_VERSION ? SHARE_ELEMENTS : []);
        assert(elements.every(element => counts[element] > 0));
      }
      checkOffered();
      assert.ok(commitMatchSetupToken(state, setupId, state.setup.actor, 'air', rng).ok);
      checkOffered();
    }
  }
});

for (const element of SHARE_ELEMENTS) {
  for (const [direction, from, to] of [['clockwise', 21, 2], ['counterclockwise', 7, 4]]) {
    test(`${element} Jump faces ${direction} across special spaces without paying their income`, () => {
      const state = setup({ token: `jump-${element.toLowerCase()}`, faces: 0, rulesVersion: PLAYTEST_RULES_VERSION });
      const actor = 'player';
      const player = state.participants[actor];
      assert.equal(player.setupJumpElement, element);
      assert.equal(state.participants.rival.setupJumpElement, undefined);
      player.position = from;
      player.direction = direction;
      player.checkpoints = { A: direction === 'clockwise', B: true };
      const checkpoints = { ...player.checkpoints };
      const wallet = player.crystals;
      const bag = structuredClone(player.diceBag);
      const anotherElement = SHARE_ELEMENTS.find(value => value !== element);
      for (const [id, tile] of Object.entries(state.territories)) tile.element = Number(id) === to ? element : anotherElement;
      // The departure tile also qualifies. Searching starts with the next tile instead.
      state.territories[from].element = element;
      assert.ok(passSpell(state, actor, { rng: noRandomness }).ok);
      assert.deepEqual(previewSetupJump(state, actor), { element, destination: to });
      assert.equal(chooseMovementDice(rivalPublicState(state, actor), actor, cardsById), undefined);
      assert(!previewDiceMovement(state, actor, [bag.dice[0].id]).ok);
      assert(!commitRoll(state, actor, noRandomness, [bag.dice[0].id]).ok);
      assert.equal(player.setupJumpElement, element);
      const committed = commitRoll(state, actor, noRandomness);
      assert.deepEqual(committed.transport, { participant: actor, from, to });
      assert.equal(state.lastRoll, null);
      assert(!commitRoll(state, actor, noRandomness).ok);
      finishMovement(state);
      assert.equal(state.lastLanding.spaceId, to);
      assert.equal(state.log.filter(entry => entry.kind === 'land').length, 1);
      assert.equal(player.direction, direction);
      assert.deepEqual(player.checkpoints, checkpoints);
      assert.equal(player.crystals, wallet);
      assert.equal(player.lapsCompleted, 0);
      assert.equal(player.setupJumpElement, undefined);
      assert.deepEqual(player.diceBag, bag);

      assert.ok(endTurn(state, actor, options).ok);
      assert.ok(passSpell(state, 'rival', { rng: noRandomness }).ok);
      assert.ok(commitRoll(state, 'rival', noRandomness, [diceFor(state, 'rival')[0].id]).ok);
      finishMovement(state);
      assert.ok(endTurn(state, 'rival', options).ok);
      assert.ok(passSpell(state, actor, { rng: noRandomness }).ok);
      assert.equal(previewSetupJump(state, actor), null);
      assert.equal(commitRoll(state, actor, noRandomness, [bag.dice[0].id]).value, 1);
      finishMovement(state);
      assert.deepEqual(diceFor(state, actor), bag.dice.slice(1));
    });
  }
}

test('Jump survives skipped movement and a missing element, then commits without refilling an empty bag', () => {
  const state = setup({ token: 'jump-fire', faces: 0, rulesVersion: PLAYTEST_RULES_VERSION });
  const player = state.participants.player;
  const bag = structuredClone(player.diceBag);
  cast(state, 'card_480', 'rival', noRandomness);
  assert.equal(state.movement.kind, 'skipped');
  finishMovement(state);
  assert.equal(player.setupJumpElement, 'Fire');
  assert.deepEqual(player.diceBag, bag);
  assert.ok(endTurn(state, 'player', options).ok);
  assert.ok(passSpell(state, 'rival', { rng: noRandomness }).ok);
  assert.ok(commitRoll(state, 'rival', noRandomness, [diceFor(state, 'rival')[0].id]).ok);
  finishMovement(state);
  assert.ok(endTurn(state, 'rival', options).ok);

  for (const tile of Object.values(state.territories)) tile.element = 'Water';
  assert.ok(passSpell(state, 'player', { rng: noRandomness }).ok);
  assert.equal(previewSetupJump(state, 'player'), null);
  assert(!commitRoll(state, 'player', noRandomness).ok);
  assert.equal(commitRoll(state, 'player', noRandomness, [bag.dice[0].id]).value, 1);
  finishMovement(state);
  assert.equal(player.setupJumpElement, 'Fire');
  assert.ok(endTurn(state, 'player', options).ok);
  assert.ok(passSpell(state, 'rival', { rng: noRandomness }).ok);
  assert.ok(commitRoll(state, 'rival', noRandomness, [diceFor(state, 'rival')[0].id]).ok);
  finishMovement(state);
  assert.ok(endTurn(state, 'rival', options).ok);
  state.territories[3].element = 'Fire';
  player.diceBag.dice = [];
  assert.ok(passSpell(state, 'player', { rng: noRandomness }).ok);
  assert.deepEqual(previewSetupJump(state, 'player'), { element: 'Fire', destination: 3 });
  assert.ok(commitRoll(state, 'player', noRandomness).ok);
  finishMovement(state);
  assert.equal(player.position, 3);
  assert.equal(player.setupJumpElement, undefined);
  assert.deepEqual(player.diceBag.dice, []);
});

for (const [draws, shown] of [[[0, .5], [6, 7]], [[.99, .99], [8, 8]]]) {
  test(`playtest Sprint commits independent temporary faces ${shown.join(' and ')} without granting a second selection`, () => {
    const state = setup({ faces: 0, rulesVersion: PLAYTEST_RULES_VERSION });
    const actor = 'player';
    const initial = structuredClone(diceFor(state, actor));
    const remainingDraws = [...draws];
    const { quote } = cast(state, 'card_384', actor, () => {
      assert(remainingDraws.length, 'The cast must sample exactly twice.');
      return remainingDraws.shift();
    });
    assert.deepEqual(remainingDraws, []);
    assert.match(quote.summary, /two temporary dice.*6 to 8/);
    const added = diceFor(state, actor).slice(-2);
    assert.deepEqual(added.map(die => die.value), shown);
    assert(added.every(die => die.temporary));
    assert.equal(new Set(ids(diceFor(state, actor))).size, 6);
    assert.deepEqual(diceFor(state, actor).slice(0, -2), initial);
    assert.equal(state.extraDieFor, undefined);
    assert(!previewDiceMovement(state, actor, ids(added)).ok);
    assert(!commitRoll(state, actor, noRandomness, ids(added)).ok);
    assert.equal(commitRoll(state, actor, noRandomness, [added[1].id]).value, shown[1]);
    finishMovement(state);
    assert.deepEqual(diceFor(state, actor), [...initial, added[0]]);
    assert.deepEqual(state.participants[actor].diceBag.recipe, [6, 6, 6, 4]);
  });
}

test('Sprint and Sky Llama preserve ordered first-die replacement and one ordinary route', () => {
  const state = setup({ rulesVersion: PLAYTEST_RULES_VERSION });
  const actor = 'player';
  state.participants[actor].position = 2;
  occupy(state, 2, actor, 'card_207');
  occupy(state, 9, 'rival', 'card_25');
  cast(state, 'card_384', actor, () => .99);
  const sprint = diceFor(state, actor).at(-1);
  const command = { kind: 'activate', spaceId: 2, target: actor };
  const expected = previewTerritoryCommand(state, actor, command, cardsById);
  assert.equal(expected.cost, 30);
  assert.ok(executeTerritoryCommand(state, actor, command, cardsById, { expected, rng: () => .5 }).ok);
  const llama = diceFor(state, actor).at(-1);
  const ordered = [sprint.id, llama.id];
  assert.deepEqual([sprint.value, llama.value], [8, 4]);
  assert.deepEqual(previewDiceMovement(state, actor, ordered).possibleDistances, [10, 11, 12]);
  assert.deepEqual(previewDiceMovement(state, actor, [...ordered].reverse()).possibleDistances, [14, 15, 16]);
  let samples = 0;
  const committed = commitRoll(state, actor, () => { samples++; return .5; }, ordered);
  assert.deepEqual(committed.selectedDice, [sprint, llama]);
  assert.equal(committed.value, 11);
  assert.equal(samples, 1);
  finishMovement(state);
  assert.equal(state.lastLanding.spaceId, 13);
  assert.equal(state.log.filter(entry => entry.kind === 'land').length, 1);
});

test('Jump keeps Sprint and Llama dice, and ignores fixed values, direction modifiers and Stride without consuming them', () => {
  const state = setup({ token: 'jump-fire', rulesVersion: PLAYTEST_RULES_VERSION });
  const actor = 'player';
  const player = state.participants[actor];
  player.position = 2;
  player.direction = 'clockwise';
  state.territories[3].element = 'Fire';
  occupy(state, 2, actor, 'card_207');
  occupy(state, 9, 'rival', 'card_25');
  applyStatus(state, makeStatus('roll-zero', 'card_388', actor, 'rival', state));
  applyStatus(state, makeStatus('reverse-step', 'card_332', actor, 'rival', state));
  cast(state, 'card_384', actor, () => .99);
  const command = { kind: 'activate', spaceId: 2, target: actor };
  const expected = previewTerritoryCommand(state, actor, command, cardsById);
  assert.match(expected.summary, /without gaining a selection/);
  assert.ok(executeTerritoryCommand(state, actor, command, cardsById, { expected, rng: () => .5 }).ok);
  const bag = structuredClone(player.diceBag);
  assert.deepEqual(bag.dice.slice(-3).map(die => die.value), [8, 8, 4]);
  assert.deepEqual(commitRoll(state, actor, noRandomness).transport, { participant: actor, from: 2, to: 3 });
  finishMovement(state);
  assert.deepEqual(player.diceBag, bag);
  assert.ok(hasParticipantStatus(player, 'roll-zero'));
  assert.ok(hasParticipantStatus(player, 'reverse-step'));
  assert.equal(state.log.filter(entry => entry.kind === 'land').length, 1);
});

test('a pending setup Jump survives room checkpoint reconnect and only the acting seat can commit', () => {
  let checkpoint = createMatch({ matchId: 'playtest-jump-reconnect', decksById, rulesVersion: PLAYTEST_RULES_VERSION });
  function play(action) {
    const { actor, id } = describeMatchDecision(restoreMatch(checkpoint));
    const next = applyAction(checkpoint, actor, action, { decisionId: id });
    assert.ok(next.ok, next.reason);
    checkpoint = next.checkpoint;
    return restoreMatch(checkpoint);
  }
  play({ type: 'setup-token', tokenId: 'jump-earth' });
  play({ type: 'setup-token', tokenId: 'jump-water' });
  const state = play({ type: 'pass-spell' });
  const { actor, id } = describeMatchDecision(state);
  const other = actor === 'player' ? 'rival' : 'player';
  const ownerView = projectMatch(state, actor).state;
  const otherView = projectMatch(restoreMatch(checkpoint), other).state;
  const bag = ownerView.participants[actor].diceBag;
  assert.equal(ownerView.participants[actor].setupJumpElement, 'Water');
  assert.equal(ownerView.participants[other].setupJumpElement, 'Earth');
  const jump = previewSetupJump(ownerView, actor);
  assert.deepEqual(jump, previewSetupJump(otherView, actor));
  assert.deepEqual(bag, otherView.participants[actor].diceBag);
  assert(!applyAction(checkpoint, other, { type: 'roll' }, { decisionId: id }).ok);
  const offset = checkpoint.randomness.game.offset;
  const next = play({ type: 'roll' });
  assert.equal(checkpoint.randomness.game.offset, offset);
  assert.equal(next.participants[actor].position, jump.destination);
  assert.equal(next.participants[actor].setupJumpElement, undefined);
  assert.equal(next.presentation.roll, undefined);
  assert.deepEqual(next.presentation.transport, { actor, from: 0, to: jump.destination });
  assert.deepEqual(next.presentation.hops, []);
  assert.deepEqual(projectMatch(next, actor).state.participants[actor].diceBag, bag);
  assert.deepEqual(projectMatch(next, actor).state.presentation, projectMatch(next, other).state.presentation);
  assert(!applyAction(checkpoint, actor, { type: 'roll' }, { decisionId: id }).ok);
});
