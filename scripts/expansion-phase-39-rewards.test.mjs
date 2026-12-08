import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CONFIG, PHASE_40_RULES_VERSION } from '../config.js';
import { deriveEconomy } from '../economy.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { calculateMatchReward, MATCH_REWARD_RULES_VERSION } from '../match-rewards.js';
import { createStandardPack, PROFILE_KEY } from '../profile.js';
import { createProfileStore, getUnopenedPacks } from '../profile-store.js';
import { concedeMatch, devSkipToVictory, endTurn, PHASES } from '../rules.js';
import { createInitialState } from '../state.js';
import { calculateReward, completedMatch, finalPower } from './phase-39-reward-fixture.mjs';

const { decksById, cardsById } = validateFixedDecks(JSON.parse(readFileSync(
  new URL('../Power_Crystals_Fixed_Decks.json', import.meta.url))));

function fixtureStore() {
  let bytes = null;
  const storage = {
    fail: false,
    getItem: key => key === PROFILE_KEY ? bytes : null,
    setItem(key, value) {
      assert.equal(key, PROFILE_KEY);
      if (this.fail) throw new Error('Simulated write failure');
      bytes = value;
    },
  };
  let identities = 0;
  const create = () => createProfileStore({ decksById, deckCardsById: cardsById, storage, locks: null,
    now: () => 1765026000000, idFactory: () => `profile-transaction-${++identities}` });
  return { create, storage, identityCount: () => identities };
}

test('Phase 39 pays each normally completed participant floor of final Total Power divided by 100', () => {
  const cases = [
    ['victory', 5000, 50, 1], ['victory', 5250, 52, 1], ['victory', 6890, 68, 1],
    ['defeat', 3000, 30, 0], ['defeat', 4875, 48, 0], ['draw', 4250, 42, 0],
    ['defeat', 0, 0, 0], ['defeat', 99, 0, 0], ['defeat', 100, 1, 0], ['victory', 27, 0, 1],
  ];
  for (const [outcome, total, cr, packs] of cases) {
    const winner = outcome === 'victory' ? 'player' : outcome === 'defeat' ? 'rival' : null;
    const reason = outcome === 'draw' || total < 5000 && winner === 'player' ? 'round-limit' : 'base-victory';
    const rival = winner === 'player' ? 0 : winner === 'rival' ? 5000 : total;
    const result = completedMatch(`${outcome}-${total}`, { winner, reason, player: total, rival });
    const reward = calculateReward(result);
    assert.deepEqual(reward, { eligible: true, matchId: result.matchId, participantId: 'player',
      rulesVersion: MATCH_REWARD_RULES_VERSION, reason, outcome, finalTotalPower: total, cr, packCount: packs });
    const other = calculateReward(result, 'rival');
    assert.equal(other.cr, Math.floor(rival / 100));
    assert.equal(other.packCount, Number(winner === 'rival'));
  }
});

test('The final rule snapshot includes land and shares and remains authoritative after its board changes', () => {
  const state = createInitialState({ matchId: 'round-limit-power' });
  const tile = state.territories[1];
  Object.assign(tile, { owner: 'player', level: 2, creature: { instance: { cardId: 'card_16' } } });
  const player = state.participants.player;
  player.shares[tile.element] = 17;
  player.crystals = 125;
  const before = deriveEconomy(state).participants.player;
  assert.ok(before.ownedValue > 0);
  assert.ok(before.shareValue > 0);
  assert.ok(before.totalPower < CONFIG.victoryTarget);
  Object.assign(state, { activeParticipant: 'rival', phase: PHASES.END, round: CONFIG.roundLimit,
    turnIndex: 1, turnOrder: ['player', 'rival'] });
  assert.ok(endTurn(state, 'rival').ok);
  assert.ok(Object.isFrozen(state.matchResult.participants.player));
  for (const component of ['wallet', 'shareValue', 'ownedValue', 'totalPower']) {
    assert.equal(state.matchResult.participants.player[component], before[component]);
  }
  const reward = calculateReward(state.matchResult);
  assert.equal(reward.cr, Math.floor(before.totalPower / 100));
  assert.notEqual(reward.cr, Math.floor(before.wallet / 100));
  assert.equal(reward.packCount, 1);
  Object.assign(tile, { owner: null, creature: null });
  player.shares[tile.element] = 0;
  player.crystals = 9900;
  assert.deepEqual(calculateReward(state.matchResult), reward);
});

test('Both seats are ineligible following concession, incomplete matches or a real dev shortcut', () => {
  const results = ['player', 'rival'].map(actor => {
    const state = createInitialState();
    Object.assign(state, { activeParticipant: 'player', phase: PHASES.SPELL });
    assert.ok(concedeMatch(state, actor).ok);
    return state.matchResult;
  });
  const state = createInitialState();
  Object.assign(state, { activeParticipant: 'player', phase: PHASES.SPELL });
  assert.ok(devSkipToVictory(state).ok);
  results.push(state.matchResult);
  for (const reason of ['abandoned', 'expired', 'canceled', 'canceled-setup']) {
    results.push(completedMatch(reason, { winner: null, reason }));
  }
  for (const result of results) {
    for (const id of ['player', 'rival']) {
      const reward = calculateReward(result, id);
      assert.deepEqual([reward.eligible, reward.cr, reward.packCount], [false, 0, 0]);
    }
  }
});

test('Invalid result identities, versions, completion reasons and total components cannot earn a reward', () => {
  const valid = completedMatch('valid', { player: finalPower(6890, 1100, 750) });
  assert.equal(calculateMatchReward(valid, 'player', MATCH_REWARD_RULES_VERSION + 1), null);
  assert.equal(calculateReward(valid, 'spectator'), null);
  const malformed = [null, {}, { ...valid, matchId: '' }, { ...valid, finalRound: undefined },
    { ...valid, winner: 'spectator' }, { ...valid, reason: 'base' }, { ...valid, winner: null },
    { ...valid, reason: 'round-limit' }, { ...valid, finalRound: CONFIG.roundLimit + 1 },
    { ...valid, reason: 'round-limit', winner: 'rival', finalRound: CONFIG.roundLimit },
    completedMatch('wrong-power-for-base', { player: CONFIG.victoryTarget - 1 }),
    { ...valid, participants: { player: valid.participants.player } }];
  for (const player of [null, { wallet: 6000 }, { totalPower: 6000, wallet: 6000 },
    { ...valid.participants.player, totalPower: valid.participants.player.wallet },
    finalPower(3, 5, 10), finalPower(NaN), finalPower(5250.5), finalPower(Number.MAX_SAFE_INTEGER + 1)]) {
    malformed.push({ ...valid, participants: { ...valid.participants, player } });
  }
  for (const result of malformed) assert.equal(calculateReward(result), null);
});

test('The ledger records even zero awards and returns the original receipt for another seat on the same profile', async () => {
  const { create, identityCount } = fixtureStore();
  const store = create();
  const profile = (await store.initialize()).profile;
  const result = completedMatch('one-match', { winner: 'rival', player: 99, rival: 6000 });
  const first = await store.claimMatchReward(profile.profileId, calculateReward(result));
  assert.deepEqual([first.status, first.cr, first.packCount, first.packId], ['credited', 0, 0, null]);
  assert.equal(first.profile.revision, profile.revision + 1);
  assert.equal(first.profile.crystalShards, profile.crystalShards);
  assert.deepEqual(first.profile.packs, profile.packs);
  assert.deepEqual(first.receipt, first.profile.matchRewards[result.matchId].reward);
  assert.equal(first.receipt.receiptId, result.matchId);
  const reload = create();
  await reload.initialize();
  const replay = await reload.claimMatchReward(profile.profileId, calculateReward(result, 'rival'));
  assert.equal(replay.status, 'already-credited');
  assert.deepEqual(replay.receipt, first.receipt);
  assert.deepEqual(replay.profile, first.profile);
  assert.equal(identityCount(), 3, 'only the profile and starter packs used identities');
});

test('Normal defeats and draws credit CR and preserve the whole pack inventory', async () => {
  const { create } = fixtureStore();
  const store = create();
  const { profile } = await store.initialize();
  const loss = completedMatch('loss', { winner: 'rival', player: 3000, rival: 5000 });
  const draw = completedMatch('draw', { winner: null, reason: 'round-limit', player: 4875, rival: 4875 });
  for (const [result, share] of [[loss, 30], [draw, 48]]) {
    const receipt = await store.claimMatchReward(profile.profileId, calculateReward(result));
    assert.deepEqual([receipt.status, receipt.cr, receipt.packCount, receipt.packId], ['credited', share, 0, null]);
    assert.deepEqual(receipt.profile.packs, profile.packs);
  }
  assert.equal(store.read().crystalShards, 278);
  assert.equal(Object.keys(store.read().matchRewards).length, 2);
});

test('A Phase 40 Base win at 3000 survives receipt validation and a repeated claim after reload', async () => {
  const { create } = fixtureStore();
  const store = create();
  const { profile } = await store.initialize();
  const result = { ...completedMatch('phase-40-base', { player: 3000 }), rulesVersion: PHASE_40_RULES_VERSION };
  const reward = calculateReward(result);
  const first = await store.claimMatchReward(profile.profileId, reward);
  assert.deepEqual([first.status, first.cr, first.packCount, first.receipt.matchRulesVersion],
    ['credited', 30, 1, PHASE_40_RULES_VERSION]);
  const reload = create();
  assert.deepEqual((await reload.initialize()).profile, first.profile);
  const repeated = await reload.claimMatchReward(profile.profileId, reward);
  assert.equal(repeated.status, 'already-credited');
  assert.deepEqual(repeated.profile, first.profile);
});

test('A failed transaction can retry, while a replaced profile cannot claim the former profile’s match', async () => {
  const { create, storage, identityCount } = fixtureStore();
  const store = create();
  const original = (await store.initialize()).profile;
  const reward = calculateReward(completedMatch('retryable'));
  assert.equal((await store.claimMatchReward(original.profileId, { ...reward, cr: reward.cr + 50 })).status, 'ineligible');
  const saved = storage.getItem(PROFILE_KEY);
  storage.fail = true;
  await assert.rejects(store.claimMatchReward(original.profileId, reward), /could not save/);
  assert.equal(storage.getItem(PROFILE_KEY), saved);
  storage.fail = false;
  const committed = await store.claimMatchReward(original.profileId, reward);
  assert.deepEqual([committed.status, committed.profile.crystalShards, getUnopenedPacks(committed.profile).length],
    ['credited', 252, 3]);
  const count = identityCount();
  assert.deepEqual((await store.claimMatchReward(original.profileId, reward)).receipt, committed.receipt);
  assert.equal(identityCount(), count);
  const replacement = (await store.reset(committed.profile)).profile;
  const pending = calculateReward(completedMatch('new-pending-match'));
  assert.equal((await store.claimMatchReward(original.profileId, pending)).status, 'profile-changed');
  assert.deepEqual(store.read(), replacement);
});

test('Phase 35 credited records and their actual pack references remain intact and cannot be claimed again', async () => {
  const { create, storage } = fixtureStore();
  const original = (await create().initialize()).profile;
  const completedAt = '2025-06-17T22:06:00.000Z';
  const matchId = 'historical';
  const oldPack = createStandardPack('old-earned-pack', 'victory', completedAt, matchId);
  const oldRecord = { matchId, completedAt, reward: { type: 'victory', packId: oldPack.id, crystalShards: 50 } };
  const historical = { ...original, revision: 1, crystalShards: 250, packs: [...original.packs, oldPack],
    matchRewards: { [matchId]: oldRecord } };
  storage.setItem(PROFILE_KEY, JSON.stringify(historical));
  const store = create();
  assert.deepEqual((await store.initialize()).profile, historical);
  const old = await store.claimMatchReward(original.profileId, calculateReward(completedMatch(matchId)));
  assert.equal(old.status, 'already-credited');
  assert.deepEqual(old.receipt, oldRecord.reward);
  assert.deepEqual(old.profile, historical);
  const fresh = await store.claimMatchReward(original.profileId, calculateReward(completedMatch('next-game')));
  assert.deepEqual(fresh.profile.matchRewards[matchId], oldRecord);
  assert.deepEqual(fresh.profile.packs.find(pack => pack.id === oldPack.id), oldPack);
  assert.equal(fresh.profile.crystalShards, 302);
});
