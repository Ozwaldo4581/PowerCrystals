import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { validateFixedDecks } from '../fixed-decks.js';
import { dealOpeningHands, expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { checkSpell, chooseTurnOrder, commitSpell, previewSpell } from '../rules.js';
import { applyStatus, getParticipantStatus, makeStatus } from '../shared-status.js';
import { createMatchAudit } from '../simulation-audit.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(read('Power_Crystals_Fixed_Decks.json'));
const expansions = ['a', 'b', 'c', 'd'].map(wave => validateExpansionCards(read(`assets/power-crystals-expansion-${wave}.json`)));
const { cardsById } = createPlayableCatalog(fixed, { ordinary: expansions.flat() });
const statusSpells = expansions.at(-1).filter(card => card.kind === 'spell');

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

function prepareScenario(card, actor) {
  const rng = seededRandom(20270701 + Number(card.id.slice(5)));
  const decksById = Object.fromEntries(Object.entries(fixed.decksById).map(([id, deck]) => [
    id, { ...deck, recipe: { ...deck.recipe, card_16: deck.recipe.card_16 - 1, [card.id]: 1 } },
  ]));
  const state = createInitialState();
  dealOpeningHands(state, decksById, rng);
  chooseTurnOrder(state, () => actor === 'player' ? 0 : 0.99, { decksById, shuffleRng: rng });
  const opponent = actor === 'player' ? 'rival' : 'player';
  const caster = state.participants[actor];
  const copies = [...caster.hand, ...caster.drawPile];
  const [spell] = copies.splice(copies.findIndex(copy => copy.cardId === card.id), 1);
  caster.hand = [spell, ...copies.splice(0, 4)];
  caster.drawPile = copies;
  caster.crystals = 500;
  applyStatus(state, makeStatus('drag', 'card_453', opponent, actor, state));
  for (const [id, owner, health, maxHealth] of [[1, actor, 20, 20], [3, opponent, 30, 30], [4, actor, 20, 30]]) {
    const [instance] = expandRecipe({ card_18: 1 });
    Object.assign(state.territories[id], { owner, level: 2, creature: { instance, attack: 20, health, maxHealth } });
    if (id !== 4) applyStatus(state, makeStatus('terrain-break', 'card_328', id, actor, state));
  }
  return { state, decksById, rng, caster, spell };
}

function checkResolution(state, card, quote, before) {
  if (quote.spell.family === 'status') {
    assert(quote.target.statusChanges.length > 0);
    for (const { scope, id, status } of quote.target.statusChanges) {
      if (scope === 'player') {
        const participant = state.participants[id];
        const previous = before.participants[id].statuses;
        const preserved = status ? previous.filter(item => item.identity !== status.identity) :
          previous.filter(item => !quote.target.removedStatuses.some(({ participant: target, status: removed }) =>
            target === id && removed.identity === item.identity));
        assert.deepEqual(participant.statuses, status ? [...preserved, status] : preserved);
        if (status) assert.equal(getParticipantStatus(participant, status.id).sourceCardId, card.id);
        continue;
      }
      const active = scope === 'area' ? state.areaStatuses[id] : state.territories[id].status;
      if (status) {
        assert.deepEqual(active, status);
        assert.equal(active.sourceCardId, card.id);
      } else assert(!active);
    }
  } else if (card.id === 'card_364') {
    assert.equal(state.territories[quote.target.id].creature, null);
    assert.equal(state.territories[quote.target.id].level, 1);
    assert(state.participants[quote.target.controller].hand.includes(quote.target.instance));
    assert.equal(state.destructionCount, 0);
  } else if (card.id === 'card_428') {
    assert.equal(state.territories[1].creature, null);
    assert.equal(state.territories[3].creature.health, 10);
    assert.equal(state.territories[4].creature.health, 20);
    assert.equal(state.destructionCount, 1);
  } else if (card.id === 'card_441') {
    assert.equal(state.territories[1].creature.health, 40);
    assert.equal(state.territories[3].creature.health, 40);
    assert.equal(state.territories[4].creature.maxHealth, 30);
  } else if (card.id === 'card_420') {
    assert.deepEqual(state.participants[state.activeParticipant].checkpoints, { A: true, B: true });
    assert.equal(state.participants[state.activeParticipant].lapsCompleted, 0);
  } else assert.fail(`Missing focused effect assertion for ${card.name}`);
}

for (const actor of ['player', 'rival']) {
  for (const card of statusSpells) {
    test(`${actor} casts ${card.name} from a seeded Increment 5 test deck`, () => {
      const { state, decksById, rng, caster, spell } = prepareScenario(card, actor);
      const before = JSON.stringify(state);
      const choice = checkSpell(state, actor, spell.instanceId, cardsById);
      assert(choice.ok, choice.reason);
      const target = choice.targets[Math.floor(rng() * choice.targets.length)];
      const quote = previewSpell(state, actor, spell.instanceId, target.id, cardsById);
      assert(quote.ok, quote.reason);
      assert.equal(JSON.stringify(state), before);
      const audit = createMatchAudit(cardsById);
      audit.observe(state);

      const result = commitSpell(state, actor, spell.instanceId, target.id, cardsById, quote, { decksById, rng, shuffleRng: rng });
      assert(result.ok, result.reason);
      assert.equal(caster.crystals, 500 - card.costCrystals);
      assert.equal(caster.hand.includes(spell), false);
      const returnsToDeck = Boolean(quote.spell.returnsToDeck);
      assert.equal(caster.spent.filter(copy => copy === spell).length, Number(!returnsToDeck));
      assert.equal(caster.drawPile.filter(copy => copy === spell).length, Number(returnsToDeck));
      assert.equal(state.log.filter(entry => entry.kind === 'spell' && entry.text.includes(` cast ${card.name} for`)).length, 1);
      checkResolution(state, card, quote, JSON.parse(before));
      audit.observe(state);

      const after = JSON.stringify(state);
      assert.equal(commitSpell(state, actor, spell.instanceId, target.id, cardsById, quote, { decksById, rng, shuffleRng: rng }).ok, false);
      assert.equal(JSON.stringify(state), after);
    });
  }
}
