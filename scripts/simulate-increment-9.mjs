import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateFixedDecks } from '../fixed-decks.js';
import { FIRST_SIMULATION_SEED, simulateMatch } from '../match-simulation.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';

const seed = Number(process.argv[2] ?? FIRST_SIMULATION_SEED);
const count = Number(process.argv[3] ?? 24);
assert(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'Expected a 32-bit unsigned seed.');
assert(Number.isSafeInteger(count) && count > 0, 'Expected a positive match count.');

const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(readJson('../Power_Crystals_Fixed_Decks.json'));
const ordinary = Array.from('abcdefg').flatMap(wave =>
  validateExpansionCards(readJson(`../assets/power-crystals-expansion-${wave}.json`)));
const catalog = createPlayableCatalog(fixed, { ordinary });

const spellRecipes = {
  starter_fire_earth: { card_329: 3, card_345: 2, card_354: 3, card_417: 4, card_443: 1 },
  rival_fixed: { card_329: 2, card_345: 1, card_354: 2, card_417: 2, card_443: 1 },
};
const decksById = Object.fromEntries(Object.entries(fixed.decksById).map(([id, deck]) => {
  const nonSpells = Object.entries(deck.recipe).filter(([cardId]) => catalog.cardsById[cardId].kind !== 'spell');
  const recipe = { ...Object.fromEntries(nonSpells), ...spellRecipes[id] };
  assert.equal(Object.values(recipe).reduce((total, quantity) => total + quantity, 0), 50);
  return [id, { ...deck, recipe }];
}));

const sides = ['player', 'rival'];
const outcomes = { player: 0, rival: 0, draw: 0 };
const reasons = {};
const counts = Object.fromEntries(sides.map(id => [id, { bankPayments: 0, guardCancellations: 0, liquidations: 0, bankruptcies: 0 }]));
let queues = 0;
for (let index = 0; index < count; index++) {
  let logIndex = 0;
  const queued = new Set();
  const matchSeed = (seed + index) >>> 0;
  const simulation = simulateMatch(matchSeed, { ...catalog, decksById }, state => {
    for (const obligation of state.pendingObligations) queued.add(obligation.id);
    for (; logIndex < state.log.length; logIndex++) {
      const { kind, text } = state.log[logIndex];
      const side = /^(Player|Rival)\b/.exec(text)?.[1].toLowerCase();
      if (kind === 'debt' && / paid \d+ C to the bank for /.test(text)) counts[side].bankPayments++;
      if (kind === 'spell' && text.includes('Spell Guard negated the effect.')) counts[side].guardCancellations++;
    }
  });
  let result = simulation.next();
  while (!result.done) result = simulation.next();
  assert(!result.value.failure, `Seed ${matchSeed}: ${result.value.failure}\n${result.value.trace?.join('\n') ?? ''}`);
  outcomes[result.value.winner ?? 'draw']++;
  reasons[result.value.reason] = (reasons[result.value.reason] ?? 0) + 1;
  for (const id of sides) {
    counts[id].liquidations += result.value.stats[id].liquidations;
    counts[id].bankruptcies += result.value.stats[id].bankruptcies;
  }
  queues += queued.size;
}
console.log(JSON.stringify({ seed, matches: count, outcomes, reasons, queuedObligations: queues, counts }, null, 2));
