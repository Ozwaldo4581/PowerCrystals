import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { applyBoardSpell } from '../direct-board-effects.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { acknowledgeCombat, canFinishBoardActions, checkInvasion, checkSummon, commandSpacesFor, commitEquipment, commitInvasion,
  commitSpell, completeInvasion, declineQuickAction, executeTerritoryCommand, PHASES, previewSpell,
  previewTerritoryCommand, summonCreature } from '../rules.js';
import { createSession } from '../session.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(read('../Power_Crystals_Fixed_Decks.json'));
const ordinary = ['a', 'b', 'c', 'd', 'e', 'f'].flatMap(wave =>
  validateExpansionCards(read(`../assets/power-crystals-expansion-${wave}.json`)));
const { cardsById: cards } = createPlayableCatalog(fixed, { ordinary });
const copy = cardId => expandRecipe({ [cardId]: 1 })[0];
const other = actor => actor === 'player' ? 'rival' : 'player';
const source = 2;
const destination = 3;
const distant = 8;
const improve = { kind: 'improve', spaceId: source, target: 2 };
const movement = { kind: 'move', spaceId: source, target: destination };

function board(actor, state = createInitialState()) {
  const enemy = other(actor);
  Object.assign(state, { activeParticipant: actor, turnOrder: [actor, enemy], phase: PHASES.LANDING,
    hasRolled: true, commandSpaces: [source] });
  const participant = state.participants[actor];
  Object.assign(participant, { position: source, crystals: 500 });
  return { state, actor, enemy, participant };
}

function inhabit(state, spaceId, actor, cardId, stats) {
  const { attack, health, maxHealth } = cards[cardId];
  const creature = { instance: copy(cardId), attack, health, maxHealth, ...stats };
  Object.assign(state.territories[spaceId], { owner: actor, creature });
  return creature.instance;
}

function hand(state, actor, cardId) {
  const instance = copy(cardId);
  state.participants[actor].hand.push(instance);
  return instance;
}

function settle(state, actor, enemy) {
  assert(commitEquipment(state, actor, state.equipmentDecision, null, cards).ok);
  const { encounter } = commitEquipment(state, enemy, state.equipmentDecision, null, cards, () => 0);
  assert(encounter);
  assert(completeInvasion(state, encounter, { rng: () => 0 }).ok);
  assert.equal(completeInvasion(state, encounter).ok, false);
  return state.combatResult;
}

function assertEntry(state, actor, cardId, statusId) {
  const status = state.territories[source].status;
  assert.deepEqual([status?.id, status?.sourceCardId, status?.target, status?.appliedBy, status?.phase],
    [statusId, cardId, source, actor, PHASES.LANDING]);
  assert.equal(state.log.filter(entry => entry.kind === 'status-applied').length, 1);
}

function assertQuick(state, actor, instance, spaceId = source) {
  assert.deepEqual(state.quickAction, { actor, spaceId, instanceId: instance.instanceId });
  assert.deepEqual(commandSpacesFor(state, actor), [spaceId]);
  assert.equal(canFinishBoardActions(state, actor), false);
  assert.equal(state.boardActionUsed, true);
  assert.equal(state.log.filter(entry => entry.quickActionEvent === 'granted').length, 1);
}

for (const actor of ['player', 'rival']) {
  for (const [cardId, statusId] of [['card_127', 'long-march'], ['card_130', 'land-ward'],
    ['card_140', 'heavy-toll'], ['card_200', 'snare']]) {
    test(`${actor} summons ${cards[cardId].name} with its intrinsic entry status exactly once`, () => {
      const { state, participant } = board(actor);
      const instance = hand(state, actor, cardId);
      const discards = cardId === 'card_200' ? [hand(state, actor, 'card_16').instanceId] : undefined;
      if (discards) assert.equal(checkSummon(state, actor, instance.instanceId, cards).awaitingDiscards, true);
      const quote = checkSummon(state, actor, instance.instanceId, cards, discards);
      assert.equal(quote.entryStatusId, statusId);
      assert.equal(state.territories[source].status, undefined);
      assert(summonCreature(state, actor, instance.instanceId, cards, discards, quote).ok);
      assertEntry(state, actor, cardId, statusId);
      assert.equal(state.quickAction, null);
      assert.equal(summonCreature(state, actor, instance.instanceId, cards, discards).ok, false);
      assert.equal(participant.spent.length, discards?.length ?? 0);
      if (cardId === 'card_200') assert.deepEqual(state.territories[source].status.expiry,
        { kind: 'phase', round: state.round + 2, phase: PHASES.LANDING, participant: actor });
    });
  }

  for (const cardId of ['card_10', 'card_62', 'card_77', 'card_101', 'card_165', 'card_167', 'card_169', 'card_177', 'card_179', 'card_192']) {
    test(`${actor} can decline ${cards[cardId].name}'s single immediate command after a summon`, () => {
      const { state, enemy } = board(actor);
      inhabit(state, distant, actor, 'card_16');
      const incoming = hand(state, actor, cardId);
      assert.equal(checkSummon(state, actor, incoming.instanceId, cards).grantsQuickAction, true);
      assert(summonCreature(state, actor, incoming.instanceId, cards).ok);
      assertQuick(state, actor, incoming);
      const decision = state.quickAction;
      assert.equal(declineQuickAction(state, enemy, decision).ok, false);
      assert.equal(declineQuickAction(state, actor, { ...decision }).ok, false);
      assert(declineQuickAction(state, actor, decision).ok);
      assert.equal(declineQuickAction(state, actor, decision).ok, false);
      assert.equal(canFinishBoardActions(state, actor), true);
      assert.match(previewTerritoryCommand(state, actor, improve, cards).reason, /already been used/);
    });
  }

  test(`${actor}'s hand exchange clears the previous status and applies the replacement's intrinsic status`, () => {
    const { state, enemy, participant } = board(actor);
    const outgoing = inhabit(state, source, actor, 'card_16');
    applyStatus(state, makeStatus('land-ward', 'card_405', source, enemy, state));
    applyStatus(state, makeStatus('curse-ward', 'card_385', actor, actor, state));
    state.log.length = 0;
    const incoming = hand(state, actor, 'card_140');
    const request = { kind: 'exchange', spaceId: source, target: incoming.instanceId };
    const quote = previewTerritoryCommand(state, actor, request, cards);
    assert.equal(quote.entryStatusId, 'heavy-toll');
    assert.equal(state.territories[source].status.id, 'land-ward');
    assert(executeTerritoryCommand(state, actor, request, cards, { expected: quote }).ok);
    assertEntry(state, actor, 'card_140', 'heavy-toll');
    assert.deepEqual(participant.hand, [outgoing]);
    assert.equal(participant.statuses[0].id, 'curse-ward');
    assert.equal(state.log.filter(entry => /was cleared when the creature left/.test(entry.text)).length, 1);
  });

  test(`${actor}'s Quick exchange grants a paid, scoped command and forbids another exchange`, () => {
    const { state, participant } = board(actor);
    const outgoing = inhabit(state, source, actor, 'card_16');
    inhabit(state, distant, actor, 'card_16');
    applyStatus(state, makeStatus('far-command', 'card_439', actor, actor, state));
    const incoming = hand(state, actor, 'card_62');
    const request = { kind: 'exchange', spaceId: source, target: incoming.instanceId };
    assert.equal(previewTerritoryCommand(state, actor, request, cards).grantsQuickAction, true);
    assert(executeTerritoryCommand(state, actor, request, cards).ok);
    assertQuick(state, actor, incoming);
    assert.match(previewTerritoryCommand(state, actor, { ...request, target: outgoing.instanceId }, cards).reason, /Exchange Creature is unavailable/);
    assert.match(previewTerritoryCommand(state, actor, { ...improve, spaceId: distant }, cards).reason, /newly placed creature/);
    const quote = previewTerritoryCommand(state, actor, improve, cards);
    assert.equal(quote.cost, 100);
    assert(executeTerritoryCommand(state, actor, improve, cards, { expected: quote }).ok);
    assert.equal(state.territories[source].level, 2);
    assert.equal(participant.crystals, 500 - cards.card_62.costCrystals - 100);
    assert.equal(state.quickAction, null);
    assert.equal(canFinishBoardActions(state, actor), true);
    assert.equal(executeTerritoryCommand(state, actor, improve, cards, { expected: quote }).ok, false);
    assert.equal(state.log.filter(entry => entry.quickAction).length, 1);
  });

  for (const cardId of ['card_62', 'card_127']) {
    test(`${actor}'s hand invasion with ${cards[cardId].name} resolves entry after capture and before the next command`, () => {
      const { state, enemy, participant } = board(actor);
      inhabit(state, source, enemy, 'card_16', { attack: 0, health: 1 });
      applyStatus(state, makeStatus('half-toll', 'card_373', source, enemy, state));
      state.log.length = 0;
      state.phase = PHASES.LANDING_DECISION;
      state.lastLanding = Object.freeze({ id: 1, visitor: actor, spaceId: source });
      const incoming = hand(state, actor, cardId);
      const quote = checkInvasion(state, actor, incoming.instanceId, cards);
      assert(quote.ok, quote.reason);
      assert(commitInvasion(state, actor, state.lastLanding, incoming.instanceId, cards, undefined, quote).ok);
      assert.equal(state.quickAction, null);
      assert.equal(state.territories[source].status.id, 'half-toll');
      const result = settle(state, actor, enemy);
      assert.equal(result.outcome, 'captured');
      assert.equal(state.territories[source].creature.instance, incoming);
      assert.equal(participant.crystals, 500 - cards[cardId].costCrystals);
      assert.equal(canFinishBoardActions(state, actor), false);
      if (cardId === 'card_127') assertEntry(state, actor, cardId, 'long-march');
      else {
        assertQuick(state, actor, incoming);
        assert.equal(declineQuickAction(state, actor, state.quickAction).ok, false, 'Combat acknowledgment comes first');
      }
      assert(acknowledgeCombat(state, result));
      if (cardId === 'card_62') assert(declineQuickAction(state, actor, state.quickAction).ok);
      assert.equal(canFinishBoardActions(state, actor), true);
    });
  }

  test(`${actor}'s Quick move can capture through combat without granting another command`, () => {
    const { state, enemy } = board(actor);
    inhabit(state, destination, enemy, 'card_16', { attack: 0, health: 1 });
    const incoming = hand(state, actor, 'card_62');
    assert(summonCreature(state, actor, incoming.instanceId, cards).ok);
    assertQuick(state, actor, incoming);
    const committed = executeTerritoryCommand(state, actor, movement, cards);
    assert(committed.ok && committed.battle);
    assert.equal(state.quickAction, null);
    const result = settle(state, actor, enemy);
    assert.equal(result.outcome, 'captured');
    assert(acknowledgeCombat(state, result));
    assert.equal(state.territories[destination].creature.instance, incoming);
    assert.equal(state.quickAction, null);
    assert.equal(canFinishBoardActions(state, actor), true);
    assert.equal(state.log.filter(entry => entry.quickActionEvent === 'granted').length, 1);
    assert.equal(state.log.filter(entry => entry.quickAction && entry.kind === 'combat').length, 1);
  });
}

test('Normal movement removes Long March, and generated spell placement grants neither entry hook', () => {
  const { state, actor } = board('player');
  inhabit(state, source, actor, 'card_127');
  applyStatus(state, makeStatus('long-march', 'card_127', source, actor, state));
  assert(executeTerritoryCommand(state, actor, { ...movement, target: distant }, cards).ok);
  assert.equal(state.territories[source].status, undefined);
  assert.equal(state.territories[distant].status, undefined);
  for (const [spaceId, cardId] of [[source, 'card_140'], [destination, 'card_62']]) {
    const placed = applyBoardSpell(state, actor, { operation: 'place' }, { location: spaceId, placementDefinition: cards[cardId] }, {});
    assert.equal(placed.placedSpaceId, spaceId);
    assert.equal(state.territories[spaceId].status, undefined);
    assert.equal(state.quickAction, null);
  }
});

test('A failed hand invasion grants no Quick action', () => {
  const { state, actor, enemy } = board('player');
  inhabit(state, source, enemy, 'card_16', { attack: 0, health: 100, maxHealth: 100 });
  state.phase = PHASES.LANDING_DECISION;
  state.lastLanding = Object.freeze({ id: 1, visitor: actor, spaceId: source });
  const incoming = hand(state, actor, 'card_62');
  assert(commitInvasion(state, actor, state.lastLanding, incoming.instanceId, cards).ok);
  const result = settle(state, actor, enemy);
  assert.equal(result.outcome, 'retreat');
  assert(acknowledgeCombat(state, result));
  assert.equal(state.quickAction, null);
  assert.equal(state.log.some(entry => entry.quickActionEvent), false);
});

test('A spell-forced relocation clears old status and never grants natural entry effects', () => {
  const { state, actor } = board('player');
  state.phase = PHASES.SPELL;
  state.hasRolled = false;
  const witch = inhabit(state, source, actor, 'card_127');
  const owl = inhabit(state, destination, actor, 'card_10');
  applyStatus(state, makeStatus('long-march', 'card_127', source, actor, state));
  const spell = hand(state, actor, 'card_437');
  const quote = previewSpell(state, actor, spell.instanceId, `${source}/${destination}`, cards);
  assert(quote.ok, quote.reason);
  assert(commitSpell(state, actor, spell.instanceId, quote.target.id, cards, quote, { rng: () => 0 }).ok);
  assert.equal(state.territories[source].creature.instance, owl);
  assert.equal(state.territories[destination].creature.instance, witch);
  assert.equal(state.territories[source].status, undefined);
  assert.equal(state.territories[destination].status, undefined);
  assert.equal(state.quickAction, null);
});

test('Quick action retains targeting, level locks, pricing, and the opportunity to decline when no command is legal', () => {
  const { state, actor, participant, enemy } = board('player');
  inhabit(state, source - 1, actor, 'card_16');
  inhabit(state, destination, actor, 'card_16');
  const incoming = hand(state, actor, 'card_10');
  participant.crystals = 10;
  assert(summonCreature(state, actor, incoming.instanceId, cards).ok);
  const decision = state.quickAction;
  applyStatus(state, makeStatus('land-freeze', 'card_358', actor, enemy, state));
  assert.match(previewTerritoryCommand(state, actor, improve, cards).reason, /Land Freeze/);
  assert.match(previewTerritoryCommand(state, actor, { kind: 'terrain', spaceId: source, target: 'Fire' }, cards).reason, /Requires 300 crystals/);
  assert.match(previewTerritoryCommand(state, actor, movement, cards).reason, /occupied by your creature/);
  assert.match(previewTerritoryCommand(state, actor, { kind: 'activate', spaceId: source, target: actor }, cards).reason, /Requires 30 crystals/);
  assert.equal(state.quickAction, decision);
  assert(declineQuickAction(state, actor, decision).ok);
});

test('A successful Quick terrain change pays the existing command price and spends the grant', () => {
  const { state, actor, participant } = board('rival');
  const incoming = hand(state, actor, 'card_62');
  assert(summonCreature(state, actor, incoming.instanceId, cards).ok);
  const request = { kind: 'terrain', spaceId: source, target: 'Fire' };
  const quote = previewTerritoryCommand(state, actor, request, cards);
  assert.equal(quote.cost, 300);
  assert(executeTerritoryCommand(state, actor, request, cards, { expected: quote }).ok);
  assert.equal(state.territories[source].element, 'Fire');
  assert.equal(participant.crystals, 500 - cards.card_62.costCrystals - 300);
  assert.equal(state.quickAction, null);
  assert.equal(canFinishBoardActions(state, actor), true);
});

function session(t, { startRival = false, summonView } = {}) {
  const queued = [];
  let state;
  let coins = 0;
  const game = createSession({ cardsById: cards, render: next => { state = next; }, summonView,
    rng: () => startRival && coins++ === 0 ? .9 : 0, schedule: callback => queued.push(callback) });
  t.after(() => game.stop());
  game.start();
  return { game, state, flush() {
    for (let limit = 40; queued.length; limit--) {
      assert(limit > 0, 'Scheduled continuation did not finish');
      const next = queued.shift();
      next();
      next();
    }
  } };
}

test('Player summon presentation locks the immediate command until the summon animation completes once', t => {
  let finish;
  const { game, state } = session(t, { summonView: { reset() {}, play(_event, complete) { finish = complete; } } });
  const { actor } = board('player', state);
  const incoming = hand(state, actor, 'card_62');
  game.inspectCard(incoming.instanceId);
  assert(game.summon(incoming.instanceId, source));
  assert.equal(game.declineQuickAction(), false);
  assert.equal(game.previewCommand(improve).ok, false);
  finish();
  finish();
  assertQuick(state, actor, incoming);
  assert.equal(game.end(), false);
  const quote = game.previewCommand(improve);
  assert(quote.ok);
  assert(game.confirmCommand(quote));
  assert.equal(game.confirmCommand(quote), false);
  assert.equal(state.territories[source].level, 2);
  assert(game.end());
});

test('Rival resolves its immediate command decision autonomously before handing over the turn', t => {
  const { state, flush } = session(t, { startRival: true });
  assert.equal(state.activeParticipant, 'rival');
  const incoming = hand(state, 'rival', 'card_62');
  flush();
  const grant = state.log.find(entry => entry.quickActionEvent === 'granted');
  assert.equal(grant.instanceId, incoming.instanceId);
  assert.equal(grant.actor, 'rival');
  assert.equal(state.log.filter(entry => entry.quickAction || entry.quickActionEvent === 'declined').length, 1);
  assert.equal(state.quickAction, null);
  assert.equal(state.activeParticipant, 'player');
});

test('Canceling a command preview and rejecting a stale confirmation leave the Quick decision open', t => {
  const { game, state } = session(t);
  const { actor, enemy, participant } = board('player', state);
  const incoming = hand(state, actor, 'card_62');
  game.inspectCard(incoming.instanceId);
  assert(game.summon(incoming.instanceId, source));
  const decision = state.quickAction;
  const canceled = game.previewCommand(improve);
  assert(canceled.ok);
  game.cancelCommand();
  assert.equal(game.confirmCommand(canceled), false);
  assert.equal(state.quickAction, decision);
  const stale = game.previewCommand(improve);
  assert(stale.ok);
  applyStatus(state, makeStatus('land-freeze', 'card_358', actor, enemy, state));
  assert.equal(game.confirmCommand(stale), false);
  assert.equal(state.quickAction, decision);
  assert.equal(participant.crystals, 500 - cards.card_62.costCrystals);
  assert.equal(state.territories[source].level, 1);
  assert(game.declineQuickAction(decision));
  assert.equal(game.declineQuickAction(decision), false);
  assert(game.end());
});

test('Player Quick movement through combat spends the grant once and handles a full hand on retreat', t => {
  const { game, state, flush } = session(t);
  const { actor, enemy, participant } = board('player', state);
  inhabit(state, source, actor, 'card_16');
  inhabit(state, destination, enemy, 'card_16', { attack: 0, health: 100, maxHealth: 100 });
  const incoming = hand(state, actor, 'card_62');
  for (let index = 0; index < 5; index++) hand(state, actor, 'card_16');
  game.inspect(source);
  assert(game.confirmCommand(game.previewCommand({ kind: 'exchange', spaceId: source, target: incoming.instanceId })));
  assertQuick(state, actor, incoming);
  const command = game.previewCommand(movement);
  assert(game.confirmCommand(command));
  assert.equal(game.confirmCommand(command), false);
  assert(game.chooseEquipment(state.equipmentDecision, null));
  flush();
  const result = state.combatResult;
  assert.equal(result.outcome, 'retreat');
  assert.equal(result.returned, 'spent');
  assert.equal(participant.hand.length, 6);
  assert.equal(participant.spent.filter(copy => copy.cardId === 'card_62').length, 1);
  assert(game.continueCombat(result));
  assert.equal(game.continueCombat(result), false);
  assert.equal(state.quickAction, null);
  assert(game.end());
});

test('The immediate-command continuation pauses for mandatory liquidation before resuming', t => {
  const { game, state, flush } = session(t);
  const { actor, enemy, participant } = board('player', state);
  const instance = inhabit(state, source, actor, 'card_212');
  // A fixture grant exercises the generic debt continuation using an existing debt-producing activation.
  state.boardActionUsed = true;
  state.quickAction = Object.freeze({ actor, spaceId: source, instanceId: instance.instanceId });
  const debtor = state.participants[enemy];
  Object.assign(debtor.shares, { Fire: 4, Air: 3 });
  debtor.crystals = 10;
  game.inspect(source);
  const quote = game.previewCommand({ kind: 'activate', spaceId: source, target: enemy });
  assert(game.confirmCommand(quote));
  assert.equal(state.quickAction, null);
  assert.equal(state.phase, PHASES.PENDING_DEBT);
  assert.equal(game.end(), false);
  flush();
  assert.equal(state.phase, PHASES.LANDING);
  assert.equal(state.activeParticipant, actor);
  assert.equal(participant.crystals, 440);
  assert.equal(state.log.filter(entry => entry.quickAction).length, 1);
  assert(game.end());
});
