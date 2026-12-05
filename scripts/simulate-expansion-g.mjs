import { readFileSync } from 'node:fs';
import { runExpansionSimulations } from './simulate-expansion.mjs';

const { cards } = JSON.parse(readFileSync(new URL('../assets/power-crystals-expansion-g.json', import.meta.url), 'utf8'));
const addedIds = new Set(cards.map(card => card.id));
const sources = { player: new Set(), rival: new Set() };
const hostileEffects = { poison: { player: 0, rival: 0 }, hunger_curse: { player: 0, rival: 0 }, death_sentence: { player: 0, rival: 0 } };

function observeBattle({ events, fighters }) {
  for (const { type, role, sourceCardId, reason, dealt, count, lethal } of events) {
    if (!addedIds.has(sourceCardId)) continue;
    const side = fighters[role].controller;
    // A hostile status can have been applied by a third-party spell; its event role is the recipient.
    if (Object.hasOwn(hostileEffects, type) && (dealt ?? count ?? Number(lethal)) > 0) {
      hostileEffects[type][side]++;
    } else if (!reason && ['hit_effect', 'after_combat', 'equipment_self_destruction'].includes(type)) {
      sources[side].add(sourceCardId);
    }
  }
}

runExpansionSimulations({
  wave: 'g',
  earlierWaves: ['a', 'b', 'c', 'd', 'e', 'f'],
  recipeCount: 6,
  copiesByKind: { creature: 24, item: 8, spell: 18 },
  additionCopies: 2,
  defaultCount: 240,
  showCombatUsage: true,
  showCommandUsage: true,
  observeBattle,
});

for (const [side, ids] of Object.entries(sources)) {
  const ordered = [...ids].sort((left, right) => Number(left.slice(5)) - Number(right.slice(5)));
  console.log(`${side} produced direct follow-up events from ${ordered.length} additions: ${ordered.join(', ')}.`);
}
for (const [effect, { player, rival }] of Object.entries(hostileEffects)) {
  console.log(`${effect} affected Player combatants ${player} times and Rival combatants ${rival} times.`);
}
