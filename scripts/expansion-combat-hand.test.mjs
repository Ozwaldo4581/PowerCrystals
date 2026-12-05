import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { PHASES, canDiscard, completeInvasion } from '../rules.js';
import { createSession } from '../session.js';
import { makeStatus } from '../shared-status.js';

const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(readJson('../Power_Crystals_Fixed_Decks.json'));
const ordinary = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].flatMap(wave =>
  validateExpansionCards(readJson(`../assets/power-crystals-expansion-${wave}.json`)));
const catalog = createPlayableCatalog(fixed, { ordinary });
const fresh = id => expandRecipe({ [id]: 1 })[0];

function beginMermanCombat(t, owner, { emptyPile = false, forceOverflow = false, hunger = false } = {}) {
  let state;
  let first = true;
  const queue = [];
  const attacker = owner === 'player' ? 'rival' : 'player';
  const invader = fresh('card_16');
  const defender = fresh('card_145');
  const equipment = fresh('card_258');
  const draws = [fresh('card_18'), fresh('card_19')];
  const game = createSession({
    ...catalog,
    rng() {
      if (!first) return 0;
      first = false;
      return attacker === 'rival' ? 0.75 : 0.25;
    },
    shuffleRng: () => 0,
    schedule: work => queue.push(work),
    render: next => { state = next; },
  });
  t.after(() => game.stop());
  game.start();
  assert.equal(state.activeParticipant, attacker);
  assert.equal(state.phase, PHASES.SPELL);
  const attackerState = state.participants[attacker];
  const ownerState = state.participants[owner];
  attackerState.hand = [invader];
  ownerState.hand = expandRecipe({ card_16: 5 });
  ownerState.drawPile = emptyPile ? [] : [...draws];
  const tile = state.territories[1];
  Object.assign(tile, { owner, creature: { instance: defender, attack: 30, health: 40, maxHealth: 40 } });
  if (hunger) tile.status = makeStatus('hunger-curse', 'card_337', 1, attacker, state);

  const tick = () => {
    const work = queue.shift();
    assert(work, 'expected scheduled session work');
    work();
  };
  if (attacker === 'player') {
    ownerState.hand.push(equipment);
    assert(game.passSpell());
    assert(game.roll());
    tick();
    assert(game.confirmInvasion(game.previewInvasion(invader.instanceId)));
    assert(game.chooseEquipment(state.equipmentDecision, null));
    tick();
  } else {
    tick();
    tick();
    tick();
    assert.equal(state.equipmentDecision.actor, owner);
    // The fixture equips after the Rival commits, so this test can force a
    // surviving defender without relying on the evaluator's landing preference.
    ownerState.hand.push(equipment);
    assert(game.chooseEquipment(state.equipmentDecision, equipment.instanceId));
  }
  assert.equal(state.phase, PHASES.COMBAT);
  assert.equal(state.combatEncounter.defender.equipment.instance, equipment);
  if (forceOverflow) {
    // The Merman draw is one card and ordinarily replaces the slot its item
    // freed at reveal. Fill that slot to exercise the reusable overflow path.
    ownerState.hand.push(fresh('card_16'));
  }
  return { state, game, tick, tile, ownerState, attackerState, equipment, draws, attacker };
}

test('A Merman draw suspends Rival invasion until the off-turn Player chooses an overflow discard', t => {
  const { state, game, tick, tile, ownerState, attackerState, equipment, draws } = beginMermanCombat(t, 'player', { forceOverflow: true });
  const encounter = state.combatEncounter;
  const [beforeAttacker, beforeOwner] = [attackerState.crystals, ownerState.crystals];
  tick();
  assert.equal(state.activeParticipant, 'rival');
  assert.equal(state.phase, PHASES.DRAW);
  assert.equal(state.pendingDiscard.actor, 'player');
  assert.equal(state.pendingDiscard.drawId, draws[1].instanceId);
  assert.equal(state.pendingDiscard.resumePhase, PHASES.COMBAT);
  assert.equal(state.combatEncounter, encounter);
  assert.equal(state.combatResult, null);
  assert.equal(tile.creature.health, 40);
  assert.equal(state.battleHistory.length, 0);
  assert.equal(state.tollObligation, null);
  assert.deepEqual([attackerState.crystals, ownerState.crystals], [beforeAttacker, beforeOwner]);
  assert.deepEqual(ownerState.drawPile, [draws[0]]);
  assert.equal(ownerState.hand.length, 7);
  assert(!game.end());
  assert(!game.continueCombat(null));
  assert(!completeInvasion(state, encounter).ok);
  assert(!canDiscard(state, 'rival', draws[1].instanceId, draws[1].instanceId));

  game.inspectCard(draws[1].instanceId);
  assert(game.confirmDiscard(draws[1].instanceId, draws[1].instanceId));
  assert(!game.confirmDiscard(draws[1].instanceId, draws[1].instanceId));
  assert.equal(state.activeParticipant, 'rival');
  assert.equal(state.combatEncounter, null);
  assert.equal(state.pendingDiscard, null);
  assert.equal(state.battleHistory.length, 1);
  const result = state.combatResult;
  assert.equal(result.outcome, 'defended');
  const drawEvents = result.record.events.filter(event => event.effect === 'draw');
  assert.equal(drawEvents.length, 1);
  assert.equal(drawEvents[0].count, 1);
  assert(!JSON.stringify(drawEvents).includes(draws[1].instanceId));
  assert(result.toll > 0);
  assert.deepEqual([attackerState.crystals, ownerState.crystals], [beforeAttacker - result.toll, beforeOwner + result.toll]);
  assert.deepEqual(ownerState.drawPile, [draws[0]]);
  assert.equal(ownerState.hand.length, 6);
  assert.deepEqual(ownerState.spent, [draws[1], equipment]);
  assert(!completeInvasion(state, encounter).ok);
  assert(game.continueCombat(result));
  assert(!game.continueCombat(result));
  assert.equal(state.battleHistory.length, 1);
});

test('The off-turn Rival chooses its own Merman overflow discard before the Player sees the settled result', t => {
  const { state, game, tick, ownerState, equipment, draws } = beginMermanCombat(t, 'rival', { forceOverflow: true });
  tick();
  assert.equal(state.activeParticipant, 'player');
  assert.equal(state.pendingDiscard, null);
  assert.equal(state.battleHistory.length, 1);
  assert.equal(state.combatResult.outcome, 'defended');
  assert.equal(ownerState.hand.length, 6);
  assert.deepEqual(ownerState.drawPile, [draws[0]]);
  assert.equal([...ownerState.hand, ...ownerState.spent].filter(copy => copy === draws[1]).length, 1);
  assert.equal(ownerState.spent.at(-1), equipment);
  const discardLog = state.log.findIndex(entry => entry.kind === 'discard' && entry.text.startsWith('Rival'));
  const settlementLog = state.log.findLastIndex(entry => entry.kind === 'combat');
  assert(discardLog >= 0 && settlementLog > discardLog);
  assert(!game.end(), 'the Player must still manually dismiss the result');
  assert(game.continueCombat(state.combatResult));
  assert.equal(state.phase, PHASES.LANDING);
});

test('With an empty draw pile Merman draws nothing, leaving space for the same Returning Disc copy', t => {
  const { state, tick, ownerState, equipment } = beginMermanCombat(t, 'rival', { emptyPile: true });
  tick();
  assert.equal(state.combatResult.outcome, 'defended');
  assert.equal(state.pendingDiscard, null);
  assert.deepEqual(ownerState.drawPile, []);
  assert.equal(ownerState.hand.length, 6);
  assert.equal(ownerState.hand.at(-1), equipment);
  assert.deepEqual(ownerState.spent, []);
  assert.equal(state.combatResult.equipmentReturns[0].to, 'hand');
});

test('Merman takes the slot freed by paying for Returning Disc, so the item is spent once without a choice', t => {
  const { state, tick, ownerState, equipment, draws } = beginMermanCombat(t, 'rival');
  tick();
  assert.equal(state.phase, PHASES.LANDING);
  assert.equal(state.pendingDiscard, null);
  assert.equal(ownerState.hand.length, 6);
  assert.equal(ownerState.hand.at(-1), draws[1]);
  assert.deepEqual(ownerState.spent, [equipment]);
  assert.equal(state.combatResult.equipmentReturns[0].to, 'spent');
});

test('Hunger Curse destroys the off-turn defender’s hand card before Merman draws and Returning Disc returns', t => {
  const { state, tick, ownerState, equipment, draws } = beginMermanCombat(t, 'rival', { hunger: true });
  const discarded = ownerState.hand[0];
  tick();
  assert.equal(state.pendingDiscard, null);
  assert.deepEqual(ownerState.spent, [discarded]);
  assert.equal(ownerState.hand.length, 6);
  assert.deepEqual(ownerState.hand.slice(-2), [draws[1], equipment]);
  assert.equal(state.destructionCount, 1);
  assert.equal(state.destructionHistory[0].source.kind, 'combat-strike');
  const { events } = state.combatResult.record;
  const hunger = events.findIndex(event => event.type === 'hunger_curse');
  const draw = events.findIndex(event => event.effect === 'draw');
  const settlement = events.findIndex(event => event.type === 'settlement');
  assert(hunger >= 0 && draw > hunger && settlement > draw);
  assert.deepEqual(events[hunger].destroyed, [discarded]);
  assert.equal(events[settlement].equipmentReturns[0].to, 'hand');
});

test('An off-turn Player resolves combat overflow, acknowledges the battle, and then liquidates to pay for protection', t => {
  const { state, game, tick, ownerState, equipment, draws } = beginMermanCombat(t, 'player', { forceOverflow: true });
  const battle = state.combatEncounter;
  battle.defender.paidImmunity = { costPerPoint: 2, source: { name: 'Paid protection fixture', cardId: 'card_450' } };
  ownerState.crystals = 0;
  ownerState.shares.Fire = 10;
  tick();
  assert.equal(state.phase, PHASES.DRAW);
  assert.equal(state.pendingDiscard.actor, 'player');
  assert.equal(state.tollObligation, null);
  assert.equal(state.pendingObligations.length, 0);
  assert.equal(state.battleHistory.length, 0);

  const drawId = draws[1].instanceId;
  game.inspectCard(drawId);
  assert(game.confirmDiscard(drawId, drawId));
  assert(!game.confirmDiscard(drawId, drawId));
  const result = state.combatResult;
  const protection = result.fight.obligations[0];
  assert.equal(state.pendingDiscard, null);
  assert.equal(state.battleHistory.length, 1);
  assert.deepEqual(ownerState.spent, [draws[1], equipment]);
  assert.equal(state.tollObligation.amount, protection.amount);
  assert.equal(state.activeParticipant, 'rival');
  assert(!game.previewDebtShareSale('Fire', 10).ok);
  assert(game.continueCombat(result));
  assert(!game.continueCombat(result));
  const sale = game.previewDebtShareSale('Fire', 10);
  assert(sale.ok && game.confirmRelease(sale));
  assert(!game.confirmRelease(sale));
  assert.equal(state.phase, PHASES.LANDING);
  assert.equal(state.activeParticipant, 'rival');
  assert.equal(state.battleHistory.length, 1);
  assert.equal(ownerState.crystals, sale.proceeds - protection.amount + result.toll);
  assert.deepEqual(ownerState.spent, [draws[1], equipment]);
});
