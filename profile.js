import { isMatchReward } from './match-rewards.js';
import { normalizePromotionCode } from './promotion-codes.js';

// Persistent local player profile. Kept separate from match state: matches copy
// recipes into fresh card instances and never write back to the collection.
export const PROFILE_KEY = 'power-crystals.profile';
export const PROFILE_VERSION = 3;
export const STARTER_DECK_ID = 'starter-deck';
export const STARTER_DECK_NAME = 'Starter Deck';
export const STANDARD_PACK_COMPOSITION = Object.freeze({ Common: 5, Uncommon: 3, Rare: 1 });
export const STANDARD_PACK_TYPE = 'standard';
const SOURCE_DECK = 'starter_fire_earth';

const plain = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const presentString = value => typeof value === 'string' && value.trim().length > 0;
const nonnegativeInteger = value => Number.isSafeInteger(value) && value >= 0;
const cardIdPattern = /^card_\d+(?:_\d+)?$/;

export function createProfileOperationId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

function cleanCards(cards, label, allowZero = false) {
  if (!plain(cards)) throw new Error(`${label}: card quantities must be an object.`);
  const out = {};
  for (const [id, quantity] of Object.entries(cards)) {
    if (!cardIdPattern.test(id)) throw new Error(`${label}: invalid card ID ${id}.`);
    if (!nonnegativeInteger(quantity) || (!allowZero && quantity === 0)) throw new Error(`${label}: invalid quantity for ${id}.`);
    out[id] = quantity;
  }
  return out;
}

function cleanDeck(deck, key) {
  if (!plain(deck) || typeof deck.id !== 'string' || !deck.id || (key !== undefined && deck.id !== key)) {
    throw new Error(`Deck ${key ?? '?'}: invalid or mismatched deck ID.`);
  }
  if (typeof deck.name !== 'string' || !deck.name.trim()) throw new Error(`Deck ${deck.id}: name is required.`);
  return { ...deck, name: deck.name.trim(), cards: cleanCards(deck.cards, `Deck ${deck.id}`) };
}

export function createStandardPack(id, source, acquiredAt, sourceId = null) {
  return { id, type: STANDARD_PACK_TYPE, source, sourceId, acquiredAt, opening: null };
}

function validatePacks(packs, revision) {
  if (!Array.isArray(packs)) throw new Error('Pack inventory must be an array.');
  const ids = new Set();
  const openingRevisions = new Set();
  for (const pack of packs) {
    if (!plain(pack) || !presentString(pack.id) || ids.has(pack.id) || pack.type !== STANDARD_PACK_TYPE ||
        !['starter', 'purchase', 'victory', 'promotion'].includes(pack.source) || !presentString(pack.acquiredAt) ||
        (pack.source === 'starter' ? pack.sourceId !== null : !presentString(pack.sourceId))) {
      throw new Error('Invalid pack inventory record.');
    }
    ids.add(pack.id);
    if (pack.opening === null) continue;
    const { opening } = pack;
    if (!plain(opening) || opening.packId !== pack.id || !presentString(opening.openedAt) ||
        !Number.isSafeInteger(opening.openedRevision) || opening.openedRevision < 1 || opening.openedRevision > revision ||
        openingRevisions.has(opening.openedRevision) || !Array.isArray(opening.cards)) {
      throw new Error(`Pack ${pack.id}: invalid opening record.`);
    }
    openingRevisions.add(opening.openedRevision);
    const counts = { Common: 0, Uncommon: 0, Rare: 0 };
    for (const card of opening.cards) {
      if (!cardIdPattern.test(card?.cardId) || !Object.hasOwn(counts, card.rarity) || typeof card.isNew !== 'boolean') {
        throw new Error(`Pack ${pack.id}: invalid committed card.`);
      }
      counts[card.rarity]++;
    }
    if (!Object.keys(counts).every(rarity => counts[rarity] === STANDARD_PACK_COMPOSITION[rarity])) {
      throw new Error(`Pack ${pack.id}: invalid committed rarity counts.`);
    }
  }
}

function validateEconomyTransactions(transactions) {
  if (!plain(transactions)) throw new Error('Economy transactions must be an object.');
  for (const [id, entry] of Object.entries(transactions)) {
    if (presentString(id) && plain(entry)) {
      if (entry.type === 'purchase' && presentString(entry.packId)) continue;
      if (entry.type === 'destruction' && cardIdPattern.test(entry.cardId) &&
          nonnegativeInteger(entry.quantity) && entry.quantity > 0 && nonnegativeInteger(entry.proceeds)) continue;
    }
    throw new Error(`Economy transaction ${id}: invalid record.`);
  }
}

/** Audio preferences. Optional in stored v1 profiles; absent or malformed values fall back to defaults. */
export const DEFAULT_AUDIO_SETTINGS = Object.freeze({ master: 0.8, music: 0.6, sfx: 1, muted: false });
const unit = (value, fallback) => (typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback);
export function normalizeAudioSettings(settings) {
  const s = plain(settings) ? settings : {};
  const d = DEFAULT_AUDIO_SETTINGS;
  return { master: unit(s.master, d.master), music: unit(s.music, d.music), sfx: unit(s.sfx, d.sfx),
    muted: typeof s.muted === 'boolean' ? s.muted : d.muted };
}
/** Pure update: returns a validated profile with new audio settings; nothing else changes. */
export function setAudioSettings(profile, settings) {
  return validateProfile({ ...profile, audioSettings: { ...profile.audioSettings, ...normalizeAudioSettings(settings) } });
}

/** Validate and return a normalized deep copy. Throws on malformed data. */
export function validateProfile(profile) {
  if (!plain(profile)) throw new Error('Profile must be an object.');
  if (profile.version !== PROFILE_VERSION) throw new Error(`Unsupported profile version ${profile.version}.`);
  if (!presentString(profile.profileId) || !nonnegativeInteger(profile.revision)) throw new Error('Invalid profile identity or revision.');
  if (!nonnegativeInteger(profile.crystalShards)) throw new Error('Invalid Crystal Shards balance.');
  validatePacks(profile.packs, profile.revision);
  validateEconomyTransactions(profile.economyTransactions);
  const { redeemedCodes } = profile;
  if (!Array.isArray(redeemedCodes) || [...redeemedCodes].some(code => !code || code !== normalizePromotionCode(code)) ||
      new Set(redeemedCodes).size !== redeemedCodes.length) {
    throw new Error('Invalid promotional code history.');
  }
  const next = structuredClone(profile);
  if (!plain(next.decks)) throw new Error('Profile decks must be an object.');
  next.decks = Object.fromEntries(Object.entries(next.decks).map(([id, deck]) => [id, cleanDeck(deck, id)]));
  if (next.selectedDeckId !== null && !Object.hasOwn(next.decks, next.selectedDeckId)) throw new Error('Selected deck does not exist.');
  if (!plain(next.matchRewards)) throw new Error('Match rewards must be an object.');
  const awardedPacks = new Map(next.packs.filter(pack => pack.source === 'victory').map(pack => [pack.id, pack.sourceId]));
  for (const [matchId, record] of Object.entries(next.matchRewards)) {
    if (!plain(record) || record.matchId !== matchId) throw new Error(`Reward ${matchId}: invalid record.`);
    const reward = record.reward;
    if (reward?.type === 'match' && (!isMatchReward(reward) || reward.matchId !== matchId ||
      reward.receiptId !== matchId || !presentString(record.completedAt) ||
      (reward.packCount === 0 ? reward.packId !== null : awardedPacks.get(reward.packId) !== matchId))) {
      throw new Error(`Reward ${matchId}: invalid match receipt.`);
    }
  }
  next.createdAt = String(next.createdAt ?? '');
  next.collection = cleanCards(next.collection, 'Collection', true);
  const audio = plain(next.audioSettings) ? next.audioSettings : {};
  next.audioSettings = { ...audio, ...normalizeAudioSettings(audio) };
  return next;
}

/** Future versions add upgrade steps here. Newer data is never downgraded. */
export function migrateProfile(raw, idFactory = createProfileOperationId) {
  if (!plain(raw) || !Number.isInteger(raw.version)) throw new Error('Profile has no version.');
  if (raw.version > PROFILE_VERSION) throw new Error(`Profile version ${raw.version} is newer than this build.`);
  if (raw.version === 1) return validateProfile({ ...raw, version: PROFILE_VERSION, profileId: idFactory(), revision: 0,
    crystalShards: 0, packs: [], economyTransactions: {}, redeemedCodes: [] });
  if (raw.version === 2) return validateProfile({ ...raw, version: PROFILE_VERSION, redeemedCodes: [] });
  return validateProfile(raw);
}

export function starterCardQuantities(decksById) {
  const recipe = decksById?.[SOURCE_DECK]?.recipe;
  if (!recipe) throw new Error('The fixed Player deck is unavailable.');
  return cleanCards(recipe, 'Player deck');
}

export function createProfile(decksById, now = Date.now(), idFactory = createProfileOperationId) {
  const cards = starterCardQuantities(decksById);
  const createdAt = new Date(now).toISOString();
  return validateProfile({
    version: PROFILE_VERSION,
    profileId: idFactory(),
    revision: 0,
    createdAt,
    collection: { ...cards },
    decks: { [STARTER_DECK_ID]: { id: STARTER_DECK_ID, name: STARTER_DECK_NAME, cards: { ...cards } } },
    selectedDeckId: STARTER_DECK_ID,
    matchRewards: {},
    crystalShards: 200,
    packs: Array.from({ length: 2 }, () => createStandardPack(idFactory(), 'starter', createdAt)),
    economyTransactions: {},
    redeemedCodes: [],
  });
}

export function defaultStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

/** status: 'loaded' | 'missing' | 'invalid' | 'unavailable'. Never writes. */
export function loadProfile(storage = defaultStorage(), key = PROFILE_KEY, idFactory = createProfileOperationId) {
  if (!storage) return { status: 'unavailable', profile: null };
  let text;
  try { text = storage.getItem(key); } catch (error) { return { status: 'unavailable', profile: null, error }; }
  if (text === null) return { status: 'missing', profile: null };
  try {
    const raw = JSON.parse(text);
    return { status: 'loaded', profile: migrateProfile(raw, idFactory), storageText: text, needsMigration: raw.version !== PROFILE_VERSION };
  }
  catch (error) { return { status: 'invalid', profile: null, error }; }
}

export function saveProfile(profile, storage = defaultStorage(), key = PROFILE_KEY, expectedStorageText = undefined) {
  if (!storage) throw new Error('Browser storage is unavailable.');
  const valid = validateProfile(profile);
  const text = JSON.stringify(valid);
  if (expectedStorageText !== undefined) {
    let latest;
    try { latest = storage.getItem(key); }
    catch (error) { throw new Error('Saved profile is unavailable. Reload the game and try again.', { cause: error }); }
    if (latest !== expectedStorageText) throw new Error('Your profile changed. Review the updated information and try again.');
  }
  try { storage.setItem(key, text); }
  catch (error) { throw new Error('Browser storage could not save your profile. Try again.', { cause: error }); }
  return valid;
}

/**
 * Create the profile only when none exists. Unreadable or newer saved data is
 * left untouched; the game then uses an unsaved in-memory starter profile.
 */
export function initializeProfile(decksById, storage = defaultStorage(), key = PROFILE_KEY, {
  now = Date.now, idFactory = createProfileOperationId,
} = {}) {
  const existing = loadProfile(storage, key, idFactory);
  if (existing.status === 'loaded' && !existing.needsMigration) {
    return { status: 'loaded', profile: existing.profile, persisted: true };
  }
  const profile = existing.profile ?? createProfile(decksById, now(), idFactory);
  if (existing.status === 'loaded' || existing.status === 'missing') {
    const status = existing.needsMigration ? 'migrated' : 'created';
    try { return { status, profile: saveProfile(profile, storage, key, existing.storageText ?? null), persisted: true }; }
    catch (error) {
      const latest = loadProfile(storage, key, idFactory);
      if (latest.status === 'loaded' && !latest.needsMigration) return { status: 'loaded', profile: latest.profile, persisted: true };
      return { status: 'unavailable', profile: { ...profile, crystalShards: 0, packs: [] }, persisted: false, error };
    }
  }
  return { ...existing, profile: { ...profile, crystalShards: 0, packs: [] }, persisted: false };
}

// Pure profile updates: each returns a new validated profile; call saveProfile to persist.
export function createDeckId(profile) {
  let id;
  do id = `deck-${createProfileOperationId()}`;
  while (Object.hasOwn(profile.decks, id));
  return id;
}

export function saveDeck(profile, deck) {
  const next = validateProfile(profile);
  const clean = cleanDeck(structuredClone({ ...deck, id: deck.id ?? createDeckId(next) }));
  next.decks = { ...next.decks, [clean.id]: clean };
  return validateProfile(next);
}

/**
 * Foundation decks use 50 owned copies. Check starting-deck availability when
 * the caller supplies a playable deck catalog. Stored quantities are independent
 * of availability, and several decks can reference the same owned copies.
 */
export const DECK_SIZE = 50;
export function validateDeck(deck, collection, deckCardsById) {
  const issues = [];
  if (!plain(deck?.cards)) issues.push({ type: 'recipe' });
  const cards = plain(deck?.cards) ? deck.cards : {};
  let total = 0;
  for (const [cardId, inDeck] of Object.entries(cards)) {
    if (!nonnegativeInteger(inDeck) || inDeck === 0) {
      issues.push({ type: 'quantity', cardId, inDeck });
      continue;
    }
    total += inDeck;
    const owned = collection?.[cardId] ?? 0;
    if (inDeck > owned) issues.push({ type: 'copies', cardId, inDeck, owned });
  }
  if (total !== DECK_SIZE) issues.unshift({ type: 'size', total, required: DECK_SIZE });
  if (deckCardsById) {
    for (const cardId of Object.keys(cards)) {
      if (!Object.hasOwn(deckCardsById, cardId)) issues.push({ type: 'unavailable', cardId });
    }
  }
  return { valid: issues.length === 0, total, issues };
}

/** Only a valid deck may be selected for matches. */
export function selectDeck(profile, deckId, deckCardsById) {
  if (!Object.hasOwn(profile.decks, deckId)) throw new Error(`Unknown deck ${deckId}.`);
  if (!validateDeck(profile.decks[deckId], profile.collection, deckCardsById).valid) throw new Error(`Deck ${deckId} is not a legal deck.`);
  return validateProfile({ ...profile, selectedDeckId: deckId });
}

export const hasMatchReward = (profile, matchId) => Object.hasOwn(profile.matchRewards, matchId);

/** Records a completed match once. A repeated match ID returns recorded: false. */
export function recordMatchReward(profile, matchId, reward = {}, now = Date.now()) {
  if (typeof matchId !== 'string' && typeof matchId !== 'number') throw new Error('A match ID is required.');
  const id = String(matchId);
  if (hasMatchReward(profile, id)) return { profile: validateProfile(profile), recorded: false };
  const next = validateProfile(profile);
  next.matchRewards = { ...next.matchRewards,
    [id]: { matchId: id, completedAt: new Date(now).toISOString(), reward: structuredClone(reward) } };
  return { profile: validateProfile(next), recorded: true };
}
