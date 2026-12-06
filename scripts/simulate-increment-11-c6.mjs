import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DRAGON_EGG_EVOLUTION_POOL } from '../activated-abilities.js';
import { affinitiesOf } from '../affinities.js';
import { ABILITY, hasAbility } from '../combat-abilities.js';
import { WALL_SHAPE_RESULTS } from '../direct-board-effects.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { FIRST_SIMULATION_SEED, simulateMatch } from '../match-simulation.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { pickRival } from '../rival-evaluator.js';
import { rivalPublicState } from '../rival-public.js';
import { checkActivatedAbility, checkSpell, PHASES } from '../rules.js';
import { getParticipantStatuses } from '../shared-status.js';

const EGG = 'card_14';
const WALL_SHAPE = 'card_475';
const dragons = ['card_2', 'card_103', 'card_117', 'card_163', 'card_211'];
const walls = { Neutral: 'card_57', Fire: 'card_72', Water: 'card_147', Earth: 'card_189', Air: 'card_233' };
const sides = ['player', 'rival'];
const statsOf = ({ attack, health, maxHealth }) => ({ attack, health, maxHealth });
const bySide = project => Object.fromEntries(sides.map(side => [side, project(side)]));

assert.deepEqual(DRAGON_EGG_EVOLUTION_POOL, dragons);
assert.deepEqual(WALL_SHAPE_RESULTS, walls);
const read = url => JSON.parse(readFileSync(url, 'utf8'));
const assets = new URL('../assets/', import.meta.url);
const fixed = validateFixedDecks(read(new URL('../Power_Crystals_Fixed_Decks.json', import.meta.url)));
const ordinary = readdirSync(assets).filter(file => /^power-crystals-expansion-[a-z]+\.json$/.test(file)).sort()
  .flatMap(file => validateExpansionCards(read(new URL(file, assets))));
const rivalOnly = validateRivalOnlyCards(read(new URL('power-crystals-rival-only.json', assets)));
const generated = validateGeneratedCards(read(new URL('power-crystals-generated.json', assets)));
const catalog = createPlayableCatalog(fixed, { ordinary, rivalOnly, generated });
const { cardsById } = catalog;
for (const cardId of [EGG, WALL_SHAPE, ...dragons, ...Object.values(walls)]) {
  assert(catalog.deckCardsById[cardId] && catalog.rewardCardIds.includes(cardId), cardId);
}
for (const { id } of [...rivalOnly, ...generated]) {
  assert(!catalog.deckCardsById[id] && !catalog.rewardCardIds.includes(id), id);
}

// Three ordinary-only recipes overlap on Dragon Egg, Wall Shape, inexpensive dual-affinity creatures,
// and lap income. They rotate command reach, status, protection, and prior transformation sources.
const shared = [EGG, WALL_SHAPE, 'card_242', 'card_244', 'card_410'];
const supporting = [
  ['card_6', 'card_13', 'card_22', 'card_26', 'card_68', 'card_95', 'card_181', 'card_295',
    'card_328', 'card_329', 'card_405', 'card_414', 'card_439', 'card_456', 'card_464'],
  ['card_23', 'card_26', 'card_51', 'card_76', 'card_147', 'card_229', 'card_243', 'card_247',
    'card_281', 'card_329', 'card_367', 'card_405', 'card_418', 'card_439', 'card_461'],
  ['card_13', 'card_30', 'card_55', 'card_69', 'card_132', 'card_180', 'card_233', 'card_239',
    'card_248', 'card_295', 'card_328', 'card_394', 'card_411', 'card_414', 'card_439'],
];
const recipes = supporting.map(ids => ({ ...Object.fromEntries(shared.map(id => [id, 4])),
  ...Object.fromEntries(ids.map(id => [id, 2])) }));
for (const recipe of recipes) {
  assert.equal(Object.values(recipe).reduce((sum, count) => sum + count, 0), 50);
  for (const id of Object.keys(recipe)) assert(catalog.deckCardsById[id], id);
  assert(dragons.every(id => !Object.hasOwn(recipe, id)));
}
const pairings = recipes.flatMap(player => recipes.map(rival => [player, rival]));

const usage = bySide(() => ({}));
const committed = bySide(() => ({}));
const outcomes = bySide(() => Object.fromEntries(dragons.map(id => [id, 0])));
const wallOutcomes = bySide(() => Object.fromEntries(Object.keys(walls).map(affinity => [affinity, 0])));
const protectionQuotes = bySide(() => ({}));
const forecastChecks = new Set();
let battles = 0;

function count(table, side, label) {
  assert(sides.includes(side), `${label} has no participant`);
  const totals = table[side];
  totals[label] = (totals[label] ?? 0) + 1;
}

function boardSnapshot(state) {
  return Object.fromEntries(Object.entries(state.territories).map(([spaceId, { creature, owner, element, level, status }]) =>
    [spaceId, { owner, element, level, status: status?.id, ...(creature && { ...statsOf(creature), ...creature.instance }) }]));
}

function auditTransformation(state, before, event, actor, entries) {
  const { spaceId, instanceId, fromCardId, toCardId, previousStats, stats, controller, clearedStatusId } = event;
  const previous = before.board[spaceId];
  const current = state.territories[spaceId];
  const result = cardsById[toCardId];
  assert.equal(event.type, 'permanent_transformation');
  assert.equal(previous.instanceId, instanceId);
  assert.equal(previous.cardId, fromCardId);
  assert.equal(current.creature.instance.instanceId, instanceId);
  assert.equal(current.creature.instance.cardId, toCardId);
  assert.equal(current.owner, controller);
  assert.equal(current.owner, previous.owner);
  assert.equal(current.element, previous.element);
  assert.equal(current.level, previous.level);
  assert.deepEqual(statsOf(previous), previousStats);
  assert.deepEqual(statsOf(result), stats);
  assert.deepEqual(statsOf(current.creature), stats);
  assert.equal(clearedStatusId, previous.status ?? null);
  assert.equal(current.status, undefined);
  assert.equal(state.destructionHistory.length, before.destructions);
  assert.equal(state.battleHistory.length, before.battles);
  assert.equal(state.creatureDeaths.length, before.deaths);
  assert(!state.quickAction && !entries.some(({ kind }) => ['summon', 'destroy', 'bounty', 'combat'].includes(kind)));
  for (const [id, { status, ...territory }] of Object.entries(boardSnapshot(state))) {
    if (Number(id) === spaceId) continue;
    const { status: previousStatus, ...previousTerritory } = before.board[id];
    assert.deepEqual(territory, previousTerritory);
  }
  if (clearedStatusId) count(committed, actor, `Cleared territory status ${clearedStatusId}`);
  if (previousStats.health < previousStats.maxHealth) count(committed, actor, 'Reset injured Health');
  if (previousStats.attack !== cardsById[fromCardId].attack || previousStats.maxHealth !== cardsById[fromCardId].maxHealth) {
    count(committed, actor, 'Reset permanent training');
  }
  if (current.level > 1) count(committed, actor, 'Retained upgraded land');
  if (result.forbiddenTerrains.includes(current.element)) count(committed, actor, 'Waived forbidden deployment terrain');
  const terrainCounts = Object.values(before.board).reduce((counts, land) => {
    if (land.owner === controller) counts[land.element] = (counts[land.element] ?? 0) + 1;
    return counts;
  }, {});
  if ((result.summonRequirements?.ownedTerrains ?? []).some(element => {
    terrainCounts[element] = (terrainCounts[element] ?? 0) - 1;
    return terrainCounts[element] < 0;
  })) {
    count(committed, actor, 'Waived unmet deployment ownership');
  }
  if (result.summonRequirements?.discardCount) count(committed, actor, 'Waived deployment discard');
  if (previous.owner !== actor) count(committed, actor, 'Retained opposing controller');
  return result;
}

function auditEgg(state, before, entry, samples, entries) {
  const { actor, cost, sourceInstanceId, transformation, spaceId, targetId } = entry;
  const { source, toCardId } = transformation;
  assert.equal(cost, 100);
  assert.equal(targetId, 'self');
  assert.equal(before.phase, PHASES.LANDING);
  assert.equal(before.active, actor);
  assert(!before.boardActionUsed);
  assert.equal(state.participants[actor].crystals, before.participants[actor].crystals - cost);
  assert.equal(before.board[spaceId].owner, actor);
  assert.notEqual(before.board[spaceId].status, 'paralysis');
  assert.equal(transformation.spaceId, spaceId);
  assert.equal(transformation.instanceId, sourceInstanceId);
  assert.equal(transformation.fromCardId, EGG);
  assert.deepEqual(source, { kind: 'activated-ability', actor, cardId: EGG, instanceId: sourceInstanceId, spaceId });
  assert.equal(samples.length, 1, 'Dragon Egg must consume exactly one live RNG sample');
  assert.equal(toCardId, dragons[Math.floor(samples[0] * dragons.length)]);
  assert.deepEqual(state.participants[actor].spent, before.participants[actor].spent);
  assert.deepEqual(state.participants[actor].hand, before.participants[actor].hand);
  auditTransformation(state, before, transformation, actor, entries);
  outcomes[actor][toCardId]++;
  count(committed, actor, 'Dragon Egg evolutions');
}

function auditWallShape(state, before, entry, samples, entries) {
  const { actor, cost, discardedInstanceIds, sourceInstanceId, transformations, spellChoice } = entry;
  const caster = before.participants[actor];
  const currentCaster = state.participants[actor];
  assert.equal(before.active, actor);
  // The Rival can finish overflow and cast before the session renders another frame.
  const discardsBeforeCast = entries.slice(0, entries.indexOf(entry)).filter(({ kind }) => kind === 'discard');
  if (before.phase === PHASES.DRAW) {
    assert.equal(actor, 'rival');
    assert.equal(before.pendingDiscard?.actor, actor);
    assert.equal(discardsBeforeCast.length, 1 + (before.pendingDiscard.subsequentDrawIds?.length ?? 0));
  } else {
    assert.equal(before.phase, PHASES.SPELL);
    assert.equal(discardsBeforeCast.length, 0);
  }
  const titheApplies = Object.values(before.board).some(land => land.cardId === 'card_26');
  assert.equal(cost, caster.statuses.some(({ id }) => id === 'free-casting') ? 0 : titheApplies ? 120 : 80);
  assert.equal(currentCaster.crystals, caster.crystals - cost);
  assert.deepEqual(discardedInstanceIds, []);
  const spellCopy = caster.hand.find(copy => copy.instanceId === sourceInstanceId);
  assert.equal(spellCopy?.cardId, WALL_SHAPE);
  const overflowCopies = currentCaster.spent.slice(caster.spent.length, -1);
  assert.equal(overflowCopies.length, discardsBeforeCast.length);
  assert(overflowCopies.every(copy => caster.hand.includes(copy)));
  assert.deepEqual(currentCaster.hand, caster.hand.filter(copy => copy !== spellCopy && !overflowCopies.includes(copy)));
  assert.deepEqual(currentCaster.spent, [...caster.spent, ...overflowCopies, spellCopy]);
  assert.equal(samples.length, 0, 'Wall Shape must not consume live RNG');
  assert.equal(transformations.length, 1);
  const [transformation] = transformations;
  const { source, fromCardId, toCardId, instanceId, spaceId, controller } = transformation;
  const affinities = affinitiesOf(cardsById[fromCardId]);
  const { affinity } = source;
  assert.deepEqual(source, { kind: 'spell', actor, cardId: WALL_SHAPE, instanceId: sourceInstanceId, affinity });
  assert(affinities.includes(affinity));
  assert.equal(toCardId, walls[affinity]);
  assert.notEqual(before.board[spaceId].status, 'land-ward');
  assert.notEqual(fromCardId, 'card_6_1');
  if (affinities.length === 2) {
    const targetIdentity = [actor, before.round, before.turnIndex, sourceInstanceId, spaceId, controller, instanceId, fromCardId];
    assert.deepEqual(spellChoice, { kind: 'creature-affinity', controller: actor, decisionId: JSON.stringify(targetIdentity), optionId: affinity });
    count(committed, actor, `Dual-affinity choice ${affinity}`);
  } else assert.equal(spellChoice, undefined);
  const guard = before.participants[controller].statuses.find(({ id }) => id === 'spell-guard');
  if (guard) {
    assert(getParticipantStatuses(state.participants[controller]).includes(guard));
    count(committed, actor, 'Transformed a creature with its controller’s Spell Guard intact');
  }
  auditTransformation(state, before, transformation, actor, entries);
  assert(hasAbility(toCardId, ABILITY.DEFENSIVE));
  assert(!state.boardActionUsed);
  assert.equal(state.phase, PHASES.MOVE);
  count(committed, actor, controller === actor ? 'Wall Shape friendly target' : 'Wall Shape opposing target');
  if (!affinities.includes(before.board[spaceId].element)) count(committed, actor, 'Wall Shape used different affinity than terrain');
  wallOutcomes[actor][affinity]++;
  count(committed, actor, `Wall Shape casts at ${cost} C`);
  return transformation;
}

function auditBattle(state, transformed) {
  const { record, encounter } = state.combatResult;
  const settlement = record.events.find(({ type }) => type === 'settlement');
  const land = state.territories[record.spaceId];
  assert.equal(settlement.owner, land.owner);
  assert.equal(settlement.level, land.level);
  assert.equal(settlement.terrain, land.element);
  assert.equal(settlement.occupant?.instanceId, land.creature?.instance.instanceId);
  assert.equal(settlement.occupant?.cardId, land.creature?.instance.cardId);
  assert.equal(settlement.occupant?.health, land.creature?.health);
  for (const [role, fighter] of Object.entries(encounter.enteringFighters)) {
    const change = transformed.get(fighter.instanceId);
    if (fighter.cardId !== change?.toCardId) continue;
    assert.equal(fighter.instance.cardId, change.toCardId);
    if (hasAbility(fighter.cardId, ABILITY.DEFENSIVE) && role === 'invader') {
      assert.equal(fighter.cardId, walls.Fire);
      assert.equal(record.activationCost, 30);
    }
    count(committed, fighter.controller, `${cardsById[fighter.cardId].name} entered subsequent combat`);
  }
  battles++;
}

function auditPublicProjection(state) {
  const publicState = rivalPublicState(state);
  assert(sides.every(side => !Object.hasOwn(publicState.participants[side], 'drawPile')));
  for (const field of ['rng', 'startingDecks', 'combatEncounter', 'battleHistory']) assert(!Object.hasOwn(publicState, field));
  const battle = publicState.equipmentDecision?.battle;
  if (battle) {
    for (const field of ['originalEquipment', 'setupRolls']) assert(!Object.hasOwn(battle, field));
    for (const role of ['invader', 'defender']) assert(!Object.hasOwn(battle[role], 'equipment'));
  }
  return publicState;
}

function auditForecast(state, kind, cardName, filter) {
  const snapshot = JSON.stringify(state);
  const publicState = auditPublicProjection(state);
  const projection = JSON.stringify(publicState);
  assert(pickRival(publicState, kind, cardsById, filter), `Missing public ${cardName} forecast`);
  assert.equal(JSON.stringify(publicState), projection);
  assert.equal(JSON.stringify(state), snapshot);
  forecastChecks.add(cardName);
}

function matchObserver(samples) {
  const usageKeys = new Set();
  const castIds = new Set();
  const transformed = new Map();
  const seenProjections = new WeakSet();
  let before = null;
  const mark = (side, id, instanceId, channel) => {
    const key = `${side}:${instanceId}:${channel}`;
    if (usageKeys.has(key)) return;
    usageKeys.add(key);
    count(usage, side, `${cardsById[id].name} ${channel}`);
  };
  return state => {
    if (before) {
      const entries = state.log.slice(before.logIndex);
      for (const [index, entry] of entries.entries()) {
        const dragonEgg = entry.sourceCardId === EGG && entry.action === 'activate';
        const wallShape = entry.kind === 'spell' && / cast Wall Shape /.test(entry.text);
        if (!dragonEgg && !wallShape) continue;
        const drawsBeforeCommit = samples.filter(sample => sample.logIndex <= before.logIndex + index).map(sample => sample.value);
        if (dragonEgg) {
          auditEgg(state, before, entry, drawsBeforeCommit, entries);
          transformed.set(entry.sourceInstanceId, entry.transformation);
        }
        if (wallShape) {
          assert.equal(entry.sourceCardId, WALL_SHAPE);
          assert(!castIds.has(entry.sourceInstanceId), 'Wall Shape was committed twice from the same copy');
          castIds.add(entry.sourceInstanceId);
          const transformation = auditWallShape(state, before, entry, drawsBeforeCommit, entries);
          transformed.set(transformation.instanceId, transformation);
          mark(entry.actor, WALL_SHAPE, entry.sourceInstanceId, 'committed');
        }
      }
      if (state.battleHistory.length !== before.battles) {
        assert.equal(state.battleHistory.length, before.battles + 1);
        auditBattle(state, transformed);
      }
    }
    samples.length = 0;
    if (state.equipmentDecision && !seenProjections.has(state.equipmentDecision)) {
      auditPublicProjection(state);
      seenProjections.add(state.equipmentDecision);
    }
    for (const { creature, owner } of Object.values(state.territories)) {
      if (creature?.instance.cardId === EGG) mark(owner, EGG, creature.instance.instanceId, 'occupied a territory');
    }
    for (const side of sides) {
      const hand = state.participants[side].hand;
      for (const { cardId, instanceId } of hand) {
        if (cardId === EGG || cardId === WALL_SHAPE) mark(side, cardId, instanceId, 'seen in hand');
      }
    }
    const side = state.activeParticipant;
    const wall = side && state.participants[side].hand.find(copy => copy.cardId === WALL_SHAPE);
    if (wall && state.phase === PHASES.SPELL) {
      const wallQuote = checkSpell(state, side, wall.instanceId, cardsById);
      for (const { reason } of wallQuote.blockedTargets ?? []) count(protectionQuotes, side, reason);
      if (side === 'rival' && !forecastChecks.has('Wall Shape') && wallQuote.targets?.some(target => target.options?.length === 2)) {
        auditForecast(state, 'spell', 'Wall Shape', candidate => candidate.instanceId === wall.instanceId && candidate.choiceSelection);
      }
    }
    if (side === 'rival' && state.phase === PHASES.LANDING && !forecastChecks.has('Dragon Egg')) {
      const egg = Object.entries(state.territories).find(([spaceId, land]) => land.owner === side &&
        land.creature?.instance.cardId === EGG && checkActivatedAbility(state, side, Number(spaceId), cardsById).ok);
      if (egg) auditForecast(state, 'board', 'Dragon Egg', candidate => candidate.command?.kind === 'activate' &&
        candidate.command.spaceId === Number(egg[0]));
    }
    before = {
      logIndex: state.log.length, active: side, phase: state.phase, round: state.round, turnIndex: state.turnIndex,
      boardActionUsed: state.boardActionUsed, pendingDiscard: state.pendingDiscard, board: boardSnapshot(state), deaths: state.creatureDeaths.length,
      destructions: state.destructionHistory.length, battles: state.battleHistory.length,
      participants: bySide(key => {
        const { crystals, hand, spent } = state.participants[key];
        return { crystals, hand: [...hand], spent: [...spent], statuses: getParticipantStatuses(state.participants[key]) };
      }),
    };
  };
}

const seed = Number(process.argv[2] ?? FIRST_SIMULATION_SEED);
const matches = Number(process.argv[3] ?? 240);
assert(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff);
assert(Number.isSafeInteger(matches) && matches > 0);
const winners = { player: 0, rival: 0, draw: 0 };
const endings = {};
for (let index = 0; index < matches; index++) {
  const [player, rival] = pairings[index % pairings.length];
  const decksById = {
    starter_fire_earth: { ...catalog.decksById.starter_fire_earth, recipe: player },
    rival_fixed: { ...catalog.decksById.rival_fixed, recipe: rival },
  };
  const samples = [];
  const matchSeed = (seed + index) >>> 0;
  const run = simulateMatch(matchSeed, { cardsById, decksById }, matchObserver(samples), {
    // The original Wall Shape audit follows the single spell window and its immediate movement continuation.
    legacySingleSpellPhase: true,
    observeMatchRandom: (value, logIndex) => samples.push({ value, logIndex }),
  });
  let step = run.next();
  while (!step.done) step = run.next();
  const { failure, trace, winner, reason } = step.value;
  assert(!failure, `Seed ${matchSeed}: ${failure}\n${trace?.join('\n') ?? ''}`);
  winners[winner ?? 'draw']++;
  endings[reason] = (endings[reason] ?? 0) + 1;
}
console.log(JSON.stringify({ seed, matches, battles, winners, endings, usage, committed, outcomes, wallOutcomes, protectionQuotes,
  forecastChecks: [...forecastChecks] }, null, 2));
