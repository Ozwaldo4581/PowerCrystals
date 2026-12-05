import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FIRST_SIMULATION_SEED, simulateMatch } from '../match-simulation.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';

const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(readJson('../Power_Crystals_Fixed_Decks.json'));
const additions = validateExpansionCards(readJson('../assets/power-crystals-expansion-a.json'));
const catalog = createPlayableCatalog(fixed, { ordinary: additions });
const sides = ['player', 'rival'];
const copiesByKind = { creature: 24, item: 14, spell: 12 };
const seed = Number(process.argv[2] ?? FIRST_SIMULATION_SEED);
const count = Number(process.argv[3] ?? 100);
assert(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'Expected a 32-bit unsigned start seed.');
assert(Number.isSafeInteger(count) && count > 0, 'Expected a positive number of matches.');

// Test recipes distribute each addition once across the pair. The remaining
// slots use existing cards so both sides can afford early deployments and trades.
function createRecipe(index) {
  const recipe = {};
  for (const [kind, target] of Object.entries(copiesByKind)) {
    const newCards = additions.filter(card => card.kind === kind);
    const filler = Object.values(fixed.cardsById).filter(card => card.kind === kind);
    const assigned = newCards.filter((_, position) => position % 2 === index);
    assert(assigned.length <= target && assigned.length + filler.length * 4 >= target);
    for (const { id } of assigned) recipe[id] = 1;
    for (let slot = assigned.length; slot < target; slot++) {
      const { id } = filler[(slot - assigned.length) % filler.length];
      recipe[id] = (recipe[id] ?? 0) + 1;
    }
  }
  assert.equal(Object.values(recipe).reduce((total, copies) => total + copies, 0), 50);
  assert(Object.values(recipe).every(copies => copies <= 4));
  return Object.freeze(recipe);
}

const recipes = [createRecipe(0), createRecipe(1)];
assert(additions.every(({ id }) => Object.hasOwn(recipes[0], id) || Object.hasOwn(recipes[1], id)));
const coverage = Object.fromEntries(additions.map(({ id }) => [id, { drawn: new Set(), played: new Set() }]));
const spellIds = new Map(additions.filter(card => card.kind === 'spell').map(({ id, name }) => [name, id]));

function observeMatch() {
  let battleIndex = 0;
  let logIndex = 0;
  function record(id, field, side) {
    coverage[id]?.[field].add(side);
  }
  return state => {
    for (const side of sides) {
      for (const copy of state.participants[side].hand) record(copy.cardId, 'drawn', side);
    }
    for (const tile of Object.values(state.territories)) {
      if (tile.creature) record(tile.creature.instance.cardId, 'played', tile.owner);
    }
    for (; battleIndex < state.battleHistory.length; battleIndex++) {
      for (const fighter of Object.values(state.battleHistory[battleIndex].fighters)) {
        record(fighter.cardId, 'played', fighter.controller);
        if (fighter.equipment) record(fighter.equipment.cardId, 'played', fighter.controller);
      }
    }
    for (; logIndex < state.log.length; logIndex++) {
      const entry = state.log[logIndex];
      const cast = entry.kind === 'spell' && /^(Player|Rival) cast (.+) for \d+ C →/.exec(entry.text);
      if (cast) record(spellIds.get(cast[2]), 'played', cast[1].toLowerCase());
    }
  };
}

const outcomes = { player: 0, rival: 0, draw: 0 };
let completed = 0;
for (let match = 0; match < count; match++) {
  const decksById = {
    starter_fire_earth: { ...fixed.decksById.starter_fire_earth, recipe: recipes[match % 2] },
    rival_fixed: { ...fixed.decksById.rival_fixed, recipe: recipes[(match + 1) % 2] },
  };
  const matchSeed = (seed + match) >>> 0;
  const simulation = simulateMatch(matchSeed, { ...catalog, decksById }, observeMatch());
  let step = simulation.next();
  while (!step.done) step = simulation.next();
  if (step.value.failure) {
    console.error(`Seed ${matchSeed}: ${step.value.failure}\n${step.value.trace.join('\n')}`);
    process.exitCode = 1;
    continue;
  }
  completed++;
  outcomes[step.value.winner ?? 'draw']++;
}

console.log(`${completed}/${count} expansion-deck simulations completed from seed ${seed}.`);
console.log(`Player ${outcomes.player}, Rival ${outcomes.rival}, draw ${outcomes.draw}.`);
for (const field of ['drawn', 'played']) {
  const recorded = Object.entries(coverage).filter(([, value]) => value[field].size);
  const bothSides = recorded.filter(([, value]) => value[field].size === sides.length);
  const missing = Object.keys(coverage).filter(id => !coverage[id][field].size);
  const oneSide = recorded.filter(([, value]) => value[field].size === 1);
  console.log(`${recorded.length}/${additions.length} additions ${field}, ${bothSides.length} by both sides.`);
  if (missing.length) console.log(`Missing ${field} coverage: ${missing.join(', ')}.`);
  if (oneSide.length) {
    console.log(`One side only: ${oneSide.map(([id, value]) => `${id} (${[...value[field]].join()})`).join(', ')}.`);
  }
}
