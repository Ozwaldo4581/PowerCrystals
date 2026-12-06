import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { combatEffectText } from '../combat.js';
import { resolveEquipmentAfterCombat, reserveSuccessfulHit } from '../combat-followups.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards } from '../playable-catalog.js';
import { HAND_LIMIT, PHASES, acknowledgeCombat, commitCombatChoice, commitEquipment, commitInvasion, completeInvasion,
  discardCard } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const { cardsById } = createPlayableCatalog(validateFixedDecks(read('Power_Crystals_Fixed_Decks.json')), {
  ordinary: readdirSync(new URL('../assets/', import.meta.url)).filter(name => name.startsWith('power-crystals-expansion-'))
    .flatMap(name => validateExpansionCards(read(`assets/${name}`))),
  generated: validateGeneratedCards(read('assets/power-crystals-generated.json')),
});
const spaceId = 9;
const copy = id => expandRecipe({ [id]: 1 })[0];
const changes = record => record.events.filter(event => event.type === 'permanent_transformation');
const phases = record => record.events.map(event => event.type);
const frame = (record, type) => record.events.find(event => event.type === type);
const changeDetails = ({ phase, role, sourceCardId, fromCardId, toCardId }) => [phase, role, sourceCardId, fromCardId, toCardId];

function give(participant, id) {
  const card = copy(id);
  participant.hand.push(card);
  return card;
}

function setup(actor, {
  defenderId = 'card_16', defenderStats, terrain = 'Fire', level = 2, status, statusSource = 'card_372',
} = {}) {
  const state = createInitialState();
  const invader = state.participants[actor], defender = state.participants[actor === 'player' ? 'rival' : 'player'];
  invader.crystals = defender.crystals = 2000;
  invader.position = spaceId;
  const landing = Object.freeze({ id: 1, visitor: actor, spaceId });
  Object.assign(state, { activeParticipant: actor, phase: PHASES.LANDING_DECISION, hasRolled: true, lastLanding: landing });
  const occupy = (position, owner, cardId, element, overrides) => {
    const { attack, health, maxHealth } = cardsById[cardId];
    const creature = { instance: copy(cardId), attack, health, maxHealth, ...overrides };
    return Object.assign(state.territories[position], { owner, element, creature });
  };
  occupy(3, actor, 'card_16', 'Earth');
  occupy(4, actor, 'card_16', 'Air');
  const tile = occupy(spaceId, defender.id, defenderId, terrain, defenderStats);
  tile.level = level;
  if (status) assert(applyStatus(state, makeStatus(status, statusSource, spaceId, actor, state)));
  return { state, invader, defender, tile, startingDefender: tile.creature.instance, landing };
}

function reveal(game, invaderId, invaderItemId, defenderItemId) {
  const { state, invader, defender, landing } = game;
  const rng = () => 0.2;
  const entrant = give(invader, invaderId);
  const invaderItem = invaderItemId ? give(invader, invaderItemId) : null;
  const defenderItem = defenderItemId ? give(defender, defenderItemId) : null;
  const discards = Array.from({ length: cardsById[invaderId].summonRequirements?.discardCount ?? 0 },
    () => give(invader, 'card_16').instanceId);
  const committed = commitInvasion(state, invader.id, landing, entrant.instanceId, cardsById, discards);
  assert(committed.ok, committed.reason);
  for (const [participant, item] of [[invader, invaderItem], [defender, defenderItem]]) {
    const equipment = commitEquipment(state, participant.id, state.equipmentDecision, item?.instanceId ?? null, cardsById, rng);
    assert(equipment.ok, equipment.reason);
  }
  return { encounter: state.combatEncounter, entrant, invaderItem, defenderItem, options: { cardsById, rng } };
}

function run(game, invaderId, invaderItemId, defenderItemId) {
  const { state } = game;
  const { encounter, entrant, invaderItem, defenderItem, options } = reveal(game, invaderId, invaderItemId, defenderItemId);
  const result = completeInvasion(state, encounter, options);
  assert(result.ok, result.reason);
  assert.equal(completeInvasion(state, encounter, options).ok, false);
  assert.equal(state.battleHistory.length, 1);
  return { ...state.combatResult, entrant, invaderItem, defenderItem };
}

for (const actor of ['player', 'rival']) {
  test(`${actor} Gorgon resets permanent Health, clears Poison and keeps undamaged equipment Health`, () => {
    const game = setup(actor, { defenderId: 'card_76', defenderStats: { attack: 39, health: 22, maxHealth: 75 }, status: 'poison' });
    const { state, tile, startingDefender } = game;
    let health = tile.creature.health, writes = 0;
    Object.defineProperty(tile.creature, 'health', { enumerable: true, get: () => health, set(value) { health = value; writes++; } });
    const { fight, record, encounter, defenderItem, entrant } = run(game, 'card_132', null, 'card_261');
    const [change] = changes(record);
    assert.deepEqual(changeDetails(change), ['hit', 'defender', 'card_132', 'card_76', 'card_52']);
    assert.deepEqual(change.source, { kind: 'creature', role: 'invader', controller: actor, cardId: 'card_132', instanceId: entrant.instanceId });
    assert.equal(change.instanceId, startingDefender.instanceId);
    assert.equal(change.clearedStatusId, 'poison');
    assert.deepEqual(change.previousStats, { attack: 39, health: 22, maxHealth: 75 });
    assert.deepEqual(change.permanentStats, { attack: 0, health: 50, maxHealth: 50 });
    assert.deepEqual(change.health.defender, { exposedBaseHealth: 50, suppressedBaseHealth: 0,
      temporaryBonusHealth: 20, terrainBonusHealth: 0, alive: true });
    assert.equal(change.retainedEquipment, defenderItem);
    assert.equal(encounter.defender.terrainBonusHealth, 20);
    assert.equal(fight.defender.equipment.instance, defenderItem);
    assert.deepEqual(fight.defender.identity, { enteringDefinition: cardsById.card_76,
      permanentDefinition: cardsById.card_52, combatDefinition: cardsById.card_52 });
    assert.equal(fight.strikes[1].outgoing, 0);
    assert.equal(phases(record).filter(type => type === 'prepare').length, 1);
    assert.equal(frame(record, 'poison'), undefined);
    assert.equal(tile.status, undefined);
    assert.equal(tile.creature.health, 50);
    assert.equal(tile.creature.instance.instanceId, startingDefender.instanceId);
    assert.equal(writes, 1);
    assert.equal(state.destructionCount, 0);
    assert(acknowledgeCombat(state, state.combatResult));
  });

  test(`${actor} Basilisk gives Siege Horn a Defensive target before a provisional lethal hit is confirmed`, () => {
    const game = setup(actor, { defenderStats: { health: 12, maxHealth: 45 } });
    const { record, fight, encounter } = run(game, 'card_155', 'card_253');
    const [change] = changes(record);
    const strike = frame(record, 'strike');
    const instant = record.events.find(event => event.effect === 'instant-death');
    const death = frame(record, 'death_checkpoint');
    assert.deepEqual(changeDetails(change), ['hit', 'defender', 'card_155', 'card_16', 'card_189']);
    assert.equal(strike.health.defender.alive, false);
    assert.equal(strike.provisionalDefeat, true);
    assert.match(combatEffectText(strike, encounter), /Mercenary reached zero Health/);
    assert.equal(change.health.defender.alive, true);
    assert.deepEqual(change.permanentStats, { attack: 0, health: 60, maxHealth: 60 });
    assert.deepEqual([instant.sourceCardId, instant.chance, instant.succeeded], ['card_253', 100, true]);
    assert(record.events.indexOf(strike) < record.events.indexOf(change));
    assert(record.events.indexOf(change) < record.events.indexOf(instant));
    assert(record.events.indexOf(instant) < record.events.indexOf(death));
    assert.equal(death.defeated.permanentCardId, 'card_189');
    assert.equal(fight.strikes.length, 1);
    const [destroyed] = game.state.destructionHistory;
    assert.equal(destroyed.cardId, 'card_189');
    assert.equal(destroyed.instance.instanceId, game.startingDefender.instanceId);
    assert.deepEqual(destroyed.previousStats, { attack: 0, health: 60, maxHealth: 60 });
  });

  test(`${actor} Gorgon precedes Rat Charm and Rat's First strike grants no extra attack`, () => {
    const game = setup(actor, { defenderStats: { health: 7 } });
    const { record, fight, invaderItem, encounter } = run(game, 'card_132', 'card_302');
    const [gorgon, rat] = changes(record);
    assert.deepEqual(changes(record).map(changeDetails), [
      ['hit', 'defender', 'card_132', 'card_16', 'card_52'], ['hit', 'defender', 'card_302', 'card_52', 'card_18'],
    ]);
    assert.equal(gorgon.instanceId, rat.instanceId);
    assert.equal(rat.source.instanceId, invaderItem.instanceId);
    assert.equal(rat.attempt, 1);
    assert.deepEqual(fight.strikes.map(strike => [strike.role, strike.attempt, strike.outgoing]), [['invader', 1, 30], ['defender', 1, 20]]);
    assert.match(combatEffectText(record.events.filter(event => event.type === 'strike')[1], encounter), /Rat → Gorgon/);
    assert.equal(game.tile.creature.instance.cardId, 'card_18');
    assert.equal(game.state.destructionCount, 0);
  });

  test(`${actor} Statue Tome permanently transforms its opponent on Hit and its surviving wearer after combat`, () => {
    const game = setup(actor, { defenderStats: { health: 12 } });
    const { record, invaderItem, returnedCopy } = run(game, 'card_16', 'card_249');
    assert.deepEqual(changes(record).map(changeDetails), [
      ['hit', 'defender', 'card_249', 'card_16', 'card_52'], ['after_combat', 'invader', 'card_249', 'card_16', 'card_52'],
    ]);
    for (const change of changes(record)) assert.equal(change.sourceInstanceId, invaderItem.instanceId);
    assert.equal(returnedCopy.cardId, 'card_52');
    assert.equal(frame(record, 'settlement').occupant.health, 50);
    assert.equal(frame(record, 'settlement').health.invader.exposedBaseHealth, 50);
    assert.equal(game.invader.spent.filter(card => card === invaderItem).length, 1);
    assert.equal(game.state.destructionCount, 0);
  });
}

for (const [source, name, previous] of [['card_46', 'Max Health', 'card_56'], ['card_138', 'affinity', 'card_76']]) {
  test(`Rat Charm updates the later innate Instant Death ${name} predicate`, () => {
    const game = setup('player', { defenderId: previous, terrain: 'Air', defenderStats: { health: 45, maxHealth: 65 } });
    const { record } = run(game, source, 'card_302');
    const instant = record.events.find(event => event.effect === 'instant-death');
    const [change] = changes(record);
    assert.equal(change.toCardId, 'card_18');
    assert.equal(change.currentTo.maxHealth, 10);
    assert.deepEqual(change.currentTo.affinities, ['Neutral']);
    assert.equal(instant.sourceCardId, source);
    assert.equal(instant.succeeded, true);
    assert.equal(frame(record, 'death_checkpoint').defeated.permanentCardId, 'card_18');
  });
}

for (const [item, description, damage, expected] of [
  ['card_278', 'full prevention', 0, 0], ['card_265', 'terminal reflection', 0, 0],
  ['card_321', 'partial physical reduction', 15, 1], ['card_312', 'partial physical reflection', 15, 1],
]) {
  test(`Gorgon qualifies only for damage reaching its opponent after ${description}`, () => {
    const game = setup('player', { defenderStats: { attack: 0, health: 40 } });
    const { record, fight } = run(game, 'card_132', null, item);
    assert.equal(fight.strikes[0].dealt, damage);
    assert.equal(changes(record).length, expected);
  });
}

for (const [item, label] of [['card_297', 'numerical scroll'], ['card_307', 'status-only scroll'], ['card_278', 'zero Attack']]) {
  test(`Gorgon cannot transform as a result of ${label}`, () => {
    const game = setup('rival', { defenderStats: { attack: 0, health: 60, maxHealth: 60 } });
    const { record, fight } = run(game, 'card_132', item);
    if (item === 'card_278') assert.equal(fight.strikes[0].outgoing, 0);
    else assert.equal(fight.strikes[0].damageType, 'scroll');
    assert.deepEqual(changes(record), []);
  });
}

test('A zero-Health Gorgon can resolve its reserved Hit after Confusion recoil without triggering a second Hit', () => {
  const game = setup('rival', { defenderId: 'card_132', defenderStats: { health: 8 }, terrain: 'Water', status: 'confusion', statusSource: 'card_373' });
  const { record } = run(game, 'card_16', 'card_269');
  assert.equal(frame(record, 'strike').recoil.defeated, true);
  assert.deepEqual(changes(record).map(changeDetails), [['hit', 'invader', 'card_132', 'card_16', 'card_52']]);
  assert.equal(frame(record, 'death_checkpoint').source.kind, 'combat-recoil');
  assert.equal(game.state.destructionHistory[0].cardId, 'card_132');
});

test('A prepared double attack follows provisional zero, applying a reset once per actual strike', () => {
  const game = setup('player', { defenderId: 'card_154', defenderStats: { health: 5 } });
  const { record, fight } = run(game, 'card_132', 'card_320');
  assert.deepEqual(fight.strikes.map(strike => [strike.role, strike.attempt, strike.outgoing]), [
    ['invader', 1, 30], ['invader', 2, 30], ['defender', 1, 0],
  ]);
  assert.deepEqual(changes(record).map(change => [change.attempt, change.fromCardId, change.toCardId]), [
    [1, 'card_154', 'card_52'], [2, 'card_52', 'card_52'],
  ]);
  assert.equal(game.tile.creature.health, 50);
  assert.equal(game.state.destructionCount, 0);
});

test('A transformed wearer keeps committed equipment forbidden for its resulting definition', () => {
  const game = setup('rival');
  const { record, fight, defenderItem } = run(game, 'card_132', null, 'card_274');
  const [change] = changes(record);
  assert.equal(change.retainedEquipment, defenderItem);
  assert(cardsById.card_52.forbiddenEquipment.includes('Scroll'));
  assert.equal(fight.strikes[1].damageType, 'scroll');
  assert.equal(fight.strikes[1].scrollAttack, 30);
  assert.equal(game.defender.spent.filter(card => card === defenderItem).length, 1);
});

test('A Copycat keeps its temporary Gorgon identity and restores the new permanent Stone Figure', () => {
  const game = setup('rival', { defenderId: 'card_13', defenderStats: { attack: 77, health: 50, maxHealth: 80 } });
  const { record, fight } = run(game, 'card_132');
  const [copied, returned] = changes(record);
  assert.equal(copied.combatDefinitionChanged, false);
  assert.deepEqual([copied.currentFrom.cardId, copied.currentTo.cardId, copied.currentTo.maxHealth], ['card_132', 'card_132', 30]);
  assert.equal(copied.health.defender.suppressedBaseHealth, 0);
  assert.equal(returned.source.cardId, 'card_132');
  assert.equal(returned.source.instanceId, game.startingDefender.instanceId);
  assert.deepEqual(fight.defender.identity, { enteringDefinition: cardsById.card_13,
    permanentDefinition: cardsById.card_52, combatDefinition: cardsById.card_132 });
  const revert = frame(record, 'temporary_reversion');
  assert.deepEqual([revert.from.cardId, revert.to.cardId, revert.persistentHealth], ['card_132', 'card_52', 50]);
  assert.equal(phases(record).filter(type => type === 'temporary_transformation').length, 1);
});

test('A temporary Shape Belt Max Health still governs the same-hit threshold after Rat Charm', () => {
  const game = setup('player', { defenderId: 'card_46', defenderStats: { health: 70, maxHealth: 80 } });
  const { record } = run(game, 'card_16', 'card_293', 'card_302');
  const [change] = changes(record);
  assert.deepEqual([change.role, change.toCardId, change.currentTo.cardId, change.currentTo.maxHealth], ['invader', 'card_18', 'card_293_1', 40]);
  assert.equal(record.events.some(event => event.effect === 'instant-death'), false);
  assert.equal(frame(record, 'temporary_reversion').to.cardId, 'card_18');
});

test('A continuing Grey Cloak masks the new permanent affinity and retains residual terrain Health', () => {
  const game = setup('player', { defenderId: 'card_76', terrain: 'Fire', level: 4 });
  const { record } = run(game, 'card_155', null, 'card_296');
  const [change] = changes(record);
  assert.deepEqual(change.to.affinities, ['Earth']);
  assert.deepEqual(change.currentTo.affinities, ['Neutral']);
  assert.deepEqual(change.health.defender, { exposedBaseHealth: 60, suppressedBaseHealth: 0,
    temporaryBonusHealth: 20, terrainBonusHealth: 10, alive: true });
  assert.equal(game.tile.creature.instance.cardId, 'card_189');
  assert.equal(game.tile.creature.health, 60);
});

test('A surviving Statue Tome clears the wearer’s armed Death Sentence before it fires', () => {
  const game = setup('player', { defenderStats: { health: 60, maxHealth: 60 }, status: 'death-sentence', statusSource: 'card_270' });
  const { record } = run(game, 'card_16', 'card_278', 'card_249');
  const [change] = changes(record);
  assert.deepEqual(changeDetails(change), ['after_combat', 'defender', 'card_249', 'card_16', 'card_52']);
  assert.equal(change.clearedStatusId, 'death-sentence');
  assert.equal(frame(record, 'death_sentence'), undefined);
  assert.equal(game.tile.creature.health, 50);
  assert.equal(game.tile.status, undefined);
});

test('Poison and Regeneration resolve before a surviving Statue Tome resets the wearer', () => {
  const game = setup('rival', { defenderId: 'card_50', defenderStats: { health: 25 }, status: 'poison' });
  const { record } = run(game, 'card_16', 'card_278', 'card_249');
  const events = phases(record);
  assert(events.indexOf('poison') < events.indexOf('regeneration'));
  assert(events.indexOf('regeneration') < events.indexOf('permanent_transformation'));
  const [change] = changes(record);
  assert.equal(change.previousStats.health, 40);
  assert.equal(game.tile.creature.health, 50);
});

test('Anti-regeneration confirms destruction before Statue Tome can reset its defeated wearer', () => {
  const game = setup('player', { defenderId: 'card_50', defenderStats: { health: 65, maxHealth: 80 } });
  const { record } = run(game, 'card_16', 'card_264', 'card_249');
  assert.deepEqual(changes(record).map(changeDetails), [['hit', 'invader', 'card_249', 'card_16', 'card_52']]);
  const events = phases(record);
  assert(events.indexOf('regeneration') < events.indexOf('anti_regeneration'));
  assert(events.indexOf('anti_regeneration') < events.indexOf('death_checkpoint'));
  assert.equal(game.state.destructionHistory[0].cardId, 'card_50');
});

test('Flame Dragon reverts before the surviving Tome wearer becomes Stone Figure', () => {
  const game = setup('rival', { defenderId: 'card_76_1' });
  const { record } = run(game, 'card_16', null, 'card_249');
  assert.deepEqual(changes(record).map(changeDetails), [
    ['hit', 'invader', 'card_249', 'card_16', 'card_52'],
    ['after_combat', 'defender', 'card_76_1', 'card_76_1', 'card_76'],
    ['after_combat', 'defender', 'card_249', 'card_76', 'card_52'],
  ]);
  assert.equal(game.tile.creature.health, 50);
});

for (const [cardId, originalRole, wearerRole, effect] of [
  ['card_53', 'defender', 'invader', 'steal'], ['card_209', 'invader', 'defender', 'gift'],
]) {
  test(`A ${effect} gives Statue Tome's later effects to its current wearer`, () => {
    const game = setup('player');
    const { record, invaderItem, defenderItem } = run(game, cardId, originalRole === 'invader' ? 'card_249' : null,
      originalRole === 'defender' ? 'card_249' : 'card_261');
    const tome = originalRole === 'invader' ? invaderItem : defenderItem;
    const controller = game[wearerRole].id;
    assert.equal(record.events.some(event => event.type === 'equipment_conflict' && event.operation === effect && event.outcome === 'transferred'), true);
    const [hit, wearer] = changes(record);
    assert.equal(hit.source.role, wearerRole);
    assert.equal(wearer.role, wearerRole);
    assert.equal(wearer.source.controller, controller);
    assert.equal(wearer.source.instanceId, tome.instanceId);
    assert.equal(game[wearerRole].spent.filter(item => item === tome).length, 1);
  });
}

for (const [defenderId, defenderItem, reason] of [['card_16', 'card_282', 'destroyed'], ['card_139', null, 'suppressed']]) {
  test(`A Statue Tome ${reason} before eligibility grants neither transformation`, () => {
    const game = setup('player', { defenderId });
    const { record } = run(game, 'card_16', 'card_249', defenderItem);
    assert.deepEqual(changes(record), []);
    assert(phases(record).includes(reason === 'destroyed' ? 'equipment_conflict' : 'combat_suppression'));
  });
}

test('The After combat eligibility gate can block Statue Tome after its Hit has already been reserved', () => {
  const instance = copy('card_249');
  const fighters = {
    invader: { cardId: 'card_16', instanceId: 'a', controller: 'player', alive: true, equipment: { instance } },
    defender: { cardId: 'card_16', instanceId: 'b', controller: 'rival', alive: true },
  };
  const applied = [];
  const context = { afterCombatBlocked: () => true, transformCreature: (...args) => applied.push(args) };
  const resolve = reserveSuccessfulHit(fighters, { role: 'invader', target: 'defender', damageType: 'physical', dealt: 1, attempt: 1 }, context);
  resolveEquipmentAfterCombat(fighters, 'invader', context);
  assert.deepEqual(applied, []);
  resolve();
  assert.equal(applied.length, 1);
  assert.deepEqual(applied[0].slice(0, 3), ['defender', 'card_52', 'card_249']);
});

test('Ghoul keeps Blood Noble through the Hit and uses its already prepared drain ability', () => {
  const game = setup('player', { defenderId: 'card_176', defenderStats: { health: 63, maxHealth: 90 }, status: 'poison' });
  const { record, fight } = run(game, 'card_132', 'card_271');
  const [change] = changes(record);
  assert.deepEqual([change.fromCardId, change.toCardId, change.currentTo.cardId], ['card_176', 'card_52', 'card_187']);
  assert.equal(change.clearedStatusId, 'poison');
  assert.equal(change.health.defender.exposedBaseHealth, 50);
  assert.equal(change.health.defender.suppressedBaseHealth, 0);
  assert.equal(fight.strikes[1].outgoing, 40);
  assert(record.events.some(event => event.effect === 'drain-health' && event.sourceCardId === 'card_187'));
  assert.equal(frame(record, 'temporary_reversion').to.cardId, 'card_52');
  assert.equal(game.tile.creature.health, 50);
});

test('Beast Form supplies its current affinity and Attack after the underlying identity changes', () => {
  const game = setup('rival');
  const { state, defender } = game;
  assert(applyStatus(state, makeStatus('beast-form', 'card_413', defender.id, defender.id, state)));
  const { record, fight } = run(game, 'card_155');
  const [change] = changes(record);
  assert.equal(change.toCardId, 'card_189');
  assert.equal(change.currentTo.cardId, 'card_56');
  assert.deepEqual(change.to.affinities, ['Earth']);
  assert.deepEqual(change.currentTo.affinities, ['Neutral']);
  assert.equal(fight.strikes[1].outgoing, 50);
  assert.equal(frame(record, 'temporary_reversion').to.cardId, 'card_189');
  assert.equal(defender.statuses[0].id, 'beast-form');
});

test('Removing Paralysis restores the transformed opponent’s already scheduled opportunity', () => {
  const game = setup('player', { status: 'paralysis', statusSource: 'card_54' });
  const { record, fight } = run(game, 'card_132');
  const [change] = changes(record);
  assert.equal(change.clearedStatusId, 'paralysis');
  assert.equal(change.statuses.defender, null);
  assert.equal(frame(record, 'attack_suppressed'), undefined);
  assert.deepEqual(fight.strikes.map(strike => [strike.role, strike.outgoing]), [['invader', 30], ['defender', 0]]);
});

test('Rat Charm keeps Temptress’s earlier same-hit Attack assignment as a combat effect', () => {
  const game = setup('rival');
  const { record, fight } = run(game, 'card_228', 'card_302');
  const assigned = record.events.find(event => event.effect === 'combat-attack');
  const [change] = changes(record);
  assert(record.events.indexOf(assigned) < record.events.indexOf(change));
  assert.equal(change.permanentStats.attack, 20);
  assert.equal(fight.strikes[1].outgoing, 0);
  assert.equal(game.tile.creature.attack, 20);
});

test('Gift Imp displaces a committed Statue Tome before its Hit or After combat effects', () => {
  const game = setup('rival');
  const { record, defenderItem } = run(game, 'card_209', 'card_261', 'card_249');
  assert.deepEqual(changes(record), []);
  const transfer = record.events.find(event => event.type === 'equipment_conflict' && event.operation === 'gift');
  assert.equal(transfer.displaced.instanceId, defenderItem.instanceId);
  assert.equal(game.defender.spent.filter(item => item === defenderItem).length, 1);
});

test('A B5 combat choice resumes after a transformed defender’s confirmed destruction with no repeated reset', () => {
  const game = setup('rival', { status: 'poison' });
  const { state, tile, invader, defender, startingDefender } = game;
  assert(applyStatus(state, makeStatus('guard-chant', 'card_469', invader.id, invader.id, state)));
  assert(applyStatus(state, makeStatus('gentle-chant', 'card_388', defender.id, invader.id, state)));
  Object.assign(defender.shares, { Fire: 20, Water: 20 });
  const { encounter, options, invaderItem, defenderItem } = reveal(game, 'card_175', 'card_302', 'card_268');
  assert(completeInvasion(state, encounter, options).awaitingChoice);
  const choice = state.combatChoice;
  assert.deepEqual(choice.options.map(option => option.id), ['Fire', 'Water']);
  assert.equal(choice.defeated.permanentCardId, 'card_18');
  assert.equal(choice.defeated.instanceId, startingDefender.instanceId);
  assert.deepEqual([tile.owner, tile.level, tile.creature.instance.cardId], [defender.id, 2, 'card_18']);
  assert.equal(tile.status, undefined);
  assert.equal(state.destructionCount, 1);
  assert.equal(state.battleHistory.length, 0);
  assert.equal(commitCombatChoice(state, defender.id, choice.id, 'Fire').ok, false);
  assert.equal(commitCombatChoice(state, invader.id, choice.id, 'Fire').ok, true);
  assert.equal(commitCombatChoice(state, invader.id, choice.id, 'Water').ok, false);
  assert.equal(state.battleHistory.length, 1);
  assert.equal(state.destructionCount, 1);
  assert.equal(changes(state.combatResult.record).length, 1);
  assert.equal(defender.shares.Fire, 14);
  assert.equal(invader.spent.filter(item => item === invaderItem).length, 1);
  assert.equal(defender.spent.filter(item => item === defenderItem).length, 1);
  assert.equal(tile.owner, invader.id);
});

test('An off-turn Merman overflow resumes a suspended battle without replaying its Tome resets', () => {
  const game = setup('rival', { defenderId: 'card_13' });
  const { state, tile, invader, defender, startingDefender } = game;
  const { encounter, options, invaderItem, defenderItem } = reveal(game, 'card_145', 'card_249', 'card_261');
  defender.hand = expandRecipe({ card_16: HAND_LIMIT });
  const drawn = copy('card_18');
  defender.drawPile = [drawn];
  assert(completeInvasion(state, encounter, options).awaitingDiscard);
  assert.equal(state.pendingDiscard.actor, defender.id);
  assert.equal(state.pendingDiscard.drawId, drawn.instanceId);
  assert.equal(tile.creature.instance.cardId, 'card_52');
  assert.equal(tile.creature.instance.instanceId, startingDefender.instanceId);
  assert.equal(state.battleHistory.length, 0);
  assert.equal(discardCard(state, invader.id, drawn.instanceId, drawn.instanceId).ok, false);
  assert.equal(discardCard(state, defender.id, drawn.instanceId, drawn.instanceId).ok, true);
  assert(completeInvasion(state, encounter, options).ok);
  assert.equal(completeInvasion(state, encounter, options).ok, false);
  const { record } = state.combatResult;
  assert.deepEqual(changes(record).map(changeDetails), [
    ['hit', 'defender', 'card_249', 'card_13', 'card_52'], ['after_combat', 'invader', 'card_249', 'card_145', 'card_52'],
  ]);
  assert.equal(record.events.filter(event => event.role === 'defender' && event.effect === 'draw').length, 1);
  assert.equal(defender.spent.filter(item => item === drawn).length, 1);
  assert.equal(defender.spent.filter(item => item === defenderItem).length, 1);
  assert.equal(invader.spent.filter(item => item === invaderItem).length, 1);
  assert.equal(tile.creature.health, 50);
  assert.equal(state.destructionCount, 0);
});

test('Sea Monk introduced through the entering Copycat snapshots suppresses the committed Tome', () => {
  const game = setup('player', { defenderId: 'card_139', status: 'paralysis', statusSource: 'card_54' });
  const { record, invaderItem } = run(game, 'card_13', 'card_249');
  const copied = frame(record, 'temporary_transformation');
  const suppression = frame(record, 'combat_suppression');
  assert.equal(copied.to.cardId, 'card_139');
  assert.deepEqual([suppression.role, suppression.cardId], ['invader', 'card_139']);
  assert(record.events.indexOf(copied) < record.events.indexOf(suppression));
  assert.deepEqual(changes(record), []);
  assert.equal(game.invader.spent.filter(item => item === invaderItem).length, 1);
});

test('Spite Mask can destroy a new Stone Figure after its own surviving Tome reset', () => {
  const game = setup('rival', { defenderStats: { health: 55, maxHealth: 55 } });
  const { record, entrant } = run(game, 'card_46', 'card_249', 'card_251');
  const [hit, wearer] = changes(record);
  const death = frame(record, 'death_checkpoint');
  assert.equal(hit.role, 'defender');
  assert.equal(wearer.role, 'invader');
  assert(record.events.indexOf(wearer) < record.events.indexOf(death));
  assert.equal(death.source.cardId, 'card_251');
  assert.equal(death.defeated.permanentCardId, 'card_52');
  assert.equal(death.defeated.instanceId, entrant.instanceId);
  assert.equal(game.state.destructionCount, 1);
  assert.equal(frame(record, 'settlement').health.invader.exposedBaseHealth, 0);
});

test('Returning Disc returns once from the transformed wearer’s retained slot', () => {
  const game = setup('rival');
  const { record, defenderItem } = run(game, 'card_132', null, 'card_258');
  const [change] = changes(record);
  assert.equal(change.retainedEquipment, defenderItem);
  const [{ role, cardId, instanceId, to }] = frame(record, 'settlement').equipmentReturns;
  assert.deepEqual([role, cardId, instanceId, to], ['defender', 'card_258', defenderItem.instanceId, 'hand']);
  assert.equal(game.defender.hand.filter(item => item === defenderItem).length, 1);
  assert.equal(game.defender.spent.filter(item => item === defenderItem).length, 0);
});
