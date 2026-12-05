import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { combatTerritory, describeLandingCombat, describeMovementCombat, prepareCombat, resolveCombat } from '../combat.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { equipmentPlan, pickRival } from '../rival-evaluator.js';
import { publicBattle, rivalPublicState } from '../rival-public.js';
import { commitEquipment, commitInvasion, executeTerritoryCommand, PHASES } from '../rules.js';
import { makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const fixed = validateFixedDecks(read('../Power_Crystals_Fixed_Decks.json'));
const ordinary = [...'abcdefg'].flatMap(wave => validateExpansionCards(read(`../assets/power-crystals-expansion-${wave}.json`)));
const { cardsById: cards } = createPlayableCatalog(fixed, { ordinary });
const copy = id => expandRecipe({ [id]: 1 })[0];
const spaceId = 3;

function board(visitor = 'player') {
  const state = createInitialState();
  Object.assign(state, { activeParticipant: visitor, phase: PHASES.LANDING_DECISION, hasRolled: true,
    lastLanding: { id: 1, visitor, spaceId } });
  state.participants[visitor].position = spaceId;
  for (const actor of ['player', 'rival']) state.participants[actor].crystals = 500;
  return state;
}

function occupy(state, actor, id, stats, position = spaceId) {
  const { attack, health, maxHealth } = cards[id];
  const creature = { instance: copy(id), attack, health, maxHealth, ...stats };
  return Object.assign(state.territories[position], { owner: actor, creature });
}

function battle(state, id, stats) {
  return describeLandingCombat(state, state.lastLanding, copy(id), { ...cards[id], ...stats }, cards, cards[id].costCrystals);
}

const forecast = (state, encounter, role) => equipmentPlan(rivalPublicState(state), publicBattle(encounter), role, cards);

test('Rival sees equivalent public choices after either of two sealed equipment selections', () => {
  const state = board();
  occupy(state, 'rival', 'card_120');
  const [invader, drainRing, plow] = ['card_235', 'card_303', 'card_306'].map(copy);
  state.participants.player.hand = [invader, drainRing, plow];
  state.participants.rival.hand = [copy('card_286')];
  state.participants.player.drawPile = [copy('card_16'), copy('card_270')];
  const sealed = structuredClone(state);
  sealed.participants.player.drawPile.reverse();
  for (const [match, equipment] of [[state, drainRing], [sealed, plow]]) {
    assert(commitInvasion(match, 'player', match.lastLanding, invader.instanceId, cards).ok);
    assert(commitEquipment(match, 'player', match.equipmentDecision, equipment.instanceId, cards, () => assert.fail('Reveal RNG')).ok);
  }
  const first = rivalPublicState(state), second = rivalPublicState(sealed);
  assert.deepEqual(first, second);
  assert.equal(Object.hasOwn(first.participants.player, 'drawPile'), false);
  assert.deepEqual(pickRival(first, 'equipment', cards), pickRival(second, 'equipment', cards));
});

test('Rival uses a qualifying Temptress hit and the resulting counterstrike in forecasts', () => {
  const state = board('rival');
  occupy(state, 'player', 'card_16', { attack: 100, health: 100, maxHealth: 100 });
  const damaging = battle(state, 'card_228');
  const harmless = battle(state, 'card_228', { attack: 0 });
  const fight = resolveCombat(prepareCombat(publicBattle(damaging)));
  assert.deepEqual([fight.invader.alive, fight.defender.permanentAttack, fight.strikes[1].dealt], [true, 100, 0]);
  assert.equal(resolveCombat(prepareCombat(publicBattle(harmless))).invader.alive, false);
  assert(forecast(state, damaging, 'invader').score > forecast(state, harmless, 'invader').score);
});

test('Rival chooses Drain Ring when the permanent Attack loss changes the counterstrike', () => {
  const state = board('rival');
  occupy(state, 'player', 'card_16', { attack: 100, health: 100, maxHealth: 100 });
  const ring = copy('card_303');
  state.participants.rival.hand = [ring];
  const encounter = battle(state, 'card_16', { attack: 10 });
  const choice = forecast(state, encounter, 'invader');
  assert.equal(choice.instanceId, ring.instanceId);
  const fight = resolveCombat(prepareCombat(encounter, { invader: choice.equipment }));
  assert.deepEqual([fight.invader.alive, fight.defender.permanentAttack, fight.strikes[1].dealt], [true, 0, 0]);
});

for (const [status, sourceCardId] of [['poison', 'card_422'], ['death-sentence', 'card_447']]) {
  test(`Public combat resolves ${status} with the same final capture and source attribution`, () => {
    const state = board('rival');
    const tile = occupy(state, 'player', 'card_188', { attack: 0, health: 10 });
    tile.status = makeStatus(status, sourceCardId, spaceId, 'rival', state);
    const encounter = battle(state, 'card_16', { attack: 0 });
    const projected = publicBattle(encounter);
    const actual = resolveCombat(prepareCombat(encounter));
    const prediction = resolveCombat(prepareCombat(projected));
    assert.deepEqual(prediction, actual);
    assert.equal(prediction.defender.alive, false);
    assert.equal(prediction.regeneration.length, Number(status === 'death-sentence'));
    assert.equal(prediction.defeats[0].source.cardId, sourceCardId);
    assert.equal(combatTerritory(tile, prediction).owner, 'rival');
  });
}

test('Rival values Merman drawing via public pile counts and skips equipment when the pile is empty', () => {
  const state = board();
  occupy(state, 'rival', 'card_145');
  const vest = copy('card_286');
  state.participants.rival.hand = [vest];
  const encounter = battle(state, 'card_16', { attack: 0, health: 100, maxHealth: 100 });
  assert.equal(forecast(state, encounter, 'defender').instanceId, null);
  state.participants.rival.drawPile = [copy('card_447')];
  const withDraw = forecast(state, encounter, 'defender');
  assert.equal(withDraw.instanceId, vest.instanceId);
  state.participants.rival.drawPile = [copy('card_61')];
  assert.deepEqual(forecast(state, encounter, 'defender'), withDraw);
});

test('Rival values a surviving Centaur Archer recovering the committed item', () => {
  const state = board();
  const vest = copy('card_286');
  state.participants.rival.hand = [vest];
  const stats = { attack: 0, health: 40, maxHealth: 40 };
  const invader = { attack: 50, health: 100, maxHealth: 100 };
  occupy(state, 'rival', 'card_196', stats);
  const withReturn = forecast(state, battle(state, 'card_16', invader), 'defender');
  occupy(state, 'rival', 'card_61', stats);
  const withoutReturn = forecast(state, battle(state, 'card_16', invader), 'defender');
  assert.equal(withReturn.instanceId, vest.instanceId);
  assert.equal(withoutReturn.instanceId, vest.instanceId);
  assert(withReturn.score > withoutReturn.score);
});

test('Rival prices a combat hand loss from public choices without mutating the hand', () => {
  const state = board();
  occupy(state, 'rival', 'card_61', { attack: 0 });
  const encounter = battle(state, 'card_16', { attack: 0, health: 100, maxHealth: 100 });
  const emptyHand = forecast(state, encounter, 'defender');
  const spell = copy('card_447');
  state.participants.rival.hand = [spell];
  const loss = forecast(state, encounter, 'defender');
  assert(loss.score < emptyHand.score);
  assert.deepEqual(state.participants.rival.hand, [spell]);
});

test('Rival prices Harvest Plow using the reserved level and the landing-only toll change', () => {
  const state = board();
  const tile = occupy(state, 'rival', 'card_16', { attack: 0 });
  tile.level = 4;
  const plow = copy('card_306');
  state.participants.rival.hand = [plow];
  const stats = { attack: 0, health: 100, maxHealth: 100 };
  const landing = battle(state, 'card_16', stats);
  const remote = describeMovementCombat(state, 2, spaceId, 'player', { instance: landing.invader.instance, ...stats }, cards);
  const landingPlan = forecast(state, landing, 'defender');
  const remotePlan = forecast(state, remote, 'defender');
  assert.equal(landingPlan.instanceId, plow.instanceId);
  assert.equal(remotePlan.instanceId, plow.instanceId);
  assert(landingPlan.score > remotePlan.score);
  state.participants.rival.status = makeStatus('land-freeze', 'card_390', 'rival', 'player', state);
  assert.equal(forecast(state, battle(state, 'card_16', stats), 'defender').instanceId, null);
});

test('Rival credits surviving Gold Slime for the actual physical damage it received', () => {
  const state = board();
  const stats = { attack: 0, health: 50, maxHealth: 50 };
  occupy(state, 'rival', 'card_121', stats);
  const invader = { attack: 20, health: 100, maxHealth: 100 };
  const withIncome = forecast(state, battle(state, 'card_16', invader), 'defender');
  occupy(state, 'rival', 'card_16', stats);
  const withoutIncome = forecast(state, battle(state, 'card_16', invader), 'defender');
  assert(withIncome.score - withoutIncome.score >= 100);
});

for (const [id, check] of [
  ['card_71', (state, result) => assert.equal(state.territories[result.target.id].creature?.instance.cardId, 'card_61')],
  ['card_188', state => assert.equal(state.territories[2].status?.id, 'poison')],
]) {
  test(`Rival evaluates ${cards[id].name}'s legal activated choice using its live quote`, () => {
    const state = board('rival');
    Object.assign(state, { phase: PHASES.LANDING, commandSpaces: [spaceId] });
    occupy(state, 'rival', id);
    occupy(state, 'player', 'card_16', undefined, 2);
    const before = JSON.stringify(state);
    const picked = pickRival(rivalPublicState(state), 'board', cards, action => action.command?.kind === 'activate');
    assert.equal(picked?.command.spaceId, spaceId);
    assert.equal(JSON.stringify(state), before);
    const result = executeTerritoryCommand(state, 'rival', picked.command, cards, { expected: picked.quote });
    assert(result.ok);
    check(state, result);
  });
}
