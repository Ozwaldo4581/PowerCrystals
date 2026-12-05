import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { hasAffinity } from '../affinities.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { FIRST_SIMULATION_SEED, simulateMatch } from '../match-simulation.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { rivalPublicState } from '../rival-public.js';
import { checkSpell, PHASES } from '../rules.js';

const sides = ['player', 'rival'];
const roles = ['invader', 'defender'];
const EARTH_GOLEM = 'card_23';
const SKY_GOLEM = 'card_51';
const TWIN_GOLEM = 'card_23_1';
const TITAN_GOLEM = 'card_6_1';
const DRAGONLING = 'card_76';
const FLAME_DRAGON = 'card_76_1';
const BONE_GUARDIAN = 'card_151';
const ROOT_SOLDIERS = 'card_152';
const QUAKE_BEAST = 'card_180';
const THORN_LIZARD = 'card_181';
const SWORD_QUEEN = 'card_229_1';
const WIND_SPRITE = 'card_230';
const GENERATED = new Set([TWIN_GOLEM, TITAN_GOLEM, FLAME_DRAGON, SWORD_QUEEN]);

const evolutions = {
  card_73: [50, 'card_171'], card_76: [120, FLAME_DRAGON], card_107: [30, 'card_133'], card_133: [30, 'card_107'],
  card_151: [60, BONE_GUARDIAN], card_152: [50, 'card_170'], card_180: [120, 'card_153'], card_181: [80, QUAKE_BEAST],
  card_227: [80, 'card_123'], card_229: [100, SWORD_QUEEN], card_230: [100, 'card_203'],
};
const fusion = {
  [EARTH_GOLEM]: [SKY_GOLEM, TWIN_GOLEM],
  [SKY_GOLEM]: [EARTH_GOLEM, TWIN_GOLEM],
  [TWIN_GOLEM]: ['card_6', TITAN_GOLEM],
};
const ordinaryIds = new Set([EARTH_GOLEM, SKY_GOLEM, ...Object.keys(evolutions)]);
const watched = id => ordinaryIds.has(id) || GENERATED.has(id);
const scrollImmunity = [EARTH_GOLEM, DRAGONLING, TWIN_GOLEM, TITAN_GOLEM];
const physicalImmunity = { card_107: ['Earth', 'Air'], card_133: ['Fire', 'Water'] };
const statsOf = ({ attack, health, maxHealth }) => ({ attack, health, maxHealth });
const wallet = state => Object.fromEntries(sides.map(side => [side, state.participants[side].crystals]));

const read = url => JSON.parse(readFileSync(url, 'utf8'));
const assets = new URL('../assets/', import.meta.url);
const fixed = validateFixedDecks(read(new URL('../Power_Crystals_Fixed_Decks.json', import.meta.url)));
const ordinary = readdirSync(assets).filter(file => /^power-crystals-expansion-[a-z]+\.json$/.test(file))
  .flatMap(file => validateExpansionCards(read(new URL(file, assets))));
const rivalOnly = validateRivalOnlyCards(read(new URL('power-crystals-rival-only.json', assets)));
const generated = validateGeneratedCards(read(new URL('power-crystals-generated.json', assets)));
const catalog = createPlayableCatalog(fixed, { ordinary, rivalOnly, generated });
const { cardsById } = catalog;
for (const id of GENERATED) {
  assert(catalog.generatedCardIds.includes(id));
  assert(!catalog.deckCardsById[id] && !catalog.rewardCardIds.includes(id));
}
for (const id of ordinaryIds) assert(catalog.deckCardsById[id]);

// Deliberate playtest decks for fusion and combat layering, defense, and evolutions with terrain requirements.
const recipes = [
  { card_23: 4, card_51: 4, card_6: 4, card_76: 4, card_50: 3, card_152: 4, card_133: 3,
    card_293: 2, card_410: 4, card_413: 4, card_364: 2, card_368: 2, card_394: 2, card_436: 2, card_283: 2, card_209: 2, card_307: 2 },
  { card_23: 4, card_51: 4, card_107: 4, card_133: 4, card_181: 4, card_230: 4, card_227: 4, card_73: 2, card_54: 2,
    card_139: 2, card_274: 2, card_307: 3, card_204: 2, card_318: 2, card_410: 4, card_394: 3 },
  { card_151: 4, card_152: 4, card_180: 4, card_229: 4, card_230: 4, card_76: 4, card_50: 4, card_73: 4,
    card_456: 2, card_410: 4, card_418: 2, card_368: 2, card_454: 2, card_448: 2, card_371: 2, card_421: 2 },
];
for (const recipe of recipes) {
  assert.equal(Object.values(recipe).reduce((sum, count) => sum + count, 0), 50);
  for (const [id, count] of Object.entries(recipe)) assert(catalog.deckCardsById[id] && count > 0 && count <= 4, id);
}
const pairings = recipes.flatMap(player => recipes.map(rival => [player, rival]));
const coverage = Object.fromEntries(sides.map(side => [side, {}]));
const committed = Object.fromEntries(sides.map(side => [side, {}]));
const protectionQuotes = Object.fromEntries(sides.map(side => [side, {}]));
let battles = 0;

function count(side, effect, target = committed) {
  target[side][effect] = (target[side][effect] ?? 0) + 1;
}

function boardSnapshot(state) {
  return Object.fromEntries(Object.entries(state.territories).map(([id, { creature, owner, element, level, status }]) =>
    [id, { owner, element, level, status, ...(creature && { ...statsOf(creature), ...creature.instance }) }]));
}

function auditEvolution(state, before, entry) {
  const { source, controller, spaceId, instanceId, fromCardId, toCardId, stats, previousStats, clearedStatusId } = entry.transformation;
  const [cost, result] = evolutions[source.cardId];
  assert.equal(source.kind, 'activated-ability');
  assert.equal(toCardId, result);
  assert.equal(state.participants[source.actor].crystals, before.wallets[source.actor] - cost);
  assert(entry.text.includes(` for ${cost} C `));
  if (state.activeParticipant === source.actor && state.round === entry.round) assert(state.boardActionUsed);
  assert(!state.quickAction);
  assert.equal(state.destructionHistory.length, before.destructions);
  assert.equal(state.battleHistory.length, before.battles);
  const previous = before.board[spaceId];
  const oldSource = before.board[source.spaceId];
  assert.equal(oldSource.owner, source.actor);
  assert.equal(oldSource.cardId, source.cardId);
  assert.equal(oldSource.instanceId, source.instanceId);
  assert.notEqual(oldSource.status?.id, 'paralysis');
  assert.equal(fromCardId, source.cardId === BONE_GUARDIAN ? 'card_50' : source.cardId);
  if (source.cardId !== BONE_GUARDIAN) assert.equal(source.spaceId, spaceId);
  assert.equal(instanceId, previous.instanceId);
  assert.equal(fromCardId, previous.cardId);
  assert.equal(clearedStatusId, previous.status?.id ?? null);
  assert.deepEqual(previousStats, statsOf(previous));
  assert.deepEqual(stats, statsOf(cardsById[toCardId]));
  const land = state.territories[spaceId];
  assert.equal(land.owner, controller);
  assert.equal(land.owner, previous.owner);
  assert.equal(land.creature.instance.cardId, toCardId);
  assert.equal(land.creature.instance.instanceId, instanceId);
  assert.deepEqual(statsOf(land.creature), stats);
  assert.equal(land.level, previous.level);
  assert.equal(land.element, previous.element);
  assert(!land.status);
  count(source.actor, `Activation ${source.cardId} → ${toCardId}`);
  if (clearedStatusId) count(source.actor, 'Activation cleared a territory status');
  if (previousStats.health < previousStats.maxHealth) count(source.actor, 'Activation reset prior injury');
  if (previousStats.attack !== cardsById[fromCardId].attack || previousStats.maxHealth !== cardsById[fromCardId].maxHealth) {
    count(source.actor, 'Activation reset prior training');
  }
  if (source.cardId === BONE_GUARDIAN && controller !== source.actor) count(source.actor, 'Bone Guardian evolved an opposing Skeleton Guard');
}

function auditEquipmentCost(state, before, encounter) {
  if (!before?.draft) return;
  for (const role of roles) {
    const side = encounter[role].controller;
    const original = encounter.originalEquipment[role];
    assert.equal(state.participants[side].crystals, before.wallets[side] - (original?.cost ?? 0));
    if (original) assert(!state.participants[side].hand.some(copy => copy.instanceId === original.instance.instanceId));
  }
}

function auditFusion(event, encounter, slots, events, settlement, state) {
  const { role, equipment, controller, fromCardId, toCardId, instanceId, previousStats, clearedStatusId } = event;
  const [assistId, resultId] = fusion[fromCardId];
  const entry = encounter.enteringFighters[role];
  assert(!encounter.effectFree || encounter.lateFormSuppression);
  assert.equal(assistId, equipment.cardId);
  assert.equal(resultId, toCardId);
  assert.equal(entry.cardId, fromCardId);
  assert.equal(instanceId, entry.instanceId);
  assert.equal(controller, entry.controller);
  assert.equal(event.spaceId, encounter.spaceId);
  assert.equal(event.sourceInstanceId, instanceId);
  assert.equal(event.sourceCardId, fromCardId);
  assert.equal(previousStats.attack, entry.permanentAttack);
  assert.equal(previousStats.maxHealth, entry.permanentMaxHealth);
  assert.equal(previousStats.health, entry.permanentCurrentHealth);
  assert.equal(clearedStatusId, role === 'defender' ? encounter.territoryStatus?.id ?? null : null);
  assert.equal(equipment.instanceId, slots[role]?.instanceId);
  assert.equal(equipment.category, 'Supporting creature');
  const original = events.find(frame => frame.type === 'equipment_reveal').equipmentCommitments
    .find(item => item.instanceId === equipment.instanceId);
  const dispositions = [...settlement.equipmentConsumptions ?? [], ...settlement.equipmentReturns ?? []]
    .filter(item => item.instanceId === equipment.instanceId);
  assert.equal(dispositions.length, 1);
  assert.equal(dispositions[0].reason, 'fusion');
  assert.equal(dispositions[0].controller, controller);
  assert.equal(dispositions[0].cardId, assistId);
  assert(state.participants[controller].spent.some(copy => copy.instanceId === equipment.instanceId && copy.cardId === assistId));
  assert(!event.equipmentSlots[role]);
  assert.equal(events.filter(frame => frame.type === 'permanent_transformation' && frame.equipment?.instanceId === equipment.instanceId).length, 1);
  count(controller, `Fusion ${fromCardId} + ${assistId} → ${toCardId}`);
  if (original.controller !== controller) count(controller, 'Fusion used a transferred assist');
}

function auditDefense(event, fighters) {
  const { response, damageType, role, outgoing, receivedDamage, reflected, scrollPayload } = event;
  const cardId = response?.source.cardId;
  if (!watched(cardId) || response.source.kind !== 'creature') return;
  const { controller } = response.source;
  if (damageType === 'scroll' && scrollImmunity.includes(cardId)) {
    assert.equal(response.kind, 'immunity');
    assert.equal(receivedDamage, 0);
    if (scrollPayload) assert(!scrollPayload.applied);
    count(controller, `${cardId} immune to ${scrollPayload ? 'status-only' : 'numerical'} scrolls`);
  } else if (Object.hasOwn(physicalImmunity, cardId) || cardId === WIND_SPRITE) {
    assert.equal(response.kind, 'immunity');
    assert.equal(damageType, 'physical');
    assert.equal(receivedDamage, 0);
    const attacker = fighters[role];
    if (cardId === WIND_SPRITE) assert((attacker.combatForm?.maxHealth ?? attacker.permanentMaxHealth) >= 40);
    else assert(physicalImmunity[cardId].some(affinity => hasAffinity(attacker, affinity)));
    count(controller, `${cardId} physical immunity`);
  } else if (cardId === THORN_LIZARD) {
    assert.equal(response.kind, 'half-reflection');
    assert.equal(damageType, 'physical');
    assert.equal(reflected.amount, Math.floor(outgoing / 2));
    assert.equal(receivedDamage + reflected.amount, outgoing);
    count(controller, 'Thorn Lizard half reflection');
  }
}

function auditBattle(state, mark) {
  const { encounter, record, fight } = state.combatResult;
  const { events, fighters, spaceId } = record;
  const reveal = events.find(event => event.type === 'equipment_reveal');
  const prepared = events.find(event => event.type === 'prepare');
  const settlement = events.find(event => event.type === 'settlement');
  const prepareIndex = events.indexOf(prepared);
  const lastConflict = events.findLastIndex(event => event.type === 'equipment_conflict');
  const permanent = {};
  const temporary = new Set();
  const fused = new Set();
  const deaths = new Map();
  const slots = { ...Object.fromEntries((reveal.equipmentCommitments ?? []).map(item => [item.role, item])) };
  const paidBounties = new Set();

  battles++;
  assert.equal(events.filter(event => event.type === 'prepare').length, 1);
  const land = state.territories[spaceId];
  assert.equal(settlement.owner, land.owner);
  assert.equal(settlement.level, land.level);
  assert.equal(settlement.terrain, land.element);
  assert.equal(settlement.occupant?.instanceId, land.creature?.instance.instanceId);
  assert.equal(settlement.occupant?.cardId, land.creature?.instance.cardId);
  assert.equal(settlement.occupant?.health, land.creature?.health);
  assert(events.filter(event => event.type === 'landing_toll').length <= 1);

  for (const item of reveal.equipmentCommitments ?? []) mark(item.controller, item.cardId, item.instanceId, 'support');
  for (const role of roles) {
    const entry = encounter.enteringFighters[role];
    const { controller, instanceId, cardId, terrainBonusHealth, permanentMaxHealth } = entry;
    mark(controller, cardId, instanceId, 'entered combat');
    assert.equal(prepared.health[role].terrainBonusHealth, terrainBonusHealth);
    permanent[role] = { cardId, maxHealth: permanentMaxHealth };
  }

  for (const [index, event] of events.entries()) {
    const { type, role } = event;
    const controller = fighters[role]?.controller;
    if (type === 'equipment_conflict') {
      Object.assign(slots, event.equipmentSlots);
      if (event.outcome === 'destroyed' || event.outcome === 'transferred') {
        count(controller, `Equipment conflict ${event.outcome}`);
      }
    }
    if (type === 'permanent_transformation') {
      const { fromCardId, toCardId, to, permanentStats: stats, phase } = event;
      assert.equal(fromCardId, permanent[role].cardId);
      assert.deepEqual(stats, statsOf(cardsById[toCardId]));
      assert.deepEqual(statsOf(to), stats);
      if (phase === 'before_combat') {
        assert(index > lastConflict && index < prepareIndex && !temporary.has(role) && !fused.has(role));
        auditFusion(event, encounter, slots, events, settlement, state);
        assert.notEqual(fighters[role].equipment?.instanceId, event.equipment.instanceId);
        assert(!fighters[role].attackContributions.some(entry => entry.layer === 'equipment'));
        Object.assign(slots, event.equipmentSlots);
        fused.add(role);
      } else {
        assert.equal(phase, 'after_combat');
        assert(index > prepareIndex && !deaths.has(role));
        assert.equal(event.sourceCardId, FLAME_DRAGON);
        assert.equal(toCardId, DRAGONLING);
        assert(!encounter.effectFree);
        assert.equal(fighters[role].cardId, FLAME_DRAGON);
        count(controller, 'Flame Dragon After combat reversion');
      }
      permanent[role] = { cardId: toCardId, maxHealth: stats.maxHealth };
      if (GENERATED.has(toCardId)) mark(controller, toCardId, event.instanceId, 'created in combat');
    }
    if (type === 'temporary_transformation') {
      assert.equal(event.permanentCardId, permanent[role].cardId);
      assert(index < prepareIndex);
      temporary.add(role);
      if (permanent[role].cardId !== encounter.enteringFighters[role].cardId) count(controller, 'Temporary form applied after fusion');
    }
    if (type === 'temporary_reversion') {
      assert(temporary.delete(role));
      assert.equal(event.to.cardId, permanent[role].cardId);
      assert.equal(event.persistentHealth, settlement.health[role].exposedBaseHealth);
      if (permanent[role].cardId !== encounter.enteringFighters[role].cardId) count(controller, 'Temporary form reverted to new permanent identity');
    }
    if (type === 'death_checkpoint') {
      assert(!deaths.has(role));
      const death = state.destructionHistory.find(entry => entry.instance.instanceId === fighters[role].instanceId);
      assert.equal(death?.cardId, permanent[role].cardId);
      assert.equal(death?.controller, controller);
      if (event.defeated) assert.equal(event.defeated.permanentCardId, death.cardId);
      assert.deepEqual(death.source, event.source);
      deaths.set(role, event);
      if (GENERATED.has(death.cardId)) count(controller, `${death.cardId} permanent destruction`);
    }
    if (type === 'timed_bounty') {
      assert.equal(events[index - 1], deaths.get(event.target));
      assert.equal(event.amount, 200);
      assert(!paidBounties.has(event.instanceId));
      paidBounties.add(event.instanceId);
      if (GENERATED.has(permanent[event.target].cardId)) count(controller, 'Timed Bounty for generated creature death');
    }
    if (type === 'strike') auditDefense(event, fighters);
    if (type === 'defeat_effect' && event.effect === 'territory-level' && event.sourceCardId === QUAKE_BEAST) {
      assert(deaths.has(role));
      assert.equal(event.to, Math.max(1, event.from - 1));
      assert.equal(settlement.level, settlement.outcome === 'vacant' ? 1 : event.to);
      count(controller, 'Quake Beast level reduction on defeat');
    }
  }

  assert.equal(temporary.size, 0);
  for (const role of roles) {
    const fighter = fighters[role];
    const { instanceId, controller, cardId } = fighter;
    const entered = encounter.enteringFighters[role].cardId;
    const originalAssist = reveal.fighters[role].equipment;
    if (!fused.has(role) && originalAssist?.assist && originalAssist.cardId === fusion[entered]?.[0]) {
      if (slots[role]?.instanceId !== originalAssist.instanceId) count(controller, 'Equipment conflict prevented fusion');
      else if (encounter.effectFree && !encounter.lateFormSuppression) count(controller, 'Effect-free combat prevented fusion');
    }
    if (cardId === ROOT_SOLDIERS && !encounter.effectFree && fighter.combatStatus?.id !== 'paralysis') {
      const earth = encounter.setupSnapshot.deployed.filter(creature => hasAffinity(creature, 'Earth'));
      const contribution = fighter.attackContributions.find(entry => entry.layer === 'creature' && entry.source === 'Root Soldiers');
      assert.equal(contribution?.value ?? 0, earth.length * 5);
      count(controller, 'Root Soldiers Earth census');
    }
    for (const contribution of fighter.attackContributions) {
      if (contribution.layer === 'combat modifier' && contribution.source === 'Flame Dragon') {
        assert.equal(contribution.value, 10);
        assert((fighter.currentBaseAttack ?? fighter.permanentAttack) >= 60);
        count(controller, 'Flame Dragon external Attack bonus');
      }
    }
    if (deaths.has(role)) {
      assert.equal(settlement.health[role].exposedBaseHealth, 0);
      assert.notEqual(settlement.occupant?.instanceId, instanceId);
      assert.notEqual(settlement.returnedCopy?.fromInstanceId, instanceId);
      continue;
    }
    assert(fight[role].alive);
    const final = permanent[role];
    if (final.cardId === FLAME_DRAGON) {
      if (encounter.effectFree) count(controller, 'Effect-free combat prevented Flame Dragon reversion');
      else if (fight[role].combatStatus?.id === 'paralysis') count(controller, 'Paralysis prevented Flame Dragon reversion');
      else if (fight[role].cardId !== FLAME_DRAGON) count(controller, 'Temporary form displaced Flame Dragon reversion');
    }
    const pools = events.find(event => event.type === 'survival').health[role];
    assert.equal(settlement.health[role].exposedBaseHealth, Math.min(final.maxHealth, pools.exposedBaseHealth + pools.suppressedBaseHealth));
    if (settlement.occupant?.instanceId === instanceId) assert.equal(settlement.occupant.cardId, final.cardId);
    if (settlement.returnedCopy?.fromInstanceId === instanceId) {
      const { returned, returnedCopy } = settlement;
      assert.equal(returnedCopy.cardId, final.cardId);
      assert.notEqual(returnedCopy.instanceId, instanceId);
      assert(state.participants[controller][returned].some(card => card.instanceId === returnedCopy.instanceId && card.cardId === final.cardId));
      if (GENERATED.has(final.cardId)) count(controller, `${final.cardId} combat return to ${returned}`);
    }
  }
}

function auditProtectionQuotes(state, seen) {
  const actor = state.activeParticipant;
  if (state.phase !== PHASES.SPELL || !actor) return;
  const protectedLands = Object.entries(state.territories).filter(([, land]) =>
    [TITAN_GOLEM, SWORD_QUEEN].includes(land.creature?.instance.cardId));
  if (!protectedLands.length) return;
  for (const copy of state.participants[actor].hand) {
    if (!['card_448', 'card_454'].includes(copy.cardId)) continue;
    const quote = checkSpell(state, actor, copy.instanceId, cardsById);
    for (const [space, { owner, creature }] of protectedLands) {
      const id = Number(space);
      const { cardId, instanceId } = creature.instance;
      const key = `${copy.instanceId}:${instanceId}`;
      if (seen.has(key)) continue;
      if (copy.cardId === 'card_448' && cardId === TITAN_GOLEM && owner !== actor) {
        const blocked = quote.blockedTargets?.find(target => target.id === id && /cannot be targeted/i.test(target.reason));
        if (blocked) {
          assert(!quote.targets?.some(target => target.id === id));
          count(owner, 'Titan Golem excluded from a targeted spell quote', protectionQuotes);
          seen.add(key);
        }
      } else if (copy.cardId === 'card_454' && cardId === SWORD_QUEEN && quote.ok) {
        const target = quote.targets[0];
        assert(!target.changes.some(change => change.id === id));
        if (target.protectionReasons?.some(reason => /Sword Queen/i.test(reason))) {
          count(owner, 'Sword Queen damage prevented in an area spell quote', protectionQuotes);
          seen.add(key);
        }
      }
    }
  }
}

function observeMatch() {
  const observed = new Set();
  const seenQuotes = new Set();
  const returnedGenerated = new Set();
  let before, logIndex = 0, battleIndex = 0, lastDecision, lastEncounter;
  function mark(side, id, instanceId, channel) {
    if (!watched(id)) return;
    const key = `${side}:${id}:${instanceId}:${channel}`;
    if (observed.has(key)) return;
    observed.add(key);
    count(side, `${id} ${channel}`, coverage);
    if (channel === 'in hand after return') returnedGenerated.add(instanceId);
    else if (returnedGenerated.has(instanceId) && ['occupied a territory', 'entered combat', 'support'].includes(channel)) {
      count(side, `${id} used again after return`, coverage);
      returnedGenerated.delete(instanceId);
    }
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
    const encounter = state.combatEncounter;
    if (encounter && encounter !== lastEncounter) {
      auditEquipmentCost(state, before, encounter);
      lastEncounter = encounter;
    }
    for (; logIndex < state.log.length; logIndex++) {
      const entry = state.log[logIndex];
      if (entry.transformation) {
        auditEvolution(state, before, entry);
        const { controller, toCardId, instanceId } = entry.transformation;
        if (GENERATED.has(toCardId)) mark(controller, toCardId, instanceId, 'created by activation');
      }
      if (entry.kind === 'spell' && / cast (?:Speed Bane) for /.test(entry.text)) {
        for (const [space, previous] of Object.entries(before.board)) {
          if (previous.cardId !== SWORD_QUEEN) continue;
          const current = state.territories[space].creature;
          assert.equal(current?.instance.instanceId, previous.instanceId);
          assert.equal(current.health, previous.health);
          count(previous.owner, 'Sword Queen damage prevented by a committed area spell');
        }
      }
    }
    if (state.battleHistory.length > battleIndex) {
      assert.equal(state.battleHistory.length, ++battleIndex);
      auditBattle(state, mark);
    }

    auditProtectionQuotes(state, seenQuotes);
    const board = boardSnapshot(state);
    for (const { owner, cardId, instanceId } of Object.values(board)) mark(owner, cardId, instanceId, 'occupied a territory');
    for (const side of sides) {
      const participant = state.participants[side];
      for (const { cardId, instanceId } of participant.hand) mark(side, cardId, instanceId, GENERATED.has(cardId) ? 'in hand after return' : 'drawn');
    }
    before = { board, wallets: wallet(state), destructions: state.destructionHistory.length, battles: state.battleHistory.length,
      draft: decision };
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
  const runner = simulateMatch(matchSeed, { ...catalog, decksById }, state => {
    try {
      observe(state);
    } catch (error) {
      throw new Error(error.stack, { cause: error });
    }
  });
  let step = runner.next();
  while (!step.done) step = runner.next();
  const { failure, trace, winner, reason } = step.value;
  assert(!failure, `Seed ${matchSeed}: ${failure}\n${trace?.join('\n') ?? ''}`);
  winners[winner ?? 'draw']++;
  endings[reason] = (endings[reason] ?? 0) + 1;
}
const sorted = table => Object.fromEntries(sides.map(side => [side,
  Object.fromEntries(Object.entries(table[side]).sort(([left], [right]) => left.localeCompare(right)))]));
const unusedOrdinary = Object.fromEntries(sides.map(side => [side, [...ordinaryIds].filter(id =>
  !['occupied a territory', 'entered combat', 'support'].some(channel => coverage[side][`${id} ${channel}`]))]));
console.log(JSON.stringify({ seed, matches, battles, winners, endings, coverage: sorted(coverage), committed: sorted(committed),
  protectionQuotes: sorted(protectionQuotes), unusedOrdinary }, null, 2));
