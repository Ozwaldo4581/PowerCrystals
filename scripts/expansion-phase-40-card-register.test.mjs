import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { cardRulesText, equipmentUseLabel } from '../phase-40-card-text.js';

test('the Phase 40 register gives every card one disposition and matches live copy', async () => {
  const [master, fixed, register] = await Promise.all([
    readFile(new URL('../docs/catalog/cards.json', import.meta.url), 'utf8').then(JSON.parse),
    readFile(new URL('../Power_Crystals_Fixed_Decks.json', import.meta.url), 'utf8').then(JSON.parse),
    readFile(new URL('../docs/PHASE_40_CARD_REGISTER.md', import.meta.url), 'utf8'),
  ]);
  const cards = new Map(master.cards.map(card => [card.id, card]));
  const deckCopies = id => fixed.decks.map(deck => deck.recipe[id] ?? 0).join('/');
  const classified = new Set();
  for (const line of register.split('\n')) {
    if (!line.startsWith('| `card_')) continue;
    const [, stableCard, copies, disposition, previous, ruling, owner, example] =
      line.split(/(?<!\\)\|/).map(cell => cell.trim().replaceAll('\\|', '|'));
    const id = stableCard.match(/`(card_\d+(?:_\d+)?)`/)?.[1];
    const card = cards.get(id);
    assert(card && !classified.has(id), `${id}: unknown or repeated card`);
    classified.add(id);
    assert.equal(stableCard, `\`${id}\` · ${card.name} · ${card.rarity}`);
    assert.equal(copies, deckCopies(id), `${id}: fixed recipe counts`);
    assert.equal(previous, card.printedText, `${id}: historical printed text`);
    assert.ok(ruling && owner && example, `${id}: ruling, owner and acceptance case`);
    assert.equal(cardRulesText(card, false), card.printedText, `${id}: historical display`);
    if (disposition === 'Direct') {
      const currentRuling = ruling.replace(/^Quick action: after a qualifying hand entry, you may immediately improve or change the new creature’s territory if legal\. This uses the local Quick opportunity\./, 'Quick Action');
      assert.equal(cardRulesText(card), currentRuling, `${id}: current display`);
    }
    else {
      assert.equal(disposition, 'Shared', `${id}: disposition`);
      assert.equal(cardRulesText(card), card.printedText, `${id}: shared rule preserves card text`);
    }
  }
  const unaffected = register.split('## Reviewed with no card-specific interaction')[1];
  assert.ok(unaffected, 'register lists reviewed cards');
  for (const [, id] of unaffected.matchAll(/`(card_\d+(?:_\d+)?)`/g)) {
    assert(cards.has(id) && !classified.has(id), `${id}: unknown or repeated card`);
    classified.add(id);
    assert.equal(cardRulesText(cards.get(id)), cards.get(id).printedText);
  }
  assert.deepEqual(classified, new Set(cards.keys()));
});

test('current item descriptions distinguish Scroll play from field attachment', () => {
  assert.equal(equipmentUseLabel({ itemType: 'Scroll' }), 'One fresh battle play');
  assert.match(equipmentUseLabel({ itemType: 'Armor' }), /Attach after movement/);
});
