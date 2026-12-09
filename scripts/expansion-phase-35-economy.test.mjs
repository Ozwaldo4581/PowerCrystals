import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { copyDeck, deleteDeck, saveDeckDraft } from '../deck-management.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { resolveSelectedDeck } from '../match-deck.js';
import { simulateMatch } from '../match-simulation.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { DEFAULT_AUDIO_SETTINGS, PROFILE_KEY, PROFILE_VERSION, STARTER_DECK_ID, saveDeck, selectDeck, setAudioSettings, validateDeck } from '../profile.js';
import { buildStandardPackPools, createProfileStore, getLatestOpening, getUnopenedPacks, rollStandardPack } from '../profile-store.js';
import { calculateReward, completedMatch } from './phase-39-reward-fixture.mjs';

const read = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(await read('../Power_Crystals_Fixed_Decks.json'));
const ordinary = (await Promise.all([...('abcdefghijklmnopqrstuv')].map(suffix =>
  read(`../assets/power-crystals-expansion-${suffix}.json`)))).flatMap(validateExpansionCards);
const rivalOnly = validateRivalOnlyCards(await read('../assets/power-crystals-rival-only.json'));
const generated = validateGeneratedCards(await read('../assets/power-crystals-generated.json'));
const catalog = createPlayableCatalog(fixed, { ordinary, rivalOnly, generated });
const { deckCardsById, decksById } = catalog;
const starter = decksById.starter_fire_earth.recipe;
const pools = buildStandardPackPools(deckCardsById);
const rarities = { Common: 5, Uncommon: 3, Rare: 1 };
const victory = calculateReward(completedMatch('match-won'));
const total = cards => Object.values(cards).reduce((sum, copies) => sum + copies, 0);
const countRarities = cards => Object.fromEntries(Object.keys(rarities).map(rarity =>
  [rarity, cards.filter(card => card.rarity === rarity).length]));
const restoredCards = (cards, opening) => {
  const result = { ...cards };
  for (const { cardId } of opening.cards) result[cardId] = (result[cardId] ?? 0) + 1;
  return result;
};

function memory(seed = {}) {
  const data = new Map(Object.entries(seed));
  return {
    failWrites: false,
    writes: 0,
    getItem: key => data.get(key) ?? null,
    setItem(key, value) {
      if (this.failWrites) throw new Error('Simulated storage failure');
      data.set(key, String(value));
      this.writes++;
    },
  };
}

// Stand-in for the cross-tab exclusive Web Locks queue used by the production store.
function serialLocks() {
  const queues = new Map();
  return {
    request(name, ...args) {
      const work = args.at(-1);
      const result = (queues.get(name) ?? Promise.resolve()).then(() => work());
      queues.set(name, result.catch(() => {}));
      return result;
    },
  };
}

const createStore = (storage, options) => createProfileStore({ decksById, deckCardsById, storage,
  locks: null, now: () => 1700000000000, ...options });

function legacyProfile() {
  return {
    version: 1,
    createdAt: '2025-06-01T21:23:00.000Z',
    collection: { ...starter, card_16: starter.card_16 + 9 },
    decks: {
      [STARTER_DECK_ID]: { id: STARTER_DECK_ID, name: 'Starter Deck', cards: { ...starter } },
      custom: { id: 'custom', name: 'League deck', cards: { ...starter } },
      short: { id: 'short', name: 'Workshop', cards: { card_16: 4 } },
    },
    selectedDeckId: 'custom',
    matchRewards: { 'old-victory': { matchId: 'old-victory', completedAt: '2025-06-17T22:06:00.000Z',
      reward: { type: 'victory', cards: Array(9).fill('card_16') } } },
    audioSettings: { master: 0.65, music: 0.35, sfx: 0.54, muted: true },
    savedPreferences: { tutorialComplete: true },
  };
}

test('A new profile grants an original starter deck, 200 CR and two unique unopened packs exactly once', async () => {
  const storage = memory();
  const locks = serialLocks();
  const a = createStore(storage, { locks });
  const b = createStore(storage, { locks });
  const [first, second] = await Promise.all([a.initialize(), b.initialize()]);
  assert.equal(first.status, 'created');
  assert.equal(second.status, 'loaded');
  assert.deepEqual(second.profile, first.profile);
  assert.equal(a.read().crystalShards, 200);
  assert.deepEqual(a.read().collection, starter);
  assert.deepEqual(a.read().decks[STARTER_DECK_ID].cards, starter);
  assert.deepEqual(a.read().audioSettings, DEFAULT_AUDIO_SETTINGS);
  const packs = getUnopenedPacks(a.read());
  assert.equal(packs.length, 2);
  assert.equal(new Set(packs.map(pack => pack.id)).size, 2);
  assert(packs.every(pack => pack.type === 'standard' && !pack.opening));
  assert.equal(storage.writes, 1);
});

test('Version 1 migration retains selected and illegal saved decks, audio, collection and historical rewards without bonuses', async () => {
  const old = legacyProfile();
  const storage = memory({ [PROFILE_KEY]: JSON.stringify(old) });
  const store = createStore(storage);
  const { status, profile, persisted } = await store.initialize();
  assert.deepEqual([status, persisted, profile.version, profile.crystalShards, getUnopenedPacks(profile).length],
    ['migrated', true, PROFILE_VERSION, 0, 0]);
  for (const key of ['createdAt', 'collection', 'decks', 'selectedDeckId', 'matchRewards', 'audioSettings', 'savedPreferences']) {
    assert.deepEqual(profile[key], old[key], `${key} preserved`);
  }
  const historicalVictory = await store.claimMatchReward(profile.profileId, { ...victory, matchId: 'old-victory' });
  assert.equal(historicalVictory.status, 'already-credited');
  assert.deepEqual(historicalVictory.receipt, old.matchRewards['old-victory'].reward);
  assert.deepEqual(historicalVictory.profile, profile);
  assert.deepEqual((await createStore(storage).initialize()).profile, profile);
  assert.equal(storage.writes, 1);
});

test('Failed migration preserves original bytes and succeeds on a later compatible startup', async () => {
  const raw = JSON.stringify(legacyProfile());
  const storage = memory({ [PROFILE_KEY]: raw });
  storage.failWrites = true;
  const result = await createStore(storage).initialize();
  assert.equal(result.persisted, false);
  assert.equal(storage.getItem(PROFILE_KEY), raw);
  storage.failWrites = false;
  const retried = await createStore(storage).initialize();
  assert.equal(retried.persisted, true);
  assert.equal(retried.profile.crystalShards, 0);
  assert.deepEqual(retried.profile.collection, legacyProfile().collection);
});

test('Invalid durable balances, quantities and inventory remain preserved for recovery', async () => {
  const { profile } = await createStore(memory()).initialize();
  const invalid = [
    { ...profile, crystalShards: -1 },
    { ...profile, crystalShards: 20.5 },
    { ...profile, crystalShards: Number.MAX_SAFE_INTEGER + 1 },
    { ...profile, collection: { ...profile.collection, card_16: -1 } },
    { ...profile, collection: { ...profile.collection, card_16: 0.5 } },
    { ...profile, packs: [profile.packs[0], profile.packs[0]] },
  ];
  for (const data of invalid) {
    const raw = JSON.stringify(data);
    const storage = memory({ [PROFILE_KEY]: raw });
    const store = createStore(storage);
    const result = await store.initialize();
    assert.equal(result.status, 'invalid');
    assert.equal(result.persisted, false);
    await assert.rejects(store.purchase(result.profile, 'invalid-profile-buy'), /unavailable/i);
    assert.equal(storage.getItem(PROFILE_KEY), raw);
    assert.equal(storage.writes, 0);
  }
});

test('Each ordinary card occupies its own uniform interval and neither generated forms nor reserved Specials enter pack pools', () => {
  const members = Object.values(pools).flat();
  assert.equal(new Set(members).size, members.length);
  assert.deepEqual([...members].sort(), Object.keys(deckCardsById).sort());
  assert(generated.concat(rivalOnly).every(card => !members.includes(card.id)));
  for (const [rarity, ids] of Object.entries(pools)) {
    assert(ids.length > 0);
    for (const [index, id] of ids.entries()) {
      for (const fraction of [0.001, 0.999]) {
        const pack = rollStandardPack(pools, () => (index + fraction) / ids.length);
        const draws = pack.map(card => card.cardId);
        assert.equal(draws.filter(drawn => drawn === id).length, rarities[rarity], `${id} reaches each ${rarity} slot`);
      }
    }
  }
  const excluded = Object.fromEntries(generated.concat(rivalOnly).map(card => [card.id, card]));
  assert.throws(() => buildStandardPackPools(excluded), /pool|rarity|collectible/i);
  const disabled = {
    card_99001: { id: 'card_99001', rarity: 'Common', disabled: true },
    card_99002: { id: 'card_99002', rarity: 'Uncommon', enabled: false },
    card_99003: { id: 'card_99003', rarity: 'Rare', collectible: false },
  };
  assert.deepEqual(buildStandardPackPools({ ...deckCardsById, ...excluded, ...disabled }), pools);
});

test('A purchase costs 200 CR exactly once and insufficient funds leave inventory and balance unchanged', async () => {
  const store = createStore(memory());
  const { profile } = await store.initialize();
  const purchase = await store.purchase(profile, 'a-purchase');
  assert.equal(purchase.profile.crystalShards, 0);
  assert.equal(getUnopenedPacks(purchase.profile).length, 3);
  assert(getUnopenedPacks(purchase.profile).some(pack => pack.id === purchase.pack.id));
  assert.deepEqual((await store.purchase(profile, 'a-purchase')).profile, purchase.profile);
  await assert.rejects(store.purchase(purchase.profile, 'cannot-afford-pack'), /You need 200 CR to buy a standard pack\./);
  assert.deepEqual(store.read(), purchase.profile);
});

test('Competing tabs on one revision cannot commit distinct stale purchases or overwrite concurrent settings', async () => {
  const storage = memory();
  const locks = serialLocks();
  const firstTab = createStore(storage, { locks });
  const secondTab = createStore(storage, { locks });
  const { profile } = await firstTab.initialize();
  await secondTab.initialize();
  const [first, second] = await Promise.allSettled([
    firstTab.purchase(profile, 'first-tab-buy'),
    secondTab.purchase(profile, 'second-tab-buy'),
  ]);
  assert.equal(first.status, 'fulfilled');
  assert.equal(second.status, 'rejected');
  assert.match(second.reason.message, /profile changed/i);
  await assert.rejects(secondTab.update(profile, latest => setAudioSettings(latest, { muted: true })), /profile changed/i);
  const saved = await secondTab.update(secondTab.read(), latest => setAudioSettings(latest, { muted: true }));
  assert.equal(firstTab.read().audioSettings.muted, true);
  assert.equal(saved.crystalShards, 0);
  assert.equal(getUnopenedPacks(saved).length, 3);
});

test('PENTA and OZWALDO each commit their exact standard pack award and one history entry', async () => {
  const storage = memory();
  const store = createStore(storage);
  const { profile: starterProfile } = await store.initialize();
  let profile = starterProfile;
  for (const [input, code, expected] of [['  pEnTa\t', 'PENTA', 5], ['ozwaldo', 'OZWALDO', 10]]) {
    const writes = storage.writes;
    const result = await store.redeemCode(input);
    assert.deepEqual([result.status, result.packCount, result.persisted], ['redeemed', expected, true]);
    assert.equal(storage.writes, writes + 1);
    assert.equal(result.profile.revision, profile.revision + 1);
    assert.deepEqual(result.profile.redeemedCodes, [...profile.redeemedCodes, code]);
    const packs = getUnopenedPacks(result.profile).slice(profile.packs.length);
    assert.equal(packs.length, expected);
    assert(packs.every(pack => pack.type === 'standard' && pack.source === 'promotion' && pack.sourceId === code));
    assert.equal(new Set(packs.map(pack => pack.id)).size, expected);
    assert.equal(result.profile.crystalShards, profile.crystalShards);
    assert.deepEqual(result.profile.collection, profile.collection);
    assert.deepEqual(JSON.parse(storage.getItem(PROFILE_KEY)), result.profile);
    profile = result.profile;
  }
  const reopened = createStore(storage);
  assert.deepEqual((await reopened.initialize()).profile, profile);
  for (const code of ['PENTA', '  OzWALDo  ']) {
    assert.equal((await reopened.redeemCode(code)).status, 'already-redeemed');
  }
  for (const code of ['wrong', '', '__proto__']) {
    assert.equal((await reopened.redeemCode(code)).status, 'invalid-code');
  }
  assert.equal(storage.writes, 3);
  assert.deepEqual(reopened.read(), profile);
  assert.equal(getUnopenedPacks(profile).length, 17);
});

test('Version 2 migration preserves existing progress and adds empty promotional code history', async () => {
  const store = createStore(memory(), { rng: () => 0 });
  const { profile } = await store.initialize();
  const claimed = await store.claimMatchReward(profile.profileId, victory);
  const opened = await store.openPack(claimed.profile, claimed.packId);
  const { redeemedCodes, ...progressed } = await store.update(opened.profile, next =>
    saveDeck(setAudioSettings(next, { muted: true }), { id: 'custom', name: 'Workshop', cards: starter }));
  assert.deepEqual(redeemedCodes, []);
  const storage = memory({ [PROFILE_KEY]: JSON.stringify({ ...progressed, version: 2 }) });
  const legacyStore = createStore(storage);
  const migrated = await legacyStore.initialize();
  assert.deepEqual(migrated, { status: 'migrated', persisted: true, profile: { ...progressed, redeemedCodes: [] } });
  assert.equal((await legacyStore.redeemCode('PENTA')).status, 'redeemed');
});

test('Rapid redemption retries from one or more stores award a code once', async () => {
  const storage = memory();
  const locks = serialLocks();
  const first = createStore(storage, { locks });
  const second = createStore(storage, { locks });
  await Promise.all([first.initialize(), second.initialize()]);
  const results = await Promise.all([first.redeemCode('PENTA'), first.redeemCode('penta'), second.redeemCode(' PENTA ')]);
  assert.deepEqual(results.map(result => result.status).sort(), ['already-redeemed', 'already-redeemed', 'redeemed']);
  assert.equal(storage.writes, 2);
  assert.equal(getUnopenedPacks(second.read()).length, 7);
  assert.deepEqual(second.read().redeemedCodes, ['PENTA']);
});

test('Unavailable storage and failed writes cannot award packs or claim a successful redemption', async () => {
  const unavailable = createStore(null);
  assert.equal((await unavailable.initialize()).persisted, false);
  assert.deepEqual(await unavailable.redeemCode('PENTA'), { status: 'unavailable' });

  const storage = memory();
  const store = createStore(storage);
  const { profile } = await store.initialize();
  const raw = storage.getItem(PROFILE_KEY);
  storage.failWrites = true;
  assert.deepEqual(await store.redeemCode('OZWALDO'), { status: 'save-failed' });
  assert.equal(storage.getItem(PROFILE_KEY), raw);
  assert.deepEqual(store.read(), profile);
  storage.failWrites = false;
  const result = await store.redeemCode('OZWALDO');
  assert.equal(result.status, 'redeemed');
  assert.equal(getUnopenedPacks(result.profile).length, 12);
  assert.deepEqual(result.profile.redeemedCodes, ['OZWALDO']);
});

test('Opening all promotional packs and editing decks preserve code history until profile deletion', async () => {
  const storage = memory();
  const store = createStore(storage, { rng: () => 0 });
  const { profile: original } = await store.initialize();
  await store.redeemCode('PENTA');
  let { profile } = await store.redeemCode('OZWALDO');
  const packs = getUnopenedPacks(profile).filter(pack => pack.source === 'promotion');
  assert.equal(packs.length, 15);
  for (const pack of packs) {
    const result = await store.openPack(profile, pack.id);
    assert.deepEqual(countRarities(result.opening.cards), rarities);
    profile = result.profile;
  }
  assert.equal(getUnopenedPacks(profile).length, 2);
  assert.equal(total(profile.collection), total(original.collection) + 15 * 9);
  const edited = await store.update(profile, next => saveDeck(next, { id: 'custom', name: 'Workshop', cards: starter }));
  assert.equal(edited.decks.custom.name, 'Workshop');
  assert.deepEqual(edited.redeemedCodes, ['PENTA', 'OZWALDO']);
  for (const code of edited.redeemedCodes) assert.equal((await store.redeemCode(code)).status, 'already-redeemed');

  const { profile: replacement } = await store.reset(edited);
  assert.notEqual(replacement.profileId, original.profileId);
  assert.deepEqual(replacement.redeemedCodes, []);
  assert.deepEqual(replacement.collection, original.collection);
  assert.deepEqual(replacement.decks, original.decks);
  assert.equal(replacement.crystalShards, original.crystalShards);
  assert.equal(getUnopenedPacks(replacement).length, 2);
  const reopened = createStore(storage);
  await reopened.initialize();
  assert.equal((await reopened.redeemCode('PENTA')).packCount, 5);
  assert.equal((await reopened.redeemCode('OZWALDO')).packCount, 10);
});

test('Purchase then open all three new-player packs, adding 15 Common, 9 Uncommon and 3 Rare copies', async () => {
  const storage = memory();
  const store = createStore(storage, { rng: () => 0 });
  const { profile } = await store.initialize();
  const purchased = await store.purchase(profile, 'third-pack');
  let latest = purchased.profile;
  let expected = profile.collection;
  const draws = [];
  for (const { id } of getUnopenedPacks(latest)) {
    const opened = await store.openPack(latest, id);
    assert.deepEqual(countRarities(opened.opening.cards), rarities);
    const expectedCards = { ...expected };
    for (const card of opened.opening.cards) {
      assert.equal(card.isNew, !expectedCards[card.cardId]);
      assert.equal(deckCardsById[card.cardId].rarity, card.rarity);
      expectedCards[card.cardId] = (expectedCards[card.cardId] ?? 0) + 1;
    }
    draws.push(...opened.opening.cards);
    latest = opened.profile;
    expected = expectedCards;
  }
  assert.deepEqual(countRarities(draws), { Common: 15, Uncommon: 9, Rare: 3 });
  assert.equal(total(latest.collection), 77);
  assert.deepEqual(latest.collection, expected);
  assert.equal(getUnopenedPacks(latest).length, 0);
  assert.equal(latest.crystalShards, 0);
  assert.equal(new Set(draws.map(card => card.cardId)).size, 3, 'draws allow duplicates within and across packs');
});

test('Committed opening recovery reuses the original identities, labels and quantities across a refresh and catalogue changes', async () => {
  const storage = memory();
  const rng = () => 0;
  const store = createStore(storage, { rng });
  const { profile } = await store.initialize();
  const [first] = getUnopenedPacks(profile);
  const acquired = await store.openPack(profile, first.id);
  const remainder = Object.fromEntries(Object.entries(deckCardsById).filter(([id]) => !acquired.opening.cards.some(card => card.cardId === id)));
  const reload = createStore(storage, { deckCardsById: remainder, rng: () => assert.fail('Opening history must not roll again.') });
  const { profile: recovered } = await reload.initialize();
  assert.deepEqual(getLatestOpening(recovered), acquired.opening);
  assert.deepEqual(getUnopenedPacks(recovered).map(pack => pack.id), getUnopenedPacks(acquired.profile).map(pack => pack.id));
  const repeat = await reload.openPack(profile, first.id);
  assert.equal(repeat.already, true);
  assert.deepEqual(repeat.opening, acquired.opening);
  assert.deepEqual(repeat.profile.collection, restoredCards(profile.collection, acquired.opening));
  assert.equal(storage.writes, 2, 'initialize and open are the only writes');
});

test('Normal victory adds the final power payout and one pack once; only opening the pack commits ownership', async () => {
  const store = createStore(memory(), { rng: () => 0.5 });
  const { profile } = await store.initialize();
  for (const winner of ['rival', 'player']) {
    const claim = calculateReward(completedMatch(`concession-${winner}`, { winner, reason: 'concession' }));
    assert.equal((await store.claimMatchReward(profile.profileId, claim)).status, 'ineligible');
    assert.deepEqual(store.read(), profile);
  }
  const [first, repeat] = await Promise.all([
    store.claimMatchReward(profile.profileId, victory),
    store.claimMatchReward(profile.profileId, victory),
  ]);
  assert.deepEqual([first.status, repeat.status], ['credited', 'already-credited']);
  assert.deepEqual(first.receipt, repeat.receipt);
  assert.equal(first.profile.crystalShards, 252);
  assert.equal(getUnopenedPacks(first.profile).length, 3);
  assert.deepEqual(first.profile.collection, profile.collection);
  assert.deepEqual(Object.keys(first.profile.matchRewards), [victory.matchId]);
  const opened = await store.openPack(repeat.profile, first.packId);
  assert.deepEqual(opened.profile.collection, restoredCards(profile.collection, opened.opening));
  assert.deepEqual(opened.profile.matchRewards, first.profile.matchRewards);
});

test('Purchases, opening, destruction and reset do not report success when a write fails', async () => {
  const storage = memory();
  const store = createStore(storage, { rng: () => 0 });
  const { profile } = await store.initialize();
  const [first] = getUnopenedPacks(profile);
  const raw = storage.getItem(PROFILE_KEY);
  storage.failWrites = true;
  await assert.rejects(store.purchase(profile, 'retry-purchase'), /storage|save/i);
  await assert.rejects(store.openPack(profile, first.id), /storage|save/i);
  await assert.rejects(store.claimMatchReward(profile.profileId, victory), /storage|save/i);
  await assert.rejects(store.reset(profile), /storage|save/i);
  assert.equal(storage.getItem(PROFILE_KEY), raw);
  assert.deepEqual(store.read(), profile);
  storage.failWrites = false;
  const purchase = await store.purchase(profile, 'retry-purchase');
  const acquired = await store.openPack(purchase.profile, first.id);
  const id = acquired.opening.cards[0].cardId;
  const beforeDestruction = storage.getItem(PROFILE_KEY);
  storage.failWrites = true;
  await assert.rejects(store.destroyCards(acquired.profile, id, 1, 'retry-destruction'), /storage|save/i);
  assert.equal(storage.getItem(PROFILE_KEY), beforeDestruction);
  storage.failWrites = false;
  assert.equal((await store.destroyCards(acquired.profile, id, 1, 'retry-destruction')).profile.collection[id],
    acquired.profile.collection[id] - 1);
});

test('Destruction pays 5, 10 and 15 CR for Common, Uncommon and Rare and is idempotent', async () => {
  const store = createStore(memory(), { rng: () => 0 });
  const { profile } = await store.initialize();
  const acquired = await store.openPack(profile, getUnopenedPacks(profile)[0].id);
  let latest = acquired.profile;
  for (const [rarity, value] of Object.entries({ Common: 5, Uncommon: 10, Rare: 15 })) {
    const id = acquired.opening.cards.find(card => card.rarity === rarity).cardId;
    const quote = store.destructionQuote(latest, id);
    assert.equal(quote.owned, latest.collection[id]);
    assert(quote.destructible >= 1);
    const prior = latest;
    const receipt = await store.destroyCards(prior, id, 1, `destroy-${rarity}`);
    latest = receipt.profile;
    assert.equal(receipt.proceeds, value);
    assert.equal(latest.collection[id] ?? 0, prior.collection[id] - 1);
    assert.equal(latest.crystalShards - prior.crystalShards, value);
    assert.deepEqual((await store.destroyCards(prior, id, 1, `destroy-${rarity}`)).profile, latest);
  }
  for (const id of [...catalog.generatedCardIds, ...catalog.rivalOnlyCardIds, 'card_99999']) {
    await assert.rejects(store.destroyCards(latest, id, 1, `invalid-${id}`));
  }
  for (const quantity of [0, -1, 1.5, NaN, Infinity]) {
    await assert.rejects(store.destroyCards(latest, 'card_16', quantity, `invalid-quantity-${quantity}`));
  }
  assert.equal(latest.crystalShards, 230);
  assert.deepEqual(store.read(), latest);
});

test('Destruction protects the maximum recipe requirement including illegal decks and the starter baseline', async () => {
  const old = legacyProfile();
  old.collection.card_16 = 6;
  old.decks.custom.cards.card_16 = 3;
  const store = createStore(memory({ [PROFILE_KEY]: JSON.stringify(old) }));
  const { profile } = await store.initialize();
  const quote = store.destructionQuote(profile, 'card_16');
  assert.deepEqual([quote.owned, quote.protected, quote.destructible], [6, 4, 2]);
  await assert.rejects(store.destroyCards(profile, 'card_16', 3, 'protected-copy'));

  const updated = await store.update(profile, next => saveDeck(next, { id: 'short', name: 'Workshop', cards: { card_16: 5 } }));
  await assert.rejects(store.destroyCards(profile, 'card_16', 2, 'stale-quote'), /profile changed/i);
  const protectedAgain = store.destructionQuote(updated, 'card_16');
  assert.deepEqual([protectedAgain.protected, protectedAgain.destructible], [5, 1]);
  await assert.rejects(store.destroyCards(updated, 'card_16', 2, 'revalidated-quote'));

  const cleared = await store.update(updated, next => deleteDeck(next, 'short'));
  assert.equal(store.destructionQuote(cleared, 'card_16').protected, 3);
  const removed = await store.destroyCards(cleared, 'card_16', 3, 'destroy-excess');
  assert.equal(removed.profile.collection.card_16, 3);
  assert.deepEqual(removed.profile.decks, cleared.decks);
  assert(store.destructionQuote(removed.profile, 'card_18').protected >= starter.card_18);
});

test('Legacy decks that require more copies than owned protect all owned copies without editing either recipe or collection', async () => {
  const old = legacyProfile();
  old.decks.short.cards.card_18 = 9;
  const store = createStore(memory({ [PROFILE_KEY]: JSON.stringify(old) }));
  const { profile } = await store.initialize();
  const quote = store.destructionQuote(profile, 'card_18');
  assert.deepEqual([quote.owned, quote.protected, quote.destructible], [starter.card_18, 9, 0]);
  await assert.rejects(store.destroyCards(profile, 'card_18', 1, 'inconsistent-deck'));
  assert.deepEqual(store.read().decks, old.decks);
  assert.deepEqual(store.read().collection, old.collection);
});

test('Profile reset creates fresh starter data and rejects stale pack, purchase, destruction and victory callbacks', async () => {
  const storage = memory({ unrelated: 'preserved' });
  const store = createStore(storage, { rng: () => 0 });
  const { profile } = await store.initialize();
  const victoryResult = await store.claimMatchReward(profile.profileId, victory);
  const opened = await store.openPack(victoryResult.profile, victoryResult.packId);
  const progressed = await store.update(opened.profile, latest => saveDeck(setAudioSettings(latest, { muted: true }), {
    id: 'earned-deck', name: 'Acquired cards', cards: { [opened.opening.cards[0].cardId]: 1 },
  }));
  const { profile: replacement } = await store.reset(progressed);
  assert.notEqual(replacement.profileId, profile.profileId);
  assert.deepEqual(replacement.collection, starter);
  assert.deepEqual(Object.keys(replacement.decks), [STARTER_DECK_ID]);
  assert.equal(replacement.selectedDeckId, STARTER_DECK_ID);
  assert.equal(replacement.crystalShards, 200);
  assert.equal(getUnopenedPacks(replacement).length, 2);
  assert.deepEqual(replacement.audioSettings, DEFAULT_AUDIO_SETTINGS);
  assert.deepEqual(replacement.matchRewards, {});
  assert.equal(storage.getItem('unrelated'), 'preserved');
  assert.equal((await store.claimMatchReward(progressed.profileId, victory)).status, 'profile-changed');
  for (const work of [
    () => store.update(progressed, current => setAudioSettings(current, { muted: true })),
    () => store.openPack(progressed, opened.opening.packId),
    () => store.purchase(progressed, 'stale-buy'),
    () => store.destroyCards(progressed, 'card_16', 1, 'stale-destroy'),
    () => store.reset(progressed),
  ]) await assert.rejects(work, /replaced/i);
  assert.deepEqual(store.read(), replacement);
});

test('Recipe size can persist below and above 50, but exactly 50 and all other requirements gate match initialization', async () => {
  const storage = memory();
  const store = createStore(storage, { rng: () => 0 });
  const { profile } = await store.initialize();
  const earned = await store.openPack(profile, getUnopenedPacks(profile)[0].id);
  const id = earned.opening.cards.find(card => !starter[card.cardId]).cardId;
  const smaller = { ...starter, card_16: starter.card_16 - 1 };
  const larger = { ...starter, [id]: 1 };
  const ready = await store.update(earned.profile, latest => saveDeckDraft(saveDeckDraft(latest, {
    id: 'less', name: 'Under construction', cards: smaller,
  }, deckCardsById), { id: 'more', name: 'Testing extras', cards: larger }, deckCardsById));
  assert.deepEqual(validateDeck(ready.decks.less, ready.collection, deckCardsById).issues[0], { type: 'size', total: 49, required: 50 });
  assert.deepEqual(validateDeck(ready.decks.more, ready.collection, deckCardsById).issues[0], { type: 'size', total: 51, required: 50 });
  assert(validateDeck(ready.decks[STARTER_DECK_ID], ready.collection, deckCardsById).valid);
  assert.throws(() => selectDeck(ready, 'more', deckCardsById), /not a legal deck/);
  assert.equal(resolveSelectedDeck({ ...ready, selectedDeckId: 'more' }, deckCardsById).ok, false);
  const exact = await store.update(ready, latest => saveDeckDraft(latest, { ...latest.decks.more, cards: { ...smaller, [id]: 1 } }, deckCardsById));
  const active = await store.update(exact, profile => selectDeck(profile, 'more', deckCardsById));
  assert.equal(resolveSelectedDeck(active, deckCardsById).ok, true);
  const invalidated = await store.update(active, latest => saveDeckDraft(latest, { ...latest.decks.more, cards: larger }, deckCardsById));
  assert.equal(invalidated.selectedDeckId, null);
  assert.equal(resolveSelectedDeck(invalidated, deckCardsById).ok, false);
  assert.deepEqual((await createStore(storage).initialize()).profile.decks.less.cards, smaller);
});

test('Legal and illegal decks copy independently, with unique IDs and names, while selection and ownership stay put', async () => {
  const store = createStore(memory({ [PROFILE_KEY]: JSON.stringify(legacyProfile()) }));
  const { profile } = await store.initialize();
  let legal, second, illegal;
  const copied = await store.update(profile, current => {
    legal = copyDeck(current, 'custom');
    second = copyDeck(legal.profile, 'custom');
    illegal = copyDeck(second.profile, 'short');
    return illegal.profile;
  });
  assert.equal(new Set([legal.id, second.id, illegal.id, 'custom', 'short']).size, 5);
  assert.deepEqual([copied.decks[legal.id].name, copied.decks[second.id].name, copied.decks[illegal.id].name],
    ['League deck (Copy)', 'League deck (Copy 2)', 'Workshop (Copy)']);
  for (const { id } of [legal, second]) {
    assert.deepEqual(copied.decks[id].cards, profile.decks.custom.cards);
    assert(validateDeck(copied.decks[id], copied.collection, deckCardsById).valid);
  }
  assert.deepEqual(copied.decks[illegal.id].cards, profile.decks.short.cards);
  assert(!validateDeck(copied.decks[illegal.id], copied.collection, deckCardsById).valid);
  const changed = await store.update(copied, latest => saveDeckDraft(latest, {
    id: legal.id, name: 'My edited copy', cards: { ...starter, card_16: 3 },
  }, deckCardsById));
  assert.equal(changed.decks[legal.id].name, 'My edited copy');
  assert.deepEqual(changed.decks.custom, profile.decks.custom);
  assert.deepEqual(changed.decks[second.id].cards, profile.decks.custom.cards);
  assert.deepEqual(changed.collection, profile.collection);
  assert.equal(changed.selectedDeckId, 'custom');
});

test('Economy draws interleaved with a seeded real match do not consume or change the match RNG stream', async () => {
  const trace = [];
  const withEconomy = [];
  const noEconomy = simulateMatch(20270701, catalog, undefined, { observeMatchRandom: value => trace.push(value) });
  const interleaved = simulateMatch(20270701, catalog, undefined, { observeMatchRandom: value => withEconomy.push(value) });
  let draws = 0;
  const store = createStore(memory(), { rng: () => { draws++; return 0.25; } });
  const { profile } = await store.initialize();
  const opening = interleaved.next();
  const pack = await store.openPack(profile, getUnopenedPacks(profile)[0].id);
  assert.equal(pack.opening.cards.length, 9);
  assert.equal(draws, 9);
  assert.equal(opening.done, false);
  const finish = match => {
    for (let step = match.next(); ; step = match.next()) {
      if (step.done) return step.value;
    }
  };
  const withResult = finish(interleaved);
  const referenceResult = finish(noEconomy);
  assert.equal(withResult.failure, null);
  assert.equal(referenceResult.failure, null);
  assert.deepEqual(withResult, referenceResult);
  assert(trace.length > 0);
  assert.deepEqual(withEconomy, trace);
});
