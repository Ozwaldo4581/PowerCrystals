import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { circuitDistance } from '../config.js';
import { isLegalVacantCreatureTerritory } from '../creature-placement.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { FIRST_SIMULATION_SEED, simulateMatch } from '../match-simulation.js';
import { startingDecks } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { rivalPublicState } from '../rival-public.js';
import { PHASES } from '../rules.js';

const pollen = 'card_221';
const scatter = 'card_257';
const cart = 'card_341';
const ambush = 'card_402';
const nudge = 'card_462';
const sides = ['player', 'rival'];
const additions = [pollen, scatter, cart, ambush, nudge];
const assets = new URL('../assets/', import.meta.url);
const read = url => JSON.parse(readFileSync(url, 'utf8'));
const fixed = validateFixedDecks(read(new URL('../Power_Crystals_Fixed_Decks.json', import.meta.url)));
const ordinary = readdirSync(assets).filter(file => /^power-crystals-expansion-[a-z]+\.json$/.test(file)).sort()
  .flatMap(file => validateExpansionCards(read(new URL(file, assets))));
const rivalOnly = validateRivalOnlyCards(read(new URL('power-crystals-rival-only.json', assets)));
const generated = validateGeneratedCards(read(new URL('power-crystals-generated.json', assets)));
const catalog = createPlayableCatalog(fixed, { ordinary, rivalOnly, generated });
const { cardsById, deckCardsById } = catalog;

const support = [
  ['card_8', 'card_13', 'card_16', 'card_20', 'card_22', 'card_30', 'card_32', 'card_115',
    'card_119', 'card_132', 'card_244', 'card_293', 'card_295', 'card_319', 'card_410'],
  ['card_8', 'card_13', 'card_16', 'card_18', 'card_50', 'card_52', 'card_90', 'card_93',
    'card_95', 'card_155', 'card_32', 'card_295', 'card_394', 'card_410', 'card_450'],
  ['card_8', 'card_13', 'card_16', 'card_20', 'card_32', 'card_72', 'card_119', 'card_150',
    'card_197', 'card_213', 'card_244', 'card_265', 'card_295', 'card_413', 'card_475'],
];
const recipes = support.map(cards => Object.fromEntries([
  ...additions.map(id => [id, 4]), ...cards.map(id => [id, 2]),
]));
for (const recipe of recipes) {
  assert.equal(Object.values(recipe).reduce((sum, count) => sum + count, 0), 50);
  for (const id of Object.keys(recipe)) assert(deckCardsById[id], `${id} must be an ordinary card`);
}

const pairings = recipes.flatMap(player => recipes.map(rival => ({ player, rival })));
const bySide = fn => Object.fromEntries(sides.map(side => [side, fn(side)]));
const effects = bySide(() => ({}));
let battles = 0;
const stats = creature => ({ attack: creature.attack, health: creature.health, maxHealth: creature.maxHealth });
const record = (side, key) => { effects[side][key] = (effects[side][key] ?? 0) + 1; };
const dieState = state => bySide(side => {
  const { position, direction, checkpoints, lapsCompleted } = state.participants[side];
  return { position, direction, checkpoints: { ...checkpoints }, lapsCompleted };
});

function snapshot(state) {
  return {
    turn: [state.activeParticipant, state.round, state.turnIndex],
    tokens: dieState(state), landing: state.lastLanding, commandUsed: state.boardActionUsed,
    battles: state.battleHistory.length, log: state.log.length,
    territory: Object.fromEntries(Object.entries(state.territories).map(([id, tile]) => [id, structuredClone(tile)])),
    participants: bySide(side => {
      const { hand, drawPile, spent, crystals } = state.participants[side];
      return { hand: [...hand], drawPile: [...drawPile], spent: [...spent], crystals };
    }),
  };
}

function auditMove(state, before, move) {
  const { controller, activeTurnOwner, source, originalInstance, movingInstance, originId, destinationId, retainsOrigin } = move;
  const origin = state.territories[originId];
  const destination = state.territories[destinationId];
  const encounter = state.equipmentDecision?.battle;
  const departing = before.territory[originId];
  assert.equal(activeTurnOwner, before.turn[0]);
  assert.equal(departing.owner, controller);
  assert.deepEqual(departing.creature.instance, originalInstance);
  assert.deepEqual(stats(departing.creature), move.stats);
  assert(destination && !cardsById[movingInstance.cardId].forbiddenTerrains.includes(destination.element));
  assert.equal(originalInstance.cardId, movingInstance.cardId);
  if (retainsOrigin) {
    assert.equal(originalInstance.cardId, pollen);
    assert.notEqual(movingInstance.instanceId, originalInstance.instanceId);
    assert.deepEqual(origin, departing);
    record(controller, 'Pollen Swarm multiplied');
    record(controller, encounter ? 'Pollen Swarm invaded' : 'Pollen Swarm placed its copy');
  } else {
    assert.equal(originalInstance.instanceId, movingInstance.instanceId);
    assert.deepEqual([origin.owner, origin.creature, origin.level, origin.status], [null, null, 1, undefined]);
  }
  if (encounter) {
    assert.equal(encounter.invader.controller, controller);
    assert.deepEqual(encounter.invader.instance, movingInstance);
    assert.equal(encounter.spaceId, destinationId);
  } else {
    assert.equal(destination.owner, controller);
    assert.deepEqual(destination.creature.instance, movingInstance);
    assert.deepEqual(stats(destination.creature), move.stats);
    assert.equal(destination.status, undefined);
  }
  if (source.kind === 'spell') {
    assert.equal(circuitDistance(originId, destinationId), source.cardId === cart ? 2 : 1);
    assert.deepEqual(dieState(state), before.tokens);
    assert.equal(state.boardActionUsed, before.commandUsed);
    assert.equal(state.lastLanding, before.landing);
    assert.equal(state.quickAction, null);
    record(source.actor, `${cardsById[source.cardId].name} movement`);
    if (source.actor !== controller) record(source.actor, 'Nudge moved the other controller');
  }
}

function auditBattle(state, battle, pending) {
  const { events, fighters, spellCombat } = battle;
  const { encounter, fight } = state.combatResult;
  const settlement = events.find(event => event.type === 'settlement');
  const tile = state.territories[battle.spaceId];
  assert.equal(settlement.owner, tile.owner);
  assert.equal(settlement.level, tile.level);
  for (const fighter of Object.values(fighters)) {
    if (fighter.equipment?.cardId === scatter || fighter.equipment?.instance?.cardId === scatter) record(fighter.controller, 'Scatter Scroll equipped');
  }
  if (spellCombat) {
    const cast = pending.get(spellCombat.instanceId);
    assert(cast && !cast.battle && cast.combat.controller === fighters.invader.controller);
    assert.equal(encounter.invader.instanceId, cast.combat.creature.instanceId);
    assert.equal(battle.deploymentCost, cast.creatureCost);
    assert(!events.some(event => event.type === 'landing_toll'));
    assert.equal(state.combatResult.toll, null);
    cast.battle = battle;
    record(spellCombat.caster, `${cardsById[spellCombat.cardId].name} remote combat`);
    if (fight.obligations?.length) record(spellCombat.caster, 'Spell combat opened obligations');
    if (settlement.returned) record(fighters.invader.controller, `Remote invader returned to ${settlement.returned}`);
  }
  for (const [index, event] of events.entries()) {
    if (event.type === 'death_replacement') record(event.controller, 'Combat replacement');
    if (event.type === 'strike' && event.scrollPayload?.sourceCardId === scatter) {
      const { scrollPayload: payload, role } = event;
      const attacker = fighters[role].controller;
      assert.equal(payload.chance, 50);
      assert.equal(event.dealt, 0);
      assert.equal(payload.target, payload.reflected ? role : event.target);
      record(attacker, `Scatter Scroll ${payload.outcome}`);
      if (payload.reflected) record(attacker, 'Scatter Scroll reflected');
      if (payload.succeeded) assert(payload.eligibleDestinations.every(id => id !== battle.spaceId &&
        isLegalVacantCreatureTerritory(encounter.setupSnapshot.availableVacantTerritories.find(tile => tile.id === id),
          cardsById[fight[payload.target].instance.cardId])));
      if (payload.applied) assert(payload.eligibleDestinations.includes(payload.destinationId));
    }
    if (event.type === 'combat_relocation') {
      const { controller, destinationId, creature, role, attackerRole } = event;
      const destination = state.territories[destinationId];
      const permanent = creature.instance.instanceId;
      assert.deepEqual(destination.creature, creature);
      assert.equal(destination.owner, controller);
      assert.equal(destination.status, undefined);
      assert(!events.slice(index + 1).some(entry => entry.type === 'strike' && entry.role === role));
      assert(!state.creatureDeaths.some(death => death.instance.instanceId === permanent));
      const committed = settlement.relocations.filter(entry => entry.creature.instance.instanceId === permanent);
      assert.equal(committed.length, 1);
      for (const field of Object.keys(committed[0])) assert.deepEqual(event[field], committed[0][field]);
      if (events.slice(0, index).some(entry => entry.type === 'temporary_reversion' && entry.relocatedTo === destinationId)) {
        record(fighters[attackerRole].controller, 'Scatter Scroll reverted temporary form');
      }
      if (event.reflected) record(fighters[attackerRole].controller, 'Reflected Scatter Scroll relocated attacker');
    }
  }
  battles++;
}

function observeMatch(recipePair, randomSamples) {
  const pending = new Map();
  const returned = new Set();
  const continuations = new Set();
  const choices = new Set();
  let previous;
  return state => {
    const earlier = previous;
    previous = snapshot(state);
    if (!earlier) return;
    const entries = state.log.slice(earlier.log);
    if (entries.length) {
      const templates = startingDecks(state);
      for (const side of sides) assert.deepEqual(templates[side === 'player' ? 'starter_fire_earth' : 'rival_fixed'].recipe, recipePair[side]);
    }
    for (const [index, entry] of entries.entries()) {
      if (entry.creatureMovement) auditMove(state, earlier, entry.creatureMovement);
      const { actor, action, sourceCardId, sourceInstanceId } = entry;
      if (entry.kind === 'summon' && entry.text.includes('Pollen Swarm')) record(entry.text.startsWith('Player') ? 'player' : 'rival', 'Pollen Swarm deployed');
      if (action === 'cast' && additions.includes(sourceCardId)) {
        record(actor, `${cardsById[sourceCardId].name} cast`);
        const { cost, creaturePayment, spellCombat } = entry;
        const hand = state.participants[actor].hand;
        assert.equal(earlier.participants[actor].crystals - state.participants[actor].crystals, cost + (creaturePayment?.cost ?? 0));
        assert(!hand.some(copy => copy.instanceId === sourceInstanceId));
        if (sourceCardId === cart) {
          assert(earlier.participants[actor].hand.some(copy => copy.instanceId === sourceInstanceId));
          // An instance that has been drawn again starts a new commitment.
          returned.delete(sourceInstanceId);
        }
        assert.deepEqual(dieState(state), earlier.tokens);
        assert.equal(state.lastLanding, earlier.landing);
        if (creaturePayment) {
          assert.equal(sourceCardId, ambush);
          assert.equal(creaturePayment.controller, actor);
          assert.equal(creaturePayment.instanceId, spellCombat.creature.instanceId);
          assert(earlier.participants[actor].hand.some(copy => copy.instanceId === creaturePayment.instanceId));
          assert(!hand.some(copy => copy.instanceId === creaturePayment.instanceId));
        }
        if (spellCombat) {
          assert.equal(spellCombat.instanceId, sourceInstanceId);
          assert.equal(state.activeParticipant, actor);
          assert(!pending.has(sourceInstanceId));
          pending.set(sourceInstanceId, { combat: spellCombat, creatureCost: creaturePayment?.cost ?? 0 });
        }
      }
      if (action === 'spell-returned') {
        assert.equal(sourceCardId, cart);
        assert(!returned.has(sourceInstanceId));
        returned.add(sourceInstanceId);
        const before = earlier.participants[actor].drawPile;
        const { drawPile, spent } = state.participants[actor];
        const insertAt = drawPile.findIndex(copy => copy.instanceId === sourceInstanceId);
        assert(insertAt >= 0 && !spent.some(copy => copy.instanceId === sourceInstanceId));
        assert.deepEqual(drawPile.filter(copy => copy.instanceId !== sourceInstanceId), before);
        const samples = randomSamples.filter(sample => sample.logIndex === earlier.log + index);
        if (before.length) assert.deepEqual(samples.map(({ value }) => Math.floor(value * (before.length + 1))), [insertAt]);
        else assert.equal(samples.length, 0);
        assert(!Object.hasOwn(entry, 'index') && !Object.hasOwn(entry, 'position'));
        assert(!JSON.stringify(rivalPublicState(state).participants[actor]).includes(JSON.stringify(sourceInstanceId)));
        record(actor, 'Cart Ride returned exact instance');
      }
      if (action === 'spell-combat-resolved') {
        const cast = pending.get(sourceInstanceId);
        assert(cast?.battle);
        assert(entry.continuationId && !continuations.has(entry.continuationId));
        continuations.add(entry.continuationId);
        assert(entry.phase === PHASES.MOVE || entry.phase === PHASES.END);
        assert(!state.combatResult);
        if (entry.phase === PHASES.MOVE) {
          const rolled = entries.slice(index + 1).some(entry => entry.kind === 'roll');
          assert(rolled || state.phase === PHASES.MOVE);
          assert.equal(state.activeParticipant, actor);
          record(actor, 'Original caster resumed');
        }
        if (sourceCardId === cart) assert(returned.has(sourceInstanceId));
        pending.delete(sourceInstanceId);
      }
    }
    for (const battle of state.battleHistory.slice(earlier.battles)) auditBattle(state, battle, pending);
    const decision = state.equipmentDecision ?? state.combatChoice ?? state.pendingDiscard;
    const battle = state.equipmentDecision?.battle ?? state.combatEncounter;
    if (battle?.spellCombat && decision && !choices.has(decision)) {
      choices.add(decision);
      const entitled = decision.actor ?? decision.controller;
      if (entitled !== state.activeParticipant) record(entitled, 'Off-turn spell combat choice');
    }
    if (state.matchResult) assert.equal(pending.size, 0);
  };
}

const seed = Number(process.argv[2] ?? FIRST_SIMULATION_SEED);
const matches = Number(process.argv[3] ?? 240);
assert(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff);
assert(Number.isSafeInteger(matches) && matches > 0);
const winners = { player: 0, rival: 0, draw: 0 };
const endings = {};
for (let index = 0; index < matches; index++) {
  const recipePair = pairings[index % pairings.length];
  const decksById = {
    starter_fire_earth: { ...catalog.decksById.starter_fire_earth, recipe: recipePair.player },
    rival_fixed: { ...catalog.decksById.rival_fixed, recipe: recipePair.rival },
  };
  const samples = [];
  const matchSeed = (seed + index) >>> 0;
  const run = simulateMatch(matchSeed, { cardsById, decksById }, observeMatch(recipePair, samples), {
    observeMatchRandom: (value, logIndex) => samples.push({ value, logIndex }),
  });
  let step = run.next();
  while (!step.done) step = run.next();
  const { failure, winner, reason, trace } = step.value;
  assert(!failure, `Seed ${matchSeed}: ${failure}\n${trace?.join('\n') ?? ''}`);
  winners[winner ?? 'draw']++;
  endings[reason] = (endings[reason] ?? 0) + 1;
}
console.log(JSON.stringify({ seed, matches, battles, winners, endings, effects }, null, 2));
