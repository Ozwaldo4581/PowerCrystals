import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CONFIG } from '../config.js';
import { destroyBoardCreature } from '../destruction.js';
import { deriveEconomy, landingToll } from '../economy.js';
import { checkEquipment } from '../equipment.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { checkInvasion, checkSummon, chooseTurnOrder, commandSpacesFor, commitEquipment, commitInvasion, commitRoll, commitSpell,
  completeInvasion, endTurn, executeTerritoryCommand, finishBoardActions, getLandingDecision, liquidateShares, passSpell, payLandingToll, PHASES,
  previewDebtShareSale, previewSpell, previewTerritoryCommand, processArrival, stepMovement } from '../rules.js';
import { clearStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const fixed = read('../Power_Crystals_Fixed_Decks.json');
const { decksById } = validateFixedDecks(fixed);
const cards = Object.fromEntries([fixed, ...['a', 'b', 'c', 'd'].map(wave => read(`../assets/power-crystals-expansion-${wave}.json`))]
  .flatMap(source => source.cards.map(card => [card.id, card])));
const other = actor => actor === 'player' ? 'rival' : 'player';
const noRng = () => { throw new Error('This action has no random choice.'); };
const copy = cardId => expandRecipe({ [cardId]: 1 })[0];

function fixture(actor) {
  const state = createInitialState();
  chooseTurnOrder(state, () => actor === 'player' ? 0 : .9);
  state.participants[actor].crystals = 1000;
  return state;
}

function deploy(state, owner, id, cardId, { level = 1, ...changes } = {}) {
  const { attack, health, maxHealth } = cards[cardId];
  const creature = { instance: copy(cardId), attack, health, maxHealth, ...changes };
  Object.assign(state.territories[id], { owner, level, creature });
  return creature;
}

function cast(state, actor, cardId, target, rng = noRng) {
  state.phase = PHASES.SPELL;
  const instance = copy(cardId);
  state.participants[actor].hand.push(instance);
  const quote = previewSpell(state, actor, instance.instanceId, target, cards);
  assert.equal(quote.ok, true, quote.reason);
  const result = commitSpell(state, actor, instance.instanceId, target, cards, quote, { rng });
  assert.equal(result.ok, true, result.reason);
  assert.equal(commitSpell(state, actor, instance.instanceId, target, cards, quote, { rng: noRng }).ok, false);
  return result;
}

function landOnNextSpace(state, actor, from = 0) {
  if (state.phase === PHASES.SPELL) assert.equal(passSpell(state, actor).ok, true);
  state.participants[actor].position = from;
  assert.equal(commitRoll(state, actor, () => 0).ok, true);
  assert.equal(stepMovement(state).done, true);
  return state.lastLanding;
}

function commandReady(state, id) {
  state.phase = PHASES.LANDING;
  state.hasRolled = true;
  state.commandSpaces = [id];
}

function finishBoardTurn(state, actor) {
  commandReady(state, 1);
  assert(finishBoardActions(state, actor).ok);
  assert(passSpell(state, actor).ok);
  assert.equal(endTurn(state, actor).ok, true);
}

for (const actor of ['player', 'rival']) {
  const enemy = other(actor);

  test(`${actor}: toll factors combine before rounding and toll prevention preserves legal landing choices`, () => {
    const state = fixture(actor);
    deploy(state, enemy, 1, 'card_65');
    state.territories[1].baseValue = 93;
    assert.equal(deriveEconomy(state).territories[1].toll, 37);
    cast(state, actor, 'card_383', 1);
    assert.equal(deriveEconomy(state).territories[1].toll, 55);
    cast(state, actor, 'card_373', 1);
    assert.equal(deriveEconomy(state).territories[1].toll, 18);

    cast(state, actor, 'card_335', enemy);
    const invader = copy('card_16');
    state.participants[actor].hand.push(invader);
    deploy(state, actor, 3, 'card_16');
    const landing = landOnNextSpace(state, actor);
    assert.equal(getLandingDecision(state, actor).toll, 0);
    assert.equal(checkInvasion(state, actor, invader.instanceId, cards).ok, true);
    const result = payLandingToll(state, actor, landing);
    assert.equal(result.toll, 0);
    assert.equal(state.boardActionUsed, false);
    assert.equal(state.phase, PHASES.LANDING);
    assert.equal(payLandingToll(state, actor, landing).ok, false);
    assert.equal(landingToll(state, enemy, 3), 20, 'Toll Lock does not waive the affected player’s payments');
  });

  test(`${actor}: Truce and Safe Haven prohibit invasions, while Gem Golem prevents collection alone`, () => {
    const state = fixture(actor);
    deploy(state, enemy, 1, 'card_17');
    deploy(state, enemy, 3, 'card_16');
    deploy(state, actor, 2, 'card_16');
    deploy(state, actor, 4, 'card_72');
    assert.equal(landingToll(state, actor, 1), 0);
    const invader = copy('card_16');
    state.participants[actor].hand.push(invader);
    cast(state, actor, 'card_400', actor);
    const landing = landOnNextSpace(state, actor);
    assert.match(checkInvasion(state, actor, invader.instanceId, cards).reason, /Truce/);
    assert.equal(payLandingToll(state, actor, landing).toll, 0);
    assert.equal(landingToll(state, enemy, 2), 20, 'Truce does not prevent collecting toll');
    commandReady(state, 2);
    assert.match(previewTerritoryCommand(state, actor, { kind: 'move', spaceId: 2, target: 3 }, cards).reason, /Truce/);
    assert.equal(previewTerritoryCommand(state, actor, { kind: 'improve', spaceId: 2, target: 2 }, cards).ok, true);

    clearStatus(state, 'player', actor);
    state.hasRolled = false;
    cast(state, actor, 'card_419', 3);
    commandReady(state, 2);
    assert.match(previewTerritoryCommand(state, actor, { kind: 'move', spaceId: 2, target: 3 }, cards).reason, /Safe Haven/);
    commandReady(state, 4);
    const activation = { kind: 'activate', spaceId: 4, target: 3 };
    assert.match(executeTerritoryCommand(state, actor, activation, cards).reason, /Safe Haven/);
    assert.equal(state.boardActionUsed, false);
    assert.equal(landingToll(state, actor, 3), 0);
    clearStatus(state, 'territory', 3);
    state.hasRolled = false;
    cast(state, actor, 'card_405', 3);
    commandReady(state, 4);
    assert.equal(previewTerritoryCommand(state, actor, activation, cards).ok, true, 'Movement can enter a Land Ward territory');
  });

  test(`${actor}: level locks share command and spell rules while vacancy still resets the land`, () => {
    const state = fixture(actor);
    deploy(state, actor, 1, 'card_234', { level: 3 });
    deploy(state, enemy, 3, 'card_16', { level: 3 });
    deploy(state, enemy, 4, 'card_16', { level: 3 });
    deploy(state, actor, 5, 'card_16');
    commandReady(state, 1);
    assert.match(previewTerritoryCommand(state, actor, { kind: 'improve', spaceId: 1, target: 4 }, cards).reason, /Tangleweed/);
    state.hasRolled = false;
    cast(state, actor, 'card_386', 3);
    cast(state, actor, 'card_352', 'area');
    assert.deepEqual([1, 3, 4].map(id => state.territories[id].level), [3, 3, 2]);
    cast(state, actor, 'card_358', actor);
    commandReady(state, 5);
    assert.match(previewTerritoryCommand(state, actor, { kind: 'improve', spaceId: 5, target: 2 }, cards).reason, /Land Freeze/);
    state.hasRolled = false;
    cast(state, actor, 'card_351', 'area');
    assert.equal(state.participants[actor].statuses[0].id, 'land-freeze');
    assert.equal(state.territories[3].status.id, 'sanctum');
    cast(state, actor, 'card_407', 4);
    assert.equal(state.territories[4].level, 2);
    clearStatus(state, 'player', actor);
    cast(state, actor, 'card_361', 5);
    assert.equal(state.territories[5].level, 1);
    commandReady(state, 5);
    assert.match(previewTerritoryCommand(state, actor, { kind: 'improve', spaceId: 5, target: 2 }, cards).reason, /Land Lock/);
    destroyBoardCreature(state, 1, { actor: enemy, cardId: 'card_409' });
    assert.equal(state.territories[1].level, 1);
    assert.equal(state.territories[1].owner, null);
    assert.equal(state.areaStatuses['land-lock'].id, 'land-lock');
  });

  test(`${actor}: Summon Ban forbids hand summons, invasion, exchange, and assists only`, () => {
    const state = fixture(actor);
    cast(state, actor, 'card_449', enemy);
    const fighter = copy('card_16');
    const item = copy('card_254');
    state.participants[enemy].hand.push(fighter, item);
    state.activeParticipant = enemy;
    state.turnIndex = 1;
    state.phase = PHASES.SPELL;
    const vacant = landOnNextSpace(state, enemy);
    assert.equal(vacant.spaceId, 1);
    assert.match(checkSummon(state, enemy, fighter.instanceId, cards).reason, /Summon Ban/);
    deploy(state, enemy, 2, 'card_16');
    commandReady(state, 2);
    assert.match(previewTerritoryCommand(state, enemy, { kind: 'exchange', spaceId: 2, target: fighter.instanceId }, cards).reason, /Summon Ban/);
    assert.equal(previewTerritoryCommand(state, enemy, { kind: 'move', spaceId: 2, target: 3 }, cards).ok, true);
    deploy(state, actor, 3, 'card_16');
    state.hasRolled = false;
    state.phase = PHASES.SPELL;
    landOnNextSpace(state, enemy, 2);
    assert.match(checkInvasion(state, enemy, fighter.instanceId, cards).reason, /Summon Ban/);
    assert.match(checkEquipment(state.participants[enemy], 'card_162', fighter.instanceId, cards).reason, /Summon Ban/);
    assert.equal(checkEquipment(state.participants[enemy], 'card_162', item.instanceId, cards).ok, true);
    assert.equal(checkEquipment(state.participants[enemy], 'card_162', null, cards).ok, true);
  });

  test(`${actor}: Far Command expands a single normal command and expires before the matching Spell phase`, () => {
    const state = fixture(actor);
    deploy(state, actor, 1, 'card_16');
    deploy(state, actor, 5, 'card_16');
    deploy(state, enemy, 3, 'card_16');
    cast(state, actor, 'card_439', actor);
    const improve = { kind: 'improve', spaceId: 5, target: 2 };
    assert.equal(previewTerritoryCommand(state, actor, improve, cards).ok, false, 'The Move phase grants no command');
    commandReady(state, 1);
    assert.deepEqual(commandSpacesFor(state, actor), [1, 5]);
    assert.match(previewTerritoryCommand(state, actor, { ...improve, spaceId: 3 }, cards).reason, /own occupied/);
    assert.equal(executeTerritoryCommand(state, actor, improve, cards).ok, true);
    assert.match(executeTerritoryCommand(state, actor, { ...improve, spaceId: 1 }, cards).reason, /already been used/);
    assert.deepEqual(state.commandSpaces, [1], 'Remote reach does not change the traversed spaces');

    finishBoardTurn(state, actor);
    finishBoardTurn(state, enemy);
    assert.equal(state.round, 2);
    assert.equal(state.participants[actor].statuses[0].id, 'far-command');
    finishBoardTurn(state, actor);
    finishBoardTurn(state, enemy);
    assert.equal(state.round, 3);
    assert.equal(state.phase, PHASES.SPELL);
    assert.deepEqual(state.participants[actor].statuses, []);
    commandReady(state, 1);
    assert.deepEqual(commandSpacesFor(state, actor), [1]);
    assert.match(previewTerritoryCommand(state, actor, { ...improve, target: 3 }, cards).reason, /Not eligible/);
  });

  for (const castFirst of [true, false]) {
    test(`${actor}: Quick Command cast ${castFirst ? 'first' : 'second'} lasts through the next complete turn`, () => {
      const state = fixture(castFirst ? actor : enemy);
      deploy(state, actor, 5, 'card_16');
      if (!castFirst) finishBoardTurn(state, enemy);
      const participant = state.participants[actor];
      participant.crystals = 1000;
      const beforePile = [copy('card_18'), copy('card_16')];
      participant.drawPile = [...beforePile];
      let samples = 0;
      const spell = cast(state, actor, 'card_461', actor, () => { samples++; return .5; });
      assert.equal(samples, 1);
      assert.deepEqual(participant.drawPile, [beforePile[0], spell.instance, beforePile[1]]);
      assert.equal(participant.spent.includes(spell.instance), false);
      assert.equal(participant.statuses[0].expiry.round, state.round + 1);
      finishBoardTurn(state, actor);
      assert.equal(participant.statuses[0].id, 'quick-command');
      finishBoardTurn(state, enemy);
      assert.equal(state.round, 2);
      commandReady(state, 1);
      assert.equal(previewTerritoryCommand(state, actor, { kind: 'improve', spaceId: 5, target: 2 }, cards).ok, true);
      finishBoardTurn(state, actor);
      assert.deepEqual(participant.statuses, []);
      assert.match(state.log.findLast(entry => entry.text.startsWith('Remote command expired')).text, /after .*Round 2 turn/);
    });
  }

  test(`${actor}: lap statuses pay the right components before expiry and Stone Giant skips recovery`, () => {
    const state = fixture(actor);
    const stone = deploy(state, actor, 1, 'card_11', { health: 17 });
    const ordinary = deploy(state, actor, 3, 'card_16', { health: 7 });
    const mover = state.participants[actor];
    const receiver = state.participants[enemy];
    receiver.crystals = 1000;
    state.activeParticipant = enemy;
    cast(state, enemy, 'card_471', enemy);
    const beforeShare = receiver.crystals;
    state.activeParticipant = actor;
    cast(state, actor, 'card_472', actor);
    mover.checkpoints = { A: true, B: true };
    mover.shares.Fire = 2;
    const beforeLap = mover.crystals;
    processArrival(state, actor, 0);
    assert.equal(mover.crystals - beforeLap, 364, 'Floor 1.5 × (200 Base + 40 territories + 3 dividends)');
    assert.equal(receiver.crystals - beforeShare, 200, 'Copy only the qualifying Base component');
    assert.deepEqual([stone.health, ordinary.health], [17, 15]);
    assert.deepEqual(mover.statuses, []);
    assert.equal(state.log.at(-1).kind, 'status-consumed');
    processArrival(state, actor, 0);
    assert.equal(receiver.crystals - beforeShare, 200);

    cast(state, actor, 'card_472', actor);
    mover.checkpoints = { A: true, B: true };
    const beforeForced = mover.crystals;
    processArrival(state, actor, 0, { forcedRelocation: true });
    assert.equal(mover.crystals, beforeForced);
    assert.deepEqual(mover.statuses, []);
    assert.equal(mover.lapsCompleted, 1);
    assert.deepEqual(mover.checkpoints, { A: true, B: true });
  });

  test(`${actor}: Hand Stipend counts the pre-draw hand once on the recipient’s next turn`, () => {
    const state = fixture(actor);
    const receiver = state.participants[enemy];
    receiver.hand = expandRecipe({ card_18: 3 });
    receiver.drawPile = expandRecipe({ card_16: 1 });
    cast(state, actor, 'card_365', enemy);
    assert.equal(receiver.crystals, 200);
    commandReady(state, 1);
    assert(finishBoardActions(state, actor).ok);
    assert(passSpell(state, actor).ok);
    assert.equal(endTurn(state, actor, { decksById }).ok, true);
    assert.equal(receiver.crystals, 230);
    assert.equal(receiver.hand.length, 4);
    assert.ok(state.log.findIndex(entry => entry.text.includes('Hand Stipend') && entry.kind === 'income') <
      state.log.findIndex(entry => entry.kind === 'draw'));
    processArrival(state, enemy, 0);
    assert.deepEqual(receiver.statuses, []);
  });

  test(`${actor}: Toll Share credits the aggregate payment once, including money collected at bankruptcy`, () => {
    const state = fixture(actor);
    deploy(state, enemy, 1, 'card_65', { level: 3 });
    const visitor = state.participants[actor];
    const collector = state.participants[enemy];
    cast(state, actor, 'card_357', actor);
    visitor.crystals = 5;
    visitor.shares.Water = 3;
    const landing = landOnNextSpace(state, actor);
    const before = collector.crystals;
    const initial = payLandingToll(state, actor, landing);
    assert.equal(initial.blocked, true);
    assert.equal(initial.toll, 320);
    assert.equal(collector.crystals - before, 5);
    assert.equal(visitor.crystals, 0, 'The eventual credit cannot fund the unsettled obligation');
    const sale = previewDebtShareSale(state, actor, 'Water', 3);
    assert.equal(sale.ok, true, sale.reason);
    const settlement = liquidateShares(state, actor, sale);
    assert.equal(settlement.ok, true, settlement.reason);
    assert.deepEqual(settlement.bankruptcy, { paid: 50, forgiven: 270 });
    assert.equal(collector.crystals - before, 50);
    assert.equal(visitor.crystals, CONFIG.startingCrystals + 25);
    assert.deepEqual(visitor.statuses, []);
    assert.equal(liquidateShares(state, actor, sale).ok, false);
    assert.equal(state.log.filter(entry => entry.kind === 'income' && entry.text.includes('from Toll Share')).length, 1);
  });

  test(`${actor}: completed invasion settles a surviving defender’s modified toll before Toll Share`, () => {
    const state = fixture(actor);
    deploy(state, enemy, 1, 'card_65');
    state.territories[1].baseValue = 93;
    cast(state, actor, 'card_383', 1);
    cast(state, actor, 'card_357', actor);
    const attacker = copy('card_18');
    state.participants[actor].hand.push(attacker);
    const before = state.participants[actor].crystals;
    const beforeCollector = state.participants[enemy].crystals;
    const landing = landOnNextSpace(state, actor);
    assert.equal(getLandingDecision(state, actor).toll, 55);
    assert.equal(commitInvasion(state, actor, landing, attacker.instanceId, cards).ok, true);
    assert.equal(commitEquipment(state, actor, state.equipmentDecision, null, cards, noRng).ok, true);
    assert.equal(commitEquipment(state, enemy, state.equipmentDecision, null, cards, noRng).ok, true);
    assert.equal(state.participants[actor].crystals, before);
    const result = completeInvasion(state, state.combatEncounter, { rng: noRng });
    assert.equal(result.toll, 55);
    assert.equal(state.participants[actor].crystals, before - 55 + 27);
    assert.equal(state.participants[enemy].crystals, beforeCollector + 55);
    assert.equal(state.participants[actor].statuses[0].id, 'toll-share');
    assert.equal(state.territories[1].status.id, 'heavy-toll');
    assert.equal(state.boardActionUsed, true);
    assert.equal(payLandingToll(state, actor, landing).ok, false);
    assert.ok(state.log.findIndex(entry => entry.kind === 'toll') <
      state.log.findIndex(entry => entry.kind === 'income' && entry.text.includes('from Toll Share')));
  });

  test(`${actor}: Death Bounty and Toll Imp use effect-death provenance, permanent Health and fresh identity`, () => {
    const state = fixture(actor);
    const imp = deploy(state, enemy, 1, 'card_65', { level: 3, health: 13, maxHealth: 37 });
    cast(state, actor, 'card_455', 1);
    const before = state.participants[actor].crystals;
    const killed = cast(state, actor, 'card_409', 1);
    assert.equal(killed.ok, true);
    assert.equal(state.participants[actor].crystals, before - cards.card_409.costCrystals + 185);
    assert.equal(state.territories[1].status, undefined);
    assert.equal(state.territories[1].level, 1);
    const returned = state.participants[enemy].hand[0];
    assert.equal(returned.cardId, 'card_65');
    assert.notEqual(returned.instanceId, imp.instance.instanceId);
    assert.equal(state.destructionHistory[0].source.actor, actor);
    assert.equal(state.destructionHistory[0].previousStats.maxHealth, 37);
    assert.equal(destroyBoardCreature(state, 1, { actor, cardId: 'card_409' }), null);

    state.participants[enemy].hand = expandRecipe({ card_18: 6 });
    deploy(state, enemy, 1, 'card_65');
    cast(state, actor, 'card_455', 1);
    const recordedCaster = state.participants[actor].crystals;
    const destroyingController = state.participants[enemy].crystals;
    destroyBoardCreature(state, 1, { kind: 'activated-ability', actor: enemy, cardId: 'card_72' });
    assert.equal(state.participants[actor].crystals, recordedCaster + 150);
    assert.equal(state.participants[enemy].crystals, destroyingController);
    assert.equal(state.participants[enemy].hand.length, 6);
    assert.equal(state.participants[enemy].spent.at(-1).cardId, 'card_65');
  });

  test(`${actor}: ordinary combat death clears Death Bounty and Toll Imp without their spell-only rewards`, () => {
    const state = fixture(actor);
    deploy(state, enemy, 1, 'card_65', { health: 8 });
    cast(state, actor, 'card_455', 1);
    const invader = copy('card_16');
    state.participants[actor].hand.push(invader);
    const before = state.participants[actor].crystals;
    const landing = landOnNextSpace(state, actor);
    assert.equal(commitInvasion(state, actor, landing, invader.instanceId, cards).ok, true);
    assert.equal(commitEquipment(state, actor, state.equipmentDecision, null, cards, noRng).ok, true);
    assert.equal(commitEquipment(state, enemy, state.equipmentDecision, null, cards, noRng).ok, true);
    const { combatEncounter } = state;
    assert.equal(completeInvasion(state, combatEncounter, { rng: noRng }).ok, true);
    assert.equal(completeInvasion(state, combatEncounter, { rng: noRng }).ok, false);
    assert.equal(state.participants[actor].crystals, before - cards.card_16.costCrystals);
    assert.equal(state.participants[enemy].hand.length, 0, 'Ordinary combat death does not return Toll Imp');
    assert.equal(state.destructionHistory[0].source.kind, 'combat-strike');
    assert.equal(state.territories[1].status, undefined);
    assert.equal(state.destructionHistory.length, 1);
  });
}
