import { activeGlobalEffects } from '../deployed-effects.js';
import { entryStatusFor } from '../entry-actions.js';
import { runExpansionSimulations } from './simulate-expansion.mjs';

function observeEntryEffects(record) {
  const quickSources = new Map();
  let occupied = '';

  return (state, logIndex) => {
    const board = [];
    for (const { owner, creature, status } of Object.values(state.territories)) {
      if (!creature) continue;
      const { cardId, instanceId } = creature.instance;
      board.push(instanceId);
      quickSources.set(instanceId, cardId);
      if (status && entryStatusFor(cardId) === status.id && status.sourceCardId === cardId && status.appliedBy === owner) {
        record(cardId, 'entryStatus', owner);
      }
    }
    const snapshot = board.join(',');
    if (snapshot !== occupied) {
      occupied = snapshot;
      for (const effect of activeGlobalEffects(state)) {
        for (const source of effect.sources) record(source.cardId, 'globalSource', source.controller);
      }
    }
    for (; logIndex < state.log.length; logIndex++) {
      const entry = state.log[logIndex];
      const event = entry.quickAction ? 'quickUsed' : entry.quickActionEvent === 'granted' ? 'quickGranted' :
        entry.quickActionEvent === 'declined' ? 'quickDeclined' : null;
      if (event) record(quickSources.get(entry.instanceId), event, entry.actor);
    }
  };
}

runExpansionSimulations({
  wave: 'f',
  earlierWaves: ['a', 'b', 'c', 'd', 'e'],
  recipeCount: 6,
  copiesByKind: { creature: 24, item: 8, spell: 18 },
  additionCopies: 2,
  defaultCount: 240,
  showCombatUsage: true,
  showCommandUsage: true,
  observeEntryEffects,
});
