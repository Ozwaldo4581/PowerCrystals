import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { createMatchCard } from '../opening-deal.js';
import { rivalPublicState } from '../rival-public.js';
import { PHASES, canRoll } from '../rules.js';
import { createSession } from '../session.js';

const assets = new URL('../assets/', import.meta.url);
const read = url => JSON.parse(readFileSync(url, 'utf8')).cards;
const definitions = readdirSync(assets).filter(file => /^power-crystals-expansion-[a-z]+\.json$/.test(file))
  .flatMap(file => read(new URL(file, assets)));
const cardsById = Object.fromEntries([...read(new URL('../Power_Crystals_Fixed_Decks.json', import.meta.url)), ...definitions]
  .map(card => [card.id, card]));

function fixture(t, { first = 'player', sample = 0.1, summonView } = {}) {
  const work = [];
  let state;
  let samples = 0;
  const game = createSession({ cardsById, summonView, render: next => { state = next; }, schedule: fn => work.push(fn),
    rng() { return ++samples === 1 ? (first === 'player' ? 0 : 0.9) : sample; } });
  t.after(() => game.stop());
  game.start();
  const players = state.participants;
  players.player.position = 15;
  players.rival.position = 19;
  players.player.crystals = players.rival.crystals = 400;
  function occupy(space, actor, id, level = 1, training = {}) {
    const { attack, health, maxHealth } = cardsById[id];
    const instance = createMatchCard(id);
    Object.assign(state.territories[space], { owner: actor, level, creature: { instance, attack, health, maxHealth, ...training } });
    return instance;
  }
  function give(actor, id) {
    const instance = createMatchCard(id);
    players[actor].hand.push(instance);
    return instance;
  }
  return { state, game, players, occupy, give, get samples() { return samples; },
    step() {
      assert(work.length, 'Expected a scheduled session continuation');
      const next = work.shift();
      next();
      next();
    },
    flush() {
      for (let remaining = 30; work.length; remaining--) {
        assert(remaining > 0, 'Session did not reach its next decision');
        this.step();
      }
    } };
}

function spellQuote(game, spell, target, choice) {
  const pending = game.previewSpell(spell.instanceId, target);
  assert(pending.ok && pending.awaitingChoice, pending.reason);
  const confirmed = game.previewSpell(spell.instanceId, target, undefined,
    { decisionId: pending.decision.id, optionId: choice });
  assert(confirmed.ok && !confirmed.awaitingChoice, confirmed.reason);
  return confirmed;
}

test('Cart Ride hides its committed return until Continue and the off-turn liquidation both finish', t => {
  const h = fixture(t);
  const { state, game, players } = h;
  const moving = h.occupy(1, 'player', 'card_16');
  h.occupy(3, 'rival', 'card_115', 3);
  const spell = h.give('player', 'card_341');
  const deck = ['card_16', 'card_10', 'card_221'].map(createMatchCard);
  players.player.drawPile.push(...deck);
  players.rival.crystals = 0;
  // Player controls their mover, while Rival owns the debt and must release Ferryman.
  const quote = spellQuote(game, spell, 1, '3');
  assert.equal(h.samples, 1);
  assert(game.confirmSpell(quote));
  assert(!game.confirmSpell(quote));
  assert(!game.roll());
  const first = state.equipmentDecision;
  assert.deepEqual([first.role, first.actor, first.battle.invader.instance], ['invader', 'player', moving]);
  assert(game.chooseEquipment(first, null));
  assert(!game.chooseEquipment(first, null));
  h.flush();
  const result = state.combatResult;
  assert.equal(result.outcome, 'retreat');
  assert.equal(result.toll, null);
  assert.equal(result.record.events.find(e => e.type === 'combat_obligation').obligation.debtor, 'rival');
  assert.deepEqual(players.player.drawPile, deck);
  assert.equal(players.player.spent.filter(copy => copy === spell).length, 1);
  assert(!game.roll());
  assert(game.continueCombat(result));
  assert(!game.continueCombat(result));
  assert.equal(state.phase, PHASES.PENDING_DEBT);
  assert.deepEqual(players.player.drawPile, deck);
  h.flush();

  assert.equal(state.phase, PHASES.MOVE);
  assert.equal(state.activeParticipant, 'player');
  assert.equal(state.turnIndex, 0);
  assert.deepEqual([players.player.position, players.rival.position], [15, 19]);
  assert.equal(players.player.crystals, 350);
  assert.deepEqual(players.player.drawPile, [spell, ...deck]);
  assert(!players.player.spent.includes(spell));
  assert.equal(h.samples, 2);
  assert.equal(state.log.filter(entry => entry.action === 'spell-returned').length, 1);
  assert.equal(state.log.filter(entry => entry.action === 'spell-combat-resolved').length, 1);
  const publicState = rivalPublicState(state);
  assert.equal(publicState.participants.player.drawCount, 4);
  assert(!JSON.stringify(publicState).includes(spell.instanceId));
  assert.equal(state.boardActionUsed, false);
  assert(canRoll(state, 'player'));
  assert(game.roll());
  h.flush();
  assert.equal(state.phase, PHASES.LANDING);
  assert.equal(state.boardActionUsed, false);
});

test('Nudge holds a Rival invader’s concealed commitment until Player chooses as defender', t => {
  const h = fixture(t);
  const { state, game, players } = h;
  const moving = h.occupy(2, 'rival', 'card_16', 1, { health: 1 });
  const defending = h.occupy(3, 'player', 'card_16', 3, { attack: 200, health: 200, maxHealth: 200 });
  const nudge = h.give('player', 'card_462');
  const equipment = h.give('rival', 'card_254');
  const quote = spellQuote(game, nudge, 2, '3');
  assert(game.confirmSpell(quote));
  assert.equal(state.equipmentDecision.actor, 'rival');
  h.step();
  const decision = state.equipmentDecision;
  assert.deepEqual([decision.actor, decision.role], ['player', 'defender']);
  assert.equal(decision.battle.invader.instance, moving);
  assert.equal(decision.battle.defender.instance, defending);
  assert(players.rival.hand.includes(equipment));
  assert.equal(players.rival.crystals, 400);
  assert(game.chooseEquipment(decision, null));
  h.flush();
  const result = state.combatResult;
  assert.equal(result.record.spellCombat.caster, 'player');
  assert.equal(result.record.fighters.invader.controller, 'rival');
  assert.equal(result.toll, null);
  assert(state.creatureDeaths.some(death => death.instance.instanceId === moving.instanceId && death.controller === 'rival'));
  assert(players.player.spent.includes(nudge));
  assert(!players.rival.spent.includes(nudge));
  assert(game.continueCombat(result));
  assert.deepEqual([state.activeParticipant, state.phase, state.boardActionUsed], ['player', PHASES.MOVE, false]);
  assert.deepEqual([players.player.position, players.rival.position], [15, 19]);
});

test('A spell flight completes once before opening the remote equipment window', t => {
  let presentation;
  const summonView = { reset() {}, playSpell(payload, finish, impact) { presentation = { payload, finish, impact }; } };
  const h = fixture(t, { summonView });
  const { state, game } = h;
  h.occupy(3, 'rival', 'card_16', 2, { attack: 1, health: 1, maxHealth: 1 });
  const ambush = h.give('player', 'card_402');
  const invader = h.give('player', 'card_16');
  assert(game.confirmSpell(spellQuote(game, ambush, 3, invader.instanceId)));
  assert.equal(presentation.payload.target.id, 3);
  const equipment = state.equipmentDecision;
  assert(!game.chooseEquipment(equipment, null));
  presentation.impact();
  assert(!game.chooseEquipment(equipment, null));
  presentation.finish();
  presentation.finish();
  assert(game.chooseEquipment(equipment, null));
  h.flush();
  assert.equal(state.battleHistory.length, 1);
  assert.equal(state.combatResult.outcome, 'captured');
  assert.equal(state.territories[3].creature.instance, invader);
  assert.equal(state.territories[3].level, 2);
  assert.equal(state.quickAction, null);
  assert.equal(state.participants.player.crystals, 180);
  const oldResult = state.combatResult;
  game.start();
  assert(!game.continueCombat(oldResult));
});

test('Rival Nudge grants the off-turn Player invader their own equipment decision', t => {
  const h = fixture(t, { first: 'rival' });
  const { state, game, players } = h;
  const moving = h.occupy(2, 'player', 'card_119', 1, { attack: 0, health: 1 });
  h.occupy(3, 'rival', 'card_16', 5, { attack: 60, health: 10 });
  h.occupy(1, 'player', 'card_7');
  h.occupy(4, 'rival', 'card_7');
  const spell = h.give('rival', 'card_462');
  const hand = Array.from({ length: 6 }, () => h.give('player', 'card_16'));
  players.player.drawPile.push(createMatchCard('card_16'));
  players.rival.crystals = 1200;
  h.step();
  const decision = state.equipmentDecision;
  assert.equal(decision?.battle.spellCombat?.instanceId, spell.instanceId);
  assert.deepEqual([decision.actor, decision.role, decision.battle.invader.instance], ['player', 'invader', moving]);
  assert.equal(state.activeParticipant, 'rival');
  assert(game.chooseEquipment(decision, null));
  h.flush();
  const discard = state.pendingDiscard;
  assert.deepEqual([discard.actor, discard.resumePhase], ['player', PHASES.COMBAT]);
  assert(!state.combatResult);
  game.inspectCard(hand[0].instanceId);
  assert(!game.confirmDiscard(hand[0].instanceId, 'stale-draw'));
  assert(game.confirmDiscard(hand[0].instanceId, discard.drawId));
  assert(!game.confirmDiscard(hand[0].instanceId, discard.drawId));
  assert.equal(state.combatResult.record.spellCombat.caster, 'rival');
  assert.equal(players.player.hand.length, 6);
  assert.equal(state.log.filter(entry => entry.kind === 'roll').length, 0);
  assert(game.continueCombat(state.combatResult));
  assert.equal(state.log.filter(entry => entry.kind === 'roll').length, 1);
});
