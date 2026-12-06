import { createCheckReport } from './check-report.js';
import { loadFixedDecks } from './fixed-decks.js';
import { loadPlayableCatalog } from './playable-catalog.js';
import { createSession } from './session.js';
import { PROFILE_KEY, PROFILE_VERSION, STARTER_DECK_ID, initializeProfile, loadProfile, saveProfile,
  saveDeck, selectDeck, recordMatchReward, hasMatchReward } from './profile.js';
import { createIndexedProfileStorage } from './profile-indexed-db.js';
import { createProfileResetView } from './profile-reset-view.js';
import { createProfileStore, getUnopenedPacks } from './profile-store.js';
import { calculateReward, completedMatch } from './scripts/phase-39-reward-fixture.mjs';

const { check, assert, equal, finish, fail } = createCheckReport();
const KEY = 'test-profile';
function memory(seed = {}) {
  const data = new Map(Object.entries(seed));
  let writes = 0;
  return { getItem: k => data.has(k) ? data.get(k) : null, setItem(k, v) { writes++; data.set(k, String(v)); },
    get writes() { return writes; }, raw: k => data.get(k) };
}
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(predicate, label, attempts = 150) {
  for (let i = 0; i < attempts; i++) { if (await predicate()) return; await delay(40); }
  throw new Error(label);
}

function removeFixtureProfile(key) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('power-crystals');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      const transaction = database.transaction('profiles', 'readwrite');
      transaction.objectStore('profiles').delete(key);
      transaction.oncomplete = () => { database.close(); resolve(); };
      transaction.onabort = () => { database.close(); reject(transaction.error); };
    };
  });
}

async function run({ decksById, cardsById }) {
  const recipe = decksById.starter_fire_earth.recipe;

  check('A missing profile initializes the collection and Starter Deck from the fixed Player recipe', () => {
    const store = memory();
    const { status, profile, persisted } = initializeProfile(decksById, store, KEY);
    equal([status, persisted, profile.version, profile.selectedDeckId], ['created', true, PROFILE_VERSION, STARTER_DECK_ID], 'created and selected');
    equal(profile.collection, { ...recipe }, 'owned quantities equal the Player deck');
    equal(profile.decks[STARTER_DECK_ID], { id: STARTER_DECK_ID, name: 'Starter Deck', cards: { ...recipe } }, 'Starter Deck recipe');
    equal([Object.values(profile.collection).reduce((a, b) => a + b, 0), profile.matchRewards], [50, {}], '50 owned copies, no rewards');
    equal([profile.crystalShards, getUnopenedPacks(profile).length], [200, 2], 'starting economy');
    assert(Object.keys(profile.collection).every(id => cardsById[id]), 'stable catalog card IDs');
    equal(JSON.parse(store.raw(KEY)), profile, 'written to storage');
  });

  check('Startup, refresh and update loads never overwrite existing progress', () => {
    const store = memory();
    let { profile } = initializeProfile(decksById, store, KEY);
    profile = saveDeck(profile, { id: 'deck-custom', name: 'Custom', cards: { ...profile.decks[STARTER_DECK_ID].cards } });
    profile = selectDeck(profile, 'deck-custom');
    profile.collection.card_18 += 1;
    saveProfile(profile, store, KEY);
    const saved = store.raw(KEY), writes = store.writes;
    for (let i = 0; i < 3; i++) equal(initializeProfile(decksById, store, KEY).status, 'loaded', 'reload uses saved profile');
    equal([store.raw(KEY), store.writes], [saved, writes], 'no writes on repeated startup');
  });

  check('Corrupt or newer saved data is preserved rather than replaced', () => {
    for (const text of ['{broken', JSON.stringify({ version: PROFILE_VERSION + 1, future: true })]) {
      const store = memory({ [KEY]: text });
      const result = initializeProfile(decksById, store, KEY);
      equal([result.status, result.persisted, store.raw(KEY), store.writes], ['invalid', false, text, 0], 'untouched');
      equal(result.profile.selectedDeckId, STARTER_DECK_ID, 'game still gets an unsaved starter profile');
    }
  });

  check('Version 1 migration preserves existing progress and initializes zero Crystal Shards and packs', () => {
    const original = initializeProfile(decksById, memory(), KEY).profile;
    const { profileId, revision, crystalShards, packs, economyTransactions, ...data } = original;
    const legacy = { ...data, version: 1, collection: { ...data.collection, card_16: 11 },
      audioSettings: { master: 0.25, music: 0.3, sfx: 0.61, muted: true },
      matchRewards: { old: { matchId: 'old', completedAt: '2025-01-01T00:00:00.000Z',
        reward: { type: 'victory', cards: Array(9).fill('card_16') } } } };
    const store = memory({ [KEY]: JSON.stringify(legacy) });
    const result = initializeProfile(decksById, store, KEY);
    equal([result.status, result.persisted, result.profile.crystalShards, getUnopenedPacks(result.profile).length],
      ['migrated', true, 0, 0], 'migration grants no currency or packs');
    for (const key of ['createdAt', 'collection', 'decks', 'selectedDeckId', 'audioSettings', 'matchRewards']) {
      equal(result.profile[key], legacy[key], `${key} preserved`);
    }
    equal(initializeProfile(decksById, store, KEY).status, 'loaded', 'subsequent startup uses migrated profile');
    equal(store.writes, 1, 'one durable migration write');
  });

  check('Saving and loading round-trips multiple uniquely identified decks and selection', () => {
    const store = memory();
    let { profile } = initializeProfile(decksById, store, KEY);
    profile = saveDeck(profile, { name: 'Alpha', cards: { card_16: 2 } });
    profile = saveDeck(profile, { name: 'Beta', cards: { ...profile.collection } });
    const ids = Object.keys(profile.decks);
    equal([ids.length, new Set(ids).size], [3, 3], 'unique deck IDs');
    profile = saveDeck(profile, { ...profile.decks[ids[1]], name: 'Alpha 2' });
    profile = selectDeck(profile, ids[2]);
    saveProfile(profile, store, KEY);
    const loaded = loadProfile(store, KEY);
    equal([loaded.status, loaded.profile], ['loaded', profile], 'exact round trip');
    equal(loaded.profile.decks[ids[1]].name, 'Alpha 2', 'existing ID updates in place');
    let threw = false;
    try { selectDeck(profile, 'missing'); } catch { threw = true; }
    assert(threw, 'unknown deck cannot be selected');
    threw = false;
    try { selectDeck(profile, ids[1]); } catch { threw = true; }
    assert(threw, 'an incomplete deck cannot be selected for matches');
    threw = false;
    try { saveDeck(profile, { name: 'Bad', cards: { card_18: 0 } }); } catch { threw = true; }
    assert(threw, 'invalid quantities are rejected');
  });

  check('Completed match rewards are recorded once', () => {
    const store = memory();
    let { profile } = initializeProfile(decksById, store, KEY);
    const first = recordMatchReward(profile, 'match-7', { crystals: 0 });
    const repeat = recordMatchReward(first.profile, 'match-7', { crystals: 999 });
    equal([first.recorded, repeat.recorded, hasMatchReward(repeat.profile, 'match-7')], [true, false, true], 'duplicate rejected');
    equal(repeat.profile.matchRewards['match-7'].reward, { crystals: 0 }, 'original record kept');
    saveProfile(repeat.profile, store, KEY);
    equal(Object.keys(loadProfile(store, KEY).profile.matchRewards), ['match-7'], 'persists');
  });

  check('Match play and restart never alter owned quantities', () => {
    const store = memory();
    const { profile } = initializeProfile(decksById, store, KEY);
    const saved = store.raw(KEY);
    let state;
    const game = createSession({ decksById, cardsById, render: next => { state = next; }, schedule() {} });
    game.start();
    const player = state.participants.player;
    player.spent.push(player.hand.pop()); // Simulate using a card.
    game.start();
    game.stop();
    equal([store.raw(KEY), profile.collection], [saved, { ...recipe }], 'collection untouched by match state');
  });

  const markup = await fetch('./index.html').then(response => response.text());
  const template = new DOMParser().parseFromString(markup, 'text/html');
  const resetDialog = document.importNode(template.getElementById('delete-profile-dialog'), true);
  const resetButton = document.importNode(template.getElementById('delete-profile-btn'), true);
  document.body.append(resetButton, resetDialog);
  const resetStorage = memory({ unrelated: 'leave intact' });
  const resetStore = createProfileStore({ decksById, deckCardsById: cardsById, storage: resetStorage, key: KEY });
  const { profile: initial } = await resetStore.initialize();
  const progressed = await resetStore.purchase(initial, 'profile-checks-purchase');
  const withDeck = await resetStore.update(progressed.profile, current =>
    saveDeck(current, { id: 'saved-custom', name: 'Saved Deck', cards: { card_16: 1 } }));
  let replacement;
  createProfileResetView({ dialog: resetDialog, opener: resetButton, getProfile: () => resetStore.read(),
    resetProfile: expected => resetStore.reset(expected), onReset: fresh => { replacement = fresh; } });
  const beforeReset = resetStorage.raw(KEY);
  const showReset = async () => {
    resetButton.click();
    await until(() => resetDialog.open, 'profile confirmation did not open');
  };
  try {
    await showReset();
    check('Cancelling the first Delete Profile confirmation preserves the entire profile', () => {
      assert(resetDialog.querySelector('[data-delete-profile-final]').hidden, 'final action unavailable before first confirmation');
      resetDialog.querySelector('[data-delete-profile-first] [data-delete-profile-cancel]').click();
      equal(resetStorage.raw(KEY), beforeReset, 'persistent bytes unchanged');
    });
    await showReset();
    resetDialog.querySelector('[data-delete-profile-next]').click();
    check('Cancelling the final Delete Profile confirmation preserves the entire profile', () => {
      assert(!resetDialog.querySelector('[data-delete-profile-final]').hidden, 'separate final action visible');
      resetDialog.querySelector('[data-delete-profile-final] [data-delete-profile-cancel]').click();
      equal(resetStorage.raw(KEY), beforeReset, 'persistent bytes unchanged');
    });
    await showReset();
    resetDialog.querySelector('[data-delete-profile-next]').click();
    resetDialog.querySelector('[data-delete-profile-confirm]').click();
    await until(() => replacement, 'confirmed deletion did not commit');
    check('Two explicit confirmations replace the profile and preserve unrelated browser storage', () => {
      assert(replacement.profileId !== withDeck.profileId, 'replacement identity');
      equal(Object.keys(replacement.decks), [STARTER_DECK_ID], 'original starter deck only');
      equal(replacement.collection, { ...recipe }, 'original starter quantities');
      equal([replacement.crystalShards, getUnopenedPacks(replacement).length], [200, 2], 'fresh economy');
      equal(resetStorage.raw('unrelated'), 'leave intact', 'unrelated key preserved');
    });
  } finally {
    resetButton.remove();
    resetDialog.remove();
  }

  const concurrencyKey = `phase35-browser-test-${crypto.randomUUID()}`;
  const { deckCardsById } = await loadPlayableCatalog();
  const clients = [0, 0.999999].map(random => createProfileStore({
    decksById, deckCardsById, key: concurrencyKey, rng: () => random,
  }));
  try {
    const started = await Promise.all(clients.map(client => client.initialize()));
    const packId = getUnopenedPacks(started[0].profile)[0].id;
    const opened = await Promise.all(clients.map((client, index) => client.openPack(started[index].profile, packId)));
    const durable = await createIndexedProfileStorage(indexedDB, concurrencyKey).read();
    check('Two native IndexedDB clients initialize once and serialize opening the same pack', () => {
      equal(started.map(result => result.status).sort(), ['created', 'loaded'], 'one starting grant');
      equal(started[0].profile, started[1].profile, 'same starting receipt');
      equal(opened.map(result => result.already).sort(), [false, true], 'one opening commits');
      equal(opened[0].opening, opened[1].opening, 'same cards even though clients would draw differently');
      equal([getUnopenedPacks(durable).length, Object.values(durable.collection).reduce((sum, copies) => sum + copies, 0)],
        [1, 59], 'one pack consumed and nine cards granted');
    });
    const claim = calculateReward(completedMatch('concurrent-match'));
    const claims = await Promise.all(clients.map(client => client.claimMatchReward(durable.profileId, claim)));
    const indexed = createIndexedProfileStorage(indexedDB, concurrencyKey);
    const after = await indexed.read();
    check('Two IndexedDB clients credit one match exactly once and return the same receipt', () => {
      equal(claims.map(result => result.status).sort(), ['already-credited', 'credited'], 'one client writes');
      equal(claims[0].receipt, claims[1].receipt, 'one durable receipt and pack identity');
      equal(after.matchRewards[claim.matchId].reward, claims[0].receipt, 'stored receipt');
      equal([after.crystalShards, getUnopenedPacks(after).length], [252, 2], 'only one balance and inventory increment');
    });

    const failed = calculateReward(completedMatch('aborted-write-match'));
    const originalPut = IDBObjectStore.prototype.put;
    let failure;
    try {
      IDBObjectStore.prototype.put = function (record, key) {
        const request = originalPut.call(this, record, key);
        if (key === concurrencyKey) this.transaction.abort();
        return request;
      };
      await clients[0].claimMatchReward(durable.profileId, failed);
    } catch (error) { failure = error; }
    finally { IDBObjectStore.prototype.put = originalPut; }
    const afterAbort = await indexed.read();
    const retry = await clients[1].claimMatchReward(durable.profileId, failed);
    check('An aborted native IndexedDB reward leaves every field intact and can retry', () => {
      assert(failure, 'a transaction abort cannot report a successful credit');
      equal(afterAbort, after, 'ledger, balance and pack inventory rolled back together');
      equal([retry.status, retry.profile.crystalShards, getUnopenedPacks(retry.profile).length],
        ['credited', 304, 3], 'retry commits once');
    });
    const pending = calculateReward(completedMatch('old-profile-match'));
    const reset = await clients[1].reset(retry.profile);
    const stale = await clients[0].claimMatchReward(durable.profileId, pending);
    const afterReset = await indexed.read();
    check('A reward issued before an IndexedDB profile reset cannot credit the replacement profile', () => {
      equal(stale.status, 'profile-changed', 'claim starts against the current saved identity');
      equal(afterReset, reset.profile, 'the replacement profile keeps exactly its starter grants');
    });
  } finally {
    await removeFixtureProfile(concurrencyKey);
  }

  // The shipped game and real browser storage, including reload.
  const storage = createIndexedProfileStorage(indexedDB, PROFILE_KEY);
  const before = await storage.read();
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:absolute;left:-10000px;width:1280px;height:720px';
  document.body.append(frame);
  const load = () => new Promise(resolve => { frame.addEventListener('load', resolve, { once: true }); frame.src = `./index.html?refresh=${Math.random()}`; });
  try {
    await load();
    await until(() => storage.read(), 'game startup did not create or keep a profile');
    const first = await storage.read();
    check('Game startup creates the profile only when absent', () => {
      if (before) equal(first, before, 'existing profile unchanged');
      else equal(first.collection, { ...recipe }, 'new profile matches starter recipe');
    });
    await load();
    const doc = frame.contentDocument;
    const win = frame.contentWindow;
    const matchMedia = win.matchMedia.bind(win);
    win.matchMedia = query => query === '(prefers-reduced-motion: reduce)' ? { matches: true } : matchMedia(query);
    const getRandomValues = win.crypto.getRandomValues.bind(win.crypto);
    win.crypto.getRandomValues = values => {
      if (!(values instanceof win.Uint32Array) || values.length !== 1) return getRandomValues(values);
      values[0] = 0;
      return values;
    };
    async function finishSetup() {
      await until(() => {
        const error = doc.querySelector('#start-message');
        if (!error.hidden && error.textContent.trim()) throw new Error(error.textContent);
        return doc.querySelector('#setup-token-dialog[open]')?.dataset.stage === 'selection';
      }, 'Player token selection did not open', 300);
      doc.querySelector('#setup-token-dialog input[value="skip"]').click();
      doc.querySelector('#setup-confirm-token').click();
      await until(() => !doc.querySelector('#pass-spells-btn').hidden, 'first Player turn did not start', 300);
    }
    doc.querySelector('#play-btn').click();
    await finishSetup();
    doc.querySelector('#match-menu-btn').click();
    doc.querySelector('#concede-btn').click();
    doc.querySelector('#concede-confirm').click();
    await until(() => doc.querySelector('#match-result-dialog')?.open, 'concession did not open results');
    doc.querySelector('#result-restart').click();
    await finishSetup();
    const afterRematch = await storage.read();
    check('Browser refresh, match start and rematch leave the saved profile untouched', () => {
      equal(afterRematch, first, 'identical persistent data after reload and restart');
    });
  } catch (error) {
    check('Real browser refresh fixture', () => { throw error; });
  } finally { frame.remove(); }
  finish('Uses the real local profile only through the game’s own startup.');
}

loadFixedDecks().then(run).catch(fail);
