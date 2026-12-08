import { CONFIG, MAP, SPACE_TYPES, usesPhase40, usesPlaytestRules } from './config.js';
import { initializeDiceBags } from './dice-bag.js';
import { dealOpeningHands } from './opening-deal.js';
import { beginFirstTurn, commitTurnOrder, PHASES } from './rules.js';
import { deriveShareMarket, emptyHoldings, SHARE_ELEMENTS } from './shares.js';

export const PRE_MATCH_PHASE = PHASES.SETUP;

const ORDINARY_IDS = MAP.spaces.filter(space => !SPACE_TYPES[space.type].special).map(space => space.id);
const ELEMENTS_PER_TYPE = 5;
const WORD_RANGE = 2 ** 32;

export const SETUP_TOKENS = Object.freeze({
  ...Object.fromEntries(SHARE_ELEMENTS.map(element => {
    const id = element.toLowerCase();
    return [id, Object.freeze({ id, label: `+1 ${element}`, element })];
  })),
  skip: Object.freeze({ id: 'skip', label: 'Skip (+50 C)', bonus: 50 }),
  d4: Object.freeze({ id: 'd4', label: 'Add D4 to your bag;' }),
  ...Object.fromEntries(SHARE_ELEMENTS.map(jumpElement => {
    const id = `jump-${jumpElement.toLowerCase()}`;
    return [id, Object.freeze({ id, label: `${jumpElement} Jump`, jumpElement })];
  })),
  reroll: Object.freeze({ id: 'reroll', label: 'Reroll Board', secondOnly: true }),
});

const reject = reason => ({ ok: false, reason });

export function secureRandomFraction() {
  return globalThis.crypto.getRandomValues(new Uint32Array(1))[0] / WORD_RANGE;
}

function setupWord(rng) {
  const sample = rng();
  if (!Number.isFinite(sample) || sample < 0 || sample >= 1) {
    throw new RangeError('Setup RNG must return a fraction in [0, 1).');
  }
  return Math.floor(sample * WORD_RANGE);
}

/** Draw from equal-sized buckets of a 32-bit stream, discarding its short tail. */
export function unbiasedSetupIndex(length, rng) {
  if (!Number.isSafeInteger(length) || length < 1 || length > WORD_RANGE) {
    throw new RangeError('Setup sampling requires a supported nonempty range.');
  }
  const limit = WORD_RANGE - WORD_RANGE % length;
  let word;
  do { word = setupWord(rng); } while (word >= limit);
  return word % length;
}

function shuffle(elements, rng) {
  for (let index = elements.length - 1; index > 0; index--) {
    const other = unbiasedSetupIndex(index + 1, rng);
    [elements[index], elements[other]] = [elements[other], elements[index]];
  }
  return elements;
}

function setElements(territories, elements) {
  for (const [index, id] of ORDINARY_IDS.entries()) territories[id].element = elements[index];
}

function snapshotElements(territories) {
  return Object.freeze(Object.fromEntries(ORDINARY_IDS.map(id => [id, territories[id].element])));
}

function updateSetup(state, changes) {
  state.setup = Object.freeze({ ...state.setup, ...changes });
}

export function setupIsPending(state) {
  return Boolean(state?.setup && state.setup.status !== 'finalized' && state.setup.status !== 'cancelled');
}

export function startMatchSetup(state, rng = secureRandomFraction) {
  if (state.setup || state.matchResult || state.activeParticipant !== null || state.turnOrder.length) {
    return reject('A setup cannot be started for this match.');
  }
  const elements = SHARE_ELEMENTS.flatMap(element => Array(ELEMENTS_PER_TYPE).fill(element));
  setElements(state.territories, shuffle(elements, rng));
  state.phase = PRE_MATCH_PHASE;
  updateSetup(state, {
    id: state.matchId,
    status: 'awaiting-coin',
    initialElements: snapshotElements(state.territories),
    finalElements: null,
    firstParticipant: null,
    turnOrder: Object.freeze([]),
    placementOrder: Object.freeze([]),
    actor: null,
    entitlements: Object.freeze({ player: 1, rival: 1 }),
    choices: Object.freeze([]),
    protectedElement: null,
    bonuses: Object.freeze({ player: 0, rival: 0 }),
  });
  return { ok: true };
}

export function flipMatchSetupCoin(state, setupId, rng = secureRandomFraction) {
  if (!state?.setup || state.setup.id !== setupId || state.setup.status !== 'awaiting-coin' || state.turnOrder.length) {
    return reject('This setup is no longer awaiting its coin flip.');
  }
  const first = setupWord(rng) < WORD_RANGE / 2 ? 'player' : 'rival';
  const committed = commitTurnOrder(state, first);
  if (!committed.ok) return committed;
  const turnOrder = Object.freeze([...state.turnOrder]);
  const placementOrder = Object.freeze([...turnOrder].reverse());
  updateSetup(state, { status: 'placing-tokens', firstParticipant: first, turnOrder, placementOrder, actor: placementOrder[0] });
  return { ok: true };
}

export function eligibleConversionTerritories(territories, element, protectedElement) {
  return ORDINARY_IDS.filter(id => {
    const tile = territories[id];
    return tile && tile.element !== element && tile.element !== protectedElement;
  });
}

function legalSetupTokens(state) {
  const { setup, territories } = state;
  if (setup.status !== 'placing-tokens' || setup.entitlements[setup.actor] !== 1) return [];
  return Object.values(SETUP_TOKENS).filter(token =>
    (token.id !== 'd4' || usesPhase40(state)) &&
    (!token.jumpElement || (usesPlaytestRules(state) && ORDINARY_IDS.some(id => territories[id].element === token.jumpElement))) &&
    (!token.secondOnly || setup.choices.length === 1) &&
    (!token.element || eligibleConversionTerritories(territories, token.element, setup.protectedElement).length > 0));
}

export function commitMatchSetupToken(state, setupId, actor, tokenId, rng = secureRandomFraction) {
  const setup = state?.setup;
  if (!setup || setup.id !== setupId || setup.status !== 'placing-tokens' || setup.actor !== actor) {
    return reject('This participant has no token placement pending.');
  }
  const token = legalSetupTokens(state).find(option => option.id === tokenId);
  if (!token) return reject('This token is unavailable for this placement.');

  const { territories } = state;
  const outcome = { actor, tokenId };
  if (token.element) {
    const eligible = eligibleConversionTerritories(territories, token.element, setup.protectedElement);
    const spaceId = eligible[unbiasedSetupIndex(eligible.length, rng)];
    const territory = territories[spaceId];
    outcome.conversion = Object.freeze({ spaceId, from: territory.element, to: token.element });
    territory.element = token.element;
  } else if (token.jumpElement) {
    state.participants[actor].setupJumpElement = token.jumpElement;
  } else if (token.id === 'reroll') {
    setElements(territories, shuffle(ORDINARY_IDS.map(id => territories[id].element), rng));
  } else if (token.bonus !== undefined) {
    outcome.bonus = token.bonus;
  }

  Object.freeze(outcome);
  const choices = Object.freeze([...setup.choices, outcome]);
  const nextActor = setup.placementOrder[choices.length] ?? null;
  updateSetup(state, {
    status: nextActor ? 'placing-tokens' : 'ready',
    actor: nextActor,
    entitlements: Object.freeze({ ...setup.entitlements, [actor]: 0 }),
    choices,
    protectedElement: nextActor ? token.element ?? null : setup.protectedElement,
    bonuses: Object.freeze({ ...setup.bonuses, [actor]: outcome.bonus ?? 0 }),
    finalElements: nextActor ? null : snapshotElements(territories),
  });
  return { ok: true, outcome };
}

export function finalizeMatchSetup(state, setupId, drawOptions) {
  const setup = state?.setup;
  if (!setup || setup.id !== setupId || setup.status !== 'ready' || state.activeParticipant !== null || state.matchResult ||
      state.turnOrder.length !== 2) {
    return reject('This setup is no longer ready to launch.');
  }
  if (drawOptions?.decksById) dealOpeningHands(state, drawOptions.decksById, drawOptions.shuffleRng);
  for (const [actor, bonus] of Object.entries(setup.bonuses)) {
    state.participants[actor].crystals = CONFIG.startingCrystals + bonus;
  }
  initializeDiceBags(state, setup.choices, drawOptions?.setupRng ?? secureRandomFraction);
  updateSetup(state, { status: 'finalized' });
  return beginFirstTurn(state, drawOptions);
}

export function cancelMatchSetup(state, setupId) {
  if (!setupIsPending(state) || state.setup.id !== setupId) return reject('This setup is no longer pending.');
  updateSetup(state, { status: 'cancelled', actor: null });
  return { ok: true };
}

/** Only public board and setup data cross the presentation and Rival boundary. */
export function getPublicSetup(state) {
  if (!state?.setup) return null;
  const counts = emptyHoldings();
  const territories = Object.fromEntries(ORDINARY_IDS.map(id => {
    const { element, level, baseValue } = state.territories[id];
    counts[element]++;
    return [id, Object.freeze({ element, level, baseValue })];
  }));
  const startingWallets = Object.fromEntries(Object.entries(state.setup.bonuses).map(([actor, bonus]) =>
    [actor, CONFIG.startingCrystals + bonus]));
  const shareMarket = deriveShareMarket(state);
  Object.values(shareMarket).forEach(Object.freeze);
  return Object.freeze({
    ...state.setup,
    territories: Object.freeze(territories),
    counts: Object.freeze(counts),
    legalTokens: Object.freeze(legalSetupTokens(state)),
    startingWallets: Object.freeze(startingWallets),
    shareMarket: Object.freeze(shareMarket),
  });
}
