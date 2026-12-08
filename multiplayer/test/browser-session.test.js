import assert from 'node:assert/strict';
import test from 'node:test';
import { PLAYTEST_RULES_VERSION } from '../../config.js';
import { createMultiplayerRewards } from '../../multiplayer-rewards.js';
import { createMultiplayerSession } from '../../multiplayer-session.js';
import { calculateMatchReward, MATCH_REWARD_RULES_VERSION } from '../../match-rewards.js';
import { checkSummon, chooseTurnOrder, PHASES } from '../../rules.js';
import { createInitialState } from '../../state.js';
import { projectMatch } from '../projection.js';
import { applyMatchAction } from '../runtime.js';
import { cardsById, constantRandomness, decksById, insertCard } from './engine-fixtures.js';

function game(matchId, first, rulesVersion) {
  const state = createInitialState({ matchId, postMovementActions: true, rulesVersion });
  for (const [index, participant] of Object.values(state.participants).entries()) {
    Object.assign(participant, { name: `Player ${index + 1}`, crystals: 1_000, lapsCompleted: 1 });
  }
  chooseTurnOrder(state, () => first === 'rival' ? 0.75 : 0);
  const options = { ...constantRandomness()(), cardsById, decksById };
  let revision = 0;
  const play = (actor, action) => {
    const result = applyMatchAction(state, actor, action, options);
    assert.equal(result.ok, true, result.reason);
    revision++;
  };
  function seat(actor) {
    const sent = [];
    const transport = { seat: actor === 'rival' ? 2 : 1, pending: false, state: { status: 'connected' }, submit(action) {
      sent.push(action);
      return true;
    } };
    const session = createMultiplayerSession({ transport, cardsById, render: () => {} });
    return { session, sent, transport, receive({ connected = true, catchUp = false } = {}) {
      transport.room = { revision, match: projectMatch(state, actor) };
      return session.receive(transport.room.match.state, { connected, catchUp });
    }, applyLast() { play(actor, sent.at(-1)); } };
  }
  return { state, play, seat };
}

test('the second seat retains an exact spell quote during presence changes and submits only once it can act', () => {
  const { state, seat } = game('session-quote', 'rival');
  const spell = insertCard(state, 'rival', 'card_410', 'lap-bonus');
  const first = seat('player');
  const second = seat('rival');
  assert.equal(first.receive().participants.player.name, 'You');
  const start = second.receive();
  assert.equal(start.participants.player.name, 'Opponent');
  assert.equal(start.participants.rival.name, 'You');
  assert.equal(first.session.previewSpell(spell, 'rival').ok, false);
  const quote = second.session.previewSpell(spell, 'rival');
  assert.equal(quote.ok, true, quote.reason);
  assert.equal(second.receive({ connected: false }), start);
  assert.equal(start.pvpInputBlocked, true);
  assert.equal(second.session.confirmSpell(quote), false);
  assert.deepEqual(second.sent, []);
  assert.equal(second.receive({ catchUp: true }), start);
  assert.equal(start.pvpCatchUp, true);
  assert.equal(second.session.confirmSpell(quote), true);
  second.applyLast();
  assert.equal(second.receive().phase, PHASES.MOVE);
  assert.equal(second.session.confirmSpell(quote), false);
  assert.equal(second.sent.length, 1);
});

test('a player-two Quick Action summon and activation commit through the authoritative seat', () => {
  const { state, seat } = game('session-quick', 'rival', PLAYTEST_RULES_VERSION);
  const owl = insertCard(state, 'rival', 'card_10', 'brass-owl');
  Object.assign(state, { phase: PHASES.POST_MOVE, hasRolled: true });
  state.participants.rival.position = 1;
  const second = seat('rival');
  const start = second.receive();
  const quote = checkSummon(start, 'rival', owl, cardsById);
  second.session.inspectCard(owl);
  assert.equal(second.transport.room.match.state.selectedInstanceId, null);
  assert.equal(second.session.summon(owl, 1, [], quote), true);
  second.applyLast();
  const summoned = second.receive();
  assert.equal(summoned.selectedSpaceId, 1);
  assert.equal(summoned.pvpDecision.kind, 'post-movement');
  const action = { kind: 'activate', spaceId: 1, target: 'rival' };
  const first = seat('player');
  first.receive();
  first.session.inspect(1);
  assert.equal(first.session.previewCommand(action).ok, false);
  const command = second.session.previewCommand(action);
  assert.equal(command.ok, true, command.reason);
  assert.equal(second.session.confirmCommand(command), true);
  second.applyLast();
  assert(state.participants.rival.statuses.some(status => status.id === 'direction-choice'));
  assert.equal(state.turnAllowances.territory, true);
  assert.equal(state.quickAction, null);
});

test('the pending private pile stays readable to the authorized seat while it reconnects', () => {
  const { state, play, seat } = game('session-private-pile', 'rival');
  const source = insertCard(state, 'rival', 'card_424', 'fate-cut');
  const inspected = insertCard(state, 'player', 'card_18', 'inspected', 'drawPile');
  play('rival', { type: 'spell', instanceId: source, targetId: 'player' });
  const first = seat('player');
  const second = seat('rival');
  first.receive();
  second.receive({ connected: false });
  assert.equal(first.session.getPrivatePileDecision('rival'), null);
  const pile = second.session.getPrivatePileDecision('rival');
  assert.equal(pile.cards[0].instanceId, inspected);
  assert.equal(second.session.submitPrivatePileChoice('rival', pile.id, inspected), false);
  second.receive({ catchUp: true });
  assert.equal(second.session.submitPrivatePileChoice('rival', pile.id, inspected), true);
  second.applyLast();
  assert.equal(state.participants.player.spent[0].instanceId, inspected);
});

test('a completed match clears a match menu pause before the same seats start again', () => {
  const original = game('session-paused', 'player');
  const { session, transport, receive } = original.seat('player');
  receive();
  assert.equal(session.pauseForMenu(), true);
  assert.equal(session.canPlay(), false);
  original.play('rival', { type: 'concede' });
  assert.equal(receive().matchResult.winner, 'player');
  const rematch = game('session-rematch', 'player');
  transport.room = { revision: 2, match: projectMatch(rematch.state, 'player') };
  session.receive(transport.room.match.state, { connected: true });
  assert.equal(session.canPlay(), true);
  assert.equal(session.passSpell(), true);
});

const rewardScope = { roomCode: '0123456789ABCDEF01234567', seat: 2, token: 'credential' };
const awaitDelivery = () => new Promise(resolve => setImmediate(resolve));

function rewardFixture(profileBinding, overrides = {}) {
  const result = { matchId: 'fixture-reward', reason: 'round-limit', winner: 'rival', finalRound: 100,
    participants: { player: { wallet: 800, ownedValue: 500, shareValue: 450, totalPower: 1750 },
      rival: { wallet: 900, ownedValue: 700, shareValue: 625, totalPower: 2225 } } };
  const reward = { ...calculateMatchReward(result, 'rival', MATCH_REWARD_RULES_VERSION), seat: 2, receiptId: 'fixture-reward:2',
    profileBinding, acknowledged: false, ...overrides };
  return { room: { match: { state: { matchId: result.matchId, matchResult: result } }, rewardEntitlements: [reward] }, reward };
}

function rewardEnvironment(t) {
  const entries = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    get length() { return entries.size; }, key: i => [...entries.keys()][i], getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value), removeItem: key => entries.delete(key),
  } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
  const acks = [];
  const claims = [];
  const options = { storageKey: 'browser-session-checks', getProfile: async () => ({ profile: { profileId: 'original' }, persisted: true }),
    claimMatchReward: async (id, reward) => {
      claims.push([id, reward]);
      return { status: 'credited', receipt: reward };
    }, onChange: () => {}, acknowledge: id => { acks.push(id); return true; } };
  function create(overrides) {
    const delivery = createMultiplayerRewards({ ...options, ...overrides });
    t.after(() => delivery.detach());
    return delivery;
  }
  return { acks, claims, entries, create };
}

test('seat rewards are staged before saving and repeat delivery acknowledges the original credit', async t => {
  const { acks, entries, create } = rewardEnvironment(t);
  let commit;
  const delivery = create({ claimMatchReward: (_id, reward) => new Promise(resolve => {
    commit = () => resolve({ status: 'credited', receipt: reward });
  }) });
  const { room, reward } = rewardFixture(delivery.bind(rewardScope, 'original'));
  delivery.receive(rewardScope, room, true);
  await awaitDelivery();
  const staged = [...entries.values()].find(value => value.startsWith('{'));
  assert.equal(JSON.parse(staged).reward.receiptId, reward.receiptId);
  assert.equal(JSON.parse(staged).scope.token, undefined);
  assert.equal(delivery.getMatchReward(rewardScope, reward.matchId).status, 'saving');
  assert.deepEqual(acks, []);
  commit();
  await awaitDelivery();
  assert.equal(delivery.getMatchReward(rewardScope, reward.matchId).status, 'credited');
  assert.deepEqual(acks, [reward.receiptId]);
  delivery.detach();
  delivery.receive(rewardScope, room, true);
  assert.equal(delivery.getMatchReward(rewardScope, reward.matchId).status, 'already-credited');
  assert.deepEqual(acks, [reward.receiptId, reward.receiptId]);
  delivery.receive(rewardScope, { match: { state: { matchId: 'rematch' } }, rewardEntitlements: [] }, false);
  assert.deepEqual(acks, [reward.receiptId, reward.receiptId]);
  assert.ok([...entries.values()].every(value => !value.startsWith('{')));
});

test('a failed seat save recovers from local staging after refresh independently of the room', async t => {
  const { acks, claims, create } = rewardEnvironment(t);
  const original = create({ claimMatchReward: async () => { throw new Error('Storage interruption'); } });
  const { room, reward } = rewardFixture(original.bind(rewardScope, 'original'));
  original.receive(rewardScope, room, true);
  await awaitDelivery();
  assert.equal(original.issue.status, 'failed');
  assert.deepEqual(acks, []);
  original.detach();
  const reloaded = create();
  reloaded.restore();
  await awaitDelivery();
  assert.equal(reloaded.getMatchReward(rewardScope, reward.matchId).status, 'credited');
  assert.equal(claims.length, 1);
  assert.deepEqual(acks, []);
  reloaded.receive(rewardScope, room, true);
  assert.deepEqual(acks, [reward.receiptId]);
});

test('a replaced profile, the opposite seat, and changed result fields cannot credit the delivered reward', async t => {
  const { acks, claims, create } = rewardEnvironment(t);
  const delivery = create({ getProfile: async () => ({ profile: { profileId: 'replacement' }, persisted: true }) });
  const binding = delivery.bind(rewardScope, 'original');
  const fabricated = rewardFixture(binding, { finalTotalPower: 6000, cr: 60 });
  delivery.receive(rewardScope, fabricated.room, true);
  assert.equal(delivery.getMatchReward(rewardScope, fabricated.reward.matchId).status, 'practice');
  const wrongSeat = rewardFixture(binding, { seat: 1 });
  delivery.receive(rewardScope, wrongSeat.room, false);
  assert.deepEqual(claims, []);
  const { room, reward } = rewardFixture(binding);
  delivery.receive(rewardScope, room, false);
  await awaitDelivery();
  assert.equal(delivery.getMatchReward(rewardScope, reward.matchId).status, 'unavailable');
  assert.deepEqual(claims, []);
  assert.deepEqual(acks, []);
});

test('a local receipt for the other seat does not acknowledge or credit this seat entitlement', async t => {
  const { acks, create } = rewardEnvironment(t);
  const delivery = create({ claimMatchReward: async () => ({ status: 'already-credited', receipt: { participantId: 'player' } }) });
  const { room, reward } = rewardFixture(delivery.bind(rewardScope, 'original'));
  delivery.receive(rewardScope, room, true);
  await awaitDelivery();
  assert.equal(delivery.getMatchReward(rewardScope, reward.matchId).status, 'unavailable');
  assert.deepEqual(acks, []);
});
