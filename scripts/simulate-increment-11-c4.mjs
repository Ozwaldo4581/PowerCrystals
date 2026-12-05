import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { MAP } from '../config.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { FIRST_SIMULATION_SEED, simulateMatch } from '../match-simulation.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { rivalPublicState } from '../rival-public.js';
import { checkSpell, PHASES } from '../rules.js';

const sides = ['player', 'rival'];
const roles = ['invader', 'defender'];
const GORGON = 'card_132';
const ELDER_MIMIC = 'card_136';
const BASILISK = 'card_155';
const STATUE_TOME = 'card_249';
const SIEGE_HORN = 'card_253';
const RAT_CHARM = 'card_302';
const PETRIFY = 'card_444';
const STONE_FIGURE = 'card_52';
const STONE_WALL = 'card_189';
const RAT = 'card_18';
const hitResults = { [GORGON]: STONE_FIGURE, [BASILISK]: STONE_WALL, [STATUE_TOME]: STONE_FIGURE, [RAT_CHARM]: RAT };
const watched = [GORGON, ELDER_MIMIC, BASILISK, STATUE_TOME, RAT_CHARM, PETRIFY];
const creatureHitSources = [GORGON, BASILISK];
const preEquipmentEndEvents = ['strike', 'poison', 'hunger_curse', 'regeneration', 'anti_regeneration'];
const armedEndEvents = ['death_sentence', 'creature_self_destruction', 'equipment_self_destruction'];
const statsOf = ({ attack, health, maxHealth }) => ({ attack, health, maxHealth });
const bySide = project => Object.fromEntries(sides.map(side => [side, project(side)]));

const read = url => JSON.parse(readFileSync(url, 'utf8'));
const assets = new URL('../assets/', import.meta.url);
const fixed = validateFixedDecks(read(new URL('../Power_Crystals_Fixed_Decks.json', import.meta.url)));
const ordinary = readdirSync(assets).filter(file => /^power-crystals-expansion-[a-z]+\.json$/.test(file)).sort()
  .flatMap(file => validateExpansionCards(read(new URL(file, assets))));
const rivalOnly = validateRivalOnlyCards(read(new URL('power-crystals-rival-only.json', assets)));
const generated = validateGeneratedCards(read(new URL('power-crystals-generated.json', assets)));
const catalog = createPlayableCatalog(fixed, { ordinary, rivalOnly, generated });
const { cardsById } = catalog;

// Playtest recipes pair ordered Hit sources, temporary forms and item transfers with
// low-Health occupants, protection, and permanent Max Health training. All cards are ordinary.
const shared = Object.fromEntries(watched.map(id => [id, 4]));
const supporting = [
  ['card_18', 'card_23', 'card_50', 'card_53', 'card_138', 'card_149', 'card_181', 'card_253', 'card_277',
    'card_296', 'card_394', 'card_410', 'card_416'],
  ['card_19', 'card_54', 'card_56', 'card_120', 'card_129', 'card_169', 'card_176', 'card_209', 'card_253',
    'card_367', 'card_410', 'card_413', 'card_448'],
  ['card_18', 'card_23', 'card_51', 'card_58', 'card_76', 'card_181', 'card_248', 'card_253', 'card_293',
    'card_329', 'card_410', 'card_411', 'card_455'],
];
const recipes = supporting.map(ids => ({ ...shared, ...Object.fromEntries(ids.map(id => [id, 2])) }));
for (const recipe of recipes) {
  assert.equal(Object.values(recipe).reduce((sum, count) => sum + count, 0), 50);
  for (const [id, count] of Object.entries(recipe)) assert(catalog.deckCardsById[id] && count >= 1 && count <= 4, id);
}
for (const definition of [...generated, ...rivalOnly]) {
  assert(!catalog.deckCardsById[definition.id] && !catalog.rewardCardIds.includes(definition.id), definition.id);
}
const pairings = recipes.flatMap(player => recipes.map(rival => [player, rival]));

const coverage = bySide(() => ({}));
const committed = bySide(() => ({}));
let battles = 0;
let eligiblePetrifyTargets = 0;

function count(side, effect, table = committed) {
  assert(sides.includes(side), `Invalid controller ${side} for ${effect}`);
  table[side][effect] = (table[side][effect] ?? 0) + 1;
}

function boardSnapshot(state) {
  return Object.fromEntries(MAP.spaces.filter(({ id }) => Object.hasOwn(state.territories, id)).map(({ id: spaceId }) => {
    const { creature, owner, element, level, status } = state.territories[spaceId];
    return [spaceId, { spaceId, owner, element, level, status, ...(creature && { ...statsOf(creature), ...creature.instance }) }];
  }));
}

function expectBoardTransform(state, before, event, expectedCardId) {
  const { spaceId, instanceId, controller, fromCardId, toCardId, clearedStatusId, previousStats, stats } = event;
  const previous = before.board[spaceId];
  const tile = state.territories[spaceId];
  assert.equal(event.type, 'permanent_transformation');
  assert.equal(instanceId, previous.instanceId);
  assert.equal(controller, previous.owner);
  assert.equal(fromCardId, previous.cardId);
  assert.equal(toCardId, expectedCardId);
  assert.equal(clearedStatusId, previous.status?.id ?? null);
  assert.deepEqual(previousStats, statsOf(previous));
  assert.deepEqual(stats, statsOf(cardsById[toCardId]));
  assert.deepEqual(tile.creature.instance, { cardId: toCardId, instanceId });
  assert.deepEqual(statsOf(tile.creature), stats);
  assert.equal(tile.status, undefined);
  assert.equal(tile.owner, controller);
  assert.equal(tile.level, previous.level);
  assert.equal(tile.element, previous.element);
}

function expectNoEntryOrDefeat(state, before) {
  assert.equal(state.destructionHistory.length, before.destructions);
  assert.equal(state.battleHistory.length, before.battles);
  assert(!state.quickAction);
}

function auditMimic(state, before, entry, mark) {
  const { transformation, activationChoice } = entry;
  const { source, spaceId, instanceId } = transformation;
  const { actor } = source;
  const census = Object.values(before.board).filter(land => land.instanceId);
  const highest = Math.max(...census.map(land => land.maxHealth));
  const options = census.filter(land => land.maxHealth === highest).map(land => ({
    spaceId: land.spaceId, controller: land.owner, instanceId: land.instanceId, cardId: land.cardId, maxHealth: land.maxHealth,
  }));
  const choice = options.find(option => option.instanceId === activationChoice.optionId);
  assert(choice);
  assert.equal(activationChoice.kind, 'creature-reference');
  assert.equal(activationChoice.controller, actor);
  assert.deepEqual(activationChoice.options, options);
  assert.deepEqual(source.reference, choice);
  assert.equal(source.kind, 'activated-ability');
  assert.equal(source.spaceId, spaceId);
  assert.equal(source.instanceId, instanceId);
  assert.equal(transformation.fromCardId, ELDER_MIMIC);
  assert.equal(before.board[spaceId].owner, actor);
  assert.equal(state.participants[actor].crystals, before.wallets[actor] - 60);
  assert(entry.text.includes(' for 60 C '));
  if (state.activeParticipant === actor && state.round === entry.round) assert(state.boardActionUsed);
  expectNoEntryOrDefeat(state, before);
  expectBoardTransform(state, before, transformation, choice.cardId);
  mark(actor, ELDER_MIMIC, instanceId, 'activated');
  count(actor, 'Elder Mimic transformed');
  if (options.length > 1) count(actor, 'Elder Mimic resolved tied highest choices');
  if (options.some(option => option.instanceId === instanceId)) count(actor, 'Elder Mimic was among its own legal choices');
  if (choice.instanceId === instanceId) count(actor, 'Elder Mimic selected itself');
  else count(actor, `Elder Mimic selected ${choice.controller === actor ? 'friendly' : 'opposing'} creature`);
  if (cardsById[choice.cardId].maxHealth !== choice.maxHealth) count(actor, 'Elder Mimic selected permanently modified Max Health');
  if (before.board[choice.spaceId].health < choice.maxHealth) count(actor, 'Elder Mimic selected injured creature');
  if (catalog.generatedCardIds.includes(choice.cardId)) count(actor, 'Elder Mimic copied generated definition');
  if (rivalOnly.some(definition => definition.id === choice.cardId)) count(actor, 'Elder Mimic copied Special definition');
  if (transformation.clearedStatusId) count(actor, 'Elder Mimic cleared a status');
}

function auditPetrify(state, before, entry, mark) {
  const { actor, sourceInstanceId, cost, discardedInstanceIds, transformations } = entry;
  assert.equal(before.hands[actor].find(copy => copy.instanceId === sourceInstanceId)?.cardId, PETRIFY);
  assert.equal(discardedInstanceIds.length, 1);
  const discardedId = discardedInstanceIds[0];
  assert.notEqual(discardedId, sourceInstanceId);
  const discard = before.hands[actor].find(copy => copy.instanceId === discardedId);
  assert(discard);
  assert.equal(cost, before.petrifyQuotes.get(sourceInstanceId)?.cost);
  assert.equal(state.participants[actor].crystals, before.wallets[actor] - cost);
  for (const copy of [{ cardId: PETRIFY, instanceId: sourceInstanceId }, discard]) {
    assert.equal(state.participants[actor].spent.filter(item => item.instanceId === copy.instanceId && item.cardId === copy.cardId).length, 1);
    assert(!state.participants[actor].hand.some(item => item.instanceId === copy.instanceId));
  }
  expectNoEntryOrDefeat(state, before);
  const eligible = Object.values(before.board).filter(land => land.owner && land.health > 0 && land.maxHealth <= 30);
  assert.deepEqual(transformations.map(({ spaceId, instanceId }) => [spaceId, instanceId]),
    eligible.map(({ spaceId, instanceId }) => [spaceId, instanceId]));
  mark(actor, PETRIFY, sourceInstanceId, 'cast');
  count(actor, 'Petrify cast');
  if (!eligible.length) count(actor, 'Petrify found no eligible occupants');
  if (eligible.length > 1) count(actor, 'Petrify transformed multiple occupants');
  if (new Set(eligible.map(land => land.owner)).size === 2) count(actor, 'Petrify affected both controllers');
  if (eligible.some(land => land.maxHealth === 30)) count(actor, 'Petrify included exactly 30 permanent Max Health');
  if (eligible.some(land => land.maxHealth < 30)) count(actor, 'Petrify included below 30 permanent Max Health');
  for (const event of transformations) {
    expectBoardTransform(state, before, event, STONE_FIGURE);
    assert.deepEqual(event.source, { kind: 'spell', actor, cardId: PETRIFY, instanceId: sourceInstanceId });
    count(actor, `Petrify transformed ${event.controller === actor ? 'friendly' : 'opposing'} creature`);
    if (event.clearedStatusId) count(actor, 'Petrify cleared a status');
    if (event.fromCardId === 'card_248') count(actor, 'Petrify included Rune Mage despite targeting protection');
  }
  for (const land of Object.values(before.board).filter(land => land.instanceId && land.maxHealth > 30)) {
    const current = state.territories[land.spaceId].creature;
    assert.deepEqual(current.instance, { cardId: land.cardId, instanceId: land.instanceId });
    assert.deepEqual(statsOf(current), statsOf(land));
    if (land.health <= 30) count(actor, 'Petrify excluded an injured high-Max-Health creature');
    if (cardsById[land.cardId].maxHealth <= 30) count(actor, 'Petrify excluded above-threshold trained creature');
  }
  eligiblePetrifyTargets += eligible.length;
}

function auditCombatTransformation(event, frame) {
  const { role, source, phase, attempt, controller, fromCardId, toCardId, previousStats, permanentStats, instanceId } = event;
  const { events, index, encounter, slots, strike, priorTransformations, temporary, deaths, permanent } = frame;
  const sourceFighter = encounter.enteringFighters[source.role];
  const wearer = slots[source.role];
  assert(!deaths.has(role));
  assert(!events.slice(0, index).some(frame => frame.type === 'combat_suppression'));
  assert.equal(event.sourceCardId, source.cardId);
  assert.equal(event.sourceInstanceId, source.instanceId);
  assert.equal(source.controller, sourceFighter.controller);
  assert.equal(event.spaceId, encounter.spaceId);
  assert.equal(controller, encounter.enteringFighters[role].controller);
  assert.equal(instanceId, encounter.enteringFighters[role].instanceId);
  assert.equal(fromCardId, permanent[role]);
  assert.deepEqual(permanentStats, statsOf(cardsById[toCardId]));
  assert.deepEqual(statsOf(event.to), permanentStats);
  assert.equal(event.currentFrom.cardId, temporary.has(role) ? encounter[role].cardId : fromCardId);
  assert.equal(event.currentTo.cardId, temporary.has(role) ? encounter[role].cardId : toCardId);
  assert.equal(event.retainedEquipment?.instanceId, slots[role]?.instanceId);
  assert.equal(event.retainedEquipment?.cardId, slots[role]?.cardId);
  const before = events[index - 1];
  const latest = event.health[role];
  const old = before.health[role];
  assert.equal(previousStats.health, Math.min(previousStats.maxHealth, old.exposedBaseHealth + old.suppressedBaseHealth));
  assert.equal(latest.exposedBaseHealth, permanentStats.health);
  assert.equal(latest.suppressedBaseHealth, 0);
  assert.equal(latest.temporaryBonusHealth, old.temporaryBonusHealth);
  assert.equal(latest.terrainBonusHealth, old.terrainBonusHealth);
  assert(latest.alive);
  if (event.clearedStatusId) {
    assert.equal(event.statuses[role], null);
    if (before.statuses?.[role]) assert.equal(event.clearedStatusId, before.statuses[role].id);
    count(source.controller, 'Combat transformation cleared a status');
  }
  if (event.retainedEquipment) count(source.controller, 'Combat transformation retained equipment');
  if (temporary.has(role)) count(source.controller, 'Combat transformation changed a temporary fighter’s permanent form');
  if (previousStats.maxHealth !== cardsById[fromCardId].maxHealth) count(source.controller, 'Combat transformation reset trained Max Health');
  if (source.kind === 'equipment') {
    assert.equal(source.cardId, wearer?.cardId);
    assert.equal(source.instanceId, wearer?.instanceId);
  } else {
    assert.equal(source.kind, 'creature');
    assert.equal(source.cardId, temporary.has(source.role) ? encounter[source.role].cardId : permanent[source.role]);
    assert.equal(source.instanceId, sourceFighter.instanceId);
  }
  if (phase === 'hit') {
    assert.equal(toCardId, hitResults[source.cardId]);
    assert.equal(strike.role, source.role);
    assert.equal(strike.target, role);
    assert.equal(strike.attempt, attempt);
    assert.equal(strike.damageType, 'physical');
    assert(strike.dealt > 0);
    assert(!priorTransformations.some(previous => previous.source.instanceId === source.instanceId));
    if (creatureHitSources.includes(source.cardId)) {
      assert.equal(source.kind, 'creature');
      assert.equal(priorTransformations.length, 0);
    }
    if (priorTransformations.length) count(source.controller, 'Multiple permanent transformations on one Hit');
    if (!old.alive) count(source.controller, 'Hit transformation reset provisional zero Health');
    if (strike.reduction || strike.response?.kind === 'half-reflection') count(source.controller, 'Hit transformation after partial prevention');
    count(source.controller, `${cardsById[source.cardId].name} Hit transformation`);
  } else {
    assert.equal(phase, 'after_combat');
    assert.equal(source.kind, 'equipment');
    assert.equal(source.cardId, STATUE_TOME);
    assert.equal(source.role, role);
    assert.equal(toCardId, STONE_FIGURE);
    assert(old.alive);
    const lastEarlierPhase = events.findLastIndex(frame => preEquipmentEndEvents.includes(frame.type) ||
      ((frame.type === 'after_combat' || (frame.type === 'permanent_transformation' && frame.phase === 'after_combat')) &&
        cardsById[frame.sourceCardId]?.kind === 'creature'));
    assert(index > lastEarlierPhase);
    const firstArmedEffect = events.findIndex(frame => armedEndEvents.includes(frame.type));
    assert(firstArmedEffect === -1 || index < firstArmedEffect);
    count(source.controller, 'Statue Tome wearer transformation');
    const transferred = events.findLast(event => event.type === 'equipment_conflict' && event.outcome === 'transferred' &&
      event.equipment.instanceId === source.instanceId);
    if (transferred) count(source.controller, `Statue Tome wearer transformation after ${transferred.operation}`);
  }
}

function auditBattle(state, mark) {
  const { encounter, record, fight } = state.combatResult;
  const { events, fighters, spaceId } = record;
  const reveal = events[0];
  const prepared = events.find(event => event.type === 'prepare');
  const survival = events.find(event => event.type === 'survival');
  const settlement = events.find(event => event.type === 'settlement');
  const slots = Object.fromEntries((reveal.equipmentCommitments ?? []).map(item => [item.role, item]));
  const permanent = Object.fromEntries(roles.map(role => [role, encounter.enteringFighters[role].cardId]));
  const changed = new Set();
  const temporary = new Set();
  const deaths = new Map();
  const paidBounties = new Set();
  const attempts = { invader: 0, defender: 0 };
  let strike;
  let priorTransformations = [];

  battles++;
  for (const type of ['equipment_reveal', 'prepare', 'survival', 'settlement']) {
    assert.equal(events.filter(event => event.type === type).length, 1);
  }
  const land = state.territories[spaceId];
  assert.equal(settlement.owner, land.owner);
  assert.equal(settlement.level, land.level);
  assert.equal(settlement.terrain, land.element);
  assert.equal(settlement.occupant?.instanceId, land.creature?.instance.instanceId);
  assert.equal(settlement.occupant?.cardId, land.creature?.instance.cardId);
  assert.equal(settlement.occupant?.health, land.creature?.health);
  assert(events.filter(event => event.type === 'landing_toll').length <= 1);
  for (const item of reveal.equipmentCommitments ?? []) mark(item.controller, item.cardId, item.instanceId, 'equipped');
  for (const role of roles) {
    const entry = encounter.enteringFighters[role];
    mark(entry.controller, entry.cardId, entry.instanceId, 'entered combat');
    assert.equal(prepared.health[role].terrainBonusHealth, entry.terrainBonusHealth);
  }
  for (const [index, event] of events.entries()) {
    const { type, role } = event;
    const controller = fighters[role]?.controller;
    if (event.equipmentSlots) Object.assign(slots, event.equipmentSlots);
    if (type === 'strike') {
      assert(!deaths.has(role) && !deaths.has(event.target));
      assert.equal(event.attempt, ++attempts[role]);
      assert(event.attempt <= event.attackCount);
      assert(event.attempt <= fighters[role].attackCount);
      if (changed.has(role) || changed.has(event.target)) count(controller, 'Strike after permanent combat transformation');
      strike = event;
      priorTransformations = [];
    }
    if (type === 'permanent_transformation') {
      if (event.phase === 'hit' || event.source?.cardId === STATUE_TOME) {
        auditCombatTransformation(event, { events, index, encounter, slots, strike, priorTransformations, temporary, deaths, permanent });
        changed.add(role);
        if (event.phase === 'hit') priorTransformations.push(event);
      } else {
        assert.equal(event.fromCardId, permanent[role]);
        assert.deepEqual(event.permanentStats, statsOf(cardsById[event.toCardId]));
        if (event.phase === 'before_combat') {
          assert(index < events.indexOf(prepared));
          assert(index > events.findLastIndex(frame => frame.type === 'equipment_conflict'));
          assert(settlement.equipmentConsumptions?.some(item => item.instanceId === event.equipment.instanceId && item.reason === 'fusion'));
          assert.notEqual(fighters[role].equipment?.instanceId, event.equipment.instanceId);
          count(controller, 'Golem fusion after original conflict opportunities');
        } else {
          assert.equal(event.sourceCardId, 'card_76_1');
          assert.equal(event.toCardId, 'card_76');
          assert(!deaths.has(role));
          count(controller, 'Flame Dragon surviving reversion');
        }
      }
      permanent[role] = event.toCardId;
    }
    if (type === 'hit_effect' && event.effect === 'instant-death' && priorTransformations.length) {
      const previous = priorTransformations.at(-1);
      if (event.sourceCardId === SIEGE_HORN && previous.source.cardId === BASILISK) {
        assert.equal(previous.currentTo.cardId, STONE_WALL);
        assert.equal(event.chance, 100);
        assert(event.succeeded);
        count(controller, 'Basilisk enabled Siege Horn against Stone Wall');
      }
      if (['card_46', 'card_149'].includes(event.sourceCardId) && previous.currentFrom.maxHealth > 30) {
        assert(previous.currentTo.maxHealth <= 30);
        count(controller, 'Combat transformation changed a later Max Health predicate');
      }
      const affinity = { card_138: 'Neutral', card_148: 'Fire', card_199: 'Earth' }[event.sourceCardId];
      if (affinity && !previous.currentFrom.affinities.includes(affinity)) {
        assert(previous.currentTo.affinities.includes(affinity));
        count(controller, 'Combat transformation changed a later affinity predicate');
      }
    }
    if (type === 'temporary_transformation') {
      assert.equal(event.permanentCardId, permanent[role]);
      assert(index < events.indexOf(prepared));
      temporary.add(role);
    }
    if (type === 'temporary_reversion') {
      assert(temporary.delete(role));
      assert.equal(event.to.cardId, permanent[role]);
      assert.equal(event.persistentHealth, settlement.health[role].exposedBaseHealth);
      if (changed.has(role)) count(controller, 'Temporary form reverted to the new permanent definition');
    }
    if (type === 'death_checkpoint') {
      assert(!deaths.has(role));
      const dead = state.destructionHistory.find(entry => entry.instance.instanceId === fighters[role].instanceId);
      assert.equal(dead?.cardId, permanent[role]);
      assert.equal(dead?.controller, controller);
      assert.deepEqual(dead.source, event.source);
      if (event.defeated) assert.equal(event.defeated.permanentCardId, dead.cardId);
      deaths.set(role, event);
      if (changed.has(role)) count(controller, 'Death ledger preserved resulting permanent identity');
    }
    if (type === 'timed_bounty') {
      assert.equal(events[index - 1], deaths.get(event.target));
      assert.equal(event.amount, 200);
      assert(!paidBounties.has(event.instanceId));
      paidBounties.add(event.instanceId);
      if (changed.has(event.target)) count(controller, 'Timed Bounty paid once after a transformed creature’s confirmed destruction');
    }
  }
  assert.equal(temporary.size, 0);
  for (const role of roles) {
    const { instanceId, controller } = fighters[role];
    const finalHealth = settlement.health[role];
    assert.equal(finalHealth.temporaryBonusHealth, 0);
    assert.equal(finalHealth.terrainBonusHealth, 0);
    assert.equal(finalHealth.suppressedBaseHealth, 0);
    if (deaths.has(role)) {
      assert.equal(finalHealth.exposedBaseHealth, 0);
      assert.notEqual(settlement.occupant?.instanceId, instanceId);
      assert.notEqual(settlement.returnedCopy?.fromInstanceId, instanceId);
      continue;
    }
    assert(fight[role].alive);
    const pools = survival.health[role];
    assert.equal(finalHealth.exposedBaseHealth, Math.min(fight[role].permanentMaxHealth, pools.exposedBaseHealth + pools.suppressedBaseHealth));
    if (settlement.occupant?.instanceId === instanceId) {
      assert.equal(settlement.occupant.cardId, permanent[role]);
      assert.equal(settlement.occupant.health, finalHealth.exposedBaseHealth);
      if (changed.has(role)) count(controller, 'Transformed survivor retained one reconciled persistent Health total');
    }
    if (settlement.returnedCopy?.fromInstanceId === instanceId) {
      const { returned, returnedCopy } = settlement;
      assert.equal(returnedCopy.cardId, permanent[role]);
      assert.notEqual(returnedCopy.instanceId, instanceId);
      assert(state.participants[controller][returned].some(card => card.instanceId === returnedCopy.instanceId && card.cardId === permanent[role]));
    }
  }
}

function observeMatch() {
  const observed = new Set();
  let before, logIndex = 0, battleIndex = 0, lastDecision;
  function mark(side, id, instanceId, channel) {
    if (!watched.includes(id)) return;
    const key = `${side}:${id}:${instanceId}:${channel}`;
    if (observed.has(key)) return;
    observed.add(key);
    count(side, `${id} ${channel}`, coverage);
  }
  return state => {
    const decision = state.equipmentDecision;
    if (decision && decision !== lastDecision) {
      const projection = rivalPublicState(state);
      const { battle } = projection.equipmentDecision;
      assert(!Object.hasOwn(battle, 'originalEquipment') && !Object.hasOwn(battle, 'setupRolls'));
      assert(roles.every(role => !Object.hasOwn(battle[role], 'equipment')));
      assert(sides.every(side => !Object.hasOwn(projection.participants[side], 'drawPile')));
      lastDecision = decision;
    }
    for (; logIndex < state.log.length; logIndex++) {
      const entry = state.log[logIndex];
      if (entry.transformation?.source?.cardId === ELDER_MIMIC) auditMimic(state, before, entry, mark);
      if (entry.kind === 'spell' && entry.sourceCardId === PETRIFY) auditPetrify(state, before, entry, mark);
    }
    if (state.battleHistory.length > battleIndex) {
      assert.equal(state.battleHistory.length, ++battleIndex);
      auditBattle(state, mark);
    }
    const board = boardSnapshot(state);
    const hands = bySide(side => [...state.participants[side].hand]);
    const wallets = bySide(side => state.participants[side].crystals);
    for (const { owner, cardId, instanceId } of Object.values(board)) mark(owner, cardId, instanceId, 'occupied a territory');
    for (const side of sides) for (const { cardId, instanceId } of hands[side]) mark(side, cardId, instanceId, 'drawn');
    const petrifyQuotes = new Map();
    if (state.phase === PHASES.SPELL) {
      const actor = state.activeParticipant;
      for (const copy of hands[actor].filter(card => card.cardId === PETRIFY)) {
        petrifyQuotes.set(copy.instanceId, checkSpell(state, actor, copy.instanceId, cardsById));
      }
    }
    before = { board, hands, wallets, petrifyQuotes, destructions: state.destructionHistory.length, battles: state.battleHistory.length };
  };
}

const seed = Number(process.argv[2] ?? FIRST_SIMULATION_SEED);
const matches = Number(process.argv[3] ?? 240);
assert(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff);
assert(Number.isSafeInteger(matches) && matches > 0);
const winners = { player: 0, rival: 0, draw: 0 };
const endings = {};
for (let i = 0; i < matches; i++) {
  const [player, rival] = pairings[i % pairings.length];
  const decksById = {
    starter_fire_earth: { ...catalog.decksById.starter_fire_earth, recipe: player },
    rival_fixed: { ...catalog.decksById.rival_fixed, recipe: rival },
  };
  const matchSeed = (seed + i) >>> 0;
  const observe = observeMatch();
  const simulation = simulateMatch(matchSeed, { cardsById, decksById }, state => {
    try {
      observe(state);
    } catch (error) {
      throw new Error(error.stack, { cause: error });
    }
  });
  let step = simulation.next();
  while (!step.done) step = simulation.next();
  const { failure, trace, winner, reason } = step.value;
  assert(!failure, `Seed ${matchSeed}: ${failure}\n${trace?.join('\n') ?? ''}`);
  winners[winner ?? 'draw']++;
  endings[reason] = (endings[reason] ?? 0) + 1;
}
const sorted = table => bySide(side => Object.fromEntries(Object.entries(table[side]).sort(([left], [right]) => left.localeCompare(right))));
const channels = ['occupied a territory', 'entered combat', 'equipped', 'activated', 'cast'];
const unusedOrdinary = bySide(side => watched.filter(id => !channels.some(channel => coverage[side][`${id} ${channel}`])));
console.log(JSON.stringify({ seed, matches, battles, winners, endings, eligiblePetrifyTargets,
  coverage: sorted(coverage), committed: sorted(committed), unusedOrdinary }, null, 2));
