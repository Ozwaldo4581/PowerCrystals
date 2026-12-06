import { createCheckReport } from './check-report.js';
import { loadPlayableCatalog } from './playable-catalog.js';
import { saveDeck, STARTER_DECK_ID } from './profile.js';
import { calculateMatchReward, MATCH_REWARD_RULES_VERSION } from './match-rewards.js';
import { buildStandardPackPools, createProfileStore, getUnopenedPacks, rollStandardPack, STANDARD_PACK_COMPOSITION } from './profile-store.js';
import { summarizeCollection } from './collection-view.js';
import { createRewardView } from './reward-view.js';

const { check, assert, equal, finish, fail } = createCheckReport();
const nextTurn = () => new Promise(resolve => setTimeout(resolve, 0));
const countRarities = cards => Object.fromEntries(Object.keys(STANDARD_PACK_COMPOSITION).map(rarity =>
  [rarity, cards.filter(card => card.rarity === rarity).length]));
const power = (wallet, ownedValue, shareValue) => ({ wallet, ownedValue, shareValue,
  totalPower: wallet + ownedValue + shareValue });
const matchResult = { matchId: 'match-1', winner: 'player', reason: 'base-victory', finalRound: 30,
  participants: { player: power(1000, 3500, 750), rival: power(800, 1900, 300) } };
const calculate = (result, participant = 'player') => calculateMatchReward(result, participant, MATCH_REWARD_RULES_VERSION);
const victory = calculate(matchResult);

async function run({ deckCardsById, decksById, generatedCardIds, rivalOnlyCardIds }) {
  const pools = buildStandardPackPools(deckCardsById);
  check('Eligibility includes normal victories, defeats and draws', () => {
    equal([
      victory, calculate(matchResult, 'rival'),
      calculate({ ...matchResult, winner: null, reason: 'round-limit', finalRound: 100,
        participants: { player: power(250, 0, 0), rival: power(250, 0, 0) } }),
      calculate({ ...matchResult, winner: 'rival', reason: 'concession' }),
    ].map(reward => reward.eligible), [true, true, true, false], 'victory / defeat / draw / concession');
  });

  check('A standard pack is nine ordinary cards, with exact rarity counts and replacement', () => {
    const pack = rollStandardPack(pools, () => 0);
    equal(countRarities(pack), { Common: 5, Uncommon: 3, Rare: 1 }, 'five Common, three Uncommon and one Rare');
    equal(pack.map(card => card.cardId), Object.entries(STANDARD_PACK_COMPOSITION)
      .flatMap(([rarity, copies]) => Array(copies).fill(pools[rarity][0])), 'first card reachable and duplicates allowed in each rarity');
    equal(rollStandardPack(pools, () => 0.999999).map(card => card.cardId), Object.entries(STANDARD_PACK_COMPOSITION)
      .flatMap(([rarity, copies]) => Array(copies).fill(pools[rarity].at(-1))), 'last card reachable in each rarity');
  });

  check('All ordinary definitions are reachable equally within their own rarity and match-only cards are excluded', () => {
    const all = Object.values(pools).flat();
    equal([...all].sort(), Object.keys(deckCardsById).sort(), 'exact ordinary catalogue');
    assert([...generatedCardIds, ...rivalOnlyCardIds].every(id => !all.includes(id)), 'generated forms and reserved Specials absent');
    for (const [rarity, ids] of Object.entries(pools)) {
      const slots = STANDARD_PACK_COMPOSITION[rarity];
      assert(ids.every((id, i) => [0.001, 0.999].every(offset =>
        rollStandardPack(pools, () => (i + offset) / ids.length).filter(card => card.cardId === id).length === slots)),
      `the full uniform partition is reachable for ${rarity}`);
    }
  });

  const data = new Map();
  const storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  const makeStore = () => createProfileStore({ decksById, deckCardsById, storage, rng: () => 0 });
  const store = makeStore();
  const { profile } = await store.initialize();
  const before = await store.update(profile, latest => saveDeck(latest, { id: 'deck-x', name: 'Extra', cards: { ...latest.collection } }));
  const first = await store.claimMatchReward(before.profileId, victory);
  const after = store.read();

  check('Victory adds CR from final Total Power and one unopened pack, with saved recipes and ownership intact', () => {
    equal(first.status, 'credited', 'granted');
    equal(after.crystalShards, before.crystalShards + 52, '52 CR credit');
    equal(getUnopenedPacks(after).length, getUnopenedPacks(before).length + 1, 'unopened pack added');
    equal(after.matchRewards[matchResult.matchId].reward, first.receipt, 'pack recorded under its match ID');
    equal(after.collection, before.collection, 'collection unchanged before opening');
    equal(after.decks, before.decks, 'saved decks intact');
  });

  const reload = makeStore();
  await reload.initialize();
  const again = await reload.claimMatchReward(after.profileId, victory);
  const second = await reload.claimMatchReward(after.profileId, calculate({ ...matchResult, matchId: 'match-2' }));
  check('The same victory returns its stored receipt after refresh and a second victory earns its own pack', () => {
    equal([again.status, again.packId], ['already-credited', first.packId], 'original receipt');
    equal(again.profile, after, 'repeat has no economic effect');
    assert(second.status === 'credited' && second.packId !== first.packId, 'another match earns its own pack');
  });

  const opened = await reload.openPack(second.profile, first.packId);
  const recovered = await reload.openPack(second.profile, first.packId);
  check('Opening awards owned copies once, accumulates duplicates and leaves the starter recipe intact', () => {
    const collection = summarizeCollection(opened.profile, deckCardsById);
    equal(collection.totalOwned, summarizeCollection(before, deckCardsById).totalOwned + 9, 'nine more owned');
    const id = pools.Common[0];
    equal(opened.profile.collection[id] - (before.collection[id] ?? 0), 5, 'all five Common duplicates counted');
    assert(collection.entries.some(entry => entry.card.id === id && entry.quantity === opened.profile.collection[id]), 'new card listed');
    equal(opened.profile.decks[STARTER_DECK_ID], before.decks[STARTER_DECK_ID], 'original starter recipe');
    equal(recovered.opening, opened.opening, 'retry recovers the original opening');
    equal(recovered.profile, opened.profile, 'retry never grants copies again');
  });

  const view = createRewardView();
  let continued = false;
  const shown = view.present(victory, first).then(() => { continued = true; });
  await nextTurn();
  check('Match Rewards shows the victory, final Total Power and committed receipt', () => {
    assert(view.isOpen(), 'dialog open');
    equal(view.dialog.querySelector('h2').textContent, 'Victory', 'title');
    equal(view.dialog.querySelector('.reward-total-power').textContent, '5,250', 'final power');
    assert(!view.dialog.querySelector('.reward-receipt').hidden, 'persisted receipt visible');
    equal(view.dialog.querySelector('.reward-pack').textContent, '1 unopened standard booster pack', 'pack award');
    equal(view.dialog.querySelector('.reward-shards').textContent, '52 CR', 'CR award');
  });
  view.dialog.querySelector('.reward-continue').click();
  await shown;

  const retry = view.present(victory, { status: 'failed', message: 'Fixture storage unavailable.' },
    { onRetry: () => view.update(first) });
  await nextTurn();
  check('A failed victory write leaves its receipt hidden and offers retry', () => {
    assert(view.dialog.querySelector('.reward-receipt').hidden, 'no success presentation');
    assert(!view.dialog.querySelector('.reward-retry').hidden, 'retry visible');
    assert(view.dialog.querySelector('.reward-status').textContent.includes('could not be saved'), 'failure feedback');
  });
  view.dialog.querySelector('.reward-retry').click();
  await nextTurn();
  check('A successful retry shows the same receipt, and Continue closes the modal and proceeds', () => {
    assert(continued, 'first Continue resolved');
    assert(!view.dialog.querySelector('.reward-receipt').hidden, 'retry shows committed award');
    view.dialog.querySelector('.reward-continue').click();
    assert(!view.isOpen(), 'modal closed');
  });
  await retry;
  view.dialog.remove();

  finish('Live: win a match, continue to the main menu, and open the earned standard pack from Open Packs.');
}

loadPlayableCatalog().then(run).catch(fail);
