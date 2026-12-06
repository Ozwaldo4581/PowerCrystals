import assert from 'node:assert/strict';
import { FIRST_SIMULATION_SEED, simulateMatch } from '../match-simulation.js';
import { createRandomizedSummary, loadSimulationCatalog } from './phase-36-audit.mjs';

const seed = Number(process.argv[2] ?? FIRST_SIMULATION_SEED);
const matches = Number(process.argv[3] ?? 12);
assert(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff);
assert(Number.isSafeInteger(matches) && matches > 0);

const catalog = loadSimulationCatalog();
// Two copies of each spell and equipment, and four copies of each creature. Brass Owl and
// the cleansing activation on card_98 can also create or remove participant statuses.
const recipe = Object.freeze({
  card_329: 2, card_332: 2, card_336: 2, card_355: 2, card_365: 2, card_384: 2,
  card_392: 2, card_394: 2, card_449: 2, card_469: 2, card_472: 2, card_476: 2, card_264: 2,
  card_10: 4, card_16: 4, card_19: 4, card_94: 4, card_98: 4, card_161: 4,
});
assert.equal(Object.values(recipe).reduce((count, quantity) => count + quantity, 0), 50);
assert(Object.keys(recipe).every(id => Object.hasOwn(catalog.deckCardsById, id)));
const decksById = Object.fromEntries(Object.entries(catalog.decksById).map(([id, deck]) => [id, { ...deck, recipe }]));
const { record, summary } = createRandomizedSummary();

for (let offset = 0; offset < matches; offset++) {
  const run = simulateMatch((seed + offset) >>> 0, { ...catalog, decksById }, undefined, { initialization: 'randomized' });
  let step = run.next();
  while (!step.done) step = run.next();
  record(step.value);
}

console.log(JSON.stringify({ seed, matches, recipe, ...summary }, null, 2));
if (summary.failures.length) process.exitCode = 1;
