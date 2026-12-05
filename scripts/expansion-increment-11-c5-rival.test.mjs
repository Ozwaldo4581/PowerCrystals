import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { describeLandingCombat, describeMovementCombat } from '../combat.js';
import { landingToll } from '../economy.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { equipmentPlan, pickRival, RIVAL_WEIGHTS } from '../rival-evaluator.js';
import { publicBattle, rivalPublicState } from '../rival-public.js';
import { commitEquipment, commitInvasion, HAND_LIMIT, PHASES } from '../rules.js';
import { makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const ordinary = readdirSync(new URL('../assets/', import.meta.url))
  .filter(name => /^power-crystals-expansion-[a-z]+\.json$/.test(name))
  .flatMap(name => validateExpansionCards(read(`assets/${name}`)));
const { cardsById: cards } = createPlayableCatalog(validateFixedDecks(read('Power_Crystals_Fixed_Decks.json')), { ordinary });
const spaceId = 2;
const copy = id => expandRecipe({ [id]: 1 })[0];

function creature(id, stats = {}) {
  const { attack, health, maxHealth } = cards[id];
  return { instance: copy(id), attack, health, maxHealth, ...stats };
}

function board(visitor = 'player') {
  const state = createInitialState();
  Object.assign(state, { activeParticipant: visitor, phase: PHASES.LANDING_DECISION, hasRolled: true,
    lastLanding: { id: 1, visitor, spaceId } });
  state.participants[visitor].position = spaceId;
  for (const actor of ['player', 'rival']) state.participants[actor].crystals = 2000;
  return state;
}

function occupy(state, owner, id, stats) {
  return Object.assign(state.territories[spaceId], { owner, element: 'Air', level: 4, creature: creature(id, stats) });
}

function withoutRandomness(check) {
  const random = Math.random;
  Math.random = () => assert.fail('Rival forecast sampled live randomness');
  try {
    return check();
  } finally {
    Math.random = random;
  }
}

function forecast(state, role, attacker = creature('card_16', { attack: 100 }), { remote = false } = {}) {
  const { instance, ...stats } = attacker;
  const encounter = remote ? describeMovementCombat(state, 1, spaceId, state.lastLanding.visitor, attacker, cards) :
    describeLandingCombat(state, state.lastLanding, instance, { ...cards[instance.cardId], ...stats }, cards, 0);
  const projection = rivalPublicState(state);
  const battle = publicBattle(encounter);
  const before = structuredClone([state, projection, battle]);
  const result = withoutRandomness(() => equipmentPlan(projection, battle, role, cards));
  assert.deepEqual([state, projection, battle], before);
  return result;
}

for (const [bones, revived] of [['card_22', 'card_56'], ['card_30', 'card_18']]) {
  test(`Rival forecasts ${cards[bones].name}'s survival and replacement toll only on landing`, () => {
    const state = board();
    const tile = occupy(state, 'rival', bones);
    assert.equal(landingToll(state, 'player', spaceId), 0);
    const reraise = { ...state, territories: { ...state.territories, [spaceId]: { ...tile, creature: creature(revived) } } };
    const toll = landingToll(reraise, 'player', spaceId);
    assert.ok(toll > 0);
    const active = forecast(state, 'defender').score;
    const remote = forecast(state, 'defender', undefined, { remote: true }).score;
    const expected = toll * (1 + RIVAL_WEIGHTS.rivalDenial * (1 + RIVAL_WEIGHTS.cashUse));
    assert.ok(Math.abs(active - remote - expected) < 1e-9);

    tile.status = makeStatus('bare-knuckles', 'card_371', spaceId, 'player', state);
    const suppressed = forecast(state, 'defender').score;
    assert.equal(suppressed, forecast(state, 'defender', undefined, { remote: true }).score);
    assert.ok(active > suppressed);
  });
}

test('Rival values an Ashbird failed invasion only if there is room for its fresh return', () => {
  const state = board('rival');
  occupy(state, 'player', 'card_16', { attack: 100 });
  const ashbird = creature('card_95', { attack: 0, health: 1 });
  const ordinaryCreature = creature('card_16', { attack: 0, health: 1, maxHealth: ashbird.maxHealth });
  assert.ok(forecast(state, 'invader', ashbird).score > forecast(state, 'invader', ordinaryCreature).score);

  state.participants.rival.hand = expandRecipe({ card_349: HAND_LIMIT });
  assert.equal(forecast(state, 'invader', ashbird).score, forecast(state, 'invader', ordinaryCreature).score);
});

test('Rival values a revived invader by the exact creature returned from a failed invasion', () => {
  const state = board('rival');
  occupy(state, 'player', 'card_16', { attack: 100 });
  const brooch = copy('card_295');
  state.participants.rival.hand = [brooch];
  const ashbird = creature('card_95', { attack: 0, health: 1 });
  const ordinaryCreature = creature('card_16', { attack: 0, health: 1, maxHealth: ashbird.maxHealth });
  // Skeleton Guard is worth recovering when the alternative is losing the invader.
  // Ashbird can already produce a valuable return without the equipment payment.
  assert.equal(forecast(state, 'invader', ordinaryCreature).instanceId, brooch.instanceId);
  assert.equal(forecast(state, 'invader', ashbird).instanceId, null);
});

test('Rival equips Bone Brooch over an innate return to hold land, then passes if the Tool would be destroyed', () => {
  const state = board();
  occupy(state, 'rival', 'card_95', { attack: 0, health: 1 });
  const brooch = copy('card_295');
  state.participants.rival.hand = [brooch];
  assert.equal(forecast(state, 'defender').instanceId, brooch.instanceId);
  const destroyingInvader = creature('card_204', { attack: 100 });
  assert.equal(forecast(state, 'defender', destroyingInvader).instanceId, null);
});

test('Rival values Bone Brooch through a lethal Paralysis hit and passes under effect-free combat', () => {
  const state = board();
  const tile = occupy(state, 'rival', 'card_95', { attack: 0, health: 1 });
  const brooch = copy('card_295');
  state.participants.rival.hand = [brooch];
  const spider = creature('card_54', { attack: 100 });
  assert.equal(forecast(state, 'defender', spider).instanceId, brooch.instanceId);
  tile.status = makeStatus('bare-knuckles', 'card_371', spaceId, 'player', state);
  assert.equal(forecast(state, 'defender', spider).instanceId, null);
});

test('Rival values the second original strike that can defeat a revival and allow capture', () => {
  const state = board('rival');
  occupy(state, 'player', 'card_30');
  const attacker = creature('card_16');
  const passing = forecast(state, 'invader', attacker).score;
  const batons = copy('card_320');
  state.participants.rival.hand = [batons];
  const plan = forecast(state, 'invader', attacker);
  assert.equal(plan.instanceId, batons.instanceId);
  assert.ok(plan.score > passing);
});

test('Rival equipment forecasts use the same public state for either sealed Bone Brooch choice and pile order', () => {
  const state = board();
  occupy(state, 'rival', 'card_30');
  const [invader, brooch, sword] = ['card_16', 'card_295', 'card_288'].map(copy);
  state.participants.player.hand = [invader, brooch, sword];
  state.participants.player.drawPile = [copy('card_95'), copy('card_22')];
  state.participants.rival.hand = [copy('card_295')];
  const other = structuredClone(state);
  other.participants.player.drawPile.reverse();
  for (const [match, item] of [[state, brooch], [other, sword]]) {
    assert.ok(commitInvasion(match, 'player', match.lastLanding, invader.instanceId, cards).ok);
    assert.ok(commitEquipment(match, 'player', match.equipmentDecision, item.instanceId, cards,
      () => assert.fail('Equipment sampled RNG before its reveal')).ok);
  }
  const first = rivalPublicState(state), second = rivalPublicState(other);
  assert.deepEqual(first, second);
  assert.equal(Object.hasOwn(first.participants.player, 'drawPile'), false);
  const before = structuredClone([first, second, state, other]);
  withoutRandomness(() => assert.deepEqual(pickRival(first, 'equipment', cards), pickRival(second, 'equipment', cards)));
  assert.deepEqual([first, second, state, other], before);
});
