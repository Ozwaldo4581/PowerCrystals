import assert from 'node:assert/strict';
import { test } from 'node:test';
import { quoteAttachment } from '../attachments.js';
import { PHASE_40_RULES_VERSION } from '../config.js';
import { transformBoardCreature } from '../creature-transformations.js';
import { destroyBoardCreature } from '../destruction.js';
import { catalog } from '../multiplayer/catalog.js';
import { decodeMatchState, encodeMatchState } from '../multiplayer/engine-state.js';
import { projectMatch } from '../multiplayer/projection.js';
import { PHASES, commitAttachment, commitEquipment, commitInvasion, completeInvasion,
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

function fixture(cardId = 'card_16') {
  const state = createInitialState({ postMovementActions: true, rulesVersion: PHASE_40_RULES_VERSION });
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
  const result = commitInvasion(state, 'rival', landing, invader.instanceId, cardsById);
  assert(result.ok, result.reason);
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
