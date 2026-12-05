import { runExpansionSimulations } from './simulate-expansion.mjs';

runExpansionSimulations({
  wave: 'e',
  earlierWaves: ['a', 'b', 'c', 'd'],
  recipeCount: 6,
  copiesByKind: { creature: 24, item: 8, spell: 18 },
  defaultCount: 240,
  showCombatUsage: true,
  showCommandUsage: true,
});
