import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { PHASES, getLandingDecision } from '../rules.js';
import { createSession } from '../session.js';
import { applyStatus, makeStatus } from '../shared-status.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(read('Power_Crystals_Fixed_Decks.json'));
const ordinary = validateExpansionCards(read('assets/power-crystals-expansion-e.json'));
const { cardsById } = createPlayableCatalog(fixed, { ordinary });

function fixture(t, position, spellId) {
  const work = [];
  let state, randomCalls = 0;
  const game = createSession({ cardsById, rng: () => { randomCalls++; return 0; },
    render: next => { state = next; }, schedule: callback => work.push(callback) });
  t.after(() => game.stop());
  game.start();
  assert.equal(state.activeParticipant, 'player');
  const player = state.participants.player;
  const [spell] = spellId ? expandRecipe({ [spellId]: 1 }) : [];
  player.position = position;
  if (spell) player.hand.push(spell);
  return { game, player, spell, state,
    get randomCalls() { return randomCalls; },
    flush() {
      for (let remaining = 10; work.length; remaining--) {
        assert(remaining > 0, 'Transport continuation did not finish');
        const callback = work.shift();
        callback();
        callback();
      }
    },
  };
}

test('Waypoint Jump presents one Exchange visit and continues the same turn without rolling', t => {
  const scenario = fixture(t, 11, 'card_463');
  const { game, player, spell, state } = scenario;
  const randomBefore = scenario.randomCalls;
  const walletBefore = player.crystals;
  const transport = game.previewSpell(spell.instanceId, 12);
  assert(transport.ok, transport.reason);
  assert(game.confirmSpell(transport));
  assert(!game.confirmSpell(transport));
  scenario.flush();

  const visit = state.exchangeVisit;
  assert.equal(player.position, 12);
  assert(visit);
  assert.equal(state.phase, PHASES.MOVE);
  assert.equal(game.roll(), false);
  const trade = { kind: 'buy', element: 'Earth', quantity: 2 };
  const quote = game.previewExchange(visit, trade);
  assert(quote.ok, quote.reason);
  assert(game.tradeAtExchange(visit, trade));
  assert.equal(game.tradeAtExchange(visit, trade), false);
  scenario.flush();

  assert.equal(state.phase, PHASES.LANDING);
  assert.equal(state.exchangeVisit, null);
  assert.equal(state.boardActionUsed, false);
  assert.equal(state.lastLanding.spaceId, 12);
  assert.equal(player.shares.Earth, 2);
  assert.equal(player.crystals, walletBefore - transport.cost - quote.amount);
  assert.equal(scenario.randomCalls, randomBefore);
  assert.equal(state.log.filter(entry => entry.kind === 'land').length, 1);
  assert.equal(state.log.filter(entry => entry.kind === 'roll').length, 0);
});

test('Fire Jump onto an enemy territory holds for one toll decision and skips the die', t => {
  const scenario = fixture(t, 2, 'card_415');
  const { game, player, spell, state } = scenario;
  const rival = state.participants.rival;
  const [instance] = expandRecipe({ card_94: 1 });
  const { attack, health, maxHealth } = cardsById[instance.cardId];
  Object.assign(state.territories[1], { owner: 'rival', creature: { instance, attack, health, maxHealth } });
  const walletBefore = player.crystals;
  const rivalBefore = rival.crystals;
  const randomBefore = scenario.randomCalls;
  const transport = game.previewSpell(spell.instanceId, 1);
  assert(transport.ok, transport.reason);
  assert(game.confirmSpell(transport));
  scenario.flush();

  assert.equal(player.position, 1);
  assert.equal(state.phase, PHASES.LANDING_DECISION);
  assert.equal(game.roll(), false);
  assert.equal(game.end(), false);
  const decision = getLandingDecision(state, 'player');
  assert(decision.ok, decision.reason);
  assert(decision.toll > 0);
  assert(game.payToll(decision.landing));
  assert.equal(game.payToll(decision.landing), false);
  scenario.flush();

  assert.equal(state.phase, PHASES.LANDING);
  assert.equal(state.boardActionUsed, false);
  assert.equal(player.crystals, walletBefore - transport.cost - decision.toll);
  assert.equal(rival.crystals, rivalBefore + decision.toll);
  assert.equal(scenario.randomCalls, randomBefore);
  assert.equal(state.log.filter(entry => entry.kind === 'land').length, 1);
  assert.equal(state.log.filter(entry => entry.kind === 'toll').length, 1);
  assert.equal(state.log.filter(entry => entry.kind === 'roll').length, 0);
});

test('A direction choice commits the pending roll once and preserves the continuing direction', t => {
  const scenario = fixture(t, 0);
  const { game, player, state } = scenario;
  applyStatus(state, makeStatus('direction-choice', 'card_10', 'player', 'player', state));
  assert(game.passSpell());
  assert(game.roll());
  assert.equal(state.movement.kind, 'choosing-direction');
  assert.equal(state.lastRoll.value, 1);
  assert.equal(player.position, 0);
  assert.equal(game.roll(), false);
  assert.equal(game.chooseDirection('invalid'), false);
  assert(game.chooseDirection('counterclockwise'));
  assert.equal(game.chooseDirection('clockwise'), false);
  scenario.flush();

  assert.equal(player.position, 23);
  assert.equal(player.direction, 'clockwise');
  assert.deepEqual(player.statuses, []);
  assert.equal(state.phase, PHASES.LANDING);
  assert.equal(state.log.filter(entry => entry.kind === 'roll').length, 1);
  assert.equal(state.log.filter(entry => entry.kind === 'land').length, 1);
});
