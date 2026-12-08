import assert from 'node:assert/strict';
import { test } from 'node:test';
import { quoteAttachment } from '../attachments.js';
import { combatEffectText, describeMovementCombat, prepareCombat, resolveCombat } from '../combat.js';
import { INITIAL_PLAYTEST_RULES_VERSION, PHASE_40_RULES_VERSION, PLAYTEST_RULES_VERSION } from '../config.js';
import { transformBoardCreature } from '../creature-transformations.js';
import { destroyBoardCreature } from '../destruction.js';
import { catalog } from '../multiplayer/catalog.js';
import { decodeMatchState, encodeMatchState } from '../multiplayer/engine-state.js';
import { checkEquipment } from '../equipment.js';
import { projectMatch } from '../multiplayer/projection.js';
import { equipmentPlan } from '../rival-evaluator.js';
import { rivalPublicState } from '../rival-public.js';
import { PHASES, checkInvasion, commitAttachment, commitEquipment, commitInvasion, completeInvasion,
  executeTerritoryCommand } from '../rules.js';
import { createInitialState } from '../state.js';

const { cardsById } = catalog;
const rng = () => 0.5;
const options = { cardsById, rng };
const spaceId = 2;

function insert(state, actor, cardId) {
  const instance = Object.freeze({ cardId, instanceId: `${actor}:${cardId}` });
  state.participants[actor].hand.push(instance);
  return instance;
}

function fixture(cardId = 'card_16', rulesVersion = PHASE_40_RULES_VERSION) {
  const state = createInitialState({ postMovementActions: true, rulesVersion });
  Object.assign(state, { activeParticipant: 'player', phase: PHASES.POST_MOVE, hasRolled: true, commandSpaces: [spaceId] });
  for (const participant of Object.values(state.participants)) participant.crystals = 1500;
  const instance = Object.freeze({ instanceId: 'bearer', cardId });
  Object.assign(state.territories[spaceId], { owner: 'player', element: 'Air',
    creature: { instance, attack: 20, health: 140, maxHealth: 140 } });
  return state;
}

function attach(state, cardId) {
  const copy = insert(state, 'player', cardId);
  const coins = state.participants.player.crystals;
  const quote = quoteAttachment(state, 'player', spaceId, copy.instanceId, cardsById);
  assert(quote.ok, quote.reason);
  assert.equal(state.participants.player.crystals, coins);
  const committed = commitAttachment(state, 'player', spaceId, copy.instanceId, cardsById, quote);
  assert(committed.ok, committed.reason);
  assert.equal(state.participants.player.crystals, coins - committed.cost);
  assert.equal(state.territories[spaceId].creature.attachment.instance, copy);
  assert(!commitAttachment(state, 'player', spaceId, copy.instanceId, cardsById, quote).ok);
  return copy;
}

function invade(state, cardId = 'card_16') {
  const invader = insert(state, 'rival', cardId);
  const landing = Object.freeze({ id: 1, visitor: 'rival', spaceId });
  Object.assign(state, { activeParticipant: 'rival', phase: PHASES.LANDING_DECISION, lastLanding: landing, turnAllowances: {} });
  state.participants.rival.position = spaceId;
  const preview = checkInvasion(state, 'rival', invader.instanceId, cardsById);
  assert(preview.ok, preview.reason);
  const result = commitInvasion(state, 'rival', landing, invader.instanceId, cardsById, undefined, preview);
  assert(result.ok, result.reason);
  return preview.encounter;
}

function choose(state, actor, instance) {
  const result = commitEquipment(state, actor, state.equipmentDecision, instance?.instanceId ?? null, cardsById, rng);
  assert(result.ok, result.reason);
  return result;
}

function complete(state) {
  const encounter = state.combatEncounter;
  const result = completeInvasion(state, encounter, options);
  assert(result.ok, result.reason);
  assert(!completeInvasion(state, encounter, options).ok);
  return state.combatResult;
}

function zones(state, instance) {
  const zones = [];
  for (const [owner, participant] of Object.entries(state.participants)) {
    for (const zone of ['hand', 'spent', 'drawPile']) {
      for (const copy of participant[zone]) if (copy.instanceId === instance.instanceId) zones.push(`${owner}/${zone}`);
    }
  }
  for (const tile of Object.values(state.territories)) {
    if (tile.creature?.attachment?.instance.instanceId === instance.instanceId) zones.push(`${tile.owner}/attached`);
  }
  return zones;
}

test('a returning carried item adds applicable Health with a fresh scroll and returns once after sealed recovery', () => {
  let state = fixture();
  const gear = attach(state, 'card_258');
  const scroll = insert(state, 'player', 'card_274');
  const rivalScroll = insert(state, 'rival', 'card_277');
  const forbiddenSecondItem = insert(state, 'player', 'card_254');
  invade(state);
  const wallet = state.participants.rival.crystals;
  choose(state, 'rival', rivalScroll);
  const { state: sealed } = projectMatch(state, 'player', cardsById);
  assert.equal(sealed.participants.rival.crystals, wallet);
  assert.equal(sealed.participants.rival.handCount, 1);
  assert.equal(sealed.equipmentDecision.battle.defender.attachment.instance.instanceId, gear.instanceId);
  assert(!JSON.stringify(sealed).includes(rivalScroll.instanceId));
  const saved = encodeMatchState(state, options);
  state = decodeMatchState(JSON.parse(JSON.stringify(saved)), options);

  assert(!commitEquipment(state, 'player', state.equipmentDecision, forbiddenSecondItem.instanceId, cardsById, rng).ok);
  const paid = state.participants.player.crystals;
  const { encounter } = choose(state, 'player', scroll);
  assert.equal(state.participants.player.crystals, paid - cardsById[scroll.cardId].costCrystals);
  assert.equal(state.participants.rival.crystals, wallet - cardsById[rivalScroll.cardId].costCrystals);
  assert.equal(encounter.defender.equipmentHealth, 10);
  assert.equal(encounter.defender.equipmentAttack, 0);
  const battle = complete(state);
  assert.equal(battle.fight.strikes.find(({ role }) => role === 'defender').damageType, 'scroll');
  const returned = battle.equipmentDispositions.find(({ instanceId }) => instanceId === gear.instanceId);
  assert.deepEqual([returned.used, returned.to, returned.pricePaid], [true, 'hand', cardsById[gear.cardId].costCrystals]);
  assert.deepEqual(zones(state, gear), ['player/hand']);
  assert.deepEqual(zones(state, scroll), ['player/spent']);
  assert.deepEqual(zones(state, rivalScroll), ['rival/spent']);
  assert.deepEqual(zones(state, forbiddenSecondItem), ['player/hand']);
});

test('a physical-only bonus remains attached when the bearer attacks with a fresh scroll', () => {
  const state = fixture();
  const weapon = attach(state, 'card_254');
  const scroll = insert(state, 'player', 'card_274');
  invade(state);
  choose(state, 'rival');
  choose(state, 'player', scroll);
  const battle = complete(state);
  assert.equal(battle.fight.defender.equipmentAttack, 0);
  const disposition = battle.equipmentDispositions.find(({ instanceId }) => instanceId === weapon.instanceId);
  assert.deepEqual([disposition.used, disposition.to], [false, 'attached']);
  assert.deepEqual(zones(state, weapon), ['player/attached']);
});

test('Heavy Shield persists against a scroll, and Twin Batons applies to two scroll strikes before one settlement', () => {
  const blocked = fixture();
  const shield = attach(blocked, 'card_321');
  const attackScroll = insert(blocked, 'rival', 'card_277');
  invade(blocked);
  choose(blocked, 'rival', attackScroll);
  choose(blocked, 'player');
  complete(blocked);
  assert.deepEqual(zones(blocked, shield), ['player/attached']);

  const doubled = fixture();
  const batons = attach(doubled, 'card_320');
  const scroll = insert(doubled, 'player', 'card_274');
  invade(doubled);
  choose(doubled, 'rival', insert(doubled, 'rival', 'card_261'));
  choose(doubled, 'player', scroll);
  const battle = complete(doubled);
  assert.deepEqual(battle.fight.strikes.filter(({ role }) => role === 'defender').map(({ damageType }) => damageType), ['scroll', 'scroll']);
  assert.deepEqual(zones(doubled, batons), ['player/spent']);
});

test('stealing a fresh scroll uses the stolen copy while settling the glove, displaced scroll and ownership once', () => {
  const state = fixture();
  const glove = attach(state, 'card_318');
  const own = insert(state, 'player', 'card_274');
  const stolen = insert(state, 'rival', 'card_277');
  invade(state);
  choose(state, 'rival', stolen);
  const { encounter } = choose(state, 'player', own);
  assert.deepEqual(encounter.defender.combatItems.map(item => item.instance.instanceId), [stolen.instanceId]);
  const battle = complete(state);
  const theft = battle.equipmentDispositions.find(({ instanceId }) => instanceId === stolen.instanceId);
  assert.deepEqual([theft.originalOwner, theft.owner, theft.used, theft.to], ['rival', 'player', true, 'spent']);
  for (const item of [glove, own, stolen]) assert.deepEqual(zones(state, item), ['player/spent']);
});

test('moving a bearer transfers its physical attachment without a second payment', () => {
  const state = fixture();
  const shield = attach(state, 'card_321');
  const wallet = state.participants.player.crystals;
  const moved = executeTerritoryCommand(state, 'player', { kind: 'move', spaceId, target: 3 }, cardsById);
  assert(moved.ok, moved.reason);
  assert.equal(state.territories[3].creature.attachment.instance, shield);
  assert.deepEqual(zones(state, shield), ['player/attached']);
  assert.equal(state.participants.player.crystals, wallet);
});

test('replacement and incompatible form changes discard one attachment while a compatible form preserves it', () => {
  const state = fixture();
  const shield = attach(state, 'card_321');
  const bearer = state.territories[spaceId].creature.instance.instanceId;
  transformBoardCreature(state, spaceId, cardsById.card_18);
  assert.equal(state.territories[spaceId].creature.attachment.instance, shield);
  assert.equal(state.territories[spaceId].creature.instance.instanceId, bearer);
  state.turnAllowances = {};
  const sword = insert(state, 'player', 'card_254');
  const replacement = quoteAttachment(state, 'player', spaceId, sword.instanceId, cardsById);
  assert.equal(replacement.displaced.instance, shield);
  assert.deepEqual(zones(state, shield), ['player/attached']);
  assert(commitAttachment(state, 'player', spaceId, sword.instanceId, cardsById, replacement).ok);
  assert.deepEqual(zones(state, shield), ['player/spent']);
  assert.deepEqual(zones(state, sword), ['player/attached']);
  transformBoardCreature(state, spaceId, cardsById.card_193);
  assert.deepEqual(zones(state, sword), ['player/spent']);
  assert.equal(state.territories[spaceId].creature.instance.instanceId, bearer);
  destroyBoardCreature(state, spaceId);
  assert.deepEqual(zones(state, sword), ['player/spent']);
});

function forecastFixture(targetId, { bearerId = 'card_16', weaponId = null, scrollId = 'card_310', level = 1 } = {}) {
  const state = fixture(bearerId, PLAYTEST_RULES_VERSION);
  const bearer = state.territories[spaceId].creature;
  bearer.attack = 30;
  if (weaponId) attach(state, weaponId);
  const target = Object.freeze({ instanceId: 'target', cardId: targetId });
  const destination = 5;
  Object.assign(state.territories[destination], { owner: 'rival', element: cardsById[targetId].element, level,
    creature: { instance: target, attack: 0, health: 50, maxHealth: 50 } });
  const battle = describeMovementCombat(state, spaceId, destination, 'player', bearer, cardsById);
  const scroll = insert(state, 'player', scrollId);
  const checked = checkEquipment(state.participants.player, bearerId, scroll.instanceId, cardsById, state, null, bearer.attachment);
  return { battle, checked };
}

const componentsOf = strike => strike.components.map(({ type, outgoing, receivedDamage, dealt }) =>
  [type, outgoing, receivedDamage, dealt]);

test('a fresh 20-damage scroll adds to 30 Attack and a carried +10 rather than replacing them', () => {
  for (const { cardId, physical, scroll } of [
    { cardId: 'card_16', physical: 40, scroll: 20 },
    { cardId: 'card_6', physical: 40, scroll: 0 },
    { cardId: 'card_2', physical: 0, scroll: 20 },
  ]) {
    const { battle, checked } = forecastFixture(cardId, { weaponId: 'card_308' });
    assert(checked.ok, checked.reason);
    const encounter = prepareCombat(battle, { invader: { ...checked.equipment, scrollAttack: 20 } });
    const fight = resolveCombat(encounter, options);
    assert.equal(encounter.invader.equipmentAttack, 10);
    const [strike] = fight.strikes.filter(event => event.role === 'invader');
    assert.equal(strike.damageType, 'mixed');
    assert.equal(strike.outgoing, 60);
    assert.deepEqual(componentsOf(strike), [['physical', 40, physical, physical], ['scroll', 20, scroll, Math.min(50 - physical, scroll)]]);
    assert.equal(fight.events.filter(event => event.type === 'strike' && event.role === 'invader').length, 1);
    const line = combatEffectText({ type: 'strike', ...strike }, fight);
    assert.match(line, /40 physical damage .* \+ 20 scroll damage/);
    if (!physical) assert.match(line, /blocked 40 physical damage/);
    if (!scroll) assert.match(line, /blocked 20 scroll damage/);
  }
});

test('terrain shields physical damage and physical-only rewards count only physical damage', () => {
  const { battle, checked } = forecastFixture('card_121', { weaponId: 'card_308', level: 4 });
  assert(checked.ok, checked.reason);
  const encounter = prepareCombat(battle, { invader: { ...checked.equipment, scrollAttack: 20 } });
  const fight = resolveCombat(encounter, options);
  const strike = fight.strikes[0];
  assert.deepEqual(componentsOf(strike), [['physical', 40, 40, 40], ['scroll', 20, 20, 20]]);
  assert.deepEqual(strike.components.map(component => component.damage), [
    { terrainBonusHealth: 40, temporaryBonusHealth: 0, exposedBaseHealth: 0 },
    { terrainBonusHealth: 0, temporaryBonusHealth: 0, exposedBaseHealth: 20 },
  ]);
  assert.equal(fight.defender.exposedBaseHealth, 30);
  assert.equal(fight.cashGains.find(gain => gain.controller === 'rival')?.amount, 200);
});

test('terrain Health from preview to settlement across all levels and a mismatched defender', () => {
  for (const [level, element, terrainHealth] of [[1, 'Fire', 10], [2, 'Fire', 20], [3, 'Fire', 30],
    [4, 'Fire', 40], [5, 'Fire', 50], [5, 'Air', 0]]) {
    const state = fixture('card_96', PLAYTEST_RULES_VERSION);
    const tile = state.territories[spaceId];
    Object.assign(tile, { level, element });
    Object.assign(tile.creature, { attack: 0, health: 39, maxHealth: 40 });
    const preview = invade(state);
    const projected = rivalPublicState(state);
    const { battle } = projected.equipmentDecision;
    const forecast = resolveCombat(prepareCombat(battle), options);
    assert.equal(preview.defender.terrainBonusHealth, terrainHealth);
    assert.equal(battle.defender.terrainBonusHealth, terrainHealth);

    choose(state, 'rival');
    choose(state, 'player');
    const { fight } = complete(state);
    const [strike] = fight.strikes;
    assert.equal(strike.damage.terrainBonusHealth, Math.min(40, terrainHealth));
    assert.deepEqual(fight.strikes.map(({ damage }) => damage), forecast.strikes.map(({ damage }) => damage));
    assert.equal(fight.defender.alive, forecast.defender.alive);
    assert.equal(fight.defender.alive, Boolean(terrainHealth));
    assert.equal(state.territories[spaceId].creature.health, terrainHealth ? Math.min(39, terrainHealth - 1) : 40);
  }
});

test('Rival equips for the restored terrain Health when a historical defender would fall without help', () => {
  for (const [rulesVersion, expectedTerrain, shouldEquip] of [[INITIAL_PLAYTEST_RULES_VERSION, 25, false],
    [PLAYTEST_RULES_VERSION, 40, true]]) {
    const state = fixture('card_96', rulesVersion);
    const tile = state.territories[spaceId];
    Object.assign(tile, { level: 4, element: 'Fire' });
    Object.assign(tile.creature, { attack: 0, health: 10, maxHealth: 40 });
    const axe = insert(state, 'rival', 'card_254');
    assert.equal(invade(state).defender.terrainBonusHealth, expectedTerrain);
    const projected = rivalPublicState(state);
    const { battle } = projected.equipmentDecision;
    const plan = equipmentPlan(projected, battle, 'invader', cardsById);
    assert.equal(plan.instanceId, shouldEquip ? axe.instanceId : null);
    const forecast = resolveCombat(prepareCombat(battle, { invader: plan.equipment }), options);

    choose(state, 'rival', shouldEquip ? axe : null);
    choose(state, 'player');
    const { fight, outcome } = complete(state);
    assert.equal(outcome, 'captured');
    assert.equal(fight.defender.alive, forecast.defender.alive);
    assert.deepEqual(fight.strikes[0].damage, forecast.strikes[0].damage);
  }
});

test('successful physical hit effects run once using only physical damage dealt', () => {
  for (const [targetId, amount] of [['card_16', 60], ['card_2', 0]]) {
    const { battle, checked } = forecastFixture(targetId, { bearerId: 'card_4' });
    const fight = resolveCombat(prepareCombat(battle, { invader: checked.equipment }), options);
    const effects = fight.events.filter(event => event.type === 'hit_effect' && event.effect === 'steal-crystals');
    assert.deepEqual(effects.map(event => event.amount), amount ? [amount] : []);
  }
});

test('the defender can reflect each eligible component at the same strike opportunity', () => {
  const { battle, checked } = forecastFixture('card_32', { weaponId: 'card_308' });
  assert(checked.ok, checked.reason);
  const reflector = { instance: { cardId: 'card_265', instanceId: 'mirror' }, category: 'Tool', physicalReflection: true };
  const encounter = prepareCombat(battle, { invader: { ...checked.equipment, scrollAttack: 20 }, defender: reflector });
  const fight = resolveCombat(encounter, options);
  const strike = fight.strikes[0];
  assert.deepEqual(componentsOf(strike), [['physical', 40, 0, 0], ['scroll', 20, 0, 0]]);
  assert.deepEqual(strike.components.map(component => [component.reflected.dealt, component.reflected.source.attackType]),
    [[40, 'physical'], [20, 'scroll']]);
  assert.equal(fight.attackTotals.invader.received.reflection, 60);
  assert.equal(fight.attackTotals.invader.scrollReflectionReceived, 20);
});

test('Twin Batons resolves two combined strikes, with one fresh Scroll settlement and identical seat projections', () => {
  const state = fixture('card_16', PLAYTEST_RULES_VERSION);
  state.territories[spaceId].creature.attack = 15;
  const batons = attach(state, 'card_320');
  const scroll = insert(state, 'player', 'card_310');
  invade(state);
  choose(state, 'rival', insert(state, 'rival', 'card_261'));
  const { encounter } = choose(state, 'player', scroll);
  const forecast = resolveCombat(encounter, options);
  const battle = complete(state);
  const strikes = hits => hits.filter(strike => strike.role === 'defender').map(strike => [strike.attempt, componentsOf(strike)]);
  const expected = [
    [1, [['physical', 15, 15, 15], ['scroll', 30, 30, 30]]],
    [2, [['physical', 15, 15, 15], ['scroll', 30, 30, 10]]],
  ];
  assert.deepEqual(strikes(forecast.strikes), expected);
  assert.deepEqual(strikes(battle.fight.strikes), expected);
  assert.deepEqual(zones(state, batons), ['player/spent']);
  assert.deepEqual(zones(state, scroll), ['player/hand']);
  assert.equal(battle.equipmentDispositions.filter(item => item.instanceId === scroll.instanceId).length, 1);
  for (const seat of ['player', 'rival']) {
    const events = projectMatch(state, seat, cardsById).state.combatResult.record.events;
    assert.deepEqual(strikes(events.filter(event => event.type === 'strike')), expected);
  }
});

test('a status-only fresh Scroll and an intrinsic scroll keep their existing attack modes', () => {
  const state = fixture('card_16', PLAYTEST_RULES_VERSION);
  attach(state, 'card_308');
  const sleep = insert(state, 'player', 'card_307');
  invade(state);
  choose(state, 'rival');
  choose(state, 'player', sleep);
  const statusFight = complete(state).fight;
  const [strike] = statusFight.strikes;
  assert.deepEqual([strike.role, strike.damageType, strike.outgoing, strike.dealt, strike.components],
    ['defender', 'scroll', 0, 0, undefined]);
  assert.deepEqual([strike.scrollPayload.status, strike.scrollPayload.applied], ['sleep', true]);
  assert.deepEqual(zones(state, sleep), ['player/spent']);

  const { battle } = forecastFixture('card_16', { bearerId: 'card_34' });
  const [intrinsic] = resolveCombat(prepareCombat(battle), options).strikes;
  assert.deepEqual([intrinsic.attack, intrinsic.damageType, intrinsic.outgoing, intrinsic.dealt, intrinsic.scrollSource, intrinsic.components],
    [30, 'scroll', 20, 20, 'intrinsic', undefined]);
});
