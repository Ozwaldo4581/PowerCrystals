import { runExpansionSimulations } from './simulate-expansion.mjs';

runExpansionSimulations({
  wave: 'd',
  earlierWaves: ['a', 'b', 'c'],
  recipeCount: 6,
  copiesByKind: { creature: 24, item: 8, spell: 18 },
  defaultCount: 240,
  showCombatUsage: true,
});
