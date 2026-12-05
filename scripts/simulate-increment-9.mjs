import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateFixedDecks } from '../fixed-decks.js';
import { FIRST_SIMULATION_SEED, simulateMatch } from '../match-simulation.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { createObligationAudit, obligationRecipes } from './simulation-obligations.mjs';

const seed = Number(process.argv[2] ?? FIRST_SIMULATION_SEED);
const count = Number(process.argv[3] ?? 24);
assert(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'Expected a 32-bit unsigned seed.');
assert(Number.isSafeInteger(count) && count > 0, 'Expected a positive match count.');

const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(readJson('../Power_Crystals_Fixed_Decks.json'));
const ordinary = Array.from('abcdefg').flatMap(wave =>
  validateExpansionCards(readJson(`../assets/power-crystals-expansion-${wave}.json`)));
const catalog = createPlayableCatalog(fixed, { ordinary });

const decksById = obligationRecipes(catalog);

const sides = ['player', 'rival'];
const outcomes = { player: 0, rival: 0, draw: 0 };
const reasons = {};
const counts = Object.fromEntries(sides.map(id => [id, { bankPayments: 0, guardCancellations: 0, liquidations: 0, bankruptcies: 0 }]));
let queues = 0;
for (let index = 0; index < count; index++) {
  const matchSeed = (seed + index) >>> 0;
  const audit = createObligationAudit();
  const simulation = simulateMatch(matchSeed, { ...catalog, decksById }, audit.observe);
  let result = simulation.next();
  while (!result.done) result = simulation.next();
  assert(!result.value.failure, `Seed ${matchSeed}: ${result.value.failure}\n${result.value.trace?.join('\n') ?? ''}`);
  outcomes[result.value.winner ?? 'draw']++;
  reasons[result.value.reason] = (reasons[result.value.reason] ?? 0) + 1;
  const settlement = audit.result(result.value);
  for (const side of sides) {
    for (const [key, value] of Object.entries(settlement.counts[side])) counts[side][key] += value;
  }
  queues += settlement.queuedObligations;
}
console.log(JSON.stringify({ seed, matches: count, outcomes, reasons, queuedObligations: queues, counts }, null, 2));
