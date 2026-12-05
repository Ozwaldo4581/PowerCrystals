import { runExpansionSimulations } from './simulate-expansion.mjs';

runExpansionSimulations({
  wave: 'b',
  earlierWaves: ['a'],
  recipeCount: 4,
  copiesByKind: { creature: 28, item: 15, spell: 7 },
  defaultCount: 120,
  showCombatUsage: true,
});
