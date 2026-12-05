// Persistent local player profile. Kept separate from match state: matches copy
// recipes into fresh card instances and never write back to the collection.
export const PROFILE_KEY = 'power-crystals.profile';
export const PROFILE_VERSION = 1;
export const STARTER_DECK_ID = 'starter-deck';
export const STARTER_DECK_NAME = 'Starter Deck';
const SOURCE_DECK = 'starter_fire_earth';

const plain = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

function cleanCards(cards, label, allowZero = false) {
  if (!plain(cards)) throw new Error(`${label}: card quantities must be an object.`);
  const out = {};
  for (const [id, quantity] of Object.entries(cards)) {
    if (!/^card_\d+$/.test(id)) throw new Error(`${label}: invalid card ID ${id}.`);
    if (!Number.isInteger(quantity) || quantity < (allowZero ? 0 : 1)) throw new Error(`${label}: invalid quantity for ${id}.`);
    out[id] = quantity;
  }
  return out;
}

function cleanDeck(deck, key) {
  if (!plain(deck) || typeof deck.id !== 'string' || !deck.id || (key !== undefined && deck.id !== key)) {
    throw new Error(`Deck ${key ?? '?'}: invalid or mismatched deck ID.`);
  }
  if (typeof deck.name !== 'string' || !deck.name.trim()) throw new Error(`Deck ${deck.id}: name is required.`);
  return { id: deck.id, name: deck.name.trim(), cards: cleanCards(deck.cards, `Deck ${deck.id}`) };
}

/** Audio preferences. Optional in stored v1 profiles; absent or malformed values fall back to defaults. */
export const DEFAULT_AUDIO_SETTINGS = Object.freeze({ master: 0.8, music: 0.6, sfx: 0.8, muted: false });
const unit = (value, fallback) => (typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback);
export function normalizeAudioSettings(settings) {
  const s = plain(settings) ? settings : {};
  const d = DEFAULT_AUDIO_SETTINGS;
  return { master: unit(s.master, d.master), music: unit(s.music, d.music), sfx: unit(s.sfx, d.sfx),
    muted: typeof s.muted === 'boolean' ? s.muted : d.muted };
}
/** Pure update: returns a validated profile with new audio settings; nothing else changes. */
export function setAudioSettings(profile, settings) {
  return validateProfile({ ...profile, audioSettings: normalizeAudioSettings(settings) });
}

/** Validate and return a normalized deep copy. Throws on malformed data. */
export function validateProfile(profile) {
  if (!plain(profile)) throw new Error('Profile must be an object.');
  if (profile.version !== PROFILE_VERSION) throw new Error(`Unsupported profile version ${profile.version}.`);
  const decks = {};
  if (!plain(profile.decks)) throw new Error('Profile decks must be an object.');
  for (const [id, deck] of Object.entries(profile.decks)) decks[id] = cleanDeck(deck, id);
  if (!Object.hasOwn(decks, profile.selectedDeckId)) throw new Error('Selected deck does not exist.');
  if (!plain(profile.matchRewards)) throw new Error('Match rewards must be an object.');
  const matchRewards = {};
  for (const [matchId, record] of Object.entries(profile.matchRewards)) {
    if (!plain(record) || record.matchId !== matchId) throw new Error(`Reward ${matchId}: invalid record.`);
    matchRewards[matchId] = structuredClone(record);
  }
  return {
    version: PROFILE_VERSION,
    createdAt: String(profile.createdAt ?? ''),
    collection: cleanCards(profile.collection, 'Collection', true),
    decks,
    selectedDeckId: profile.selectedDeckId,
    matchRewards,
    audioSettings: normalizeAudioSettings(profile.audioSettings),
  };
}

/** Future versions add upgrade steps here. Newer data is never downgraded. */
export function migrateProfile(raw) {
  if (!plain(raw) || !Number.isInteger(raw.version)) throw new Error('Profile has no version.');
  if (raw.version > PROFILE_VERSION) throw new Error(`Profile version ${raw.version} is newer than this build.`);
  return validateProfile(raw);
}

export function createProfile(decksById, now = Date.now()) {
  const recipe = decksById?.[SOURCE_DECK]?.recipe;
  if (!recipe) throw new Error('The fixed Player deck is unavailable.');
  const cards = cleanCards({ ...recipe }, 'Player deck');
  return validateProfile({
    version: PROFILE_VERSION,
    createdAt: new Date(now).toISOString(),
    collection: { ...cards },
    decks: { [STARTER_DECK_ID]: { id: STARTER_DECK_ID, name: STARTER_DECK_NAME, cards: { ...cards } } },
    selectedDeckId: STARTER_DECK_ID,
    matchRewards: {},
  });
}

function defaultStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

/** status: 'loaded' | 'missing' | 'invalid' | 'unavailable'. Never writes. */
export function loadProfile(storage = defaultStorage(), key = PROFILE_KEY) {
  if (!storage) return { status: 'unavailable', profile: null };
  let text;
  try { text = storage.getItem(key); } catch (error) { return { status: 'unavailable', profile: null, error }; }
  if (text === null) return { status: 'missing', profile: null };
  try { return { status: 'loaded', profile: migrateProfile(JSON.parse(text)) }; }
  catch (error) { return { status: 'invalid', profile: null, error }; }
}

export function saveProfile(profile, storage = defaultStorage(), key = PROFILE_KEY) {
  if (!storage) throw new Error('Browser storage is unavailable.');
  const valid = validateProfile(profile);
  storage.setItem(key, JSON.stringify(valid));
  return valid;
}

/**
 * Create the profile only when none exists. Unreadable or newer saved data is
 * left untouched; the game then uses an unsaved in-memory starter profile.
 */
export function initializeProfile(decksById, storage = defaultStorage(), key = PROFILE_KEY) {
  const existing = loadProfile(storage, key);
  if (existing.status === 'loaded') return { ...existing, persisted: true };
  if (existing.status === 'missing') {
    try { return { status: 'created', profile: saveProfile(createProfile(decksById), storage, key), persisted: true }; }
    catch (error) { return { status: 'unavailable', profile: createProfile(decksById), persisted: false, error }; }
  }
  return { ...existing, profile: createProfile(decksById), persisted: false };
}

// Pure profile updates: each returns a new validated profile; call saveProfile to persist.
export function createDeckId(profile) {
  let id;
  do id = `deck-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;
  while (Object.hasOwn(profile.decks, id));
  return id;
}

export function saveDeck(profile, deck) {
  const next = validateProfile(profile);
  const clean = cleanDeck({ ...deck, id: deck.id ?? createDeckId(next) });
  next.decks[clean.id] = clean;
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
  const cards = deck?.cards ?? {};
  const total = Object.values(cards).reduce((sum, n) => sum + n, 0);
  if (total !== DECK_SIZE) issues.push({ type: 'size', total, required: DECK_SIZE });
  for (const [cardId, inDeck] of Object.entries(cards)) {
    const owned = collection?.[cardId] ?? 0;
    if (inDeck > owned) issues.push({ type: 'copies', cardId, inDeck, owned });
  }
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

/**
 * Temporary foundation victory reward: nine cards drawn independently, with
 * replacement, from the supplied ordinary playable IDs at equal odds. No rarity
 * weighting, quotas or duplicate protection (the rarity system is deferred).
 */
export const REWARD_CARD_COUNT = 9;
/** Only a completed match won by the human Player earns a pack (never defeats, draws or concessions). */
export const isRewardEligible = result => Boolean(result?.matchId) && result.winner === 'player' && result.reason !== 'concession';
export function rollRewardCards(cardIds, rng = Math.random) {
  const pool = [...new Set(cardIds)];
  if (!pool.length) throw new Error('No eligible reward cards.');
  return Array.from({ length: REWARD_CARD_COUNT }, () => pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))]);
}

/**
 * Adds a victory pack to the collection and records it under the match ID in the
 * same profile update, so a match can never pay out twice. Repeated calls return
 * granted: false with the originally recorded cards.
 */
export function grantVictoryReward(profile, matchId, cardIds, now = Date.now()) {
  const id = String(matchId);
  if (hasMatchReward(profile, id)) {
    return { profile: validateProfile(profile), granted: false, cards: [...(profile.matchRewards[id].reward?.cards ?? [])] };
  }
  if (!Array.isArray(cardIds) || cardIds.length !== REWARD_CARD_COUNT) throw new Error(`A victory pack has exactly ${REWARD_CARD_COUNT} cards.`);
  const { profile: next } = recordMatchReward(profile, id, { type: 'victory', cards: [...cardIds] }, now);
  for (const cardId of cardIds) next.collection[cardId] = (next.collection[cardId] ?? 0) + 1;
  return { profile: validateProfile(next), granted: true, cards: [...cardIds] };
}

export const hasMatchReward = (profile, matchId) => Object.hasOwn(profile.matchRewards, matchId);

/** Records a completed match once. A repeated match ID returns recorded: false. */
export function recordMatchReward(profile, matchId, reward = {}, now = Date.now()) {
  if (typeof matchId !== 'string' && typeof matchId !== 'number') throw new Error('A match ID is required.');
  const id = String(matchId);
  if (hasMatchReward(profile, id)) return { profile: validateProfile(profile), recorded: false };
  const next = validateProfile(profile);
  next.matchRewards[id] = { matchId: id, completedAt: new Date(now).toISOString(), reward: structuredClone(reward) };
  return { profile: validateProfile(next), recorded: true };
}
