import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FIRST_SIMULATION_SEED, simulateMatch } from '../match-simulation.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';

const sides = ['player', 'rival'];
const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const loadExpansion = wave => validateExpansionCards(readJson(`../assets/power-crystals-expansion-${wave}.json`));

// Assign every new ID to one recipe per kind. Fill the remaining slots with
// earlier cards, and verify each template independently of the shipped decks.
function createRecipe(index, recipeCount, additions, fillerCards, copiesByKind, additionCopies) {
  const recipe = {};
  for (const [kind, target] of Object.entries(copiesByKind)) {
    const assigned = additions.filter(card => card.kind === kind).filter((_, position) => position % recipeCount === index);
    const filler = fillerCards.filter(card => card.kind === kind);
    const assignedCopies = assigned.length * additionCopies;
    assert(assignedCopies <= target && assignedCopies + filler.length * 4 >= target);
    for (const { id } of assigned) recipe[id] = additionCopies;
    for (let slot = assignedCopies; slot < target; slot++) {
      const { id } = filler[(slot - assignedCopies) % filler.length];
      recipe[id] = (recipe[id] ?? 0) + 1;
    }
  }
  assert.equal(Object.values(recipe).reduce((total, copies) => total + copies, 0), 50);
  assert(Object.values(recipe).every(copies => copies <= 4));
  return Object.freeze(recipe);
}

function createCoverage(additions, observeEntryEffects, observeBattle) {
  const usage = Object.fromEntries(additions.map(({ id, kind }) => [id, {
    kind, drawn: new Set(), played: new Set(), fought: new Set(), equipped: new Set(), activated: new Set(), moved: new Set(),
    entryStatus: new Set(), globalSource: new Set(), quickGranted: new Set(), quickUsed: new Set(), quickDeclined: new Set(),
  }]));
  const spellIds = new Map(additions.filter(card => card.kind === 'spell').map(({ id, name }) => [name, id]));
  const creatureIds = new Map(additions.filter(card => card.kind === 'creature').map(({ id, name }) => [name, id]));

  function observeMatch() {
    let battleIndex = 0;
    let logIndex = 0;
    const record = (id, field, side) => usage[id]?.[field].add(side);
    const observeEntry = observeEntryEffects?.(record);
    return state => {
      for (const side of sides) {
        for (const copy of state.participants[side].hand) record(copy.cardId, 'drawn', side);
      }
      for (const tile of Object.values(state.territories)) {
        if (tile.creature) record(tile.creature.instance.cardId, 'played', tile.owner);
      }
      observeEntry?.(state, logIndex);
      for (; battleIndex < state.battleHistory.length; battleIndex++) {
        const battle = state.battleHistory[battleIndex];
        observeBattle?.(battle, state);
        const commitments = battle.events.find(event => event.type === 'equipment_reveal')?.equipmentCommitments;
        for (const { cardId, controller } of commitments ?? []) {
          record(cardId, 'played', controller);
          record(cardId, 'equipped', controller);
        }
        for (const fighter of Object.values(battle.fighters)) {
          record(fighter.cardId, 'played', fighter.controller);
          record(fighter.cardId, 'fought', fighter.controller);
        }
      }
      for (; logIndex < state.log.length; logIndex++) {
        const entry = state.log[logIndex];
        const cast = entry.kind === 'spell' && /^(Player|Rival) cast (.+) for \d+ C(?: and \d+ discard\(s\))? →/.exec(entry.text);
        if (cast) record(spellIds.get(cast[2]), 'played', cast[1].toLowerCase());
        const activation = (entry.kind === 'command' || entry.kind === 'combat') &&
          /^(Player|Rival) activated (.+?) (?:at space \d+|to move from space \d+)/.exec(entry.text);
        if (activation) record(creatureIds.get(activation[2]), 'activated', activation[1].toLowerCase());
        const movement = (entry.kind === 'command' || entry.kind === 'combat') &&
          /^(Player|Rival) (?:moved|sent) (.+?) from space \d+/.exec(entry.text);
        if (movement) record(creatureIds.get(movement[2]), 'moved', movement[1].toLowerCase());
      }
    };
  }

  function print(field, kind) {
    const entries = Object.entries(usage).filter(([, value]) => kind === undefined || value.kind === kind);
    const recorded = entries.filter(([, value]) => value[field].size);
    const bothSides = recorded.filter(([, value]) => value[field].size === sides.length);
    const missing = entries.filter(([, value]) => !value[field].size);
    const oneSide = recorded.filter(([, value]) => value[field].size === 1);
    console.log(`${recorded.length}/${entries.length} additions ${field}, ${bothSides.length} by both sides.`);
    if (missing.length) console.log(`Missing ${field} coverage: ${missing.map(([id]) => id).join(', ')}.`);
    if (oneSide.length) console.log(`One side only: ${oneSide.map(([id, value]) => `${id} (${[...value[field]].join()})`).join(', ')}.`);
  }

  function printCommands() {
    const labels = { activated: 'activated', moved: 'moved', entryStatus: 'applied entry Status with',
      globalSource: 'deployed as a global source', quickGranted: 'received a Quick action from',
      quickUsed: 'used a Quick action from', quickDeclined: 'declined a Quick action from' };
    for (const side of sides) {
      const name = side === 'player' ? 'Player' : 'Rival';
      for (const action of ['activated', 'moved', ...(observeEntryEffects ?
        ['entryStatus', 'globalSource', 'quickGranted', 'quickUsed', 'quickDeclined'] : [])]) {
        const ids = Object.entries(usage).filter(([, value]) => value[action].has(side)).map(([id]) => id);
        console.log(`${name} ${labels[action]} ${ids.length} added creature cards${ids.length ? ` (${ids.join(', ')})` : ''}.`);
      }
    }
  }

  function printCardUsage() {
    for (const [id, value] of Object.entries(usage)) {
      const observed = sides.map(side => {
        const fields = ['drawn', 'played', 'fought', 'equipped'].filter(field => value[field].has(side));
        return `${side}: ${fields.join(', ') || 'none'}`;
      });
      console.log(`${id} · ${observed.join(' · ')}`);
    }
  }

  return { observeMatch, print, printCommands, printCardUsage };
}

export function runExpansionSimulations({ wave, earlierWaves = [], recipeCount, copiesByKind, defaultCount = 100,
  showCombatUsage = false, showCommandUsage = false, showCardUsage = false, additionCopies = 1,
  preferredFillerIds = [], includeMirrorPairings = false, observeEntryEffects, observeBattle }) {
  const seed = Number(process.argv[2] ?? FIRST_SIMULATION_SEED);
  const count = Number(process.argv[3] ?? defaultCount);
  assert(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'Expected a 32-bit unsigned start seed.');
  assert(Number.isSafeInteger(count) && count > 0, 'Expected a positive number of matches.');

  const fixed = validateFixedDecks(readJson('../Power_Crystals_Fixed_Decks.json'));
  const earlier = earlierWaves.flatMap(loadExpansion);
  const additions = loadExpansion(wave);
  const catalog = createPlayableCatalog(fixed, { ordinary: [...earlier, ...additions] });
  const fillerById = new Map([...Object.values(fixed.cardsById), ...earlier].map(card => [card.id, card]));
  const preferred = preferredFillerIds.map(id => {
    assert(fillerById.has(id), `Unknown or duplicate preferred filler card: ${id}.`);
    const card = fillerById.get(id);
    fillerById.delete(id);
    return card;
  });
  const fillerCards = [...preferred, ...fillerById.values()];
  const recipes = Array.from({ length: recipeCount }, (_, index) =>
    createRecipe(index, recipeCount, additions, fillerCards, copiesByKind, additionCopies));
  assert(additions.every(({ id }) => recipes.some(recipe => Object.hasOwn(recipe, id))));
  // Every recipe faces every other and appears on both sides.
  const pairings = Array.from({ length: recipeCount - 1 }, (_, offset) =>
    recipes.map((recipe, index) => [recipe, recipes[(index + offset + 1) % recipeCount]])).flat();
  if (includeMirrorPairings) pairings.push(...recipes.map(recipe => [recipe, recipe]));
  const coverage = createCoverage(additions, observeEntryEffects, observeBattle);
  const outcomes = { player: 0, rival: 0, draw: 0 };
  const endings = {};
  let completed = 0;
  for (let match = 0; match < count; match++) {
    const [player, rival] = pairings[match % pairings.length];
    const decksById = {
      starter_fire_earth: { ...fixed.decksById.starter_fire_earth, recipe: player },
      rival_fixed: { ...fixed.decksById.rival_fixed, recipe: rival },
    };
    const matchSeed = (seed + match) >>> 0;
    const simulation = simulateMatch(matchSeed, { ...catalog, decksById }, coverage.observeMatch());
    let step = simulation.next();
    while (!step.done) step = simulation.next();
    if (step.value.failure) {
      console.error(`Seed ${matchSeed}: ${step.value.failure}\n${step.value.trace.join('\n')}`);
      process.exitCode = 1;
      continue;
    }
    completed++;
    outcomes[step.value.winner ?? 'draw']++;
    endings[step.value.reason] = (endings[step.value.reason] ?? 0) + 1;
  }

  console.log(`${completed}/${count} expansion-deck simulations completed from seed ${seed}.`);
  console.log(`Player ${outcomes.player}, Rival ${outcomes.rival}, draw ${outcomes.draw}.`);
  console.log(`Ending reasons: ${Object.entries(endings).map(([reason, total]) => `${reason} ${total}`).join(', ')}.`);
  coverage.print('drawn');
  coverage.print('played');
  if (showCombatUsage) {
    coverage.print('fought', 'creature');
    coverage.print('equipped', 'item');
  }
  if (showCommandUsage) coverage.printCommands();
  if (showCardUsage) coverage.printCardUsage();
}
