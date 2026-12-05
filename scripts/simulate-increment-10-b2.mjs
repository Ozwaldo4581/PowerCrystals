import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runExpansionSimulations } from './simulate-expansion.mjs';

const { cards } = JSON.parse(readFileSync(new URL('../assets/power-crystals-expansion-i.json', import.meta.url), 'utf8'));
const effects = new Map(cards.map(({ id }) => [id, { player: {}, rival: {} }]));

function recordEffect(cardId, side, effect) {
  const counts = effects.get(cardId)?.[side];
  if (counts) counts[effect] = (counts[effect] ?? 0) + 1;
}

function observeBattle({ events, fighters }) {
  const triggered = events.filter(event => event.type === 'strike' && event.paidImmunity).map(event => ({
    payer: fighters[event.target].controller, cardId: event.paidImmunity.source.cardId,
    amount: event.paidImmunity.amount, role: event.role, attempt: event.attempt,
  }));
  const committed = events.filter(event => event.type === 'combat_obligation' && event.obligation.kind === 'combat-immunity')
    .map(({ obligation }) => ({
      payer: obligation.debtor, cardId: obligation.source.cardId, amount: obligation.amount,
      role: obligation.trigger.role, attempt: obligation.trigger.attempt,
    }));
  assert.deepEqual(committed, triggered, 'Each paid response must commit one ordered, frozen obligation.');

  const awardedDeaths = new Set();
  for (const [index, event] of events.entries()) {
    if (event.type === 'strike') {
      const { response, role, scrollPayload } = event;
      if (response?.source) recordEffect(response.source.cardId, response.source.controller, response.kind);
      if (scrollPayload?.status === 'sleep' && scrollPayload.applied) {
        recordEffect('card_307', fighters[role].controller, scrollPayload.reflected ? 'reflected Sleep' : 'applied Sleep');
      }
    } else if (event.type === 'timed_bounty') {
      const death = events[index - 1];
      const { controller } = fighters[event.role];
      assert(event.amount === 200 && event.role !== event.target && death?.type === 'death_checkpoint' &&
        death.role === event.target && death.source.actor === controller &&
        event.instanceId === fighters[event.target].instanceId && !awardedDeaths.has(event.instanceId),
      'Timed Bounty must pay 200 C once at its qualifying opposing destruction.');
      awardedDeaths.add(event.instanceId);
      recordEffect('card_394', controller, '200 C award');
    }
  }
}

runExpansionSimulations({
  wave: 'i',
  earlierWaves: [...'abcdefgh'],
  recipeCount: 3,
  copiesByKind: { creature: 24, item: 8, spell: 18 },
  additionCopies: 4,
  defaultCount: 240,
  showCombatUsage: true,
  showCardUsage: true,
  preferredFillerIds: [
    // Field Water and Air creatures and carry both numerical scrolls and physical attacks.
    'card_108', 'card_112', 'card_129', 'card_195', 'card_205', 'card_206', 'card_238', 'card_97', 'card_100', 'card_119',
    'card_274', 'card_277', 'card_271', 'card_288',
  ],
  observeBattle,
});

for (const { id, name } of cards) {
  const observed = Object.entries(effects.get(id)).map(([side, counts]) => {
    const description = Object.entries(counts).map(([effect, count]) => `${effect} ${count}`).join(', ');
    return `${side}: ${description || 'none'}`;
  });
  console.log(`${name} (${id}) effects · ${observed.join(' · ')}`);
}
