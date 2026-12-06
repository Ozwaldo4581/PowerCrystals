import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { ownedTerrainCount } from '../economy.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { simulateMatch } from '../match-simulation.js';
import { startingDecks } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { rivalPublicState } from '../rival-public.js';
import { createRandomizedSummary } from './phase-36-audit.mjs';

const assets = new URL('../assets/', import.meta.url);
const read = url => JSON.parse(readFileSync(url, 'utf8'));
const fixed = validateFixedDecks(read(new URL('../Power_Crystals_Fixed_Decks.json', import.meta.url)));
const ordinary = readdirSync(assets).filter(file => /^power-crystals-expansion-[a-z]+\.json$/.test(file)).sort()
  .flatMap(file => validateExpansionCards(read(new URL(file, assets))));
const generated = validateGeneratedCards(read(new URL('power-crystals-generated.json', assets)));
const explicitIds = ['card_29', 'card_41', 'card_241', 'card_334', 'card_396', 'card_442', 'card_446', 'card_466', 'card_482'];
const rivalOnly = validateRivalOnlyCards(read(new URL('power-crystals-rival-only.json', assets)));
const catalog = createPlayableCatalog(fixed, { ordinary, rivalOnly, generated });
const { cardsById, deckCardsById, rewardCardIds } = catalog;
for (const id of explicitIds) {
  assert(catalog.rivalOnlyCardIds.includes(id) && cardsById[id], `Reserved definition ${id} has not been verified and activated.`);
  assert(!(id in deckCardsById) && !rewardCardIds.includes(id));
  assert(!(id in fixed.decksById.starter_fire_earth.recipe) && !(id in fixed.decksById.rival_fixed.recipe));
}

const recipes = {
  fireEarth: { card_29: 4, card_41: 4, card_241: 3, card_334: 4, card_442: 4, card_446: 4, card_482: 4,
    card_16: 4, card_19: 4, card_72: 4, card_94: 4, card_161: 4, card_410: 3 },
  waterAir: { card_29: 3, card_41: 4, card_241: 4, card_396: 4, card_442: 4, card_466: 4, card_482: 4,
    card_16: 4, card_19: 4, card_112: 4, card_133: 4, card_238: 4, card_410: 3 },
  combined: { ...Object.fromEntries(explicitIds.map(id => [id, 3])),
    card_16: 4, card_19: 4, card_94: 4, card_161: 4, card_238: 4, card_410: 3 },
};
for (const recipe of Object.values(recipes)) {
  assert.equal(Object.values(recipe).reduce((sum, count) => sum + count, 0), 50);
  for (const id of Object.keys(recipe)) assert(id in deckCardsById || explicitIds.includes(id));
}

const thresholds = {
  card_334: ['Fire', 'Earth'], card_396: ['Water', 'Air'], card_446: ['Fire', 'Earth'], card_466: ['Water', 'Air'],
};
const observations = {};
const count = (label, amount = 1) => { observations[label] = (observations[label] ?? 0) + amount; };
const ownedPairCount = (state, elements) => elements.reduce((sum, element) => sum + ownedTerrainCount(state, 'rival', element), 0);
const publicBoard = state => Object.fromEntries(Object.entries(state.territories).map(([id, tile]) => [
  id, { ...tile, creature: tile.creature && { ...tile.creature } },
]));

function observeReservedSpell(state, earlier, entry) {
  const { sourceCardId, sourceInstanceId, cost, discardedInstanceIds, actor, wishId, reservedEffect: effects } = entry;
  const name = cardsById[sourceCardId].name;
  assert.equal(actor, 'rival');
  assert(effects);
  assert(Number.isInteger(cost) && cost >= 0);
  assert.equal(state.participants.rival.spent.filter(copy => copy.instanceId === sourceInstanceId).length, 1);
  assert.equal(discardedInstanceIds.length, Number(sourceCardId === 'card_442'));
  for (const id of discardedInstanceIds) assert(state.participants.rival.spent.some(copy => copy.instanceId === id));
  count(`${name} casts`);
  if (effects.negated) count(`${name} negated`);
  if (thresholds[sourceCardId]) {
    const ready = ownedPairCount(earlier, thresholds[sourceCardId]) >= 5;
    assert.equal(entry.text.includes('No effect. Own at least'), !ready);
    count(ready ? `${name} threshold met` : `${name} below threshold`);
    if (!ready) assert(!effects.board?.length && !effects.gains?.length && !effects.drawn);
  }
  for (const { id, owner, kind, before, after } of effects.board ?? []) {
    assert.equal(earlier.territories[id].owner, owner);
    if (sourceCardId === 'card_466') assert.equal(after.level, 1);
    if (sourceCardId === 'card_334') assert(before.health - after.health > 0 && before.health - after.health <= 40);
    if (kind === 'destroy') assert(state.destructionHistory.some(death => death.spaceId === id &&
      death.source.cardId === sourceCardId && death.source.actor === actor));
  }
  if (effects.board?.length) count(`${name} board changes`, effects.board.length);
  if (effects.drawn) {
    assert.equal(sourceCardId, 'card_396');
    assert.equal(effects.drawn, Math.min(6, earlier.rivalDrawCount));
    count(`${name} draws`, effects.drawn);
  }
  if (effects.theft) {
    assert.equal(sourceCardId, 'card_442');
    assert.equal(effects.theft.playerId, 'player');
    assert.equal(effects.theft.amount, Math.floor(earlier.playerWallet / 2));
    count(`${name} C transferred`, effects.theft.amount);
  }
  if (sourceCardId === 'card_446' && effects.gains) {
    assert.deepEqual(effects.gains, [{ playerId: 'rival', amount: 500 }]);
    count(`${name} grants`);
  }
  if (sourceCardId === 'card_482') {
    assert.equal(entry.spellChoice.optionId, wishId);
    assert(wishId);
    count(`${name} chose ${wishId}`);
    if (wishId === 'market-collapse') {
      assert.equal(effects.marketChanges.length, 4);
      for (const change of effects.marketChanges) assert.equal(change.priceAfter, Math.max(1, Math.floor(change.price / 2)));
    }
    if (wishId === 'standing-dividend') {
      assert.equal(effects.gains[0].playerId, actor);
      assert([200, 400].includes(effects.gains[0].amount));
    }
    if (wishId === 'free-casting' || wishId === 'open-roads') {
      assert.deepEqual(effects.statuses.map(status => [status.scope, status.id, status.to]), [['player', actor, wishId]]);
    }
    if (wishId === 'clean-slate') assert(effects.statuses.every(({ scope, to }) => scope === 'territory' && to === null));
    if (wishId === 'full-recovery') assert(effects.board.every(change => change.owner === actor && change.after.health === change.before.maxHealth));
  }
}

function observeActivation(state, entry) {
  const { actor, sourceCardId, sourceInstanceId, spaceId, cost, reservedEffect } = entry;
  const name = cardsById[sourceCardId].name;
  assert.equal(actor, 'rival');
  count(`${name} activations`);
  if (sourceCardId === 'card_241') {
    assert.equal(cost, 50);
    for (const change of reservedEffect.board) {
      const { before, after } = change;
      assert.equal(change.owner, actor);
      const delta = Math.min(5, 100 - before.maxHealth);
      assert(delta > 0);
      assert.equal(after.maxHealth - before.maxHealth, delta);
      assert.equal(after.health - before.health, delta);
    }
    count(`${name} creatures trained`, reservedEffect.board.length);
  }
  if (sourceCardId === 'card_41') {
    assert.equal(cost, 100);
    for (const { before, after } of reservedEffect.board) {
      assert(before.health > after.health);
      assert(before.health - after.health <= Math.floor(before.maxHealth / 2));
    }
    const deaths = state.destructionHistory.filter(death => death.instance.instanceId === sourceInstanceId);
    assert.equal(deaths.length, 1);
    assert.equal(deaths[0].spaceId, spaceId);
    assert.equal(deaths[0].source.actor, actor);
    assert.equal(deaths[0].source.cardId, sourceCardId);
    count('Doomsayer damage batch targets', reservedEffect.board.length);
    if (reservedEffect.sourceDestroyed) count('Doomsayer separate self-destructions');
  }
}

function observeBattle(state, record) {
  const { encounter } = state.combatResult;
  const { deployed } = encounter.setupSnapshot;
  for (const [role, fighter] of Object.entries(record.fighters)) {
    if (!['card_29', 'card_41', 'card_241'].includes(fighter.cardId)) continue;
    const name = cardsById[fighter.cardId].name;
    count(`${name} ${role} combat frames`);
    const health = fighter.healthContributions.find(entry => entry.layer === 'creature' && entry.source === name);
    const allied = deployed.filter(source => source.controller === fighter.controller);
    if (health && fighter.cardId === 'card_241') {
      count('Rain Nymph combat assignments');
      assert.equal(health.after, 10 * allied.filter(source => ['Water', 'Air'].includes(source.terrain)).length);
    }
    if (health && fighter.cardId === 'card_29') {
      count('War Lion combat assignments');
      const attack = fighter.attackContributions.find(entry => entry.layer === 'creature' && entry.source === name);
      assert.equal(health.after, 10 * allied.length);
      assert.equal(attack.after, 10 * (deployed.length - allied.length));
    }
  }
  for (const event of record.events) {
    if (event.effect === 'instant-death' && event.sourceCardId === 'card_41') {
      assert.equal(event.chance, 50);
      assert.equal(event.type, 'hit_effect');
      count('Doomsayer eligible physical checks');
      if (event.succeeded) count('Doomsayer successful Instant Death');
    }
    if (event.type === 'combat_obligation' && event.obligation.source.cardId === 'card_41') {
      assert.equal(event.obligation.kind, 'post-combat');
      assert.equal(event.obligation.amount, 100);
      assert.equal(event.obligation.creditor, null);
      count('Doomsayer surviving bank obligations');
      count('Doomsayer bank C paid', event.paid);
    }
  }
}

function observer(recipe) {
  let previous;
  const deployed = new Set();
  return state => {
    if (previous) {
      for (const entry of state.log.slice(previous.logs)) {
        if (!explicitIds.includes(entry.sourceCardId)) continue;
        assert.deepEqual(startingDecks(state).rival_fixed.recipe, recipe);
        if (entry.action === 'cast') observeReservedSpell(state, previous, entry);
        if (entry.action === 'activate') observeActivation(state, entry);
      }
      for (const record of state.battleHistory.slice(previous.battles)) observeBattle(state, record);
    }
    for (const tile of Object.values(state.territories)) {
      const instance = tile.creature?.instance;
      if (!explicitIds.includes(instance?.cardId) || deployed.has(instance.instanceId)) continue;
      deployed.add(instance.instanceId);
      count(`${cardsById[instance.cardId].name} deployed`);
    }
    if (!previous || state.round !== previous.round) {
      const projection = rivalPublicState(state);
      for (const side of ['player', 'rival']) {
        assert.equal(projection.participants[side].drawPile, undefined);
        assert.equal(projection.participants[side].drawCount, state.participants[side].drawPile.length);
      }
    }
    previous = { logs: state.log.length, battles: state.battleHistory.length, round: state.round,
      playerWallet: state.participants.player.crystals, rivalDrawCount: state.participants.rival.drawPile.length,
      territories: publicBoard(state) };
  };
}

const args = process.argv.slice(2);
const randomized = args.at(-1) === '--randomized';
if (randomized) args.pop();
const matchesPerRecipe = Number(args[0] ?? 60);
const startSeed = Number(args[1] ?? 20270701);
assert(Number.isSafeInteger(matchesPerRecipe) && matchesPerRecipe > 0);
assert(Number.isSafeInteger(startSeed) && startSeed >= 0 && startSeed <= 0xffffffff);
const results = {};
const audit = randomized && createRandomizedSummary();
for (const [index, [name, recipe]] of Object.entries(recipes).entries()) {
  const decksById = { ...fixed.decksById, rival_fixed: { ...fixed.decksById.rival_fixed, recipe } };
  const group = { matches: 0, battles: 0, winners: {}, endingReasons: {} };
  results[name] = group;
  for (let offset = 0; offset < matchesPerRecipe; offset++) {
    const seed = (startSeed + index * matchesPerRecipe + offset) >>> 0;
    const match = simulateMatch(seed, { cardsById, decksById }, observer(recipe), { initialization: randomized ? 'randomized' : 'legacy' });
    let next = match.next();
    while (!next.done) next = match.next();
    const { failure, trace, winner, reason, stats } = next.value;
    if (audit) audit.record(next.value);
    else assert.equal(failure, null, `Seed ${seed}, recipe ${name}: ${failure}\n${trace?.join('\n') ?? ''}`);
    if (failure) continue;
    group.matches++;
    group.battles += Object.values(stats).reduce((sum, side) => sum + side.landingInvasions + side.movementInvasions, 0);
    group.winners[winner] = (group.winners[winner] ?? 0) + 1;
    group.endingReasons[reason] = (group.endingReasons[reason] ?? 0) + 1;
  }
}
console.log(JSON.stringify({ startSeed, results, observations, ...(audit && { randomized: audit.summary }) }, null, 2));
if (audit?.summary.failures.length) process.exitCode = 1;
