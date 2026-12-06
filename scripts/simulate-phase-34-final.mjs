import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { matchesAnyAffinity } from '../affinities.js';
import { creatureDefinitionDeploymentReason } from '../creature-deployment.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { generalCreatureOutcomes, sampleCreatureOutcome } from '../general-creature-pool.js';
import { FIRST_SIMULATION_SEED, simulateMatch } from '../match-simulation.js';
import { startingDecks } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { rivalPublicState } from '../rival-public.js';
import { PHASES, checkSpell, isSpellPhase } from '../rules.js';
import { createRandomizedSummary } from './phase-36-audit.mjs';

const sides = ['player', 'rival'];
const ordinaryAdditions = ['card_438', 'card_5', 'card_21', 'card_38', 'card_43', 'card_70', 'card_83',
  'card_3', 'card_48', 'card_301', 'card_425'];
const support = [
  ['card_8', 'card_16', 'card_20', 'card_22', 'card_56', 'card_103', 'card_112', 'card_119', 'card_264', 'card_295', 'card_402', 'card_422', 'card_424', 'card_452'],
  ['card_16', 'card_18', 'card_30', 'card_78', 'card_95', 'card_111', 'card_120', 'card_145', 'card_257', 'card_264', 'card_413', 'card_416', 'card_424', 'card_462'],
  ['card_16', 'card_52', 'card_59', 'card_112', 'card_119', 'card_132', 'card_139', 'card_221', 'card_244', 'card_257', 'card_264', 'card_402', 'card_404', 'card_424'],
];
const recipes = support.map(ids => Object.fromEntries([...ordinaryAdditions, ...ids].map(id => [id, 2])));
const assets = new URL('../assets/', import.meta.url);
const read = (file, base = assets) => JSON.parse(readFileSync(new URL(file, base), 'utf8'));
const fixed = validateFixedDecks(read('../Power_Crystals_Fixed_Decks.json'));
const ordinary = readdirSync(assets).filter(name => /^power-crystals-expansion-[a-z]+\.json$/.test(name)).sort()
  .flatMap(name => validateExpansionCards(read(name)));
const generated = validateGeneratedCards(read('power-crystals-generated.json'));
const rivalOnly = validateRivalOnlyCards(read('power-crystals-rival-only.json'));
const catalog = createPlayableCatalog(fixed, { ordinary, generated, rivalOnly });
const { cardsById, deckCardsById } = catalog;
const recipePairs = recipes.flatMap(player => recipes.map(rival => ({ player, rival })));
for (const recipe of recipes) {
  assert.equal(Object.values(recipe).reduce((sum, quantity) => sum + quantity, 0), 50);
  assert(Object.keys(recipe).every(id => Object.hasOwn(deckCardsById, id)));
}

const effects = { player: {}, rival: {} };
const outcomes = { card_3: new Set(), card_48: new Set(), card_301: new Set(), card_425: new Set() };
const statsOf = ({ attack, health, maxHealth }) => [attack, health, maxHealth];
const count = (side, event) => { effects[side][event] = (effects[side][event] ?? 0) + 1; };
let battles = 0;

function auditPermanent(state, change, previous, source, samples) {
  const { controller, spaceId, instanceId, fromCardId, toCardId } = change;
  const tile = state.territories[spaceId];
  assert.equal(fromCardId, previous[`creature:${spaceId}`].cardId);
  assert.deepEqual([tile.owner, tile.element, tile.level, tile.status], [controller, previous[`creature:${spaceId}`].element,
    previous[`creature:${spaceId}`].level, undefined]);
  assert.deepEqual(tile.creature.instance, { instanceId, cardId: toCardId });
  assert.deepEqual(statsOf(tile.creature), statsOf(cardsById[toCardId]));
  assert(!state.creatureDeaths.some(death => death.instance.instanceId === instanceId));
  assert.equal(samples.length, 1, `${source} has one committed RNG draw`);
  assert.equal(sampleCreatureOutcome(generalCreatureOutcomes(cardsById, fromCardId), () => samples[0].value), toCardId);
  outcomes[source].add(toCardId);
}

function auditBattle(state, battle) {
  const { events, fighters } = battle;
  const rolesTransformed = new Set();
  const settlement = events.find(event => event.type === 'settlement');
  const tile = state.territories[battle.spaceId];
  assert.deepEqual([settlement.owner, settlement.level], [tile.owner, tile.level]);
  for (const event of events) {
    const side = fighters[event.role]?.controller;
    if (event.type === 'temporary_transformation' && Object.hasOwn(outcomes, event.sourceCardId)) {
      const { role, layer, sourceCardId, permanentCardId, to } = event;
      const key = `${role}:${layer}`;
      assert(!rolesTransformed.has(key), 'Repeated transformation from one source');
      rolesTransformed.add(key);
      assert(generalCreatureOutcomes(cardsById, permanentCardId).includes(to.cardId));
      assert.deepEqual(statsOf(to), statsOf(cardsById[to.cardId]));
      outcomes[sourceCardId].add(to.cardId);
      count(side, `${cardsById[sourceCardId].name} transformed`);
      if (events.some(frame => frame.type === 'temporary_reversion' && frame.role === role)) count(side, 'Temporary form reverted');
    }
    if (event.type === 'global_effect_suppression') {
      assert.equal(event.source.cardId, 'card_5');
      assert(['after_combat', 'defeat_effect'].includes(event.effect));
      const prefix = events.slice(0, events.indexOf(event));
      assert(!prefix.some(frame => frame.type === 'death_checkpoint' && frame.defeated?.instanceId === event.source.instanceId));
      count(event.source.controller, 'Hush Stone prevented effect eligibility');
    }
    if (event.type === 'regeneration' && event.source?.cardId === 'card_43') {
      assert(event.to >= event.from);
      count(event.source.controller, 'Renewal Stone granted regeneration');
      if (event.to === event.from) count(event.source.controller, 'Renewal Stone granted full-Health regeneration');
    }
    if (event.type === 'strike' && event.physicalHalving) {
      assert.equal(event.damageType, 'physical');
      const opponent = event.role === 'invader' ? 'defender' : 'invader';
      const earlierIdentity = events.slice(0, events.indexOf(event)).findLast(frame => frame.combatIdentities?.[opponent]);
      assert(matchesAnyAffinity(earlierIdentity?.combatIdentities[opponent] ?? fighters[opponent], ['Water']));
      assert.equal(event.outgoing, Math.floor(event.attack * (event.criticalHit ? 1.5 : 1) * (event.gentleChant ? 0.25 : 0.5)));
      count(side, 'Pyre Hound halved physical damage');
    }
  }
  for (const { controller, cardId } of Object.values(fighters)) {
    if (cardId === 'card_70') count(controller, 'Coal Golem prepared for combat');
  }
  battles++;
}

function observer(pair, samples) {
  const noticedSources = new Set(), blocked = new Set();
  let logIndex = 0, battlesSeen = 0, deathsSeen = 0, rngIndex = 0, previous;
  return state => {
    if (!previous || state.matchResult) {
      for (const side of sides) {
        const deck = startingDecks(state)[side === 'player' ? 'starter_fire_earth' : 'rival_fixed'];
        assert.deepEqual(deck.recipe, pair[side]);
      }
    }
    for (const [offset, entry] of state.log.slice(logIndex).entries()) {
      const { actor, sourceCardId, sourceInstanceId, creatureExchange, transformations, transformation, cost } = entry;
      if (creatureExchange) {
        const { spaceId, controller, outgoing, incoming, returned, returnZone } = creatureExchange;
        const tile = state.territories[spaceId];
        assert.equal(sourceCardId, 'card_438');
        assert.equal(tile.owner, controller);
        assert.equal(tile.status, undefined);
        assert.deepEqual(tile.creature.instance, incoming);
        assert.deepEqual(statsOf(tile.creature), statsOf(cardsById[incoming.cardId]));
        assert.equal(previous[`creature:${spaceId}`].instanceId, outgoing.instanceId);
        assert.equal(returned.cardId, outgoing.cardId);
        assert.notEqual(returned.instanceId, outgoing.instanceId);
        assert(previous[controller].hand.includes(incoming.instanceId));
        assert.equal(state.participants[controller][returnZone].filter(card => card.instanceId === returned.instanceId).length, 1);
        assert.equal(previous[actor].crystals - state.participants[actor].crystals, cost);
        assert.equal(state.participants[actor].spent.filter(card => card.instanceId === sourceInstanceId).length, 1);
        assert.equal(state.creatureDeaths.length, deathsSeen);
        count(actor, `Substitute exchanged ${actor === controller ? 'an allied' : 'an enemy'} creature`);
      }
      if (sourceCardId === 'card_425' && transformations) {
        assert.equal(transformations.length, 1);
        assert.equal(entry.discardedInstanceIds.length, 1);
        auditPermanent(state, transformations[0], previous, sourceCardId,
          samples.slice(rngIndex).filter(sample => sample.logIndex <= logIndex + offset));
        count(actor, 'Shapeshift transformed');
      }
      if (sourceCardId === 'card_48' && transformation) {
        assert.equal(cost, 50);
        auditPermanent(state, transformation, previous, sourceCardId,
          samples.slice(rngIndex).filter(sample => sample.logIndex <= logIndex + offset));
        count(actor, 'Skinwalker evolved');
      }
    }
    for (const battle of state.battleHistory.slice(battlesSeen)) auditBattle(state, battle);
    for (const death of state.destructionHistory.slice(deathsSeen)) {
      if (death.cardId !== 'card_70') continue;
      const award = death.coalGolemAward;
      if (['spell', 'activated-ability'].includes(death.source.kind)) {
        assert.deepEqual([award.controller, award.amount], [death.controller, 50 * award.fireCount]);
        count(death.controller, 'Coal Golem spell or activation destruction');
      } else {
        assert.equal(award, undefined);
        count(death.controller, 'Coal Golem destruction without award');
      }
    }
    const board = {};
    for (const [spaceId, { owner, element, level, creature }] of Object.entries(state.territories)) {
      if (!creature) continue;
      const { cardId, instanceId } = creature.instance;
      board[`creature:${spaceId}`] = { cardId, instanceId, element, level };
      const key = `${cardId}:${instanceId}`;
      if (ordinaryAdditions.includes(cardId) && !noticedSources.has(key)) {
        noticedSources.add(key);
        count(owner, `${cardsById[cardId].name} reached the board`);
      }
    }
    const { activeParticipant: actor } = state;
    const spellWindow = isSpellPhase(state.phase) || state.phase === PHASES.POST_MOVE;
    if (actor && spellWindow) {
      const { hand } = state.participants[actor];
      for (const copy of hand) {
        const key = `${actor}:${copy.instanceId}`;
        if (blocked.has(key)) continue;
        const definition = cardsById[copy.cardId];
        const reason = definition.kind === 'creature' ? creatureDefinitionDeploymentReason(state, definition) :
          definition.id === 'card_424' ? checkSpell(state, actor, copy.instanceId, cardsById).reason : null;
        if (!reason?.startsWith('Sanctuary Stone') && !reason?.startsWith('Solitude Stone')) continue;
        blocked.add(key);
        count(actor, reason.startsWith('Sanctuary') ? 'Sanctuary Stone denied Fate Cut' : 'Solitude Stone denied duplicate hand definition');
      }
    }
    const publicState = !previous || spellWindow || state.equipmentDecision ? rivalPublicState(state) : null;
    for (const side of sides) {
      if (publicState) {
        assert(!Object.hasOwn(publicState.participants[side], 'drawPile'));
        assert.equal(publicState.participants[side].drawCount, state.participants[side].drawPile.length);
      }
      const { crystals, hand } = state.participants[side];
      board[side] = { crystals, hand: hand.map(copy => copy.instanceId) };
    }
    if (publicState) {
      assert(!Object.hasOwn(publicState, 'privatePileDecision'));
      assert(!Object.hasOwn(publicState.equipmentDecision ?? {}, 'commitments'));
    }
    previous = board;
    logIndex = state.log.length;
    battlesSeen = state.battleHistory.length;
    deathsSeen = state.destructionHistory.length;
    rngIndex = samples.length;
  };
}

const args = process.argv.slice(2);
const randomized = args.at(-1) === '--randomized';
if (randomized) args.pop();
const seed = Number(args[0] ?? FIRST_SIMULATION_SEED);
const matches = Number(args[1] ?? 240);
const startIndex = Number(args[2] ?? 0);
assert(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff);
assert(Number.isSafeInteger(matches) && matches > 0);
assert(Number.isSafeInteger(startIndex) && startIndex >= 0);
const winners = { player: 0, rival: 0, draw: 0 };
const endings = {};
const audit = randomized && createRandomizedSummary();
for (let index = startIndex; index < startIndex + matches; index++) {
  const pair = recipePairs[index % recipePairs.length];
  const decksById = {
    starter_fire_earth: { ...catalog.decksById.starter_fire_earth, recipe: pair.player },
    rival_fixed: { ...catalog.decksById.rival_fixed, recipe: pair.rival },
  };
  const samples = [];
  const matchSeed = (seed + index) >>> 0;
  const run = simulateMatch(matchSeed, { cardsById, decksById }, observer(pair, samples), {
    initialization: randomized ? 'randomized' : 'legacy',
    observeMatchRandom: (value, logIndex) => samples.push({ value, logIndex }),
  });
  let step = run.next();
  while (!step.done) step = run.next();
  const { failure, winner, reason, trace } = step.value;
  if (audit) audit.record(step.value);
  else assert(!failure, `Seed ${matchSeed}: ${failure}\n${trace?.join('\n') ?? ''}`);
  if (failure) continue;
  winners[winner ?? 'draw']++;
  endings[reason] = (endings[reason] ?? 0) + 1;
  if ((index - startIndex + 1) % 20 === 0) console.error(`Seed ${seed}, matches ${startIndex + 1}–${index + 1} complete.`);
}
console.log(JSON.stringify({ seed, startIndex, matches, battles, winners, endings, effects,
  results: Object.fromEntries(Object.entries(outcomes).map(([id, set]) => [id, [...set].sort()])),
  ...(audit && { randomized: audit.summary }) }, null, 2));
if (audit?.summary.failures.length) process.exitCode = 1;
