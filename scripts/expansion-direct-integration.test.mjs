import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { destroyBoardCreature } from '../destruction.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { makeMovementStatus } from '../movement-status.js';
import { dealOpeningHands, expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { checkSpell, chooseTurnOrder, commitSpell, PHASES, previewSpell } from '../rules.js';
import { createSession } from '../session.js';
import { createMatchAudit } from '../simulation-audit.js';
import { createInitialState } from '../state.js';

const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(await readJson('../Power_Crystals_Fixed_Decks.json'));
const expansions = await Promise.all(['a', 'b', 'c'].map(wave => readJson(`../assets/power-crystals-expansion-${wave}.json`)));
const catalog = createPlayableCatalog(fixed, { ordinary: expansions.flatMap(validateExpansionCards) });

function startWithSpell(t, cardId) {
  const queue = [];
  let state;
  const game = createSession({
    ...catalog,
    rng: () => 0,
    shuffleRng: () => 0,
    schedule: work => queue.push(work),
    render: next => { state = next; },
  });
  t.after(() => game.stop());
  game.start();
  assert.equal(state.activeParticipant, 'player');
  const [spell] = expandRecipe({ [cardId]: 1 });
  state.participants.player.hand = [spell];
  return { game, state, spell, queue };
}

test('Windfall resolves the off-turn Rival overflow and resumes the original Player move once', t => {
  const { game, state, spell, queue } = startWithSpell(t, 'card_379');
  const { player, rival } = state.participants;
  rival.hand = expandRecipe({ card_16: 6 });
  const [drawn] = expandRecipe({ card_195: 1 });
  rival.drawPile = [drawn];
  let completed = 0;
  const quote = game.previewSpell(spell.instanceId, 'rival');
  assert.equal(quote.ok, true);
  assert.equal(game.confirmSpell(quote, () => completed++), true);
  assert.equal(game.confirmSpell(quote), false);
  assert.equal(completed, 1);
  assert.equal(queue.length, 0);
  assert.equal(state.activeParticipant, 'player');
  assert.equal(state.phase, PHASES.MOVE);
  assert.equal(state.pendingDiscard, null);
  assert.deepEqual([player.crystals, rival.crystals], [150, 300]);
  assert.deepEqual(player.spent, [spell]);
  assert.equal(rival.drawPile.length, 0);
  assert.equal(rival.hand.length, 6);
  assert.equal(rival.spent.length, 1);
  assert.equal([...rival.hand, ...rival.spent].filter(copy => copy === drawn).length, 1);
  assert.equal(state.log.filter(entry => entry.kind === 'discard' && entry.text.startsWith('Rival')).length, 1);
  assert.equal(game.roll(), true);
});

test('Market Tax resolves the Player sale and off-turn Rival liquidation before opening movement', t => {
  const { game, state, spell, queue } = startWithSpell(t, 'card_354');
  const { player, rival } = state.participants;
  player.crystals = catalog.cardsById[spell.cardId].costCrystals;
  player.shares.Fire = 3;
  rival.crystals = 0;
  rival.shares.Water = 3;
  let completed = 0;
  const quote = game.previewSpell(spell.instanceId, 'area');
  assert.equal(quote.ok, true);
  assert.equal(game.confirmSpell(quote, () => completed++), true);
  assert.equal(state.phase, PHASES.PENDING_DEBT);
  assert.equal(state.tollObligation.debtor, 'player');
  assert.equal(state.tollObligation.remaining, 15);
  assert.equal(game.roll(), false);
  const sale = game.previewDebtShareSale('Fire', 1);
  assert.equal(sale.ok, true);
  assert.equal(game.confirmRelease(sale), true);
  assert.equal(game.confirmRelease(sale), false);
  assert.equal(state.tollObligation.debtor, 'rival');
  assert.equal(state.tollObligation.remaining, 15);
  assert.equal(state.activeParticipant, 'player');
  assert.equal(completed, 0);
  assert.equal(game.roll(), false);

  assert.equal(queue.length, 1);
  queue.shift()();
  assert.equal(state.spellDebtQueue, null);
  assert.equal(state.tollObligation, null);
  assert.equal(state.activeParticipant, 'player');
  assert.equal(state.phase, PHASES.MOVE);
  assert.equal(completed, 1);
  assert.equal(player.shares.Fire, 2);
  assert.equal(rival.shares.Water, 2);
  assert.equal(player.crystals, 0);
  assert.equal(rival.crystals, 0);
  assert.deepEqual(player.spent, [spell]);
  assert.deepEqual(state.log.filter(entry => entry.kind === 'debt' && /paid .*Market Tax/.test(entry.text)).map(entry => entry.text),
    ['Player paid 15 C to the bank for Market Tax.', 'Rival paid 15 C to the bank for Market Tax.']);
  assert.equal(game.roll(), true);
});

function seededSamples(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

const scenarioCreatures = {
  player: [[3, 'card_189'], [4, 'card_206'], [7, 'card_131'], [8, 'card_245'], [10, 'card_72'], [11, 'card_129']],
  rival: [[9, 'card_246'], [13, 'card_16'], [14, 'card_195'], [15, 'card_87'], [17, 'card_189'], [20, 'card_72'], [21, 'card_108']],
};

function prepareSeededSpell(cardId, actor) {
  const { cardsById } = catalog;
  const decksById = Object.fromEntries(Object.entries(fixed.decksById).map(([id, deck]) => [
    id, { ...deck, recipe: Object.freeze({ ...deck.recipe, card_16: deck.recipe.card_16 - 1, [cardId]: 1 }) },
  ]));
  const state = createInitialState();
  const rng = seededSamples(0x342a550 + Number(cardId.slice(5)));
  dealOpeningHands(state, decksById, rng);
  chooseTurnOrder(state, () => actor === 'player' ? 0 : 0.99, { decksById, shuffleRng: rng });

  for (const [id, participant] of Object.entries(state.participants)) {
    const copies = [...participant.hand, ...participant.drawPile];
    participant.hand = [cardId, 'card_16', 'card_286', 'card_409'].map(id => {
      const index = copies.findIndex(copy => copy.cardId === id);
      assert.notEqual(index, -1);
      return copies.splice(index, 1)[0];
    });
    participant.drawPile = copies;
    participant.position = id === 'player' ? 1 : 5;
    participant.crystals = 500;
    Object.assign(participant.shares, { Fire: 3, Water: 7, Earth: 5, Air: 11 });
    participant.statuses = [makeMovementStatus('sprint', 'card_384', id, actor, state.round, state.phase)];
    for (const [spaceId, creatureId] of scenarioCreatures[id]) {
      const definition = cardsById[creatureId];
      const [instance] = expandRecipe({ [creatureId]: 1 });
      Object.assign(state.territories[spaceId], {
        owner: id, level: 1 + spaceId % 5, creature: {
          instance, attack: definition.attack, health: 10 + spaceId % 5 * 10, maxHealth: 70,
        },
      });
    }
  }
  const [priorDeath] = expandRecipe({ card_18: 1 });
  Object.assign(state.territories[19], { owner: 'player', creature: { instance: priorDeath, attack: 20, health: 10, maxHealth: 10 } });
  destroyBoardCreature(state, 19, { actor: 'rival', cardId: 'card_409' });
  return { state, decksById, rng, instance: state.participants[actor].hand[0] };
}

const directSpells = validateExpansionCards(expansions[2]).filter(card => card.kind === 'spell');
for (const actor of ['player', 'rival']) {
  test(`Every direct spell commits from a seeded ${actor} verification deck with legal exact choices`, async t => {
    const { cardsById } = catalog;
    for (const card of directSpells) {
      await t.test(`${card.name} (${card.id})`, () => {
        const { state, decksById, instance, rng } = prepareSeededSpell(card.id, actor);
        const before = JSON.stringify(state);
        const initial = checkSpell(state, actor, instance.instanceId, cardsById);
        assert.equal(initial.ok, true, initial.reason);
        const payment = initial.discardOptions.slice(0, initial.discardCount);
        const discardInstanceIds = payment.map(copy => copy.instanceId);
        const available = checkSpell(state, actor, instance.instanceId, cardsById, discardInstanceIds);
        assert.equal(available.ok, true, available.reason);
        const target = available.targets[Math.floor(rng() * available.targets.length)];
        const quote = previewSpell(state, actor, instance.instanceId, target.id, cardsById, discardInstanceIds);
        assert.equal(quote.ok, true, quote.reason);
        assert.equal(JSON.stringify(state), before);

        const audit = createMatchAudit(cardsById);
        audit.observe(state);
        const result = commitSpell(state, actor, instance.instanceId, target.id, cardsById, quote, { decksById, rng, shuffleRng: rng });
        assert.equal(result.ok, true, result.reason);
        for (const copy of [instance, ...payment]) {
          assert.equal(state.participants[actor].spent.filter(spent => spent === copy).length, 1);
        }
        assert.equal(state.log.filter(entry => entry.kind === 'spell' && entry.text.includes(` cast ${card.name} for`)).length, 1);
        audit.observe(state);
        const after = JSON.stringify(state);
        assert.equal(commitSpell(state, actor, instance.instanceId, target.id, cardsById, quote, { decksById, rng, shuffleRng: rng }).ok, false);
        assert.equal(JSON.stringify(state), after);
      });
    }
  });
}
