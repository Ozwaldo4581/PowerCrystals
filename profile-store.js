import {
  PROFILE_KEY, PROFILE_VERSION, STANDARD_PACK_COMPOSITION, createProfile, createProfileOperationId, createStandardPack,
  defaultStorage, initializeProfile, loadProfile, migrateProfile, saveProfile, starterCardQuantities, validateDeck, validateProfile,
} from './profile.js';
import { createIndexedProfileStorage } from './profile-indexed-db.js';
import { isMatchReward } from './match-rewards.js';
import { getPromotionPackCount, normalizePromotionCode } from './promotion-codes.js';

export { STANDARD_PACK_COMPOSITION, createProfileOperationId };
export const STANDARD_PACK_PRICE = 200;
const destructionValues = Object.freeze({ Common: 5, Uncommon: 10, Rare: 15 });
const rarities = Object.keys(STANDARD_PACK_COMPOSITION);

function collectibleRarity(cardId, deckCardsById) {
  if (typeof cardId !== 'string' || !/^card_\d+$/.test(cardId) || !Object.hasOwn(deckCardsById, cardId)) return null;
  const card = deckCardsById[cardId];
  if (card?.id === cardId && rarities.includes(card.rarity) &&
      card.disabled !== true && card.enabled !== false && card.collectible !== false) return card.rarity;
  return null;
}

/** Build from the validated ordinary deck catalog, which excludes match forms and reserved cards. */
export function buildStandardPackPools(deckCardsById) {
  const pools = { Common: [], Uncommon: [], Rare: [] };
  for (const cardId of Object.keys(deckCardsById)) {
    const rarity = collectibleRarity(cardId, deckCardsById);
    if (rarity) pools[rarity].push(cardId);
  }
  for (const rarity of rarities) {
    if (pools[rarity].length === 0) throw new Error(`Standard packs require a nonempty ${rarity} card pool.`);
    Object.freeze(pools[rarity]);
  }
  return Object.freeze(pools);
}

function secureIndex(length) {
  const sample = new Uint32Array(1);
  const range = 2 ** 32;
  const cutoff = range - (range % length);
  do globalThis.crypto.getRandomValues(sample);
  while (sample[0] >= cutoff);
  return sample[0] % length;
}

export function rollStandardPack(pools, rng) {
  return rarities.flatMap(rarity => {
    const pool = pools[rarity];
    if (!pool?.length) throw new Error(`Standard packs require a nonempty ${rarity} card pool.`);
    return Array.from({ length: STANDARD_PACK_COMPOSITION[rarity] }, () => {
      const random = rng?.();
      if (rng && (!(random >= 0 && random < 1) || typeof random !== 'number')) {
        throw new Error('Pack randomness must produce a number in [0, 1).');
      }
      const index = rng ? Math.floor(random * pool.length) : secureIndex(pool.length);
      return { cardId: pool[index], rarity };
    });
  });
}

export const getUnopenedPacks = profile => profile.packs.filter(pack => pack.opening === null);

export function getLatestOpening(profile) {
  return profile.packs.reduce((latest, { opening }) =>
    opening && (!latest || opening.openedRevision > latest.openedRevision) ? opening : latest, null);
}

function quoteDestruction(profile, cardId, starterCards, deckCardsById) {
  const copies = cards => Object.hasOwn(cards, cardId) ? cards[cardId] : 0;
  const owned = copies(profile.collection);
  const protectedQuantity = Object.values(profile.decks).reduce((largest, deck) =>
    Math.max(largest, copies(deck.cards)), copies(starterCards));
  const value = destructionValues[collectibleRarity(cardId, deckCardsById)] ?? 0;
  return { owned, protected: protectedQuantity, destructible: value ? Math.max(0, owned - protectedQuantity) : 0, value };
}

export function getDestructionQuote(profile, cardId, decksById, deckCardsById) {
  return quoteDestruction(profile, cardId, starterCardQuantities(decksById), deckCardsById);
}

function assertCurrentRevision(current, expected) {
  if (current.revision !== expected.revision) {
    throw new Error('Your profile changed. Review the updated information and try again.');
  }
}

function validateRequestId(requestId) {
  if (typeof requestId !== 'string' || !requestId.trim()) throw new Error('A transaction identifier is required.');
}

function defaultIndexedDB() {
  try { return globalThis.indexedDB; }
  catch (error) { return { open() { throw error; } }; }
}

/** One authoritative record for collection, economy, deck and audio writes. */
export function createProfileStore(options) {
  const {
    decksById, deckCardsById, storage = defaultStorage(), key = PROFILE_KEY, locks = globalThis.navigator?.locks,
    rng, now = Date.now, idFactory = createProfileOperationId,
  } = options;
  const starterCards = starterCardQuantities(decksById);
  const indexed = Object.hasOwn(options, 'storage') ? null :
    createIndexedProfileStorage(options.indexedDB === undefined ? defaultIndexedDB() : options.indexedDB, key);
  let fallback;
  let pools;
  let updates;
  let indexedSnapshot = { profile: null, persisted: false };

  function channel() {
    if (updates === undefined) {
      try { updates = new BroadcastChannel(`${key}.changed`); }
      catch { updates = null; }
    }
    return updates;
  }

  function notify() {
    try { channel()?.postMessage(key); }
    catch { /* Notifications are separate from the durable save. */ }
  }

  // The injectable storage adapter uses one synchronous document and the supplied lock.
  // Native browser operations use IndexedDB to avoid per-renderer localStorage caches.
  const exclusive = async operation => locks ? locks.request(`${key}.write`, async () => operation()) : operation();

  function stored() {
    return loadProfile(storage, key, idFactory);
  }

  function practiceProfile(profile) {
    const starter = profile ?? createProfile(decksById, now(), idFactory);
    return { ...starter, crystalShards: 0, packs: [] };
  }

  function cached(profile, persisted) {
    indexedSnapshot = { profile: profile ? structuredClone(profile) : indexedSnapshot.profile, persisted };
    return structuredClone(indexedSnapshot);
  }

  async function initializeIndexed() {
    let legacy;
    let result;
    try {
      result = await indexed.write(raw => {
        if (raw !== undefined) {
          const profile = migrateProfile(raw, idFactory);
          if (raw.version !== PROFILE_VERSION) {
            return { write: profile, result: { status: 'migrated', profile, persisted: true } };
          }
          return { result: { status: 'loaded', profile, persisted: true } };
        }
        legacy = stored();
        if (legacy.status !== 'loaded' && legacy.status !== 'missing') return { result: legacy };
        const profile = legacy.profile ?? createProfile(decksById, now(), idFactory);
        const status = legacy.status === 'loaded' ? 'migrated' : 'created';
        return { write: profile, result: { status, profile, persisted: true } };
      });
    } catch (error) {
      legacy ??= stored();
      result = { status: 'unavailable', error };
    }
    if (result.persisted) {
      if (result.status === 'migrated' && legacy?.status === 'loaded') {
        // A failed cleanup cannot affect the already committed canonical profile.
        try { if (storage.getItem(key) === legacy.storageText) storage.removeItem(key); }
        catch { /* Keep the original bytes if legacy storage is unavailable. */ }
      }
      if (result.status !== 'loaded') notify();
      return { ...result, ...cached(result.profile, true) };
    }
    return { ...result, ...cached(practiceProfile(legacy?.profile), false) };
  }

  function readState() {
    if (indexed) return structuredClone(indexedSnapshot);
    const record = stored();
    if (record.status === 'loaded' && !record.needsMigration) return { profile: record.profile, persisted: true };
    return { profile: structuredClone(fallback ?? record.profile), persisted: false };
  }

  async function readLatest() {
    if (!indexed) return readState();
    try { return cached(validateProfile(await indexed.read()), true); }
    catch { return cached(null, false); }
  }

  async function transact(profileId, apply, onProfileChanged) {
    function transaction(current) {
      if (current.profileId !== profileId) {
        if (onProfileChanged) return { result: { profile: current, ...onProfileChanged } };
        throw new Error('This profile has been replaced. Open the screen again and retry.');
      }
      const { next, ...receipt } = apply(current);
      if (!next) return { result: { profile: current, ...receipt } };
      const revision = next.profileId === current.profileId ? current.revision + 1 : 0;
      const profile = validateProfile({ ...next, revision });
      return { write: profile, result: { profile, ...receipt } };
    }

    if (indexed) {
      let changed = false;
      const receipt = await indexed.write(raw => {
        if (raw === undefined) throw new Error('Saved profile is unavailable. Reload the game and try again.');
        const result = transaction(validateProfile(raw));
        changed = result.write !== undefined;
        return result;
      });
      cached(receipt.profile, true);
      if (changed) notify();
      return receipt;
    }

    return exclusive(() => {
      const record = stored();
      if (record.status !== 'loaded' || record.needsMigration) {
        throw new Error('Saved profile is unavailable. Reload the game and try again.');
      }
      const { write, result } = transaction(record.profile);
      if (write) fallback = saveProfile(write, storage, key, record.storageText);
      return result;
    });
  }

  function addPacks(profile, source, timestamp, sourceId, count = 1) {
    const acquiredAt = new Date(timestamp).toISOString();
    const packs = Array.from({ length: count }, () => createStandardPack(idFactory(), source, acquiredAt, sourceId));
    return { packs, next: { ...profile, packs: [...profile.packs, ...packs] } };
  }

  return {
    async initialize() {
      if (indexed) return initializeIndexed();
      return exclusive(() => {
        const result = initializeProfile(decksById, storage, key, { now, idFactory });
        fallback = result.profile;
        return { ...result, profile: structuredClone(result.profile) };
      });
    },
    read: () => readState().profile,
    readState,
    readLatest,
    subscribe(listener) {
      if (indexed) {
        const updates = channel();
        const receive = event => { if (event.data === key) listener(); };
        updates?.addEventListener('message', receive);
        return () => updates?.removeEventListener('message', receive);
      }
      const receive = event => { if (event.key === key || event.key === null) listener(); };
      globalThis.window?.addEventListener('storage', receive);
      return () => globalThis.window?.removeEventListener('storage', receive);
    },
    async update(expected, updateSettingsAndDecks) {
      const { profile } = await transact(expected?.profileId, current => {
        assertCurrentRevision(current, expected);
        const { decks, selectedDeckId, audioSettings } = updateSettingsAndDecks(structuredClone(current));
        const selected = Object.hasOwn(decks, selectedDeckId) ? decks[selectedDeckId] : null;
        const wasValid = current.selectedDeckId === selectedDeckId &&
          validateDeck(current.decks[current.selectedDeckId], current.collection, deckCardsById).valid;
        const newlyInvalid = selected && (wasValid || selectedDeckId !== current.selectedDeckId) &&
          !validateDeck(selected, current.collection, deckCardsById).valid;
        const activeId = selected && !newlyInvalid ? selectedDeckId : null;
        return { next: { ...current, decks, selectedDeckId: activeId, audioSettings } };
      });
      return profile;
    },
    async purchase(expected, requestId) {
      validateRequestId(requestId);
      return transact(expected?.profileId, current => {
        const previous = Object.hasOwn(current.economyTransactions, requestId) && current.economyTransactions[requestId];
        if (previous) {
          if (previous.type !== 'purchase') throw new Error('This transaction identifier has already been used.');
          return { pack: current.packs.find(pack => pack.id === previous.packId), already: true };
        }
        assertCurrentRevision(current, expected);
        if (current.crystalShards < STANDARD_PACK_PRICE) throw new Error('You need 200 CR to buy a standard pack.');
        const { packs: [pack], next } = addPacks(current, 'purchase', now(), requestId);
        next.crystalShards -= STANDARD_PACK_PRICE;
        next.economyTransactions = { ...current.economyTransactions, [requestId]: { type: 'purchase', packId: pack.id } };
        return { next, pack, already: false };
      });
    },
    async redeemCode(value) {
      const code = normalizePromotionCode(value);
      const packCount = getPromotionPackCount(code);
      if (!packCount) return { status: 'invalid-code' };

      const { profile, persisted } = await readLatest();
      if (!persisted) return { status: 'unavailable' };
      try {
        return await transact(profile.profileId, current => {
          if (current.redeemedCodes.includes(code)) return { status: 'already-redeemed' };

          const { next } = addPacks(current, 'promotion', now(), code, packCount);
          next.redeemedCodes = [...current.redeemedCodes, code];
          return { next, status: 'redeemed', packCount, persisted: true };
        }, { status: 'unavailable' });
      } catch {
        return { status: 'save-failed' };
      }
    },
    async openPack(expected, packId) {
      return transact(expected?.profileId, current => {
        const pack = current.packs.find(pack => pack.id === packId);
        if (!pack) throw new Error('This pack is unavailable.');
        if (pack.opening) return { opening: pack.opening, already: true };
        assertCurrentRevision(current, expected);
        pools ??= buildStandardPackPools(deckCardsById);
        const collection = { ...current.collection };
        const cards = rollStandardPack(pools, rng).map(card => {
          const owned = collection[card.cardId] ?? 0;
          collection[card.cardId] = owned + 1;
          return { ...card, isNew: owned === 0 };
        });
        const opening = { packId, openedAt: new Date(now()).toISOString(), openedRevision: current.revision + 1, cards };
        const packs = current.packs.map(owned => owned.id === packId ? { ...owned, opening } : owned);
        return { next: { ...current, collection, packs }, opening, already: false };
      });
    },
    destructionQuote(profile, cardId) {
      return quoteDestruction(profile, cardId, starterCards, deckCardsById);
    },
    async destroyCards(expected, cardId, quantity, requestId) {
      validateRequestId(requestId);
      return transact(expected?.profileId, current => {
        const previous = Object.hasOwn(current.economyTransactions, requestId) && current.economyTransactions[requestId];
        if (previous) {
          if (previous.type !== 'destruction' || previous.cardId !== cardId || previous.quantity !== quantity) {
            throw new Error('This transaction identifier has already been used.');
          }
          return { proceeds: previous.proceeds, already: true };
        }
        assertCurrentRevision(current, expected);
        const { owned, destructible, value } = quoteDestruction(current, cardId, starterCards, deckCardsById);
        if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > destructible) {
          throw new Error('That quantity exceeds the available unprotected card copies.');
        }
        const proceeds = quantity * value;
        const collection = { ...current.collection };
        if (quantity === owned) delete collection[cardId];
        else collection[cardId] = owned - quantity;
        const economyTransactions = { ...current.economyTransactions,
          [requestId]: { type: 'destruction', cardId, quantity, proceeds } };
        return { next: { ...current, collection, economyTransactions, crystalShards: current.crystalShards + proceeds }, proceeds, already: false };
      });
    },
    async claimMatchReward(profileId, reward) {
      if (!isMatchReward(reward)) return { status: 'ineligible' };
      const { matchId, participantId, rulesVersion, matchRulesVersion, reason, outcome, finalTotalPower, cr, packCount } = reward;
      return transact(profileId, current => {
        if (Object.hasOwn(current.matchRewards, matchId)) {
          const receipt = current.matchRewards[matchId].reward;
          return { ...receipt, receipt, status: 'already-credited' };
        }
        const timestamp = now();
        const { packs, next } = packCount ? addPacks(current, 'victory', timestamp, matchId) : { packs: [], next: { ...current } };
        const receipt = { type: 'match', receiptId: matchId, eligible: true, matchId, participantId, rulesVersion, reason,
          ...(matchRulesVersion !== undefined && { matchRulesVersion }),
          outcome, finalTotalPower, cr, packCount, packId: packs[0]?.id ?? null };
        next.matchRewards = { ...current.matchRewards,
          [matchId]: { matchId, completedAt: new Date(timestamp).toISOString(), reward: receipt } };
        next.crystalShards += cr;
        return { next, ...receipt, receipt, status: 'credited' };
      }, { status: 'profile-changed' });
    },
    async reset(expected) {
      return transact(expected?.profileId, current => {
        assertCurrentRevision(current, expected);
        const next = createProfile(decksById, now(), idFactory);
        if (next.profileId === current.profileId) throw new Error('Could not assign a new profile identifier. Try again.');
        return { next };
      });
    },
  };
}
