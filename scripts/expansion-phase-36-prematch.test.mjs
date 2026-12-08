import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CONFIG, DEFAULT_VICTORY_TARGET, MAP, SPACE_TYPES, nextSpaceId } from '../config.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { resolveSelectedDeck, resolveSetupDeck } from '../match-deck.js';
import { startingDecks } from '../opening-deal.js';
import { validateExpansionCards } from '../playable-catalog.js';
import { cancelMatchSetup, commitMatchSetupToken, eligibleConversionTerritories, finalizeMatchSetup, flipMatchSetupCoin,
  getPublicSetup, SETUP_TOKENS, startMatchSetup, unbiasedSetupIndex } from '../prematch.js';
import { saveDeck, selectDeck } from '../profile.js';
import { createProfileStore, getUnopenedPacks } from '../profile-store.js';
import { beginFirstTurn, chooseTurnOrder, commitRoll, concedeMatch, devSkipToVictory, passSpell, PHASES, processArrival,
  stepMovement } from '../rules.js';
import { createSession } from '../session.js';
import { deriveShareMarket, SHARE_ELEMENTS } from '../shares.js';
import { createInitialState } from '../state.js';
import { calculateReward } from './phase-39-reward-fixture.mjs';

const { decksById, cardsById } = validateFixedDecks(JSON.parse(readFileSync(
  new URL('../Power_Crystals_Fixed_Decks.json', import.meta.url))));
const expansion = validateExpansionCards(JSON.parse(readFileSync(
  new URL('../assets/power-crystals-expansion-a.json', import.meta.url))));
const packCardsById = { ...cardsById, ...Object.fromEntries(expansion.map(card => [card.id, card])) };
const word = value => value / 2 ** 32;
const noRng = () => assert.fail('This action must leave RNG untouched.');
const ordinaryIds = MAP.spaces.filter(space => !SPACE_TYPES[space.type].special).map(space => space.id);
const fiveEach = { Fire: 5, Water: 5, Earth: 5, Air: 5 };

function seeded(seed) {
  return () => word(seed = (Math.imul(1664525, seed) + 1013904223) >>> 0);
}

function fixture(first = 'player') {
  const state = createInitialState();
  assert.ok(startMatchSetup(state, seeded(20270701)).ok);
  const id = state.setup.id;
  assert.ok(flipMatchSetupCoin(state, id, () => first === 'player' ? 0 : 0.5).ok);
  return { state, id, commit: (token, rng = noRng) => commitMatchSetupToken(state, id, state.setup.actor, token, rng) };
}

function profileStore(rng = noRng) {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  return createProfileStore({ storage, decksById, deckCardsById: packCardsById, rng, locks: null });
}

test('randomized setup preserves the 24-space circuit and the initial territory properties', () => {
  const before = structuredClone(MAP);
  const state = createInitialState();
  assert.ok(startMatchSetup(state, seeded(42)).ok);
  const setup = getPublicSetup(state);
  assert.equal(state.setup.status, 'awaiting-coin');
  assert.equal(state.phase, PHASES.SETUP);
  assert.equal(MAP.spaces.length, 24);
  assert.deepEqual(MAP.spaces.filter(space => SPACE_TYPES[space.type].special).map(({ id, type }) => [id, type]),
    [[0, 'base'], [6, 'checkpointA'], [12, 'exchange'], [18, 'checkpointB']]);
  for (const [id, space] of MAP.spaces.entries()) {
    assert.equal(space.id, id);
    const next = MAP.spaces[nextSpaceId(id)];
    assert.equal(Math.abs(space.row - next.row) + Math.abs(space.col - next.col), 1);
    const tile = state.territories[id];
    if (SPACE_TYPES[space.type].special) assert.equal(tile, undefined);
    else {
      assert.deepEqual(tile, { owner: null, element: setup.initialElements[id], level: CONFIG.territoryStartLevel,
        baseValue: CONFIG.territoryBaseValue, creature: null });
      assert.ok(SHARE_ELEMENTS.includes(tile.element));
    }
  }
  assert.deepEqual(setup.counts, fiveEach);
  assert.deepEqual(MAP, before);
});

test('board generation reproduces a seed and creates independent mutable territory objects', () => {
  const states = [42, 42, 43].map(seed => {
    const state = createInitialState();
    startMatchSetup(state, seeded(seed));
    return state;
  });
  assert.deepEqual(states[0].setup.initialElements, states[1].setup.initialElements);
  assert.notDeepEqual(states[0].setup.initialElements, states[2].setup.initialElements);
  for (const id of ordinaryIds) assert.notEqual(states[0].territories[id], states[1].territories[id]);
  states[0].territories[1].element = 'Air';
  assert.equal(states[1].territories[1].element, states[1].setup.initialElements[1]);
  assert.ok(Object.isFrozen(states[0].setup.initialElements));
});

test('32-bit index sampling maps each accepted bucket and discards the incomplete tail', () => {
  for (const length of [2, 3, 7, 15, 20]) {
    const limit = 2 ** 32 - 2 ** 32 % length;
    for (let index = 0; index < length; index++) {
      assert.equal(unbiasedSetupIndex(length, () => word(index)), index);
      assert.equal(unbiasedSetupIndex(length, () => word(limit - length + index)), index);
    }
  }
  const samples = [(2 ** 32) - 1, (2 ** 32) - 2, 2];
  assert.equal(unbiasedSetupIndex(20, () => word(samples.shift())), 2);
  assert.deepEqual(samples, []);
});

for (const first of ['player', 'rival']) {
  test(`${first} wins the committed coin while the other participant places first`, () => {
    const { state, id } = fixture(first);
    const other = first === 'player' ? 'rival' : 'player';
    assert.deepEqual(state.turnOrder, [first, other]);
    assert.deepEqual(state.setup.placementOrder, [other, first]);
    assert.equal(state.setup.actor, other);
    assert.equal(state.setup.firstParticipant, first);
    assert.equal(state.activeParticipant, null);
    assert.deepEqual(state.log.map(({ kind }) => kind), ['system']);
    assert.equal(flipMatchSetupCoin(state, id, noRng).ok, false);
    chooseTurnOrder(state, noRng);
    assert.equal(beginFirstTurn(state).ok, false);
    assert.equal(state.activeParticipant, null);
  });
}

for (const element of SHARE_ELEMENTS) {
  const token = element.toLowerCase();
  test(`${element} is legal in both positions and converts only a different ordinary territory`, () => {
    const { state, commit } = fixture();
    const firstTargets = eligibleConversionTerritories(state.territories, element);
    assert.equal(firstTargets.length, 15);
    const first = commit(token, () => word(0));
    assert.ok(first.ok);
    assert.equal(first.outcome.conversion.spaceId, firstTargets[0]);
    assert.equal(first.outcome.conversion.to, element);
    assert.notEqual(first.outcome.conversion.from, element);
    assert.equal(state.setup.protectedElement, element);

    const secondTargets = eligibleConversionTerritories(state.territories, element, element);
    assert.equal(secondTargets.length, 14);
    const second = commit(token, () => word(secondTargets.length - 1));
    assert.ok(second.ok);
    assert.equal(second.outcome.conversion.spaceId, secondTargets.at(-1));
    assert.notEqual(second.outcome.conversion.from, element);
    assert.equal(second.outcome.conversion.to, element);
    assert.equal(getPublicSetup(state).counts[element], 7);
    assert.equal(state.setup.status, 'ready');
  });
}

test('the second conversion excludes every tile of the protected and selected elements', () => {
  const { state, commit } = fixture();
  assert.ok(commit('fire', () => word(0)).ok);
  const tiles = { ...state.territories, 0: { element: 'Air' }, 6: { element: 'Air' },
    12: { element: 'Air' }, 18: { element: 'Air' } };
  const targets = eligibleConversionTerritories(tiles, 'Earth', 'Fire');
  assert.ok(targets.every(id => ordinaryIds.includes(id)));
  assert.deepEqual(targets, ordinaryIds.filter(id => ['Water', 'Air'].includes(tiles[id].element)));
  const before = Object.fromEntries(ordinaryIds.map(id => [id, tiles[id].element]));
  const changed = commit('earth', () => word(0)).outcome.conversion;
  assert.equal(changed.spaceId, targets[0]);
  for (const id of ordinaryIds.filter(id => before[id] === 'Fire')) assert.equal(tiles[id].element, 'Fire');
});

test('first Skip leaves every nonmatching ordinary element eligible and awards the placer only', () => {
  const { state, id, commit } = fixture('rival');
  const initial = { ...state.setup.initialElements };
  assert.deepEqual(commit('skip').outcome, { actor: 'player', tokenId: 'skip', bonus: 50 });
  assert.equal(state.setup.protectedElement, null);
  assert.deepEqual(getPublicSetup(state).counts, fiveEach);
  assert.deepEqual(getPublicSetup(state).startingWallets, { player: 250, rival: 200 });
  assert.deepEqual(ordinaryIds.map(id => state.territories[id].element), Object.values(initial));
  let samples = 0;
  const options = eligibleConversionTerritories(state.territories, 'Water', state.setup.protectedElement);
  assert.equal(options.length, 15);
  assert.ok(commit('water', () => { samples++; return word(14); }).ok);
  assert.equal(samples, 1);
  assert.equal(state.setup.choices[1].conversion.spaceId, options[14]);
  assert.ok(finalizeMatchSetup(state, id).ok);
  assert.equal(state.participants.player.crystals, 250);
  assert.equal(state.participants.rival.crystals, 200);
});

test('Reroll is second-only and preserves converted counts, coin order and wallets', () => {
  const { state, id, commit } = fixture();
  assert.equal(commit('reroll').ok, false);
  assert.ok(commit('air', () => word(0)).ok);
  const before = getPublicSetup(state);
  assert.deepEqual(before.legalTokens, Object.values(SETUP_TOKENS).filter(token => token.id !== 'd4' && !token.jumpElement));
  const result = commit('reroll', seeded(9776));
  assert.ok(result.ok);
  const after = getPublicSetup(state);
  assert.notDeepEqual(after.territories, before.territories);
  assert.deepEqual(after.counts, before.counts);
  assert.deepEqual(after.turnOrder, before.turnOrder);
  assert.deepEqual(after.placementOrder, before.placementOrder);
  assert.deepEqual(after.startingWallets, before.startingWallets);
  assert.deepEqual(after.entitlements, { player: 0, rival: 0 });
  assert.equal(after.id, id);
  assert.equal(after.choices[0], before.choices[0]);
  assert.equal(after.choices[1].tokenId, 'reroll');
  assert.equal(after.protectedElement, 'Air');
});

test('Reroll may commit an unchanged arrangement after exactly one shuffle', () => {
  const { state, commit } = fixture();
  assert.ok(commit('water', () => word(0)).ok);
  const before = getPublicSetup(state);
  let index = 19;
  assert.ok(commit('reroll', () => word(index--)).ok);
  assert.equal(index, 0);
  assert.deepEqual(getPublicSetup(state).territories, before.territories);
});

test('wrong actor, stale identity, rejected token and repeated commitment leave setup and RNG untouched', () => {
  const { state, id, commit } = fixture();
  const before = getPublicSetup(state);
  assert.equal(commitMatchSetupToken(state, id, 'player', 'fire', noRng).ok, false);
  assert.equal(commitMatchSetupToken(state, 'stale', 'rival', 'fire', noRng).ok, false);
  assert.equal(commit('toString').ok, false);
  assert.equal(commit('reroll').ok, false);
  assert.equal(finalizeMatchSetup(state, id, { decksById, shuffleRng: noRng }).ok, false);
  assert.deepEqual(getPublicSetup(state), before);
  assert.ok(commit('skip').ok);
  assert.equal(commitMatchSetupToken(state, id, 'rival', 'fire', noRng).ok, false);
  assert.ok(commit('skip').ok);
  assert.equal(commitMatchSetupToken(state, id, 'player', 'fire', noRng).ok, false);
  assert.deepEqual(getPublicSetup(state).counts, fiveEach);
});

test('double Skip sets both wallets at finalization, deals four each and draws only for the first actor', () => {
  const { state, id, commit } = fixture('rival');
  assert.ok(commit('skip').ok);
  assert.ok(commit('skip').ok);
  const ready = getPublicSetup(state);
  assert.deepEqual(ready.counts, fiveEach);
  assert.deepEqual(ready.startingWallets, { player: 250, rival: 250 });
  assert.ok(Object.values(ready.shareMarket).every(share => share.price === 15));
  assert.equal(state.participants.player.crystals, 200);
  assert.equal(state.participants.rival.crystals, 200);
  assert.equal(startingDecks(state), undefined);
  assert.ok(Object.values(state.participants).every(participant => !participant.hand.length && !participant.drawPile.length));
  assert.deepEqual(state.log.map(({ kind }) => kind), ['system']);
  let shuffles = 0;
  assert.ok(finalizeMatchSetup(state, id, { decksById, shuffleRng: () => { shuffles++; return 0; }, rng: noRng }).ok);
  assert.equal(shuffles, 98);
  assert.equal(state.setup.status, 'finalized');
  assert.equal(state.round, 1);
  assert.equal(state.activeParticipant, 'rival');
  assert.equal(state.phase, PHASES.SPELL);
  assert.equal(state.participants.player.crystals, 250);
  assert.equal(state.participants.rival.crystals, 250);
  assert.deepEqual(Object.values(state.participants).map(p => [p.hand.length, p.drawPile.length]), [[4, 46], [5, 45]]);
  assert.deepEqual(state.log.map(({ kind }) => kind), ['system', 'turn', 'draw']);
  assert.equal(finalizeMatchSetup(state, id, { decksById, shuffleRng: noRng }).ok, false);
  assert.equal(beginFirstTurn(state).ok, false);
  assert.deepEqual(state.log.map(({ kind }) => kind), ['system', 'turn', 'draw']);
});

test('an opening shuffle failure leaves both hands, recipes, wallets and setup eligible for a clean retry', () => {
  const { state, id, commit } = fixture();
  assert.ok(commit('skip').ok);
  assert.ok(commit('skip').ok);
  let samples = 0;
  const shuffleRng = () => {
    if (++samples === 70) throw new Error('Injected shuffle failure');
    return 0;
  };
  assert.throws(() => finalizeMatchSetup(state, id, { decksById, shuffleRng }), /Injected shuffle failure/);
  assert.equal(state.setup.status, 'ready');
  assert.equal(state.activeParticipant, null);
  assert.equal(startingDecks(state), undefined);
  assert.deepEqual(Object.values(state.participants).map(p => [p.crystals, p.hand.length, p.drawPile.length]), [[200, 0, 0], [200, 0, 0]]);
  assert.ok(finalizeMatchSetup(state, id, { decksById, shuffleRng: () => 0 }).ok);
  assert.deepEqual(Object.values(state.participants).map(p => [p.crystals, p.hand.length, p.drawPile.length]), [[250, 5, 45], [250, 4, 46]]);
});

test('finalized shares follow the converted territory counts across prices 13–17 C', () => {
  const { state, id, commit } = fixture();
  const firstTargets = eligibleConversionTerritories(state.territories, 'Fire');
  const firstWater = firstTargets.findIndex(id => state.territories[id].element === 'Water');
  assert.ok(commit('fire', () => word(firstWater)).ok);
  assert.deepEqual(Object.values(getPublicSetup(state).shareMarket).map(share => share.price), [16, 14, 15, 15]);
  const secondTargets = eligibleConversionTerritories(state.territories, 'Fire', 'Fire');
  const secondWater = secondTargets.findIndex(id => state.territories[id].element === 'Water');
  assert.ok(commit('fire', () => word(secondWater)).ok);
  const ready = getPublicSetup(state);
  assert.ok(finalizeMatchSetup(state, id).ok);
  assert.deepEqual(deriveShareMarket(state), ready.shareMarket);
  assert.deepEqual(Object.values(ready.shareMarket).map(share => share.price), [17, 13, 15, 15]);
});

test('observing setup options and snapshots only exposes public data and changes no state', () => {
  const { state, commit } = fixture();
  const before = JSON.stringify(state);
  const publicView = getPublicSetup(state);
  assert.equal(JSON.stringify(state), before);
  assert.deepEqual(publicView.legalTokens.map(token => token.id), ['fire', 'water', 'earth', 'air', 'skip']);
  assert.equal(Object.hasOwn(publicView, 'participants'), false);
  assert.equal(Object.hasOwn(publicView, 'rng'), false);
  assert.equal(Object.hasOwn(publicView.territories[1], 'creature'), false);
  assert.ok(Object.isFrozen(publicView.territories[1]));
  const original = publicView.territories[1].element;
  assert.ok(commit('fire', () => word(0)).ok);
  assert.equal(publicView.territories[1].element, original);
  assert.equal(publicView.choices.length, 0);
});

test('session rejects overlapping setup and invalid or stale launches without drawing or applying bonuses', () => {
  let state;
  let samples = 0;
  const session = createSession({ render: value => { state = value; }, setupRng: () => { samples++; return 0; },
    decksById, cardsById, rng: noRng, shuffleRng: noRng, schedule: noRng });
  const invalid = { id: 'bad', name: 'Bad', recipe: {} };
  assert.equal(session.startSetup({ playerDeck: invalid }).ok, false);
  assert.equal(samples, 0);
  const { setup } = session.startSetup();
  assert.equal(samples, 19);
  assert.equal(session.startSetup().ok, false);
  assert.equal(session.roll(), false);
  assert.equal(session.passSpell(), false);
  assert.equal(session.end(), false);
  assert.equal(session.skipToVictory(), false);
  assert.equal(session.requestConcession(), null);
  assert.equal(concedeMatch(state).ok, false);
  assert.equal(devSkipToVictory(state).ok, false);
  processArrival(state, 'player', 6);
  assert.equal(state.participants.player.checkpoints.A, false);
  assert.ok(session.flipSetupCoin(setup.id).ok);
  assert.ok(session.commitSetupToken(setup.id, 'rival', 'skip').ok);
  assert.ok(session.commitSetupToken(setup.id, 'player', 'skip').ok);
  assert.equal(samples, 20);
  assert.equal(session.finalizeSetup('stale').ok, false);
  assert.equal(session.finalizeSetup(setup.id, { playerDeck: invalid }).ok, false);
  assert.equal(state.setup.status, 'ready');
  assert.equal(state.participants.player.crystals, 200);
  assert.equal(state.participants.rival.crystals, 200);
  assert.equal(state.matchResult, null);
  assert.equal(samples, 20);
});

test('cancellation invalidates callbacks and tokens carried from a preceding setup', () => {
  let state;
  const session = createSession({ render: value => { state = value; }, setupRng: () => 0, rng: noRng });
  const { setup: first } = session.startSetup();
  const oldState = state;
  const staleCallback = session.guardWork(noRng);
  assert.ok(session.flipSetupCoin(first.id).ok);
  assert.ok(session.commitSetupToken(first.id, 'rival', 'skip').ok);
  assert.equal(session.cancelSetup('stale').ok, false);
  assert.equal(session.cancelSetup(first.id).setup.status, 'cancelled');
  assert.equal(oldState.matchResult, null);
  assert.equal(oldState.participants.rival.crystals, 200);
  assert.equal(session.cancelSetup(first.id).ok, false);
  const { setup: second } = session.startSetup();
  assert.notEqual(second.id, first.id);
  assert.deepEqual(second.entitlements, { player: 1, rival: 1 });
  assert.deepEqual(second.bonuses, { player: 0, rival: 0 });
  assert.equal(second.protectedElement, null);
  assert.equal(session.flipSetupCoin(first.id).ok, false);
  assert.equal(session.commitSetupToken(first.id, 'player', 'skip').ok, false);
  staleCallback();
  assert.equal(state.setup.status, 'awaiting-coin');
  assert.ok(cancelMatchSetup(state, second.id).ok);
  assert.equal(finalizeMatchSetup(state, second.id).ok, false);
});

test('finalization installs the revalidated immutable recipe and keeps setup, shuffle and gameplay draws separate', () => {
  let state;
  const calls = { setup: 0, shuffle: 0, gameplay: 0 };
  const rngFor = stream => () => { calls[stream]++; return 0; };
  const work = [];
  const session = createSession({ render: value => { state = value; }, decksById, cardsById, schedule: fn => work.push(fn),
    setupRng: rngFor('setup'), shuffleRng: rngFor('shuffle'), rng: rngFor('gameplay') });
  const { setup } = session.startSetup({ victoryTarget: DEFAULT_VICTORY_TARGET });
  assert.ok(session.flipSetupCoin(setup.id).ok);
  assert.ok(session.commitSetupToken(setup.id, 'rival', 'fire').ok);
  assert.equal(session.commitSetupToken(setup.id, 'player', 'reroll', { victoryTarget: 4000 }).ok, false);
  assert.equal(state.victoryTarget, DEFAULT_VICTORY_TARGET);
  assert.ok(session.commitSetupToken(setup.id, 'player', 'reroll', { victoryTarget: 7000 }).ok);
  assert.equal(state.victoryTarget, 7000);
  assert.deepEqual(calls, { setup: 40, shuffle: 0, gameplay: 0 });
  assert.equal(work.length, 0);

  const deck = { id: 'revalidated', name: 'Revalidated', recipe: { ...decksById.rival_fixed.recipe } };
  const final = session.finalizeSetup(setup.id, { playerDeck: deck });
  assert.ok(final.ok, final.reason);
  assert.equal(session.commitSetupToken(setup.id, 'player', 'reroll', { victoryTarget: 5000 }).ok, false);
  assert.equal(state.victoryTarget, 7000);
  deck.recipe.card_16 = 0;
  assert.deepEqual(startingDecks(state).starter_fire_earth.recipe, decksById.rival_fixed.recipe);
  assert.deepEqual(calls, { setup: 40, shuffle: 98, gameplay: 0 });
  assert.equal(state.activeParticipant, 'player');
  assert.equal(work.length, 0);
  assert.ok(session.passSpell());
  assert.ok(session.roll());
  assert.deepEqual(calls, { setup: 40, shuffle: 98, gameplay: 1 });
});

test('explicit legacy start preserves fixed board, coin stream and immediate opening draw', () => {
  let state;
  const calls = { shuffle: 0, gameplay: 0 };
  const session = createSession({ render: value => { state = value; }, decksById, cardsById, setupRng: noRng,
    rng: () => { calls.gameplay++; return 0; }, shuffleRng: () => { calls.shuffle++; return 0; }, schedule: noRng });
  session.startLegacy();
  assert.deepEqual(calls, { shuffle: 98, gameplay: 1 });
  assert.equal(state.setup, undefined);
  assert.equal(state.activeParticipant, 'player');
  assert.deepEqual(Object.values(state.participants).map(p => [p.crystals, p.hand.length]), [[200, 5], [200, 4]]);
  assert.deepEqual(ordinaryIds.map(id => state.territories[id].element), ordinaryIds.map(id => SPACE_TYPES[MAP.spaces[id].type].label));
});

test('setup and cancellation leave saved progress and pack draws independent', async () => {
  let profileSamples = 0;
  let setupSamples = 0;
  const store = profileStore(() => { profileSamples++; return 0; });
  const { profile } = await store.initialize();
  const deck = resolveSelectedDeck(profile, cardsById).deck;
  const session = createSession({ render: () => {}, decksById, cardsById,
    setupRng: () => { setupSamples++; return 0; }, rng: noRng, shuffleRng: noRng });
  const { setup } = session.startSetup({ playerDeck: deck });
  assert.ok(session.flipSetupCoin(setup.id).ok);
  assert.ok(session.commitSetupToken(setup.id, 'rival', 'fire').ok);
  assert.ok(session.commitSetupToken(setup.id, 'player', 'skip').ok);
  assert.deepEqual(store.read(), profile);
  assert.deepEqual([setupSamples, profileSamples], [21, 0]);

  const pack = getUnopenedPacks(profile)[0];
  const opened = await store.openPack(profile, pack.id);
  assert.deepEqual([setupSamples, profileSamples], [21, 9]);
  assert.ok(session.cancelSetup(setup.id).ok);
  assert.deepEqual(store.read(), opened.profile);
  assert.deepEqual(store.read().matchRewards, {});
  assert.equal(store.read().crystalShards, 200);
});

test('the final deck check rejects an invalid recipe, a replaced profile and loss of writable storage', async () => {
  const store = profileStore();
  const { profile } = await store.initialize();
  const launch = { profileId: profile.profileId, persisted: true };
  assert.equal(resolveSetupDeck(await store.readLatest(), launch, cardsById).rewardProfileId, profile.profileId);
  assert.match(resolveSetupDeck({ profile, persisted: false }, launch, cardsById).reason, /could not be rechecked/);
  assert.equal(resolveSetupDeck({ profile, persisted: false }, { ...launch, persisted: false }, cardsById).rewardProfileId, null);
  const id = profile.selectedDeckId;
  const invalid = await store.update(profile, latest => saveDeck(latest, { ...latest.decks[id], cards: { card_16: 1 } }));
  assert.equal(invalid.profileId, launch.profileId);
  assert.deepEqual(resolveSetupDeck(await store.readLatest(), launch, cardsById).problems, ['Select a legal deck to start a match.']);
  const reset = await store.reset(invalid);
  assert.notEqual(reset.profile.profileId, launch.profileId);
  assert.match(resolveSetupDeck(await store.readLatest(), launch, cardsById).reason, /profile changed/);
});

test('the final deck check uses the latest legal selection from the same profile', async () => {
  const store = profileStore();
  const { profile, persisted } = await store.initialize();
  const initial = resolveSelectedDeck(profile, cardsById);
  const second = { id: 'second', name: 'Second Deck', cards: { ...initial.deck.recipe } };
  await store.update(profile, current => selectDeck(saveDeck(current, second), second.id, cardsById));
  const before = await store.readLatest();
  const latest = resolveSetupDeck(before, { profileId: profile.profileId, persisted }, cardsById);
  assert.ok(latest.ok, latest.reason);
  assert.equal(latest.deck.id, second.id);
  assert.equal(latest.rewardProfileId, profile.profileId);
  assert.deepEqual(latest.deck.recipe, second.cards);
  assert(Object.isFrozen(latest.deck.recipe));
  assert.deepEqual(await store.readLatest(), before);
});

test('a finalized match retains its setup identity for one victory reward bound to the launch profile', async () => {
  const store = profileStore();
  const { profile } = await store.initialize();
  let state;
  const session = createSession({ render: value => { state = value; }, decksById, cardsById,
    setupRng: () => 0, rng: noRng, shuffleRng: () => 0, schedule: noRng });
  const { setup } = session.startSetup({ playerDeck: resolveSelectedDeck(profile, cardsById).deck });
  assert.ok(session.flipSetupCoin(setup.id).ok);
  assert.ok(session.commitSetupToken(setup.id, 'rival', 'skip').ok);
  assert.ok(session.commitSetupToken(setup.id, 'player', 'skip').ok);
  assert.deepEqual(store.read(), profile);
  const { deck, rewardProfileId } = resolveSetupDeck(await store.readLatest(), { profileId: profile.profileId, persisted: true }, cardsById);
  assert.ok(session.finalizeSetup(setup.id, { playerDeck: deck }).ok);
  assert.ok(passSpell(state, 'player').ok);
  state.participants.player.crystals = CONFIG.victoryTarget + 275;
  state.participants.player.position = MAP.spaces.length - 1;
  assert.ok(commitRoll(state, 'player', () => 0).ok);
  assert.ok(stepMovement(state).ok);
  assert.equal(state.matchResult.reason, 'base-victory');
  assert.equal(state.matchResult.matchId, setup.id);
  const claim = calculateReward(state.matchResult);
  const first = await store.claimMatchReward(rewardProfileId, claim);
  const repeat = await store.claimMatchReward(rewardProfileId, claim);
  assert.deepEqual([first.status, repeat.status, repeat.packId], ['credited', 'already-credited', first.packId]);
  assert.equal(first.profile.crystalShards, 252);
  assert.deepEqual(first.profile.collection, profile.collection);
  assert.deepEqual(first.profile.decks, profile.decks);
  assert.deepEqual(Object.keys(first.profile.matchRewards), [setup.id]);
  const reset = await store.reset(first.profile);
  assert.equal((await store.claimMatchReward(rewardProfileId, claim)).status, 'profile-changed');
  assert.deepEqual(store.read(), reset.profile);
});
