import { createCheckReport } from './check-report.js';
import { loadFixedDecks } from './fixed-decks.js';
import { createProfile, saveProfile, loadProfile, saveDeck, rollRewardCards, grantVictoryReward, isRewardEligible,
  REWARD_CARD_COUNT, STARTER_DECK_ID } from './profile.js';
import { summarizeCollection } from './collection-view.js';
import { createRewardView } from './reward-view.js';

const { check, assert, equal, finish, fail } = createCheckReport();
const KEY = 'reward-checks.profile';
const seeded = seed => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
function memory() {
  const data = new Map();
  return { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) };
}
const delay = ms => new Promise(r => setTimeout(r, ms));

async function run({ cardsById, decksById }) {
  const catalog = Object.keys(cardsById);
  const rivalOnly = Object.keys(decksById.rival_fixed.recipe).filter(id => !decksById.starter_fire_earth.recipe[id]);
  const unowned = catalog.filter(id => !decksById.starter_fire_earth.recipe[id] && !decksById.rival_fixed.recipe[id]);

  check('Eligibility: only Player victories', () => {
    equal([
      isRewardEligible({ matchId: 'a', winner: 'player', reason: 'base-victory' }),
      isRewardEligible({ matchId: 'b', winner: 'player', reason: 'round-limit' }),
      isRewardEligible({ matchId: 'c', winner: 'rival', reason: 'base-victory' }),
      isRewardEligible({ matchId: 'd', winner: null, reason: 'round-limit' }),
      isRewardEligible({ matchId: 'e', winner: 'rival', reason: 'concession' }),
    ], [true, true, false, false, false], 'victory / victory / defeat / draw / concession');
  });

  check('A pack is nine catalog cards, independent and with replacement', () => {
    const pack = rollRewardCards(catalog, seeded(1));
    equal(pack.length, REWARD_CARD_COUNT, 'nine cards');
    assert(pack.every(id => cardsById[id]), 'catalog cards only');
    equal(rollRewardCards(catalog, () => 0), Array(9).fill(catalog[0]), 'duplicates allowed (same card nine times)');
    equal(rollRewardCards(catalog, () => 0.999999), Array(9).fill(catalog.at(-1)), 'last card reachable');
    equal(rollRewardCards([...catalog, ...catalog], () => 0.5)[0], catalog[Math.floor(catalog.length / 2)], 'distinct definitions, not copies, are weighted');
  });

  check('Every distinct card has equal probability (whole catalog, incl. Rival-only and unowned)', () => {
    const counts = Object.fromEntries(catalog.map(id => [id, 0]));
    const rng = seeded(42);
    const packs = 8000;
    for (let i = 0; i < packs; i++) for (const id of rollRewardCards(catalog, rng)) counts[id]++;
    const expected = packs * 9 / catalog.length;
    const worst = Math.max(...Object.values(counts).map(n => Math.abs(n - expected) / expected));
    assert(worst < 0.08, `max deviation ${(worst * 100).toFixed(1)}% under 8%`);
    assert(rivalOnly.every(id => counts[id] > 0), 'Rival-only cards appear');
    assert(unowned.every(id => counts[id] > 0), 'cards in neither deck appear');
    equal(catalog.length, 32, 'all 32 implemented definitions eligible');
  });

  const store = memory();
  let profile = createProfile(decksById);
  profile = saveDeck(profile, { id: 'deck-x', name: 'Extra', cards: { ...profile.collection } });
  saveProfile(profile, store, KEY);
  const before = loadProfile(store, KEY).profile;
  const pack = [rivalOnly[0], rivalOnly[0], rivalOnly[0], 'card_16', 'card_16', catalog[0], catalog[1], catalog[2], unowned[0] ?? catalog[3]];
  const first = grantVictoryReward(before, 'match-1', pack, 0);
  saveProfile(first.profile, store, KEY);
  const after = loadProfile(store, KEY).profile;

  check('Rewards add owned copies, accumulating duplicates, and persist', () => {
    assert(first.granted, 'granted');
    const expected = { ...before.collection };
    for (const id of pack) expected[id] = (expected[id] ?? 0) + 1;
    equal(after.collection, expected, 'collection +1 per rewarded card');
    equal(after.collection[rivalOnly[0]] - (before.collection[rivalOnly[0]] ?? 0), 3, 'triple duplicate counted 3×');
    equal(after.matchRewards['match-1'].reward.cards, pack, 'pack recorded under its match ID');
    equal(after.decks, before.decks, 'saved decks untouched');
  });

  check('The same match never rewards twice (repeat, re-presentation, refresh)', () => {
    const again = grantVictoryReward(after, 'match-1', rollRewardCards(catalog, seeded(3)));
    assert(!again.granted, 'refused');
    equal(again.profile.collection, after.collection, 'collection unchanged');
    equal(again.cards, pack, 'original pack returned for display');
    const reloaded = loadProfile(store, KEY).profile; // simulated refresh
    equal(grantVictoryReward(reloaded, 'match-1', pack).granted, false, 'refused after reload');
    const other = grantVictoryReward(after, 'match-2', pack);
    assert(other.granted, 'a different match still earns its own pack');
    let threw = false;
    try { grantVictoryReward(after, 'match-3', pack.slice(1)); } catch { threw = true; }
    assert(threw, 'packs must have exactly nine cards');
  });

  check('Rewarded cards appear in Card Collection data immediately', () => {
    const s = summarizeCollection(after, cardsById);
    equal(s.totalOwned, summarizeCollection(before, cardsById).totalOwned + 9, 'nine more owned');
    assert(s.entries.some(e => e.card.id === rivalOnly[0] && e.quantity === after.collection[rivalOnly[0]]), 'new card listed');
    equal(after.decks[STARTER_DECK_ID], before.decks[STARTER_DECK_ID], 'not auto-added to Starter Deck');
  });

  // Presentation
  const view = createRewardView(cardsById);
  let continued = false;
  const shown = view.present(Promise.resolve({ cards: pack, already: false })).then(() => { continued = true; });
  await delay(30);
  const faces = [...view.dialog.querySelectorAll('.reward-entry .hand-card')];
  check('Victory Rewards modal shows all nine cards, duplicates individually', () => {
    assert(view.isOpen(), 'open');
    equal(view.dialog.querySelector('h2').textContent, 'Victory Rewards', 'title');
    equal(faces.map(f => f.dataset.cardId), pack, 'nine portrait faces in pack order');
    assert(faces.every(f => f.querySelector('.hand-art')), 'artwork areas reserved');
  });
  faces[2].click();
  const viewer = [...document.querySelectorAll('.card-viewer')].find(v => v.open);
  check('Rewarded cards open the enlarged viewer', () => {
    assert(viewer, 'viewer open');
    equal(viewer.querySelector('.viewer-position').textContent, 'Card 3 of 9', 'browses the pack with duplicates');
  });
  viewer?.close();
  view.dialog.querySelector('.reward-continue').click();
  await shown;
  check('Continue closes the modal and proceeds', () => assert(continued && !view.isOpen(), 'continued'));
  view.dialog.remove();
  document.querySelectorAll('.card-viewer').forEach(n => n.remove());

  finish('Live: win a match and confirm the rewards, then Continue to results and check Card Collection and the deck editor.');
}

loadFixedDecks().then(run).catch(fail);
