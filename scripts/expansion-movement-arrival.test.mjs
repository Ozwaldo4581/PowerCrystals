import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { circuitDistance, CONFIG } from '../config.js';
import { expandRecipe } from '../opening-deal.js';
import { checkCommandSite, checkInvasion, checkSpell, checkSummon, checkSummonSite, chooseMovementDirection, chooseTurnOrder,
  commitExchange, commitRoll, commitSpell, endTurn, finishBoardActions, getLandingDecision, liquidateShares, passSpell, payLandingToll, PHASES,
  planMovementRoute, previewDebtShareSale, previewSpell, stepMovement, summonCreature, traverse } from '../rules.js';
import { applyStatus, expirePhaseStatuses, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const names = ['../Power_Crystals_Fixed_Decks.json', ...['a', 'b', 'c', 'd', 'e'].map(wave => `../assets/power-crystals-expansion-${wave}.json`)];
const cards = Object.fromEntries(names.flatMap(path => JSON.parse(readFileSync(new URL(path, import.meta.url))).cards.map(card => [card.id, card])));
const other = actor => actor === 'player' ? 'rival' : 'player';
const copy = cardId => expandRecipe({ [cardId]: 1 })[0];
const noRng = () => assert.fail('A fixed result or teleport must not sample the die.');
const events = (state, kind) => state.log.filter(entry => entry.kind === kind);

function fixture(actor, position = 0) {
  const state = createInitialState();
  chooseTurnOrder(state, () => actor === 'player' ? 0 : .9);
  Object.assign(state.participants[actor], { position, crystals: 1000 });
  return state;
}

function deploy(state, owner, spaceId, cardId = 'card_16', level = 1) {
  const { attack, health, maxHealth } = cards[cardId];
  Object.assign(state.territories[spaceId], { owner, level, creature: { instance: copy(cardId), attack, health, maxHealth } });
}

function hand(state, actor, cardId) {
  const card = copy(cardId);
  state.participants[actor].hand.push(card);
  return card.instanceId;
}

function status(state, id, cardId, target) {
  return applyStatus(state, makeStatus(id, cardId, target, state.activeParticipant, state));
}

function cast(state, actor, cardId, targetId, discards) {
  const instanceId = hand(state, actor, cardId);
  const quote = previewSpell(state, actor, instanceId, targetId, cards, discards);
  assert.equal(quote.ok, true, quote.reason);
  const result = commitSpell(state, actor, instanceId, targetId, cards, quote, { rng: noRng });
  assert.equal(result.ok, true, result.reason);
  assert.equal(commitSpell(state, actor, instanceId, targetId, cards, quote).ok, false);
  return result;
}

function walk(state) {
  for (;;) {
    const next = stepMovement(state);
    assert.equal(next.ok, true, next.reason);
    if (next.done || next.exchangeVisit) return next;
  }
}

for (const actor of ['player', 'rival']) {
  const enemy = other(actor);
  for (const [spaceId, classification] of [[0, 'Base'], [6, 'Checkpoint A'], [18, 'Checkpoint B'], [12, 'Exchange'],
    [1, 'vacant land'], [2, 'friendly land'], [3, 'enemy land']]) {
    test(`${actor}: Roll 0 resolves ${classification} once without traversing`, () => {
      const state = fixture(actor, spaceId);
      const player = state.participants[actor];
      const opponent = state.participants[enemy];
      deploy(state, actor, 2);
      deploy(state, enemy, 3);
      const rat = hand(state, actor, 'card_18');
      if (spaceId === 0) player.checkpoints = { A: true, B: true };
      cast(state, actor, 'card_388', actor);
      const balance = player.crystals;
      const roll = commitRoll(state, actor, noRng);
      assert.deepEqual([roll.value, roll.path, (player.statuses[0] ?? null), state.lastRoll.source], [0, [], null, 'roll-zero']);
      assert.equal(commitRoll(state, actor, noRng).ok, false);
      let landing = walk(state);
      if (spaceId === 12) {
        assert.equal(landing.exchangeVisit.actor, actor);
        assert.equal(stepMovement(state).ok, false);
        assert.equal(commitExchange(state, actor, landing.exchangeVisit, null).ok, true);
        assert.equal(commitExchange(state, actor, landing.exchangeVisit, null).ok, false);
        landing = walk(state);
      }
      assert.equal(landing.done, true);
      assert.equal(player.position, spaceId);
      assert.equal(events(state, 'land').length, 1);
      assert.equal(stepMovement(state).ok, false);
      assert.equal(state.lastLanding.spaceId, spaceId);
      assert.equal(player.crystals - balance, spaceId === 0 ? 220 : [6, 18].includes(spaceId) ? 50 : 0);
      if (spaceId === 0) {
        assert.equal(player.lapsCompleted, 1);
        assert.deepEqual(player.checkpoints, { A: false, B: false });
      }
      if (spaceId === 6 || spaceId === 18) assert.equal(player.checkpoints[spaceId === 6 ? 'A' : 'B'], true);
      if ([0, 2, 6, 18].includes(spaceId)) assert.equal(checkCommandSite(state, actor, 2).ok, true);
      if (spaceId === 1) {
        assert.equal(checkSummon(state, actor, rat, cards).ok, true);
        assert.equal(summonCreature(state, actor, rat, cards).ok, true);
        assert.equal(state.boardActionUsed, true);
      }
      if (spaceId === 3) {
        assert.equal(checkInvasion(state, actor, rat, cards).ok, true);
        const decision = getLandingDecision(state, actor);
        assert.equal(decision.toll, 20);
        const before = opponent.crystals;
        assert.equal(payLandingToll(state, actor, decision.landing).toll, 20);
        assert.equal(payLandingToll(state, actor, decision.landing).ok, false);
        assert.equal(opponent.crystals, before + 20);
        assert.equal(state.boardActionUsed, false);
      }
    });
  }

  test(`${actor}: Reverse Step reverses the committed route around Base`, () => {
    const state = fixture(actor);
    const player = state.participants[actor];
    cast(state, actor, 'card_332', actor);
    assert.deepEqual(planMovementRoute(state, actor, 2).path, [23, 22]);
    const roll = commitRoll(state, actor, () => .2);
    assert.deepEqual([roll.value, roll.path, roll.direction], [2, [23, 22], 'counterclockwise']);
    assert.deepEqual([player.direction, (player.statuses[0] ?? null)], ['clockwise', null]);
    walk(state);
    assert.equal(player.position, 22);
    assert.equal(player.direction, 'clockwise');
  });

  for (const [cardId, start, targets, destination] of [
    ['card_363', 0, [1, 23], 23], ['card_375', 0, [22], 22], ['card_403', 0, [2], 2],
    ['card_415', 0, [1], 1], ['card_423', 0, [23], 23], ['card_463', 9, [6, 12], 12],
  ]) {
    test(`${actor}: ${cards[cardId]?.name} quotes only nearest eligible targets and skips the die`, () => {
      const state = fixture(actor, start);
      const player = state.participants[actor];
      status(state, 'roll-one', 'card_389', actor);
      const instanceId = hand(state, actor, cardId);
      const options = checkSpell(state, actor, instanceId, cards);
      assert.deepEqual(options.targets.map(target => target.id), targets);
      assert(options.targets.every(target => target.distance === circuitDistance(start, target.id)));
      assert.equal(previewSpell(state, actor, instanceId, start, cards).ok, false);
      const result = commitSpell(state, actor, instanceId, destination, cards);
      assert.equal(result.ok, true, result.reason);
      assert.deepEqual([result.movement.kind, result.movement.path, player.position], ['transport', [], destination]);
      assert.equal(state.hasRolled, false);
      assert.equal(player.statuses[0].id, 'roll-one');
      assert.equal(commitRoll(state, actor, noRng).ok, false);
      assert.equal(events(state, 'land').length, 0);
      const initial = walk(state);
      if (destination === 12) {
        assert.equal(initial.exchangeVisit.spaceId, 12);
        assert.equal(commitExchange(state, actor, initial.exchangeVisit, null).ok, true);
        walk(state);
      } else assert.equal(checkSummonSite(state, actor).spaceId, destination);
      assert.equal(events(state, 'land').length, 1);
      assert.equal(events(state, 'income').length, 0);
      assert.equal(stepMovement(state).ok, false);
    });
  }

  test(`${actor}: Base Recall pays the caster's Base arrival and may win immediately`, () => {
    const state = fixture(actor, 9);
    const player = state.participants[actor];
    Object.assign(player, { crystals: 4900, checkpoints: { A: true, B: true } });
    const discard = hand(state, actor, 'card_18');
    const castId = hand(state, actor, 'card_480');
    assert.equal(checkSpell(state, actor, castId, cards).awaitingDiscards, true);
    const quote = previewSpell(state, actor, castId, actor, cards, [discard]);
    const result = commitSpell(state, actor, castId, actor, cards, quote);
    assert.equal(result.matchResult.winner, actor);
    assert.deepEqual([player.position, player.crystals, player.lapsCompleted, player.spent.length], [0, 5020, 1, 2]);
    assert.equal(state.phase, PHASES.FINISHED);
    assert.equal(stepMovement(state).ok, false);
  });

  test(`${actor}: Base Recall relocates inactive ${enemy} without lap, victory or an extra Board action`, () => {
    const state = fixture(actor);
    const player = state.participants[actor];
    const opponent = state.participants[enemy];
    Object.assign(player, { checkpoints: { A: true, B: true } });
    Object.assign(opponent, { position: 11, crystals: 5900, checkpoints: { A: true, B: true } });
    deploy(state, actor, 2);
    status(state, 'roll-two', 'card_390', actor);
    status(state, 'hand-stipend', 'card_365', enemy);
    const result = cast(state, actor, 'card_480', enemy, [hand(state, actor, 'card_18')]);
    assert.deepEqual(result.effectResult.transport, { participant: enemy, from: 11, to: 0 });
    assert.equal(result.movement.kind, 'skipped');
    assert.deepEqual([opponent.position, opponent.crystals, opponent.lapsCompleted, opponent.statuses], [0, 5900, 0, []]);
    assert.deepEqual(opponent.checkpoints, { A: true, B: true });
    assert.equal(state.matchResult, null);
    assert.equal(commitRoll(state, actor, noRng).ok, false);
    assert.equal(walk(state).done, true);
    assert.equal(checkCommandSite(state, actor, 2).ok, true);
    assert.equal(checkCommandSite(state, enemy, 2).ok, false);
    assert.equal(player.statuses[0].id, 'roll-two');
    assert.equal(player.lapsCompleted, 0);
    assert.deepEqual(player.checkpoints, { A: true, B: true });
    assert.equal(events(state, 'income').length, 0);
    assert.equal(events(state, 'land').length, 1);
  });

  test(`${actor}: Snare truncates a committed route and consumes itself once on actual entry`, () => {
    const state = fixture(actor, 4);
    deploy(state, enemy, 5);
    cast(state, actor, 'card_429', 5);
    assert.equal(state.territories[5].status.expiry.round, state.round + 2);
    assert.deepEqual(planMovementRoute(state, actor, 4).path, [5]);
    const roll = commitRoll(state, actor, () => .6);
    assert.deepEqual([roll.value, roll.path, roll.stopSpaceId], [4, [5], 5]);
    const landing = walk(state);
    assert.equal(state.territories[5].status, undefined);
    assert.equal(landing.decision.spaceId, 5);
    assert.equal(state.participants[actor].checkpoints.A, false);
    assert.equal(events(state, 'status-consumed').length, 1);
    assert.equal(stepMovement(state).ok, false);
  });

  test(`${actor}: Water Horse can be summoned legally and stops the opposing token on Water`, () => {
    const state = fixture(actor, 1);
    deploy(state, actor, 7);
    const summon = hand(state, actor, 'card_126');
    assert.equal(passSpell(state, actor).ok, true);
    commitRoll(state, actor, () => 0);
    walk(state);
    assert.equal(summonCreature(state, actor, summon, cards).ok, true);
    assert.equal(state.territories[2].creature.instance.cardId, 'card_126');
    assert.deepEqual(planMovementRoute(state, actor, 3, { startId: 1 }).path, [2, 3, 4]);
    assert(finishBoardActions(state, actor).ok);
    assert(passSpell(state, actor).ok);
    assert.equal(endTurn(state, actor).ok, true);
    state.participants[enemy].position = 1;
    assert.equal(passSpell(state, enemy).ok, true);
    const planned = planMovementRoute(state, enemy, 3);
    assert.equal(planned.stopReason.label, 'Water Horse');
    const roll = commitRoll(state, enemy, () => .4);
    assert.deepEqual(roll.path, planned.path);
    assert.equal(walk(state).decision.spaceId, 2);
    assert.equal(state.territories[2].creature.instance.cardId, 'card_126');
    state.territories[2].element = 'Earth';
    assert.deepEqual(planMovementRoute(state, enemy, 3, { startId: 1 }).path, [2, 3, 4]);
  });
}

test('A chosen direction commits the sampled result once and preserves continuing direction', () => {
  const state = fixture('player', 7);
  const player = state.participants.player;
  player.checkpoints.B = true;
  status(state, 'direction-choice', 'card_10', 'player');
  passSpell(state, 'player');
  let samples = 0;
  const roll = commitRoll(state, 'player', () => { samples++; return .99; });
  assert.deepEqual([roll.value, roll.directions], [6, ['clockwise', 'counterclockwise']]);
  assert.equal(samples, 1);
  assert.equal(stepMovement(state).ok, false);
  assert.equal(chooseMovementDirection(state, 'rival', 'counterclockwise').ok, false);
  assert.equal(chooseMovementDirection(state, 'player', 'left').ok, false);
  assert.deepEqual(chooseMovementDirection(state, 'player', 'counterclockwise').path, [6, 5, 4, 3, 2, 1]);
  assert.equal(chooseMovementDirection(state, 'player', 'clockwise').ok, false);
  assert.equal(commitRoll(state, 'player', noRng).ok, false);
  walk(state);
  assert.deepEqual([player.direction, player.checkpoints, (player.statuses[0] ?? null)], ['clockwise', { A: true, B: true }, null]);
  assert.deepEqual(traverse(0, 0), []);
});

test('Reversed movement qualifies a lap in either checkpoint order and checks Base victory', () => {
  const state = fixture('player', 7);
  const player = state.participants.player;
  Object.assign(player, { direction: 'counterclockwise', checkpoints: { A: false, B: true }, crystals: CONFIG.victoryTarget - 250 });
  status(state, 'roll-eight', 'card_393', 'player');
  passSpell(state, 'player');
  const roll = commitRoll(state, 'player', noRng);
  assert.deepEqual(roll.path, [6, 5, 4, 3, 2, 1, 0, 23]);
  assert.equal(walk(state).matchResult.winner, 'player');
  assert.deepEqual([player.position, player.crystals, player.lapsCompleted], [0, CONFIG.victoryTarget, 1]);
});

test('Teleport arrives at one checkpoint during casting and ignores the skipped route', () => {
  const state = fixture('player', 13);
  const player = state.participants.player;
  deploy(state, 'player', 14);
  const before = player.crystals;
  const spell = cast(state, 'player', 'card_463', 12);
  const exchange = walk(state).exchangeVisit;
  assert.equal(exchange.spaceId, 12);
  assert.equal(commitExchange(state, 'player', exchange, null).ok, true);
  walk(state);
  assert.equal(player.crystals, before - spell.cost);
  assert.deepEqual(state.commandSpaces, []);

  const second = fixture('player', 15);
  const recipient = second.participants.player;
  deploy(second, 'player', 17);
  const result = cast(second, 'player', 'card_463', 18);
  assert.equal(recipient.checkpoints.B, true);
  assert.equal(recipient.crystals, 1000 - result.cost + 50);
  assert.equal(events(second, 'income').length, 1);
  walk(second);
  assert.equal(events(second, 'income').length, 1);
  assert.equal(checkCommandSite(second, 'player', 17).ok, true);
});

test('A direct move skips intermediate Checkpoint B, enemy tolls and Snare', () => {
  const state = fixture('player', 21);
  for (const territory of Object.values(state.territories)) if (territory.element === 'Fire') territory.element = 'Water';
  state.territories[16].element = 'Fire';
  deploy(state, 'rival', 19);
  status(state, 'snare', 'card_429', 19);
  const result = cast(state, 'player', 'card_415', 16);
  assert.equal(result.target.distance, 5);
  assert.equal(state.participants.player.checkpoints.B, false);
  assert.equal(state.territories[19].status.id, 'snare');
  assert.equal(walk(state).done, true);
  assert.equal(state.participants.player.crystals, 1000 - result.cost);
  assert.deepEqual(state.commandSpaces, []);
});

test('Snare survives non-traversal arrival and is consumed even on the last rolled edge', () => {
  const state = fixture('player', 2);
  deploy(state, 'player', 2);
  status(state, 'snare', 'card_429', 2);
  cast(state, 'player', 'card_388', 'player');
  commitRoll(state, 'player', noRng);
  walk(state);
  assert.equal(state.territories[2].status.id, 'snare');
  assert(finishBoardActions(state, 'player').ok);
  assert(passSpell(state, 'player').ok);
  assert(endTurn(state, 'player').ok);
  state.participants.rival.position = 1;
  passSpell(state, 'rival');
  assert.equal(commitRoll(state, 'rival', () => 0).stopSpaceId, 2);
  assert.equal(walk(state).decision.spaceId, 2);
  assert.equal(state.territories[2].status, undefined);
});

test('Exchange remains landing-only when a rolled route crosses it', () => {
  const state = fixture('player', 11);
  passSpell(state, 'player');
  assert.deepEqual(commitRoll(state, 'player', () => .2).path, [12, 13]);
  assert.deepEqual(stepMovement(state), { ok: true, done: false });
  assert.equal(state.exchangeVisit, null);
  assert.equal(walk(state).done, true);
  assert.equal(state.lastLanding.spaceId, 13);
});

test('An enemy teleport arrival opens one invasion or toll decision and resumes debt settlement', () => {
  const state = fixture('player', 3);
  const player = state.participants.player;
  deploy(state, 'rival', 2);
  player.crystals = cards.card_403.costCrystals;
  player.shares.Fire = 10;
  cast(state, 'player', 'card_403', 2);
  const { decision } = walk(state);
  const result = payLandingToll(state, 'player', decision);
  assert.deepEqual([result.toll, result.blocked, state.phase], [20, true, PHASES.PENDING_DEBT]);
  assert.equal(stepMovement(state).ok, false);
  const sale = previewDebtShareSale(state, 'player', 'Fire', 2);
  assert.equal(liquidateShares(state, 'player', sale).blocked, false);
  assert.equal(state.phase, PHASES.LANDING);
  assert.equal(state.tollObligation.paid, 20);
  assert.equal(payLandingToll(state, 'player', decision).ok, false);
});

test('Spell Guard negates Base Recall and leaves the caster able to roll normally', () => {
  const state = fixture('player', 12);
  state.participants.rival.position = 3;
  status(state, 'spell-guard', 'card_329', 'rival');
  const result = cast(state, 'player', 'card_480', 'rival', [hand(state, 'player', 'card_18')]);
  assert.equal(result.negated, true);
  assert.equal(state.participants.rival.position, 3);
  assert.deepEqual(state.participants.rival.statuses, []);
  assert.equal(state.movement, null);
  assert.equal(state.exchangeVisit, null);
  assert.deepEqual(commitRoll(state, 'player', () => 0).path, [13]);
});

test('Base Recall skips the caster’s roll without creating an Exchange visit at the caster’s position', () => {
  const state = fixture('player', 12);
  state.participants.rival.position = 3;
  cast(state, 'player', 'card_480', 'rival', [hand(state, 'player', 'card_18')]);
  assert.equal(walk(state).done, true);
  assert.equal(state.exchangeVisit, null);
  assert.equal(state.lastLanding.spaceId, 12);
});

test('A stale transportation quote and an empty target set leave the spell and payment untouched', () => {
  const state = fixture('player');
  const copy = hand(state, 'player', 'card_363');
  const quote = previewSpell(state, 'player', copy, 23, cards);
  assert.equal(quote.ok, true);
  deploy(state, 'rival', 23);
  assert.equal(commitSpell(state, 'player', copy, 23, cards, quote).ok, false);
  for (const id of Object.keys(state.territories)) deploy(state, 'rival', Number(id));
  assert.match(checkSpell(state, 'player', copy, cards).reason, /No legal target/);
  assert.equal(state.participants.player.crystals, 1000);
  assert.equal(state.participants.player.hand.length, 1);
  assert.equal(state.phase, PHASES.SPELL);
});

test('An unused Snare expires at its applying participant’s Spell phase two rounds later', () => {
  const state = fixture('player', 4);
  deploy(state, 'rival', 5);
  cast(state, 'player', 'card_429', 5);
  state.round += 2;
  expirePhaseStatuses(state, PHASES.DRAW);
  assert.equal(state.territories[5].status.id, 'snare');
  state.activeParticipant = 'rival';
  expirePhaseStatuses(state, PHASES.SPELL);
  assert.equal(state.territories[5].status.id, 'snare');
  state.activeParticipant = 'player';
  expirePhaseStatuses(state, PHASES.SPELL);
  assert.equal(state.territories[5].status, undefined);
  assert.deepEqual(planMovementRoute(state, 'player', 3).path, [5, 6, 7]);
});

test('An inactive legacy movement path relocates directly without a turn or landing event', () => {
  const state = fixture('player', 3);
  const opponent = state.participants.rival;
  Object.assign(opponent, { position: 5, crystals: 5900, checkpoints: { A: false, B: true } });
  status(state, 'hand-stipend', 'card_365', 'rival');
  state.movement = { participant: 'rival', path: [6, 7, 0], index: 0 };
  assert.deepEqual(stepMovement(state), { ok: true, done: true });
  assert.deepEqual([opponent.position, opponent.crystals, opponent.lapsCompleted, opponent.statuses], [0, 5900, 0, []]);
  assert.deepEqual(opponent.checkpoints, { A: false, B: true });
  assert.equal(state.matchResult, null);
  assert.equal(state.lastLanding, null);
  assert.equal(state.activeParticipant, 'player');
  assert.equal(stepMovement(state).ok, false);
});
