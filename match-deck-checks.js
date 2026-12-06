import { createCheckReport } from './check-report.js';
import { loadFixedDecks } from './fixed-decks.js';
import { createProfile, saveDeck, selectDeck, STARTER_DECK_ID } from './profile.js';
import { resolveSelectedDeck, matchDecks } from './match-deck.js';
import { createSession } from './session.js';
import { createInitialState } from './state.js';
import { dealOpeningHands } from './opening-deal.js';
import { chooseTurnOrder } from './rules.js';

const { check, assert, equal, finish, fail } = createCheckReport();
const tally = copies => copies.reduce((out, c) => { out[c.cardId] = (out[c.cardId] ?? 0) + 1; return out; }, {});
const sorted = obj => Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b)));
const seeded = seed => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

function run({ cardsById, decksById }) {
  const rivalRecipe = sorted({ ...decksById.rival_fixed.recipe });
  // A newly constructed legal deck that differs from the Starter recipe.
  let profile = createProfile(decksById);
  profile.collection = { ...profile.collection, card_108: 3, card_16: (profile.collection.card_16 ?? 0) + 2 };
  const custom = { ...profile.decks[STARTER_DECK_ID].cards };
  let removed = 0;
  for (const id of Object.keys(custom)) {
    if (removed >= 5) break;
    const take = Math.min(custom[id], 5 - removed);
    custom[id] -= take; removed += take;
    if (!custom[id]) delete custom[id];
  }
  custom.card_108 = 3;
  custom.card_16 = (custom.card_16 ?? 0) + 2;
  profile = saveDeck(profile, { id: 'deck-custom', name: 'Tide Breaker', cards: custom });
  const profileWithCustom = selectDeck(profile, 'deck-custom');
  const snapshot = JSON.stringify(profileWithCustom);

  const starter = resolveSelectedDeck(profile, cardsById);
  const built = resolveSelectedDeck(profileWithCustom, cardsById);
  check('Starter and a newly built deck both validate for play', () => {
    assert(starter.ok && built.ok, 'both legal');
    equal(sorted({ ...built.deck.recipe }), sorted(custom), 'recipe copied');
    assert(Object.isFrozen(built.deck.recipe) && built.deck.recipe !== profileWithCustom.decks['deck-custom'].cards, 'independent frozen copy');
  });

  check('Missing or invalid selected decks are refused with an explanation', () => {
    const missing = resolveSelectedDeck({ ...profileWithCustom, selectedDeckId: 'gone' }, cardsById);
    assert(!missing.ok && missing.problems[0].includes('no longer exists'), 'missing deck');
    const short = structuredClone(profileWithCustom);
    delete short.decks['deck-custom'].cards.card_108;
    const r1 = resolveSelectedDeck(short, cardsById);
    assert(!r1.ok && r1.problems.some(p => p.includes('47/50') && p.includes('3 cards missing')), 'size problem');
    const over = structuredClone(profileWithCustom);
    over.collection.card_108 = 1;
    const r2 = resolveSelectedDeck(over, cardsById);
    assert(!r2.ok && r2.problems.some(p => p.includes('you own 1')), 'ownership problem');
  });

  function startWith(deck, seed) {
    let state;
    const game = createSession({ decksById, cardsById, render: next => { state = next; }, schedule() {},
      rng: seeded(seed), shuffleRng: seeded(seed + 7) });
    game.start(deck ? { playerDeck: deck } : undefined);
    return { game, state: () => state };
  }
  const deckOf = p => sorted(tally([...p.hand, ...p.drawPile]));

  for (const [label, deck, recipe] of [['Starter Deck', starter.deck, profile.decks[STARTER_DECK_ID].cards], ['new deck', built.deck, custom]]) {
    const { state } = startWith(deck, 11);
    check(`Match with the ${label}: Player deals from its recipe; Rival keeps the fixed deck`, () => {
      const s = state();
      const player = s.participants.player, rival = s.participants.rival;
      equal(deckOf(player), sorted({ ...recipe }), 'Player copies = selected recipe');
      equal(deckOf(rival), rivalRecipe, 'Rival copies = fixed recipe');
      assert(player.hand.length >= 4 && player.hand.length <= 5, 'normal opening hand (+ first draw)');
      equal(player.hand.length + player.drawPile.length, 50, '50 cards');
      assert(new Set([...player.hand, ...player.drawPile].map(c => c.instanceId)).size === 50, 'unique instances');
    });
  }

  check('Shuffling still varies with the shuffle source', () => {
    const a = startWith(built.deck, 1).state().participants.player.drawPile.map(c => c.cardId).join();
    const b = startWith(built.deck, 99).state().participants.player.drawPile.map(c => c.cardId).join();
    assert(a !== b, 'different orders');
  });

  check('Draw-pile renewal rebuilds the complete selected recipe', () => {
    const decks = matchDecks(decksById, built.deck);
    let renewed = null;
    for (const coin of [0, 0.9999]) {
      const s = createInitialState();
      dealOpeningHands(s, decks, seeded(5));
      s.participants.player.drawPile = [];
      s.participants.rival.drawPile = [];
      chooseTurnOrder(s, () => coin, { decksById: decks, shuffleRng: seeded(9) });
      const p = s.participants.player;
      if (p.drawPile.length) renewed = [...p.drawPile, p.hand.at(-1)];
    }
    assert(renewed, 'Player renewed on its first draw');
    equal(renewed.length, 50, 'full 50-card renewal');
    equal(sorted(tally(renewed)), sorted(custom), 'renewal uses the selected recipe, not the Starter');
  });

  check('Rematch initializes fresh state from the applicable deck', () => {
    const { game, state } = startWith(built.deck, 3);
    const firstIds = new Set(state().participants.player.drawPile.map(c => c.instanceId));
    const firstMatch = state().matchId;
    game.start({ playerDeck: starter.deck });
    const s = state();
    equal(deckOf(s.participants.player), sorted({ ...profile.decks[STARTER_DECK_ID].cards }), 'rematch with a newly selected deck');
    assert(s.matchId !== firstMatch, 'new match ID');
    assert(s.participants.player.drawPile.every(c => !firstIds.has(c.instanceId)), 'fresh copies');
    game.start({ playerDeck: built.deck });
    equal(deckOf(state().participants.player), sorted(custom), 'rematch with the same deck');
  });

  check('Session initialization rejects an oversized custom recipe before replacing the running match', () => {
    const { game, state } = startWith(built.deck, 21);
    const before = state();
    let oversizedRefused = false;
    try {
      game.start({ playerDeck: { ...built.deck, recipe: { ...custom, card_108: 4 } } });
    } catch (error) {
      oversizedRefused = error.message.includes('51/50') && error.message.includes('1 excess card');
    }
    assert(oversizedRefused, '51-card recipe rejected');
    equal(state().matchId, before.matchId, 'running match preserved');
  });

  check('Match play never changes owned quantities or saved recipes', () => {
    const { game, state } = startWith(built.deck, 21);
    for (let i = 0; i < 3; i++) game.start({ playerDeck: built.deck });
    equal(JSON.stringify(profileWithCustom), snapshot, 'profile byte-identical');
    equal(sorted({ ...decksById.rival_fixed.recipe }), rivalRecipe, 'Rival recipe unchanged');
    equal(deckOf(state().participants.player), sorted(custom), 'next match still full');
  });

  check('Headless sessions without a selected deck keep the fixed Player deck', () => {
    const { state } = startWith(null, 4);
    equal(deckOf(state().participants.player), sorted({ ...decksById.starter_fire_earth.recipe }), 'fixed recipe');
  });
  finish('Live: build a deck, select it, play, and confirm the hand shows its cards; try Rematch and Restart Prototype.');
}

loadFixedDecks().then(run).catch(fail);
