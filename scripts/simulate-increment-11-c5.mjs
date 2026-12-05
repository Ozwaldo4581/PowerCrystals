import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { affinitiesOf } from '../affinities.js';
import { CONFIG } from '../config.js';
import { deriveEconomy, landingToll } from '../economy.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { FIRST_SIMULATION_SEED, simulateMatch } from '../match-simulation.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { rivalPublicState } from '../rival-public.js';
import { HAND_LIMIT } from '../rules.js';

const sides = ['player', 'rival'];
const roles = ['invader', 'defender'];
const opposite = role => role === 'invader' ? 'defender' : 'invader';
const ANCIENT_BONES = 'card_22';
const RAT_BONES = 'card_30';
const ASHBIRD = 'card_95';
const BONE_BROOCH = 'card_295';
const BURST_BALLOON = 'card_201';
const innate = { [ANCIENT_BONES]: 'card_56', [RAT_BONES]: 'card_18', [ASHBIRD]: ASHBIRD };
const watched = [...Object.keys(innate), BONE_BROOCH];
const zeroToll = id => id === ANCIENT_BONES || id === RAT_BONES;
const stats = ({ attack, health, maxHealth }) => ({ attack, health, maxHealth });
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

// The three recipes share the C5 candidates and rotate equipment conflicts, forms,
// self-destruction, attacking pressure, and status and share interactions.
const shared = Object.fromEntries(watched.map(id => [id, 4]));
const supporting = [
  ['card_13', 'card_18', 'card_50', 'card_53', 'card_56', 'card_58', 'card_129', 'card_132', 'card_201',
    'card_204', 'card_209', 'card_249', 'card_279', 'card_281', 'card_394', 'card_410', 'card_450'],
  ['card_13', 'card_53', 'card_55', 'card_69', 'card_94', 'card_139', 'card_149', 'card_176', 'card_181',
    'card_201', 'card_204', 'card_209', 'card_264', 'card_268', 'card_318', 'card_371', 'card_394'],
  ['card_18', 'card_50', 'card_56', 'card_58', 'card_80', 'card_99', 'card_132', 'card_155', 'card_175',
    'card_201', 'card_209', 'card_251', 'card_281', 'card_302', 'card_394', 'card_416', 'card_447'],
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

const usage = bySide(() => ({}));
const committed = bySide(() => ({}));
let battles = 0;
function count(side, metric, table = committed) {
  assert(sides.includes(side), `Invalid controller ${side} for ${metric}`);
  table[side][metric] = (table[side][metric] ?? 0) + 1;
}

function auditReturn(state, copy, controller, destination) {
  assert(destination === 'hand' || destination === 'spent');
  const participant = state.participants[controller];
  assert.equal(participant[destination].filter(item => item.instanceId === copy.instanceId && item.cardId === copy.cardId).length, 1);
  assert.notEqual(state.pendingDiscard?.drawId, copy.instanceId);
}

function auditReplacement(state, event, death, slot, equipmentDispositions, handCount, laterEvents) {
  const { role, controller, spaceId, source, defeated, replacement, equipment, health, statuses, to } = event;
  assert(death, 'Replacement requires a confirmed death.');
  assert.equal(controller, death.controller);
  assert.equal(spaceId, death.spaceId);
  assert.equal(defeated.instanceId, death.instance.instanceId);
  assert.equal(defeated.permanentCardId, death.cardId);
  if (death.defeated) assert.deepEqual(defeated, death.defeated);
  assert.notEqual(replacement.instanceId, defeated.instanceId);
  assert.deepEqual(stats(replacement), stats(cardsById[replacement.cardId]));
  assert.deepEqual(replacement.affinities, affinitiesOf(cardsById[replacement.cardId]));
  if (source.kind === 'equipment') {
    assert.equal(source.cardId, BONE_BROOCH);
    assert.equal(slot?.cardId, BONE_BROOCH);
    assert.equal(source.instanceId, slot.instanceId);
    assert.equal(replacement.cardId, 'card_50');
    assert(event.type === 'death_replacement');
    if (innate[defeated.cardId]) count(controller, `Bone Brooch took priority over ${cardsById[defeated.cardId].name}`);
    count(controller, 'Bone Brooch revived');
  } else {
    assert.equal(source.kind, 'creature');
    assert.equal(source.cardId, defeated.cardId);
    assert.equal(source.instanceId, defeated.instanceId);
    assert.notEqual(slot?.cardId, BONE_BROOCH);
    assert.notEqual(statuses?.[role]?.id, 'paralysis');
    const targetId = innate[source.cardId];
    assert(targetId);
    assert.equal(event.type, source.cardId === ASHBIRD ? 'defeat_hand_return' : 'death_replacement');
    assert.equal(replacement.cardId, source.cardId === ASHBIRD ? defeated.permanentCardId : targetId);
    count(controller, `${cardsById[source.cardId].name} used its innate replacement`);
  }
  if (defeated.cardId !== defeated.permanentCardId) count(controller, 'Replacement used an acquired combat ability');
  if (event.type === 'defeat_hand_return') {
    assert(!health[role].alive);
    assert.equal(to, handCount < HAND_LIMIT ? 'hand' : 'spent');
    const laterDiscard = laterEvents.some(frame =>
      (frame.effect === 'destroy-hand-card' && frame.instanceId === replacement.instanceId) ||
      (frame.type === 'hunger_curse' && frame.destroyed?.some(card => card.instanceId === replacement.instanceId)));
    auditReturn(state, replacement, controller, laterDiscard ? 'spent' : to);
    count(controller, to === 'spent' ? 'Fresh defeat return disposed of' : 'Fresh defeat return added to hand');
    if (state.activeParticipant !== controller) count(controller, 'Fresh defeat return while off-turn');
    return;
  }
  assert.equal(equipment?.instanceId, slot?.instanceId);
  assert.equal(equipment?.cardId, slot?.cardId);
  if (equipment) {
    const disposition = equipmentDispositions.get(equipment.instanceId);
    assert.equal(disposition?.controller, controller);
    assert.equal(disposition?.role, role);
    assert.equal(disposition?.reason, source.kind === 'equipment' ? 'revival' : 'defeat-replacement');
  }
  assert.equal(statuses?.[role] ?? null, null);
  assert.deepEqual(health[role], { exposedBaseHealth: replacement.health, suppressedBaseHealth: 0, temporaryBonusHealth: 0,
    terrainBonusHealth: 0, alive: true });
  count(controller, `Revived as ${role}`);
  if (event.clearedStatusId) count(controller, `Revival cleared ${event.clearedStatusId}`);
}

function auditSettlement(state, battle, settlement, replaced, finalLevel, suppressed, mark) {
  const { encounter, fight, record } = battle;
  const { kind, spaceId, events } = record;
  const { invader, defender } = fight;
  const tile = state.territories[spaceId];
  const final = defender.alive ? defender : invader.alive ? invader : null;
  const outcome = defender.alive ? invader.alive ? 'retreat' : 'defended' : invader.alive ? 'captured' : 'vacant';
  assert.equal(settlement.outcome, outcome);
  assert.equal(settlement.owner, final?.controller ?? null);
  assert.equal(settlement.owner, tile.owner);
  assert.equal(settlement.level, final ? finalLevel : CONFIG.territoryStartLevel);
  assert.equal(settlement.level, tile.level);
  assert.equal(settlement.terrain, encounter.terrain);
  assert.equal(settlement.occupant?.instanceId, final?.instance.instanceId);
  assert.equal(settlement.occupant?.cardId, final?.instance.cardId);
  assert.equal(settlement.occupant?.health, tile.creature?.health);
  assert.equal(tile.creature?.instance.instanceId, final?.instance.instanceId);
  if (final?.revived) {
    assert.equal(tile.status?.id ?? null, final.combatStatus?.id ?? null);
    assert.equal(settlement.health[final === defender ? 'defender' : 'invader'].exposedBaseHealth, tile.creature.health);
    assert.notEqual(state.quickAction?.instanceId, final.instance.instanceId);
    assert(!state.log.some(entry => entry.entryStatus && entry.instanceId === final.instance.instanceId));
  }
  if (outcome === 'retreat') {
    const returned = settlement.returnedCopy;
    assert.equal(returned.fromInstanceId, invader.instance.instanceId);
    assert.equal(returned.cardId, invader.instance.cardId);
    assert.notEqual(returned.instanceId, returned.fromInstanceId);
    auditReturn(state, returned, invader.controller, settlement.returned);
    if (invader.revived) count(invader.controller, 'Revived invader returned as a fresh card');
  } else assert.equal(settlement.returnedCopy, null);
  const tolls = events.filter(event => event.type === 'landing_toll');
  assert(tolls.length <= 1);
  if (kind === 'landing_invasion' && defender.alive) {
    // The record freezes the toll before obligation settlement. Immediate bankruptcy can clear
    // the payer's former status, so use the pre-combat participant status for the quote.
    const participants = bySide(side => {
      const statusId = encounter.setupSnapshot.participants[side]?.statusId;
      return { ...state.participants[side], status: statusId ? { id: statusId } : null };
    });
    const expected = landingToll({ ...state, participants }, invader.controller, spaceId);
    if (zeroToll(defender.instance.cardId)) {
      assert.equal(expected, 0);
      assert.equal(tolls.length, 0);
      count(defender.controller, 'Bones prevented failed-invasion toll');
    } else {
      assert.equal(tolls.length, 1);
      assert.equal(tolls[0].amount, expected);
    }
    if (defender.revived && expected > 0) {
      count(defender.controller, 'Revived defender supplied final landing toll');
      if (zeroToll(encounter.enteringFighters.defender.cardId)) count(defender.controller, 'Bones revival restored a positive toll');
    }
  } else assert.equal(tolls.length, 0);
  if (defender.revived) count(defender.controller, 'Revived defender retained territory');
  if (outcome === 'captured' && invader.revived) count(invader.controller, 'Revived invader captured territory');
  if (outcome === 'vacant' && replaced.size) count(invader.controller, 'Final vacancy after replacement battle');
  if (suppressed && roles.some(role => watched.includes(encounter[role].cardId))) {
    count(invader.controller, 'Effect-free battle involving a C5 creature');
  }
  for (const { type, obligation, paid, remaining, forgiven } of events) {
    if (type !== 'combat_obligation') continue;
    assert.equal(obligation.amount, paid + remaining + (forgiven ?? 0));
    count(obligation.debtor, replaced.size ? 'Combat obligation with replacement' : 'Combat obligation');
  }
  for (const role of roles) {
    const { controller, cardId, instanceId } = encounter.enteringFighters[role];
    mark(controller, { cardId, instanceId }, 'entered combat');
  }
}

function auditBattle(state, mark, drawObservations) {
  const battle = state.combatResult;
  const { encounter, fight, record, deaths } = battle;
  assert.equal(record, state.battleHistory.at(-1));
  const { events, spaceId } = record;
  battles++;
  for (const type of ['equipment_reveal', 'prepare', 'survival', 'settlement']) {
    assert.equal(events.filter(event => event.type === type).length, 1);
  }
  const reveal = events[0];
  const settlement = events.find(event => event.type === 'settlement');
  const committedItems = reveal.equipmentCommitments ?? [];
  const slots = Object.fromEntries(committedItems.map(item => [item.role, item]));
  const handCounts = Object.fromEntries(roles.map(role => [role,
    encounter.setupSnapshot.participants[encounter[role].controller].handCount - Number(Boolean(slots[role])),
  ]));
  const dispositions = [...(settlement.equipmentConsumptions ?? []), ...(settlement.equipmentReturns ?? [])];
  const equipmentDispositions = new Map(dispositions.map(item => [item.instanceId, item]));
  assert.equal(dispositions.length, equipmentDispositions.size);
  assert.equal(dispositions.length, committedItems.length);
  for (const item of committedItems) {
    assert.equal(equipmentDispositions.get(item.instanceId)?.cardId, item.cardId);
    mark(item.controller, item, 'equipped');
  }
  const lastDeath = new Map();
  const paidBounties = new Set();
  const current = Object.fromEntries(roles.map(role => [role, encounter.enteringFighters[role].instance]));
  const replacements = new Map();
  const eligible = new Map();
  const attempts = { invader: 0, defender: 0 };
  const choices = new Set();
  let nextDeath = 0;
  let level = encounter.level;
  let suppressed = false;
  for (const [index, event] of events.entries()) {
    const { type, role } = event;
    if (event.equipmentSlots) Object.assign(slots, event.equipmentSlots);
    if (event.effect === 'draw') handCounts[role] += event.count;
    if (event.effect === 'destroy-hand-card') handCounts[event.target] -= event.count;
    if (type === 'hunger_curse') handCounts[role] -= event.count;
    if (event.effect === 'territory-level') {
      assert.equal(event.from, level);
      if (event.reason) assert.equal(event.to, level);
      level = event.to;
    }
    if (type === 'combat_suppression') suppressed = true;
    if (type === 'equipment_conflict' && (event.equipment?.cardId === BONE_BROOCH || event.displaced?.cardId === BONE_BROOCH)) {
      count(encounter[role].controller, `Bone Brooch conflict: ${event.operation} ${event.outcome}`);
    }
    if (type === 'permanent_transformation') {
      assert.equal(current[role].instanceId, event.instanceId);
      current[role] = { ...current[role], cardId: event.toCardId };
      if (watched.includes(event.fromCardId)) count(encounter[role].controller, 'Permanent transformation replaced a C5 definition');
    }
    if (type === 'strike') {
      assert(!replacements.has(role), 'A fresh creature received an attack opportunity.');
      assert.equal(event.attempt, ++attempts[role]);
      assert(event.attempt <= event.attackCount);
      if (replacements.has(event.target)) count(encounter[role].controller, 'Original attack opportunity struck a fresh replacement');
    }
    if (type === 'death_checkpoint') {
      const death = deaths[nextDeath++];
      assert(death);
      assert.deepEqual(death.instance, current[role]);
      assert.equal(death.spaceId, spaceId);
      assert.equal(death.controller, encounter[role].controller);
      assert.deepEqual(death.source, event.source);
      assert.equal(state.destructionHistory.filter(item => item.instance.instanceId === death.instance.instanceId).length, 1);
      assert.equal(state.destructionHistory.find(item => item.instance.instanceId === death.instance.instanceId), death);
      lastDeath.set(role, death);
      if (replacements.has(role)) count(death.controller, 'Distinct destruction of a revived creature');
      const cardId = event.defeated?.cardId ?? death.cardId;
      const brooch = slots[role]?.cardId === BONE_BROOCH;
      if (!replacements.has(role) && !suppressed && (brooch || (innate[cardId] && event.statuses?.[role]?.id !== 'paralysis'))) {
        eligible.set(role, brooch ? BONE_BROOCH : cardId);
      }
      if (brooch && suppressed) count(death.controller, 'Effect-free combat suppressed a Bone Brooch');
      if (!brooch && innate[cardId] && (suppressed || event.statuses?.[role]?.id === 'paralysis')) {
        count(death.controller, 'Innate replacement suppressed');
      }
      if (event.source.cardId === BURST_BALLOON) count(death.controller, 'Burst Balloon caused destruction');
      const beneficiary = encounter[opposite(role)];
      if (!suppressed && beneficiary.playerStatusId === 'bounty' && event.source.actor === beneficiary.controller) {
        assert.equal(events[index + 1]?.type, 'timed_bounty');
        assert.equal(events[index + 1].instanceId, death.instance.instanceId);
      }
    }
    if (type === 'timed_bounty') {
      assert(!suppressed);
      assert.equal(events[index - 1]?.type, 'death_checkpoint');
      assert.equal(events[index - 1].role, event.target);
      assert.equal(lastDeath.get(event.target).instance.instanceId, event.instanceId);
      assert.equal(lastDeath.get(event.target).source.actor, encounter[role].controller);
      assert.equal(event.amount, 200);
      assert(!paidBounties.has(event.instanceId));
      paidBounties.add(event.instanceId);
      count(encounter[role].controller, 'Timed Bounty awarded once for a combat death');
    }
    if (type === 'victory_effect' && event.decisionId) {
      const defeated = lastDeath.get(event.target ?? opposite(role));
      assert.equal(event.defeated.instanceId, defeated?.instance.instanceId);
      assert.equal(event.defeated.permanentCardId, defeated.cardId);
      choices.add(event.decisionId);
    }
    if (type !== 'death_replacement' && type !== 'defeat_hand_return') continue;
    assert(!suppressed);
    assert(!replacements.has(role), 'A role replaced its defeated creature twice.');
    const checkpoint = events.slice(0, index).findLast(frame => frame.type === 'death_checkpoint' && frame.role === role);
    assert.equal(event.source.cardId, eligible.get(role), `Unexpected replacement source: ${JSON.stringify({ event, checkpoint, slot: slots[role] })}`);
    eligible.delete(role);
    auditReplacement(state, event, lastDeath.get(role), slots[role], equipmentDispositions, handCounts[role], events.slice(index + 1));
    if (type === 'defeat_hand_return' && event.to === 'hand') handCounts[role]++;
    if (drawObservations.has(event.replacement.instanceId)) assert.fail('Fresh return opened an overflow decision');
    if (choices.size) count(event.controller, 'Replacement followed a victory choice');
    if (events.slice(0, index).some(frame => frame.type === 'death_checkpoint' && frame.source.cardId === BURST_BALLOON)) {
      count(event.controller, 'Replacement followed Burst Balloon destruction');
    }
    if (type === 'death_replacement') {
      const { instanceId, cardId } = event.replacement;
      current[role] = { instanceId, cardId };
      slots[role] = null;
    }
    replacements.set(role, event);
  }
  assert.equal(deaths.length, nextDeath);
  assert.equal(eligible.size, 0, `An eligible replacement failed to resolve: ${JSON.stringify([...eligible])}`);
  auditSettlement(state, battle, settlement, replacements, level, suppressed, mark);
}

function observeMatch() {
  const observed = new Set();
  const drawObservations = new Set();
  let battleIndex = 0, lastDecision, lastLandingId;
  function mark(side, { cardId, instanceId }, channel) {
    if (!watched.includes(cardId)) return;
    const key = `${side}:${instanceId}:${channel}`;
    if (observed.has(key)) return;
    observed.add(key);
    count(side, `${cardsById[cardId].name} ${channel}`, usage);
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
    if (state.pendingDiscard) drawObservations.add(state.pendingDiscard.drawId);
    if (state.battleHistory.length > battleIndex) {
      assert.equal(state.battleHistory.length, ++battleIndex);
      auditBattle(state, mark, drawObservations);
    }
    for (const { creature, owner } of Object.values(state.territories)) {
      if (creature) mark(owner, creature.instance, 'occupied a territory');
    }
    const landing = state.lastLanding;
    if (landing && lastLandingId !== landing.id) {
      lastLandingId = landing.id;
      const land = state.territories[landing.spaceId];
      if (land?.owner && land.owner !== landing.visitor && zeroToll(land.creature.instance.cardId)) {
        const economy = deriveEconomy(state);
        assert.equal(economy.territories[landing.spaceId].toll, 0);
        assert.equal(landingToll(state, landing.visitor, landing.spaceId, economy), 0);
        count(land.owner, 'Bones set landing quote to zero');
      }
    }
    for (const side of sides) for (const copy of state.participants[side].hand) mark(side, copy, 'seen in hand');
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
const channels = ['occupied a territory', 'entered combat', 'equipped'];
const unused = bySide(side => watched.map(id => cardsById[id].name).filter(name => !channels.some(channel => usage[side][`${name} ${channel}`])));
console.log(JSON.stringify({ seed, matches, battles, winners, endings, usage: sorted(usage), committed: sorted(committed), unused }, null, 2));
