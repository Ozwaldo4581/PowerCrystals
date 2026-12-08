import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { MAP, SPACE_TYPES } from '../config.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { commitMatchSetupToken, flipMatchSetupCoin, getPublicSetup, SETUP_TOKENS, startMatchSetup } from '../prematch.js';
import { chooseSetupToken, rankSetupTokens } from '../rival-setup.js';
import { emptyHoldings, SHARE_ELEMENTS } from '../shares.js';
import { createInitialState } from '../state.js';

const allTokens = Object.values(SETUP_TOKENS).filter(token => token.id !== 'd4' && !token.jumpElement);
const firstTokens = allTokens.filter(token => !token.secondOnly);
const openLayout = SHARE_ELEMENTS.flatMap(element => Array(5).fill(element));
const ordinaryIds = MAP.spaces.filter(space => !SPACE_TYPES[space.type].special).map(space => space.id);

function publicBoard(layout = openLayout, { first = false, protectedElement = null } = {}) {
  const counts = emptyHoldings();
  const territories = Object.fromEntries(ordinaryIds.map((id, index) => {
    const element = layout[index];
    counts[element]++;
    return [id, Object.freeze({ element, baseValue: 100, level: 1 })];
  }));
  return Object.freeze({ actor: 'rival', firstParticipant: first ? 'player' : 'rival', protectedElement,
    counts: Object.freeze(counts), territories: Object.freeze(territories),
    legalTokens: Object.freeze(first ? firstTokens : allTokens) });
}

const creature = fields => Object.freeze({ kind: 'creature', name: 'Test Creature', costCrystals: 40, forbiddenTerrains: [], ...fields });
const ownRecipe = Object.freeze({ fixture: 50 });
const fireCards = Object.freeze({ fixture: creature({ element: 'Fire', forbiddenTerrains: ['Water'] }) });
const neutralCards = Object.freeze({ fixture: creature({ element: 'Neutral' }) });
const score = (setup, cards, id) => rankSetupTokens(setup, ownRecipe, cards).find(entry => entry.id === id)?.score;

test('the Rival places the strongest affinity token from a specialized recipe', () => {
  for (const placement of [{ first: true }, { first: false }]) {
    const setup = publicBoard(openLayout, placement);
    const best = chooseSetupToken(setup, ownRecipe, fireCards);
    assert.equal(best, 'fire');
    assert(setup.legalTokens.some(token => token.id === best));
    assert(score(setup, fireCards, 'fire') > score(setup, fireCards, 'skip'));
    if (placement.first) assert.equal(score(setup, fireCards, 'reroll'), undefined);
  }
});

test('both affinities score and repeated ownership requirements improve preferred terrain value', () => {
  const setup = publicBoard();
  const dual = { fixture: creature({ affinities: ['Fire', 'Earth'] }) };
  assert(score(setup, dual, 'fire') > score(setup, dual, 'water'));
  assert(score(setup, dual, 'earth') > score(setup, dual, 'air'));

  const requiresEarth = { fixture: creature({ affinities: ['Fire', 'Earth'], summonRequirements: { ownedTerrains: ['Earth', 'Earth'], discardCount: 0 } }) };
  assert(score(setup, requiresEarth, 'earth') > score(setup, requiresEarth, 'fire'));
});

test('guaranteed crystals win when the board offers no improvement, with deterministic tie ordering', () => {
  const setup = publicBoard();
  const reversed = { ...setup, legalTokens: [...setup.legalTokens].reverse() };
  const ranking = rankSetupTokens(setup, ownRecipe, neutralCards);
  assert.deepEqual(ranking, rankSetupTokens(reversed, ownRecipe, neutralCards));
  assert.deepEqual(ranking, [{ id: 'skip', score: 50 }, ...['fire', 'water', 'earth', 'air', 'reroll'].map(id => ({ id, score: 0 }))]);
  assert.equal(chooseSetupToken(setup, ownRecipe, neutralCards), 'skip');
});

test('elemental scoring omits every protected source and leaves the live board untouched', () => {
  const layout = [...openLayout];
  layout[5] = 'Fire'; // First placer converted one Water to Fire.
  const setup = publicBoard(layout, { protectedElement: 'Fire' });
  const before = structuredClone(setup);
  assert(score(setup, fireCards, 'earth') > score({ ...setup, protectedElement: null }, fireCards, 'earth'));
  assert.deepEqual(setup, before);
});

test('reroll values the public first-roll arrangement through exact uniform marginal probabilities', () => {
  const waterAtBase = ['Water', 'Earth', 'Air', 'Fire'].flatMap(element => Array(5).fill(element));
  const setup = publicBoard(waterAtBase);
  const cards = { fixture: creature({ element: 'Neutral', forbiddenTerrains: ['Water'] }) };
  // The initial five ordinary landing positions are forbidden. After reroll, each is
  // legal with probability 15/20. The sixth die endpoint is always Checkpoint A.
  assert.equal(score(setup, cards, 'reroll'), 75);
  assert.equal(chooseSetupToken(setup, ownRecipe, cards), 'reroll');
  assert(score(publicBoard(), cards, 'reroll') < 0);
});

test('Rival policy remains deterministic without future outcomes or access to private match capabilities', t => {
  const setup = publicBoard();
  const allowed = new Set(['actor', 'firstParticipant', 'counts', 'territories', 'protectedElement', 'legalTokens']);
  const projection = new Proxy(setup, { get(target, key) {
    assert(allowed.has(key), `attempt to access ${String(key)} beyond the public setup projection`);
    return target[key];
  } });
  t.mock.method(Math, 'random', () => assert.fail('setup evaluation must never sample randomness'));
  const ranking = rankSetupTokens(projection, ownRecipe, fireCards);
  assert.deepEqual(rankSetupTokens(projection, ownRecipe, fireCards), ranking);
  assert.equal(chooseSetupToken(projection, ownRecipe, fireCards), ranking[0].id);
});

test('the production recipe commits a legal choice as either placer with the shared setup rules', async () => {
  const fixed = JSON.parse(await readFile(new URL('../Power_Crystals_Fixed_Decks.json', import.meta.url), 'utf8'));
  const { decksById, cardsById } = validateFixedDecks(fixed);
  const { recipe } = decksById.rival_fixed;
  for (const firstChoice of [null, 'fire', 'water', 'earth', 'air', 'skip']) {
    const state = createInitialState();
    const rng = () => 0;
    assert(startMatchSetup(state, rng).ok);
    assert(flipMatchSetupCoin(state, state.matchId, () => firstChoice ? 0.75 : 0).ok);
    if (firstChoice) assert(commitMatchSetupToken(state, state.matchId, 'player', firstChoice, rng).ok);
    const setup = getPublicSetup(state);
    assert.equal(setup.actor, 'rival');
    const selected = chooseSetupToken(setup, recipe, cardsById);
    assert(setup.legalTokens.some(token => token.id === selected));
    assert.deepEqual(getPublicSetup(state), setup);
    const committed = commitMatchSetupToken(state, setup.id, 'rival', selected, rng);
    assert(committed.ok);
    assert.equal(committed.outcome.tokenId, selected);
  }
});
