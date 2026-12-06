import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { combatTerritory, describeLandingCombat, describeMovementCombat, prepareCombat, resolveCombat } from '../combat.js';
import { combatChanceOutcomes } from '../combat-events.js';
import { landingToll } from '../economy.js';
import { checkEquipment } from '../equipment.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { equipmentPlan, pickRival } from '../rival-evaluator.js';
import { forkPublic, publicBattle, rivalPublicState } from '../rival-public.js';
import { commitEquipment, commitInvasion, executeTerritoryCommand, liquidateShares, PHASES, previewDebtShareSale, settleObligations } from '../rules.js';
import { enqueueObligations } from '../obligations.js';
import { makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const fixed = validateFixedDecks(read('../Power_Crystals_Fixed_Decks.json'));
const ordinary = [...'abcdefghi'].flatMap(wave => validateExpansionCards(read(`../assets/power-crystals-expansion-${wave}.json`)));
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

test('Rival models Mirror Pendant against each legal sealed reply without sampling live chance', () => {
  const state = board();
  const [invader, sunfireScroll, sleepScroll, pendant] = ['card_138', 'card_297', 'card_307', 'card_265'].map(copy);
  occupy(state, 'rival', 'card_16', { attack: 0 });
  state.territories[spaceId].element = 'Air';
  state.participants.player.hand = [invader, sunfireScroll, sleepScroll];
  state.participants.rival.hand = [pendant];
  state.participants.player.drawPile = [copy('card_16'), copy('card_270')];
  const other = structuredClone(state);
  other.participants.player.drawPile.reverse();
  for (const [match, equipment] of [[state, sunfireScroll], [other, sleepScroll]]) {
    assert(commitInvasion(match, 'player', match.lastLanding, invader.instanceId, cards).ok);
    assert(commitEquipment(match, 'player', match.equipmentDecision, equipment.instanceId, cards, () => assert.fail('Sealed equipment sampled RNG')).ok);
  }
  const first = rivalPublicState(state), second = rivalPublicState(other);
  assert.deepEqual(first, second);
  const before = structuredClone(first);
  const encounter = first.equipmentDecision.battle;
  const equipment = checkEquipment(first.participants.rival, 'card_16', pendant.instanceId, cards, first).equipment;
  const outcomes = loadout => [...combatChanceOutcomes(checkChance => resolveCombat(prepareCombat(encounter, loadout), { checkChance }))];
  assert.deepEqual(outcomes({}).map(({ result }) => result.defender.alive), [false, true]);
  const reflected = outcomes({ defender: equipment });
  assert.equal(reflected.length, 1);
  assert.equal(reflected[0].result.defeats[0].source.cardId, pendant.cardId);
  assert.equal(reflected[0].result.defender.alive, true);
  assert.equal(reflected[0].result.events.some(event => event.effect === 'instant-death'), false);
  const plan = projection => pickRival(projection, 'equipment', cards);
  const originalRandom = Math.random;
  Math.random = () => assert.fail('Rival forecast sampled RNG');
  try {
    assert.deepEqual(plan(first), plan(second));
  } finally {
    Math.random = originalRandom;
  }
  assert.deepEqual(first, before);
});

test('Rival chooses Sleep Scroll to suppress the defending toll and passes when it would reflect', () => {
  const state = board('rival');
  const tile = occupy(state, 'player', 'card_16', { attack: 0, health: 100, maxHealth: 100 });
  tile.level = 5;
  const sleepScroll = copy('card_307');
  state.participants.rival.hand = [sleepScroll];
  const encounter = battle(state, 'card_16', { attack: 0 });
  const before = structuredClone(state);
  const choice = forecast(state, encounter, 'invader');
  assert.equal(choice.instanceId, sleepScroll.instanceId);
  const fight = resolveCombat(prepareCombat(publicBattle(encounter), { invader: choice.equipment }));
  const after = { ...state, territories: { ...state.territories, [spaceId]: combatTerritory(tile, fight) } };
  assert(landingToll(state, 'rival', spaceId) > 0);
  assert.equal(landingToll(after, 'rival', spaceId), 0);
  assert.deepEqual(state, before);

  occupy(state, 'player', 'card_32', { attack: 0, health: 100, maxHealth: 100 });
  const againstMirror = battle(state, 'card_16', { attack: 0 });
  const reflected = resolveCombat(prepareCombat(publicBattle(againstMirror), { invader: choice.equipment }));
  assert.equal(reflected.invader.combatStatus?.id, 'sleep');
  assert.equal(combatTerritory(tile, reflected).status, undefined);
  assert.equal(forecast(state, againstMirror, 'invader').instanceId, null);
});

test('Rival forecasts the current lower paid immunity rate on the shared public battle', () => {
  const state = board();
  const tile = occupy(state, 'rival', 'card_115', { attack: 0 });
  tile.status = makeStatus('paid-shield', 'card_450', spaceId, 'player', state);
  state.participants.rival.crystals = 0;
  const encounter = battle(state, 'card_16', { attack: 50 });
  const actual = resolveCombat(prepareCombat(encounter));
  const prediction = resolveCombat(prepareCombat(publicBattle(encounter)));
  assert.deepEqual(prediction, actual);
  assert.deepEqual(prediction.obligations.map(({ debtor, amount, source }) => [debtor, amount, source.cardId]),
    [['rival', 100, 'card_115']]);
  assert(prediction.defender.alive);
  const before = structuredClone(state);
  const withBoth = forecast(state, encounter, 'defender');
  assert.deepEqual(state, before);
  occupy(state, 'rival', 'card_16', { attack: 0, health: 30, maxHealth: 30 });
  const statusOnly = battle(state, 'card_16', { attack: 50 });
  assert(withBoth.score > forecast(state, statusOnly, 'defender').score);
});

test('Rival projects a Bounty award for lethal reflection and none for its opponent’s self-inflicted recoil', () => {
  const reflecting = board();
  occupy(reflecting, 'rival', 'card_16', { attack: 0 }).status = makeStatus('mirror-ward', 'card_432', spaceId, 'rival', reflecting);
  const withoutBounty = forecast(reflecting, battle(reflecting, 'card_16'), 'defender');
  reflecting.participants.rival.statuses = [makeStatus('bounty', 'card_394', 'rival', 'rival', reflecting)];
  const encounter = battle(reflecting, 'card_16');
  const projection = resolveCombat(prepareCombat(publicBattle(encounter)));
  assert.deepEqual(projection.cashGains, [{ controller: 'rival', amount: 200, deathInstanceId: encounter.invader.instanceId }]);
  assert.equal(projection.defeats[0].source.kind, 'combat-reflection');
  assert(forecast(reflecting, encounter, 'defender').score >= withoutBounty.score + 200);

  const recoiling = board('rival');
  occupy(recoiling, 'player', 'card_16', { health: 1 }).status = makeStatus('confusion', 'card_226', spaceId, 'rival', recoiling);
  const invaderStats = { attack: 0, health: 100, maxHealth: 100 };
  const baseline = forecast(recoiling, battle(recoiling, 'card_16', invaderStats), 'invader');
  recoiling.participants.rival.statuses = [makeStatus('bounty', 'card_394', 'rival', 'rival', recoiling)];
  const rematch = battle(recoiling, 'card_16', invaderStats);
  const forecastRecoil = resolveCombat(prepareCombat(publicBattle(rematch)));
  assert.deepEqual(forecastRecoil.cashGains, []);
  assert.deepEqual([forecastRecoil.defeats[0].source.kind, forecastRecoil.defeats[0].source.actor], ['combat-recoil', 'player']);
  assert.deepEqual(forecast(recoiling, rematch, 'invader'), baseline);
});

test('Rival forecasts compulsory combat payments from public fighter data', () => {
  const state = board();
  occupy(state, 'rival', 'card_16', { attack: 0 });
  const encounter = battle(state, 'card_16', { attack: 40 });
  const source = { name: 'Fixture shield', cardId: 'fixture_shield', controller: 'rival' };
  const withImmunity = costPerPoint => ({ ...encounter, defender: { ...encounter.defender, paidImmunity: { costPerPoint, source },
    afterCombatPayments: [{ amount: 5, creditorRole: 'invader', source: { cardId: 'fixture_fee' } }] } });
  const fight = resolveCombat(prepareCombat(withImmunity(2)));
  const projected = resolveCombat(prepareCombat(publicBattle(withImmunity(2))));
  assert.deepEqual(projected.obligations, fight.obligations);
  assert.deepEqual(projected.obligations.map(({ debtor, creditor, amount }) => [debtor, creditor, amount]),
    [['rival', null, 80], ['rival', 'player', 5]]);
  const before = structuredClone(state);
  assert(forecast(state, withImmunity(2), 'defender').score > forecast(state, withImmunity(3), 'defender').score);
  assert.deepEqual(state, before);
});

test('Rival uses legal liquidation quotes with ordered public debts and leaves the live queue alone during evaluation', () => {
  const state = board();
  state.phase = PHASES.LANDING;
  state.participants.rival.crystals = 0;
  state.participants.rival.shares.Fire = 3;
  state.participants.player.crystals = 50;
  const payment = (debtor, creditor, amount) => ({ kind: 'post-combat', debtor, creditor, amount,
    source: { name: 'Fixture payment', privateData: 'concealed selection' }, trigger: { kind: 'after-combat' } });
  enqueueObligations(state, [payment('rival', null, 35), payment('player', 'rival', 45), payment('rival', null, 20)],
    { kind: 'combat', phase: PHASES.LANDING });
  assert(settleObligations(state).blocked);

  const visible = rivalPublicState(state), before = structuredClone(visible);
  const scratch = forkPublic(visible);
  assert.notEqual(scratch.pendingObligations, visible.pendingObligations);
  assert.deepEqual(visible.pendingObligations.map(({ debtor, amount }) => [debtor, amount]), [['player', 45], ['rival', 20]]);
  assert(!JSON.stringify(visible).includes('concealed selection'));
  const choice = pickRival(visible, 'debt', cards).quote;
  assert.deepEqual(visible, before);
  assert.deepEqual([choice.kind, choice.element, choice.quantity], ['sell', 'Fire', 3]);
  assert.deepEqual(state.pendingObligations.map(({ paid }) => paid), [0, 0]);

  const liveQuote = previewDebtShareSale(state, 'rival', choice.element, choice.quantity);
  const settled = liquidateShares(state, 'rival', liveQuote);
  assert(settled.ok && !settled.blocked);
  assert.deepEqual(settled.outcomes.map(({ paid }) => paid), [35, 45, 20]);
  assert.deepEqual([state.participants.player.crystals, state.participants.rival.crystals], [5, 35]);
});

test('Rival values compulsory activation losses and preserves a targeted Spell Guard during evaluation', () => {
  const state = board('rival');
  state.phase = PHASES.LANDING;
  state.commandSpaces = [spaceId];
  occupy(state, 'rival', 'card_212');
  state.participants.player.crystals = 0;
  state.participants.player.shares.Fire = 40;
  const choose = () => pickRival(rivalPublicState(state), 'board', cards, action =>
    action.type === 'pass' || action.command?.kind === 'activate');

  assert.equal(choose().command?.kind, 'activate');
  const player = state.participants.player;
  player.statuses = [makeStatus('spell-guard', 'card_329', 'player', 'player', state)];
  const protectedStatus = (player.statuses[0] ?? null);
  assert.equal(choose().type, 'pass');
  assert.equal((player.statuses[0] ?? null), protectedStatus);
  assert.deepEqual([player.crystals, player.shares.Fire, state.participants.rival.crystals], [0, 40, 500]);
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
  state.participants.rival.statuses = [makeStatus('land-freeze', 'card_390', 'rival', 'player', state)];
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
