import { env, exports } from 'cloudflare:workers';
import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { afterEach, describe, expect, it } from 'vitest';
import { CONFIG, PLAYTEST_RULES_VERSION, VICTORY_TARGETS, victoryTarget } from '../../config.js';
import { PRIVATE_PILE_LIMIT } from '../../direct-hand-effects.js';
import { deriveEconomy } from '../../economy.js';
import { MATCH_REWARD_RULES_VERSION } from '../../match-rewards.js';
import { PHASES, previewSpell } from '../../rules.js';
import { applyStatus, makeStatus } from '../../shared-status.js';
import { catalog, createRoomDecks } from '../catalog.js';
import { getCatalogVersion } from '../catalog-version.js';
import { encodeMatchState } from '../engine-state.js';
import { applyAction, createMatch, restoreMatch } from '../match.js';
import { PROTOCOL_VERSION } from '../protocol.js';
import { insertCard, occupy } from './engine-fixtures.js';

const workerOrigin = 'https://power-crystals-pvp.powercrystals.workers.dev';
const gameOrigin = 'https://game.example';
const roomsPath = '/api/rooms';
const catalogVersion = await getCatalogVersion(catalog.cardsById);
const recipes = [catalog.decksById.starter_fire_earth.recipe, catalog.decksById.rival_fixed.recipe];
const profileBindings = ['profile-one', 'profile-two'];
const clients = new Set();

function request(path, { origin = workerOrigin, headers, ...init } = {}) {
  const requestHeaders = new Headers(headers);
  if (origin !== null) requestHeaders.set('Origin', origin);
  return exports.default.fetch(`${workerOrigin}${path}`, { ...init, headers: requestHeaders });
}

async function credential(response) {
  expect(response.status).toBe(201);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  return response.json();
}

function createRoom(origin) {
  return request(roomsPath, { method: 'POST', origin }).then(credential);
}

function joinRoom(roomCode, origin) {
  return request(`${roomsPath}/${roomCode}/join`, { method: 'POST', origin });
}

function upgrade(roomCode, origin) {
  return request(`${roomsPath}/${roomCode}/socket`, { headers: { Upgrade: 'websocket' }, origin });
}

async function openSocket(roomCode, origin) {
  const response = await upgrade(roomCode, origin);
  expect(response.status).toBe(101);
  const socket = response.webSocket;
  const queued = [];
  const awaiting = [];
  const dropped = new Set();
  const dropNext = [];
  const messages = [];
  const closed = new Promise(resolve => socket.addEventListener('close', resolve, { once: true }));
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    messages.push(message);
    if (message.type === 'ack' && dropped.delete(message.actionId)) return;
    const dropIndex = dropNext.findIndex(waiter => waiter.accepts(message));
    if (dropIndex !== -1) {
      dropNext.splice(dropIndex, 1)[0].resolve(message);
      return;
    }
    const index = awaiting.findIndex(waiter => waiter.accepts(message));
    if (index === -1) queued.push(message);
    else awaiting.splice(index, 1)[0].resolve(message);
  });
  socket.accept();
  clients.add(socket);
  return {
    socket, closed, messages,
    dropAcknowledgement(id) { dropped.add(id); },
    dropNext(type, predicate = () => true) {
      return new Promise(resolve => dropNext.push({ accepts: message => message.type === type && predicate(message), resolve }));
    },
    send(type, properties = {}) { socket.send(JSON.stringify({ v: PROTOCOL_VERSION, type, ...properties })); },
    next(type, predicate = () => true) {
      const types = Array.isArray(type) ? type : [type];
      const accepts = message => types.includes(message.type) && predicate(message);
      const index = queued.findIndex(accepts);
      if (index !== -1) return Promise.resolve(queued.splice(index, 1)[0]);
      return new Promise(resolve => { awaiting.push({ accepts, resolve }); });
    },
    disconnect() { socket.close(1000, 'Test browser disconnected'); },
  };
}

async function connect(claim, origin) {
  const peer = await openSocket(claim.roomCode, origin);
  peer.send('auth', { token: claim.token, catalogVersion });
  expect(await peer.next('authenticated')).toMatchObject({ v: PROTOCOL_VERSION, seat: claim.seat });
  const room = await snapshot(peer, state => state.seats[claim.seat - 1].connected);
  return {
    ...peer, room, claim,
    send(type, properties = {}) {
      const binding = type === 'ready' || type === 'rematch'
        ? { profileBinding: properties.ready ? profileBindings[claim.seat - 1] : null }
        : {};
      peer.send(type, { ...binding, ...properties });
    },
  };
}

async function snapshot(peer, predicate = () => true) {
  for (;;) {
    const message = await peer.next('snapshot');
    expect(message.v).toBe(PROTOCOL_VERSION);
    if (predicate(message.room)) return message.room;
  }
}

async function rejection(peer, actionId) {
  const message = await peer.next('error', candidate => actionId === undefined || candidate.actionId === actionId);
  expect(message).toMatchObject({ v: PROTOCOL_VERSION, code: expect.any(String) });
  return message;
}

function payload(room, action, extra = {}) {
  return {
    actionId: crypto.randomUUID(), matchId: room.match.state.matchId, expectedRevision: room.revision,
    decisionId: action.type === 'concede' ? null : room.match.decision?.id, action, ...extra,
  };
}

async function apply(peer, message) {
  peer.send('action', message);
  const result = await peer.next(['ack', 'error'], ({ actionId }) => actionId === message.actionId);
  if (result.type === 'error') throw new Error(`${message.action.type} failed with ${result.code}: ${result.message}`);
  return result;
}

async function commit(pair, room, action, seat = room.match.decision.actor) {
  const peer = pair[seat];
  const message = payload(room, action);
  const ack = await apply(peer, message);
  expect(ack).toMatchObject({ duplicate: false, revision: room.revision + 1 });
  return snapshot(peer, current => current.revision === ack.revision);
}

function roomStub(roomCode) { return env.ROOMS.getByName(roomCode); }
function storedRoom(roomCode) {
  return runInDurableObject(roomStub(roomCode), (_, context) => context.storage.get('room'));
}

const connected = room => room.seats.every(seat => seat.connected);
const active = room => room.lifecycle === 'active';

async function pairRoom() {
  const host = await createRoom();
  const guest = await credential(await joinRoom(host.roomCode, gameOrigin));
  const player = await connect(host);
  const rival = await connect(guest, gameOrigin);
  const lobby = await snapshot(player, connected);
  return { player, rival, lobby, roomCode: host.roomCode };
}

async function prepareDecks({ player, rival }) {
  player.send('deck', { recipe: recipes[0] });
  const guestView = await snapshot(rival, room => room.seats[0].hasDeck);
  expect(guestView.selectedRecipe).toBeNull();
  rival.send('deck', { recipe: recipes[1] });
  const hostView = await snapshot(player, room => room.seats.every(seat => seat.hasDeck));
  expect(hostView.selectedRecipe).toEqual(recipes[0]);
}

async function startRoom(target) {
  const pair = await pairRoom();
  await prepareDecks(pair);
  if (target !== undefined) {
    pair.player.send('set-victory-target', { victoryTarget: target });
    await snapshot(pair.rival, room => room.victoryTarget === target);
  }
  pair.player.send('ready', { ready: true });
  await snapshot(pair.rival, room => room.seats[0].ready);
  pair.rival.send('ready', { ready: true });
  return { ...pair, activeRoom: await snapshot(pair.player, active) };
}

async function completeSetup(pair, initial) {
  let room = initial ?? pair.activeRoom;
  for (const tokenId of ['skip', 'reroll']) room = await commit(pair, room, { type: 'setup-token', tokenId });
  expect(room.match.state.setup.status).toBe('finalized');
  return room;
}

async function reconnect(pair, { both = false, actor = 'player' } = {}) {
  const seats = both ? ['player', 'rival'] : [actor];
  for (const seat of seats) pair[seat].disconnect();
  await evictDurableObject(roomStub(pair.roomCode), both ? { webSockets: 'close' } : undefined);
  for (const seat of seats) pair[seat] = await connect(pair[seat].claim, seat === 'rival' ? gameOrigin : undefined);
  const peer = pair[seats.at(-1)];
  return connected(peer.room) ? peer.room : snapshot(peer, connected);
}

async function fixture(pair, prepare) {
  await runInDurableObject(roomStub(pair.roomCode), async (_, context) => {
    const stored = await context.storage.get('room');
    const state = restoreMatch(stored.match);
    const replacement = prepare(state, stored.match);
    const match = replacement ?? { ...stored.match, engine: encodeMatchState(state, catalog) };
    await context.storage.put('room', { ...stored, match });
  });
  return reconnect(pair, { both: true });
}

function setTurn(state, actor, phase) {
  Object.assign(state, { activeParticipant: actor, turnOrder: [actor, actor === 'player' ? 'rival' : 'player'], turnIndex: 0, phase });
  for (const participant of Object.values(state.participants)) {
    Object.assign(participant, { crystals: 1000, lapsCompleted: 1, position: 0, hand: [], drawPile: [], spent: [] });
  }
}

function prepareRoundLimit(state, totals, { assetValues = true } = {}) {
  setTurn(state, 'rival', PHASES.END);
  Object.assign(state, { round: CONFIG.roundLimit, turnOrder: ['player', 'rival'], turnIndex: 1 });
  if (assetValues) {
    occupy(state, 1, 'player', 'card_1', { level: 2 });
    occupy(state, 3, 'rival', 'card_2');
    state.participants.player.shares.Fire = 12;
    state.participants.rival.shares.Air = 10;
  }
  const economy = deriveEconomy(state);
  for (const [actor, total] of Object.entries(totals)) {
    const { ownedValue, shareValue } = economy.participants[actor];
    state.participants[actor].crystals = total - ownedValue - shareValue;
  }
}

async function roundLimitRoom(totals = { player: 4250, rival: 4875 }, options) {
  const pair = await startRoom();
  await completeSetup(pair);
  const before = await fixture(pair, state => prepareRoundLimit(state, totals, options));
  return { pair, before };
}

async function completeRoundLimit(pair, before) {
  const rival = await commit(pair, before, { type: 'end-turn' });
  const player = await snapshot(pair.player, current => current.revision === rival.revision);
  return { player, rival };
}

async function acknowledgeReward(peer, entitlement) {
  peer.send('reward-ack', { receiptId: entitlement.receiptId });
  expect(await peer.next(['reward-acknowledged', 'error'])).toMatchObject({ type: 'reward-acknowledged', receiptId: entitlement.receiptId });
}

function hidden(room, secrets) {
  const serialized = JSON.stringify(room);
  for (const secret of secrets) expect(serialized).not.toContain(secret);
}

function spellSelection(state, actor, instanceId, targetId, optionId) {
  const quote = previewSpell(state, actor, instanceId, targetId, catalog.cardsById);
  expect(quote).toMatchObject({ ok: true, awaitingChoice: true });
  return { type: 'spell', instanceId, targetId, choiceSelection: { decisionId: quote.decision.id, optionId } };
}

async function authoritative(pair) { return restoreMatch((await storedRoom(pair.roomCode)).match); }

async function continueCombat(pair, room, first = 'player') {
  expect(room.match.decision.kind).toBe('combat-continue');
  const waiting = await commit(pair, room, { type: 'continue-combat' }, first);
  expect(waiting.match.decision.kind).toBe('combat-continue');
  return commit(pair, waiting, { type: 'continue-combat' });
}

afterEach(() => {
  for (const socket of clients) if (socket.readyState === WebSocket.OPEN) socket.close(1000, 'Test complete');
  clients.clear();
});

describe('Private invitations and matchmaking-free lobby', () => {
  it('admits exactly two independent seats and enforces exact HTTP and WebSocket origins', async () => {
    for (const origin of ['null', null, 'http://game.example', 'https://game.example.invalid']) {
      expect((await request(roomsPath, { method: 'POST', origin })).status).toBe(403);
    }
    const preflight = await request(roomsPath, { method: 'OPTIONS', origin: gameOrigin,
      headers: { 'Access-Control-Request-Method': 'POST' } });
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe(gameOrigin);
    const first = await createRoom();
    const independent = await createRoom();
    expect(first.roomCode).not.toBe(independent.roomCode);
    expect((await upgrade(first.roomCode, 'https://game.example.invalid')).status).toBe(403);
    const joins = await Promise.all([joinRoom(first.roomCode), joinRoom(first.roomCode, gameOrigin)]);
    expect(joins.map(response => response.status).sort()).toEqual([201, 409]);
    const guest = await credential(joins.find(response => response.status === 201));
    expect(guest.seat).toBe(2);
    expect(guest.token).not.toBe(first.token);
    const [one, two] = await Promise.all([connect(first), connect(guest)]);
    const lobby = connected(one.room) ? one.room : await snapshot(one, connected);
    expect(lobby).toMatchObject({ lifecycle: 'lobby', seats: [
      { seat: 1, claimed: true, connected: true }, { seat: 2, claimed: true, connected: true },
    ] });
    hidden([lobby, two.room], [first.token, guest.token, independent.token]);
  });

  it('rejects anonymous commands, cross-room tokens and obsolete catalogue versions', async () => {
    const room = await createRoom();
    const stranger = await createRoom();
    const anonymous = await openSocket(room.roomCode);
    anonymous.send('deck', { recipe: recipes[0] });
    expect((await rejection(anonymous)).code).toBe('authentication_required');
    anonymous.send('auth', { token: stranger.token, catalogVersion });
    expect((await rejection(anonymous)).code).toBe('invalid_token');
    const legacyProtocol = await openSocket(room.roomCode);
    legacyProtocol.send('auth', { v: 1, token: room.token, catalogVersion });
    expect((await rejection(legacyProtocol)).code).toBe('protocol_mismatch');
    await legacyProtocol.closed;
    const obsolete = await openSocket(room.roomCode);
    obsolete.send('auth', { token: room.token, catalogVersion: `pc1-${'f'.repeat(64)}` });
    const mismatch = await rejection(obsolete);
    expect(mismatch.code).toBe('catalog_mismatch');
    expect(JSON.stringify(mismatch)).toMatch(/catalog|update|refresh/i);
    const owner = await connect(room);
    expect(owner.room.seats[0]).toMatchObject({ ready: false, hasDeck: false });
  });

  it('validates ordinary fifty-card recipes and clears readiness after changing a deck', async () => {
    const pair = await pairRoom();
    const { player, rival } = pair;
    player.send('ready', { ready: true });
    await rejection(player);
    for (const recipe of [{ card_18: 49 }, { card_23_1: 50 }, { [catalog.rivalOnlyCardIds[0]]: 50 }]) {
      player.send('deck', { recipe });
      await rejection(player);
    }
    await prepareDecks(pair);
    player.send('ready', { ready: true });
    await snapshot(rival, room => room.seats[0].ready);
    player.send('deck', { recipe: recipes[1] });
    const changed = await snapshot(rival, room => room.seats[0].hasDeck && !room.seats[0].ready);
    expect(changed.lifecycle).toBe('lobby');
    expect(changed.seats[0]).not.toHaveProperty('recipe');
    rival.send('ready', { ready: true });
    await snapshot(player, room => room.seats[1].ready && !room.seats[0].ready);
    player.send('ready', { ready: true });
    expect((await snapshot(player, active)).match.decision.kind).toBe('setup-token');
  });

  it('rejects oversized input, unsupported protocol versions and identity spoofing at the boundary', async () => {
    const pair = await startRoom();
    const peer = pair.player;
    const room = pair.activeRoom;
    const stored = await storedRoom(pair.roomCode);
    const command = payload(room, { type: 'setup-token', tokenId: 'skip' });
    for (const input of ['not JSON', new Uint8Array([1, 2]), '⟠'.repeat(6000)]) {
      peer.socket.send(input);
      expect((await rejection(peer)).code).toBe('invalid_message');
    }
    peer.send('action', { ...command, seat: 2 });
    expect((await rejection(peer)).code).toBe('invalid_message');
    peer.send('action', { ...command, v: PROTOCOL_VERSION + 1 });
    expect((await rejection(peer)).code).toBe('protocol_mismatch');
    await peer.closed;
    expect(await storedRoom(pair.roomCode)).toEqual(stored);
  });
});

describe('Durable gameplay commands', () => {
  it('binds commands to seat, match, revision, decision and original action identity', async () => {
    const pair = await startRoom();
    const room = pair.activeRoom;
    const actor = room.match.decision.actor;
    const other = actor === 'player' ? 'rival' : 'player';
    const peer = pair[actor];
    const opponent = pair[other];
    const action = { type: 'setup-token', tokenId: 'skip' };
    const before = await storedRoom(pair.roomCode);
    const invalid = [
      [opponent, payload(room, action)],
      [peer, payload(room, action, { matchId: crypto.randomUUID() })],
      [peer, payload(room, action, { expectedRevision: room.revision - 1 })],
      [peer, payload(room, action, { decisionId: 'obsolete-decision' })],
      [peer, payload(room, { type: 'setup-token', tokenId: 'reroll' })],
      [peer, payload(room, { type: 'setup-token', tokenId: { forged: 'skip' } })],
    ];
    for (const [sender, message] of invalid) {
      sender.send('action', message);
      await rejection(sender);
    }
    expect((await storedRoom(pair.roomCode)).match).toEqual(before.match);
    const command = payload(room, action);
    peer.dropAcknowledgement(command.actionId);
    peer.send('action', command);
    const committed = await snapshot(opponent, current => current.revision === room.revision + 1);
    expect((await storedRoom(pair.roomCode)).revision).toBe(committed.revision);
    peer.disconnect();
    const paused = await snapshot(opponent, current => !connected(current));
    expect(paused.revision).toBe(committed.revision);
    opponent.send('action', payload(committed, action));
    await rejection(opponent);
    const recovered = await connect(peer.claim, actor === 'rival' ? gameOrigin : undefined);
    expect(await apply(recovered, command)).toMatchObject({ duplicate: true, revision: committed.revision });
    const conflict = { ...command, action: { type: 'setup-token', tokenId: 'fire' } };
    recovered.send('action', conflict);
    expect((await rejection(recovered, command.actionId)).code).toBe('action_id_conflict');
    opponent.send('action', command);
    expect((await rejection(opponent, command.actionId)).code).toBe('action_id_conflict');
    expect((await storedRoom(pair.roomCode)).revision).toBe(committed.revision);
  });

  it('replaces a live stale socket without pausing the recovered participant', async () => {
    const pair = await startRoom();
    const initial = pair.activeRoom;
    const former = pair.player;
    const recovered = await connect(former.claim);
    expect((await rejection(former)).code).toBe('stale_connection');
    expect((await former.closed).code).toBe(4001);
    expect(recovered.room.revision).toBe(initial.revision);
    expect(connected(recovered.room)).toBe(true);
    pair.player = recovered;
    const resumed = await commit(pair, recovered.room, { type: 'setup-token', tokenId: 'skip' });
    expect(resumed.revision).toBe(initial.revision + 1);
  });

  it('commits at most one of two concurrent commands for a single decision', async () => {
    const pair = await startRoom();
    const room = pair.activeRoom;
    const peer = pair[room.match.decision.actor];
    const skip = payload(room, { type: 'setup-token', tokenId: 'skip' });
    const fire = payload(room, { type: 'setup-token', tokenId: 'fire' });
    peer.send('action', skip);
    peer.send('action', fire);
    const [award, rejected] = await Promise.all([peer.next('ack'), rejection(peer)]);
    expect([award.actionId, rejected.actionId].sort()).toEqual([skip.actionId, fire.actionId].sort());
    expect(rejected.code).toBe('stale_revision');
    const stored = await storedRoom(pair.roomCode);
    expect(stored.revision).toBe(room.revision + 1);
    expect(restoreMatch(stored.match).setup.choices).toHaveLength(1);
  });

  it('restores authenticated sockets after eviction during setup and keeps rooms isolated', async () => {
    const first = await startRoom();
    const second = await startRoom();
    const room = first.activeRoom;
    const stub = roomStub(first.roomCode);
    const marker = Symbol('evicted instance');
    await runInDurableObject(stub, instance => { instance[marker] = true; });
    expect(await runInDurableObject(stub, instance => instance[marker])).toBe(true);
    await evictDurableObject(stub);
    const resumed = await completeSetup(first, room);
    expect(resumed.match.state.setup.placementOrder).toEqual([...resumed.match.state.turnOrder].reverse());
    expect(resumed.match.state.matchId).not.toBe(second.activeRoom.match.state.matchId);
    expect((await storedRoom(second.roomCode)).revision).toBe(second.activeRoom.revision);
    expect(await runInDurableObject(stub, instance => instance[marker])).toBeUndefined();
    const checkpoint = (await storedRoom(first.roomCode)).match;
    const authoritative = restoreMatch(checkpoint);
    const hiddenCopies = Object.values(authoritative.participants).flatMap(p => p.drawPile.map(copy => copy.instanceId));
    hidden([first.player.messages, first.rival.messages], [first.player.claim.token, first.rival.claim.token, ...hiddenCopies]);
    expect(resumed.selectedRecipe).toBeNull();
    hidden(resumed, ['randomness', 'identityKey', 'matchSequences', 'drawPile', 'cardDefinitions']);
    const own = authoritative.activeParticipant;
    const opposite = own === 'player' ? 'rival' : 'player';
    expect(resumed.match.state.participants[opposite].hand).toEqual([]);
    expect(resumed.match.state.participants[opposite].handCount).toBe(authoritative.participants[opposite].hand.length);
    expect(resumed.match.state.participants[own].hand).toHaveLength(authoritative.participants[own].hand.length);
  });

  it.each(['player', 'rival'])('retains the %s coin result and both token placements across reconnection', async first => {
    const pair = await startRoom();
    const decksById = createRoomDecks(...recipes);
    const initial = await fixture(pair, (state) => {
      for (let seed = 0; seed < 32; seed++) {
        const stream = salt => ({ key: Array.from({ length: 8 }, (_, i) => seed * 23 + i + salt), offset: 0 });
        const match = createMatch({ matchId: state.matchId, decksById,
          randomness: { game: stream(1), setup: stream(2), shuffle: stream(3) } });
        if (restoreMatch(match).setup.firstParticipant === first) return match;
      }
      throw new Error(`No deterministic fixture produced the ${first} coin result.`);
    });
    const second = first === 'player' ? 'rival' : 'player';
    expect(initial.match.decision.actor).toBe(second);
    const placed = await commit(pair, initial, { type: 'setup-token', tokenId: 'fire' });
    const restored = await reconnect(pair, { both: true });
    expect(restored.match.decision).toEqual(placed.match.decision);
    expect(restored.match.state.setup.choices).toEqual(placed.match.state.setup.choices);
    const dealt = await commit(pair, restored, { type: 'setup-token', tokenId: 'reroll' });
    expect(dealt.match.state.activeParticipant).toBe(first);
    expect(dealt.match.state.setup.choices.map(choice => choice.actor)).toEqual([second, first]);
    expect(dealt.match.state.participants[first].hand).toHaveLength(5);
    expect(dealt.match.state.participants[second].hand).toEqual([]);
    expect(dealt.match.state.participants[second].handCount).toBe(4);
  });

  it('recovers the committed movement direction, Exchange visit and exact die', async () => {
    const pair = await startRoom();
    await completeSetup(pair);
    let room = await fixture(pair, state => {
      setTurn(state, 'rival', PHASES.MOVE);
      state.participants.rival.position = 11;
      applyStatus(state, makeStatus('direction-choice', 'card_10', 'rival', 'rival', state));
      applyStatus(state, makeStatus('roll-one', 'card_389', 'rival', 'rival', state));
    });
    const [{ id }] = room.match.state.participants.rival.diceBag.dice;
    room = await commit(pair, room, { type: 'roll', dieIds: [id] });
    expect(room.match.decision.kind).toBe('direction');
    const rolled = room.match.state.lastRoll.value;
    room = await reconnect(pair, { actor: 'rival' });
    expect(room.match.state.lastRoll.value).toBe(rolled);
    room = await commit(pair, room, { type: 'direction', direction: 'clockwise' });
    expect(room.match.decision.kind).toBe('exchange');
    room = await commit(pair, room, { type: 'exchange', trade: { kind: 'buy', element: 'Fire', quantity: 1 } });
    expect(room.match.state.participants.rival.shares.Fire).toBe(1);
    expect(room.match.state.presentation.type).toBe('exchange');
    expect(room.match.state.presentation.card).toBeUndefined();
    expect(room.match.state.lastRoll.value).toBe(rolled);
    expect(room.match.state.log.filter(event => event.kind === 'roll')).toHaveLength(1);
  });

  it('sends private Fate Cut options only to their owner and restores them without exposing draw orders', async () => {
    const pair = await startRoom();
    await completeSetup(pair);
    let spellId;
    let inspected;
    let fartherDown;
    let room = await fixture(pair, state => {
      setTurn(state, 'rival', PHASES.SPELL);
      spellId = insertCard(state, 'rival', 'card_424', 'fate-cut');
      fartherDown = insertCard(state, 'player', 'card_18', 'farther-down', 'drawPile');
      inspected = Array.from({ length: PRIVATE_PILE_LIMIT }, (_, index) =>
        insertCard(state, 'player', 'card_16', `secret-${index}`, 'drawPile'));
    });
    hidden(room, [...inspected, fartherDown]);
    room = await commit(pair, room, { type: 'spell', instanceId: spellId, targetId: 'player' });
    expect(room.match.decision.kind).toBe('private-pile');
    const allowed = room.match.decision.privatePile.cards.map(card => card.optionId);
    expect(allowed).toHaveLength(inspected.length);
    expect(new Set(allowed).size).toBe(inspected.length);
    hidden(room, [fartherDown, ...inspected]);
    const publicView = await snapshot(pair.player, current => current.revision === room.revision);
    expect(publicView.match.decision).not.toHaveProperty('privatePile');
    hidden(publicView, [...inspected, fartherDown]);
    const ownerView = await reconnect(pair, { both: true });
    expect(ownerView.match.decision.privatePile.cards.map(card => card.optionId)).toEqual(allowed);
    const stolen = payload(ownerView, { type: 'private-pile', instanceId: allowed[0] });
    pair.player.send('action', stolen);
    expect((await rejection(pair.player, stolen.actionId)).code).toBe('illegal_action');
    room = await commit(pair, ownerView, { type: 'private-pile', instanceId: allowed[0] });
    expect((await authoritative(pair)).participants.player.spent.map(card => card.instanceId)).toEqual([inspected.at(-1)]);
    hidden(room, [fartherDown, ...allowed]);
  });

  it('opens a paid Substitute choice only for the caster and restores its scoped handle', async () => {
    const pair = await startRoom();
    await completeSetup(pair);
    const spaceId = 1;
    let spell;
    let eligible;
    let ineligible;
    let outgoing;
    let room = await fixture(pair, state => {
      setTurn(state, 'player', PHASES.SPELL);
      outgoing = occupy(state, spaceId, 'rival', 'card_16');
      spell = insertCard(state, 'player', 'card_438', 'substitute');
      eligible = insertCard(state, 'rival', 'card_18', 'substitute-candidate');
      ineligible = insertCard(state, 'rival', 'card_288', 'other-private-card');
    });
    const uncommitted = pair.player.room;
    expect(uncommitted.revision).toBe(room.revision);
    expect(uncommitted.match.state.participants.rival).toMatchObject({ hand: [], handCount: 2 });
    hidden(uncommitted, [eligible, ineligible]);
    room = await commit(pair, room, { type: 'spell', instanceId: spell, targetId: spaceId });
    expect(room.match.state.participants.player.crystals).toBe(880);
    expect(room.match.decision).toMatchObject({ kind: 'private-pile', actor: 'player' });
    expect(room.match.decision.privatePile.cards).toEqual([{ cardId: 'card_18', optionId: expect.any(String) }]);
    const { optionId } = room.match.decision.privatePile.cards[0];
    hidden(room, [eligible, ineligible]);
    const other = await snapshot(pair.rival, candidate => candidate.revision === room.revision);
    expect(other.match.decision).not.toHaveProperty('privatePile');
    hidden(other, [optionId]);
    const illegal = payload(other, { type: 'private-pile', instanceId: optionId });
    pair.rival.send('action', illegal);
    expect((await rejection(pair.rival, illegal.actionId)).code).toBe('illegal_action');
    const resumed = await reconnect(pair, { actor: 'player' });
    expect(resumed.match.decision.privatePile.cards[0].optionId).toBe(optionId);
    room = await commit(pair, resumed, { type: 'private-pile', instanceId: optionId });
    expect(room.match.state.territories[spaceId].creature.instance.instanceId).toBe(eligible);
    expect(room.match.state.participants.player.crystals).toBe(880);
    expect(room.match.decision).not.toHaveProperty('privatePile');
    hidden(room, [ineligible, outgoing, optionId]);
  });

  it('preserves a prepaid attachment through a movement invasion and consumes it once with a fresh scroll', async () => {
    const pair = await startRoom();
    await completeSetup(pair);
    const origin = 1;
    const destination = 2;
    let armor;
    let scroll;
    let weapon;
    let bearer;
    let room = await fixture(pair, state => {
      setTurn(state, 'player', PHASES.POST_MOVE);
      Object.assign(state, { hasRolled: true, commandSpaces: [origin], turnAllowances: {} });
      state.participants.player.position = origin;
      bearer = occupy(state, origin, 'player', 'card_16');
      occupy(state, destination, 'rival', 'card_18');
      armor = insertCard(state, 'player', 'card_261', 'carried-chainmail');
      scroll = insertCard(state, 'player', 'card_274', 'fresh-fire-scroll');
      weapon = insertCard(state, 'player', 'card_289', 'extra-physical-item');
    });
    room = await commit(pair, room, { type: 'attach', spaceId: origin, instanceId: armor });
    expect(room.match.state.participants.player.crystals).toBe(990);
    let observer = await snapshot(pair.rival, current => current.revision === room.revision);
    expect(observer.match.state.territories[origin].creature.attachment.instance.instanceId).toBe(armor);
    hidden(observer, [scroll, weapon]);

    room = await commit(pair, room, { type: 'command', command: { spaceId: origin, kind: 'move', target: destination } });
    expect(room.match.decision).toMatchObject({ kind: 'equipment', actor: 'player' });
    const illegal = payload(room, { type: 'equip', instanceId: weapon });
    pair.player.send('action', illegal);
    expect((await rejection(pair.player, illegal.actionId)).code).toBe('illegal_action');
    room = await commit(pair, room, { type: 'equip', instanceId: scroll });
    observer = await reconnect(pair, { actor: 'rival' });
    expect(observer.match.state.participants.player).toMatchObject({ crystals: 990, hand: [], handCount: 2 });
    hidden(observer, [scroll, weapon]);
    room = await commit(pair, observer, { type: 'equip', instanceId: null });
    room = await continueCombat(pair, room);
    const state = await authoritative(pair);
    expect(state.territories[destination].creature.instance.instanceId).toBe(bearer);
    expect(state.territories[destination].creature).not.toHaveProperty('attachment');
    expect(state.participants.player.crystals).toBe(930);
    expect(state.participants.player.hand.map(card => card.instanceId)).toEqual([weapon]);
    for (const spent of [armor, scroll]) {
      expect(state.participants.player.spent.filter(copy => copy.instanceId === spent)).toHaveLength(1);
    }
  });

  it('authenticates off-turn discard and seals equipment through reconnection and intermediate combat recovery', async () => {
    const pair = await startRoom();
    await completeSetup(pair);
    const destination = 9;
    let invader;
    let equipment;
    let drawn;
    let defender;
    let room = await fixture(pair, state => {
      setTurn(state, 'player', PHASES.LANDING_DECISION);
      Object.assign(state, { hasRolled: true, lastLanding: Object.freeze({ id: 1, visitor: 'player', spaceId: destination }) });
      state.participants.player.position = destination;
      Object.assign(state.participants.rival.shares, { Fire: 10, Water: 10 });
      occupy(state, 3, 'player', 'card_16');
      state.territories[3].element = 'Earth';
      defender = occupy(state, destination, 'rival', 'card_119', { attack: 0, health: 5 });
      invader = insertCard(state, 'player', 'card_175', 'rakshasa');
      equipment = insertCard(state, 'player', 'card_281', 'pike');
      drawn = insertCard(state, 'rival', 'card_18', 'oracle-draw', 'drawPile');
      for (let i = 0; i < 6; i++) insertCard(state, 'rival', 'card_16', `held-${i}`);
      applyStatus(state, makeStatus('bounty', 'card_394', 'player', 'player', state));
    });
    hidden(room, [drawn]);
    room = await commit(pair, room, { type: 'invade', instanceId: invader });
    const wallet = room.match.state.participants.player.crystals;
    room = await commit(pair, room, { type: 'equip', instanceId: equipment });
    const defenderView = await snapshot(pair.rival, current => current.revision === room.revision);
    expect(defenderView.match.state.participants.player.crystals).toBe(wallet);
    expect(defenderView.match.state.participants.player).toMatchObject({ hand: [], handCount: 1 });
    hidden(defenderView, ['equipmentCommitments', 'sealedEquipment', drawn, equipment]);
    room = await reconnect(pair, { actor: 'rival' });
    expect(room.match.decision.actor).toBe('rival');
    hidden(room, ['equipmentCommitments', 'sealedEquipment', drawn]);
    room = await commit(pair, room, { type: 'equip', instanceId: null });
    expect(room.match.decision).toMatchObject({ kind: 'discard', actor: 'rival' });
    expect(room.match.state.activeParticipant).toBe('player');
    room = await reconnect(pair, { actor: 'rival' });
    const illegal = payload(room, { type: 'discard', instanceId: drawn });
    pair.player.send('action', illegal);
    expect((await rejection(pair.player, illegal.actionId)).code).toBe('illegal_action');
    room = await commit(pair, room, { type: 'discard', instanceId: drawn });
    expect(room.match.decision.kind).toBe('combat-choice');
    room = await reconnect(pair, { actor: 'player' });
    for (let choice = 0; choice < 4 && room.match.decision.kind === 'combat-choice'; choice++) {
      const [{ id }] = room.match.state.combatChoice.options;
      room = await commit(pair, room, { type: 'combat-choice', optionId: id });
    }
    room = await continueCombat(pair, room);
    const state = await authoritative(pair);
    expect(state.battleHistory).toHaveLength(1);
    expect(state.creatureDeaths.filter(death => death.instance.instanceId === defender)).toHaveLength(1);
    expect(state.participants.rival.spent.filter(card => card.instanceId === drawn)).toHaveLength(1);
    expect(room.match.state.territories[destination].owner).toBe('player');
  });

  it('restores a pending off-turn liquidation and returns its originating spell once', async () => {
    const pair = await startRoom();
    await completeSetup(pair);
    let spell;
    let room = await fixture(pair, state => {
      setTurn(state, 'player', PHASES.SPELL);
      Object.assign(state.participants.player, { position: 15, crystals: 400 });
      Object.assign(state.participants.rival, { position: 19, crystals: 0 });
      occupy(state, 1, 'player', 'card_16');
      occupy(state, 3, 'rival', 'card_115', { level: 3 });
      const id = insertCard(state, 'player', 'card_341', 'cart-ride');
      spell = spellSelection(state, 'player', id, 1, '3');
    });
    room = await commit(pair, room, spell);
    room = await commit(pair, room, { type: 'equip', instanceId: null });
    room = await commit(pair, room, { type: 'equip', instanceId: null });
    room = await continueCombat(pair, room);
    expect(room.match.decision).toMatchObject({ kind: 'liquidation', actor: 'rival' });
    room = await reconnect(pair, { actor: 'rival' });
    room = await commit(pair, room, { type: 'liquidate', spaceId: 3 });
    expect(room.match.decision).toMatchObject({ kind: 'roll', actor: 'player' });
    const state = await authoritative(pair);
    expect(state.participants.player.drawPile.filter(card => card.instanceId === spell.instanceId)).toHaveLength(1);
    expect(state.log.filter(event => event.action === 'spell-returned')).toHaveLength(1);
  });
});

describe('Match results and room lifetime', () => {
  it.each(VICTORY_TARGETS)('checks the selected %i C against total power when crossing Base after recovery', async target => {
    const pair = await startRoom(target);
    await completeSetup(pair);
    const actor = 'rival';
    const readyToCrossBase = totalPower => fixture(pair, state => {
      setTurn(state, actor, PHASES.MOVE);
      state.hasRolled = false;
      const participant = state.participants[actor];
      Object.assign(participant, { position: 23, checkpoints: { A: false, B: false } });
      occupy(state, 8, actor, 'card_2', { level: 2 });
      participant.shares.Fire = 12;
      const { ownedValue, shareValue } = deriveEconomy(state).participants[actor];
      participant.crystals = totalPower - ownedValue - shareValue;
    });
    const crossBase = room => commit(pair, room, {
      type: 'roll', dieIds: [room.match.state.participants[actor].diceBag.dice[0].id],
    });

    const below = await readyToCrossBase(target - 1);
    for (const view of [pair.player.room, below]) {
      expect(view.victoryTarget).toBe(target);
      expect(view.match.state.victoryTarget).toBe(target);
    }
    const continued = await crossBase(below);
    expect(continued.lifecycle).toBe('active');
    expect(continued.match.state.matchResult).toBeNull();

    const qualifying = await readyToCrossBase(target);
    const ended = await crossBase(qualifying);
    expect(ended.lifecycle).toBe('complete');
    const result = ended.match.state.matchResult;
    expect(result).toMatchObject({ winner: actor, reason: 'base-victory', victoryTarget: target });
    expect(result.participants[actor].totalPower).toBe(target);
    expect(result.participants[actor].ownedValue).toBeGreaterThan(0);
    expect(result.participants[actor].shareValue).toBeGreaterThan(0);
    expect(result.participants[actor].wallet).toBeLessThan(target);
    expect(ended.match.state.participants[actor].position).toBe(0);
    const other = await snapshot(pair.player, current => current.revision === ended.revision);
    expect(other.match.state.matchResult).toEqual(result);
  });

  it('validates the host selection, resets readiness on changes and locks each committed target', async () => {
    const pair = await pairRoom();
    expect(pair.lobby.victoryTarget).toBe(3000);
    await prepareDecks(pair);
    pair.rival.send('set-victory-target', { victoryTarget: 5000 });
    expect((await rejection(pair.rival)).code).toBe('host_required');
    for (const invalid of [4000, '5000', null]) {
      pair.player.send('set-victory-target', { victoryTarget: invalid });
      expect((await rejection(pair.player)).code).toBe('invalid_message');
    }
    expect((await storedRoom(pair.roomCode)).victoryTarget).toBe(3000);

    pair.rival.send('ready', { ready: true });
    await snapshot(pair.player, current => current.seats[1].ready);
    pair.player.send('set-victory-target', { victoryTarget: 7000 });
    const changed = await snapshot(pair.rival, current => current.victoryTarget === 7000);
    expect(changed.seats.every(seat => !seat.ready)).toBe(true);
    expect((await reconnect(pair, { both: true })).victoryTarget).toBe(7000);
    const launch = async (type, target) => {
      pair.player.send(type, { ready: true, victoryTarget: target });
      await snapshot(pair.rival, current => !active(current) && current.seats[0].ready);
      pair.rival.send(type, { ready: true, victoryTarget: target });
      return snapshot(pair.player, active);
    };
    pair.rival.send('ready', { ready: true, victoryTarget: 3000 });
    expect((await rejection(pair.rival)).code).toBe('stale_victory_target');
    expect(await snapshot(pair.rival)).toMatchObject({ lifecycle: 'lobby', victoryTarget: 7000 });
    expect((await storedRoom(pair.roomCode)).seats[1].ready).toBe(false);

    let room = await launch('ready', 7000);
    expect(room.match.state.victoryTarget).toBe(7000);
    pair.player.send('set-victory-target', { victoryTarget: 5000 });
    expect((await rejection(pair.player)).code).toBe('match_active');
    pair.player.send('action', payload(room, { type: 'concede', victoryTarget: 3000 }));
    expect((await rejection(pair.player)).code).toBe('invalid_message');
    expect((await authoritative(pair)).victoryTarget).toBe(7000);
    const ended = await commit(pair, room, { type: 'concede' }, 'player');
    expect(ended.match.state.matchResult.victoryTarget).toBe(7000);

    room = await launch('rematch', 7000);
    expect(room.match.state.victoryTarget).toBe(7000);
    expect(room.match.state.matchId).not.toBe(ended.match.state.matchId);
    await commit(pair, room, { type: 'concede' }, 'player');
    pair.player.send('set-victory-target', { victoryTarget: 5000 });
    const rematchSetup = await snapshot(pair.rival, current => current.victoryTarget === 5000);
    expect(rematchSetup.match.state.matchResult.victoryTarget).toBe(7000);
    pair.rival.send('rematch', { ready: true, victoryTarget: 7000 });
    expect((await rejection(pair.rival)).code).toBe('stale_victory_target');
    expect(await snapshot(pair.rival)).toMatchObject({ lifecycle: 'complete', victoryTarget: 5000 });
    expect((await storedRoom(pair.roomCode)).seats[1].ready).toBe(false);
    const rematch = await launch('rematch', 5000);
    expect(rematch.match.state.victoryTarget).toBe(5000);
  });

  it('preserves a historical 5,000 C room through recovery and an unchanged rematch', async () => {
    const pair = await startRoom();
    await runInDurableObject(roomStub(pair.roomCode), async (_, context) => {
      const room = await context.storage.get('room');
      delete room.victoryTarget;
      room.match = createMatch({ matchId: room.match.matchId, rulesVersion: 39, decksById: createRoomDecks(...recipes) });
      await context.storage.put('room', room);
    });
    const recovered = await reconnect(pair, { both: true });
    expect(recovered.victoryTarget).toBe(5000);
    expect(recovered.match.state.rulesVersion).toBe(39);
    expect(recovered.match.state).not.toHaveProperty('victoryTarget');
    const ended = await commit(pair, recovered, { type: 'concede' }, 'player');
    expect(ended.victoryTarget).toBe(5000);
    pair.player.send('rematch', { ready: true });
    await snapshot(pair.rival, current => current.seats[0].ready);
    pair.rival.send('rematch', { ready: true });
    const rematch = await snapshot(pair.player, active);
    expect(rematch.match.state.victoryTarget).toBe(5000);
  });

  it.each([
    ['base-victory', 'rival', { type: 'roll' }],
    ['round-limit', null, { type: 'end-turn' }],
  ])('commits %s through shared rules and sends both seats the same result', async (reason, winner, action) => {
    const pair = await startRoom(reason === 'round-limit' ? 7000 : undefined);
    await completeSetup(pair);
    const before = await fixture(pair, state => {
      if (reason === 'base-victory') {
        setTurn(state, 'rival', PHASES.MOVE);
        Object.assign(state.participants.rival, { position: 23, crystals: victoryTarget(state) });
      } else {
        setTurn(state, 'rival', PHASES.END);
        Object.assign(state, { round: CONFIG.roundLimit, turnOrder: ['player', 'rival'], turnIndex: 1 });
      }
    });
    const roll = action.type === 'roll' ? { ...action, dieIds: [before.match.state.participants.rival.diceBag.dice[0].id] } : action;
    const ended = await commit(pair, before, roll);
    expect(ended.lifecycle).toBe('complete');
    const other = await snapshot(pair.player, current => current.revision === ended.revision);
    expect(ended.match.state.matchResult).toMatchObject({ winner, reason, victoryTarget: reason === 'round-limit' ? 7000 : 3000 });
    expect(other.match.state.matchResult).toEqual(ended.match.state.matchResult);
    expect(ended.match.decision).toBeNull();
    if (reason === 'base-victory') {
      for (const [actor, view] of Object.entries({ player: other, rival: ended })) {
        const { totalPower } = view.match.state.matchResult.participants[actor];
        expect(view.rewardEntitlements).toEqual([expect.objectContaining({ participantId: actor, reason,
          finalTotalPower: totalPower, cr: Math.floor(totalPower / 100), packCount: Number(actor === winner) })]);
      }
    }
  });

  it('concedes while paused and launches a new match only after rematch consent from both seats', async () => {
    const pair = await startRoom();
    const prior = await completeSetup(pair);
    pair.rival.disconnect();
    const paused = await snapshot(pair.player, current => !current.seats[1].connected && current.revision === prior.revision);
    const ended = await commit(pair, paused, { type: 'concede' }, 'player');
    expect(ended.match.state.matchResult).toMatchObject({ winner: 'rival', reason: 'concession' });
    pair.rival = await connect(pair.rival.claim, gameOrigin);
    expect(pair.rival.room.match.state.matchResult).toEqual(ended.match.state.matchResult);
    pair.player.send('rematch', { ready: true });
    const waiting = await snapshot(pair.rival, current => current.seats[0].ready);
    expect(waiting.lifecycle).toBe('complete');
    pair.player.send('deck', { recipe: recipes[1] });
    await snapshot(pair.rival, current => !current.seats[0].ready);
    pair.rival.send('rematch', { ready: true });
    await snapshot(pair.player, current => current.seats[1].ready && !current.seats[0].ready);
    pair.player.send('rematch', { ready: true });
    const rematch = await snapshot(pair.player, active);
    expect(rematch.match.state.matchId).not.toBe(prior.match.state.matchId);
    expect(rematch.match.state.setup.choices).toHaveLength(0);
    expect(rematch.match.state.matchResult).toBeNull();
    pair.player.send('action', payload(paused, { type: 'concede' }));
    expect((await rejection(pair.player)).code).toBe('wrong_match');
    expect((await storedRoom(pair.roomCode)).revision).toBe(rematch.revision);
  });

  it('expires an inactive match and deletes credentials, checkpoint, and eventual closure marker', async () => {
    const pair = await startRoom();
    const stub = roomStub(pair.roomCode);
    await runInDurableObject(stub, async (_, context) => {
      const room = await context.storage.get('room');
      room.lastActivityAt -= 25 * 60 * 60 * 1000;
      await context.storage.put('room', room);
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    for (const peer of [pair.player, pair.rival]) {
      expect(await peer.next('closed')).toMatchObject({ code: 'room_expired' });
      await peer.closed;
    }
    expect((await joinRoom(pair.roomCode)).status).toBe(410);
    expect(await storedRoom(pair.roomCode)).toBeUndefined();
    const reconnecting = await openSocket(pair.roomCode);
    expect(await reconnecting.next('closed')).toMatchObject({ code: 'room_expired' });
    await runInDurableObject(stub, async (_, context) => {
      const closure = await context.storage.get('closure');
      await context.storage.put('closure', { ...closure, deleteAt: Date.now() - 1000 });
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await runInDurableObject(stub, async (_, context) => (await context.storage.list()).size)).toBe(0);
  });
});

describe('Phase 39 authoritative reward entitlements', () => {
  it.each([
    { player: 5250, rival: 3000, winner: 'player' },
    { player: 4250, rival: 4875, winner: 'rival' },
    { player: 4250, rival: 4250, winner: null },
    { player: 0, rival: 99, winner: 'rival' },
  ])('issues the correct receipt for both authenticated seats at $player against $rival', async ({ player, rival, winner }) => {
    const totals = { player, rival };
    const assetValues = player >= 100;
    const { pair, before } = await roundLimitRoom(totals, { assetValues });
    const original = await storedRoom(pair.roomCode);
    const expected = applyAction(original.match, 'rival', { type: 'end-turn' }, { decisionId: before.match.decision.id });
    expect(expected.ok).toBe(true);
    const views = await completeRoundLimit(pair, before);
    const authoritative = await storedRoom(pair.roomCode);
    expect(authoritative.match).toEqual(expected.checkpoint);
    const result = views.player.match.state.matchResult;
    expect(result).toEqual(views.rival.match.state.matchResult);
    expect(result).toMatchObject({ reason: 'round-limit', winner });

    for (const [seatIndex, actor] of ['player', 'rival'].entries()) {
      const stats = result.participants[actor];
      expect(stats.totalPower).toBe(totals[actor]);
      if (assetValues) {
        expect(stats.ownedValue).toBeGreaterThan(0);
        expect(stats.shareValue).toBeGreaterThan(0);
        expect(Math.floor(stats.wallet / 100)).toBeLessThan(Math.floor(totals[actor] / 100));
      }
      const own = views[actor].rewardEntitlements;
      expect(own).toEqual([{
        eligible: true, seat: seatIndex + 1, profileBinding: profileBindings[seatIndex], acknowledged: false,
        matchRulesVersion: PLAYTEST_RULES_VERSION,
        receiptId: expect.any(String), matchId: result.matchId, participantId: actor, rulesVersion: MATCH_REWARD_RULES_VERSION,
        reason: 'round-limit', outcome: winner === null ? 'draw' : winner === actor ? 'victory' : 'defeat',
        finalTotalPower: totals[actor], cr: Math.floor(totals[actor] / 100), packCount: Number(winner === actor),
      }]);
      const opponent = actor === 'player' ? 'rival' : 'player';
      hidden(views[opponent], [own[0].receiptId, own[0].profileBinding]);
    }
  });

  it.each(['player', 'rival'])('grants neither participant a reward when %s concedes', async actor => {
    const pair = await startRoom();
    const before = await completeSetup(pair);
    const ended = await commit(pair, before, { type: 'concede' }, actor);
    const other = actor === 'player' ? 'rival' : 'player';
    const otherView = await snapshot(pair[other], current => current.revision === ended.revision);
    expect(ended.match.state.matchResult).toMatchObject({ reason: 'concession', winner: other });
    expect(ended.rewardEntitlements).toEqual([]);
    expect(otherView.rewardEntitlements).toEqual([]);
  });

  it('does not issue a reward when setup is canceled from the lobby', async () => {
    const pair = await pairRoom();
    await prepareDecks(pair);
    pair.player.send('ready', { ready: true });
    const lobby = await snapshot(pair.rival, room => room.seats[0].ready);
    expect(lobby.rewardEntitlements).toEqual([]);
    pair.rival.send('leave');
    for (const peer of [pair.player, pair.rival]) {
      expect(await peer.next('closed')).toMatchObject({ code: 'room_closed' });
      await peer.closed;
    }
    expect(await storedRoom(pair.roomCode)).toBeUndefined();
    const reconnect = await openSocket(pair.roomCode);
    expect(await reconnect.next('closed')).toMatchObject({ code: 'room_closed' });
  });

  it('rejects submitted reward amounts, unauthenticated acknowledgement, and another seat’s receipt', async () => {
    const { pair, before } = await roundLimitRoom();
    const { player, rival } = await completeRoundLimit(pair, before);
    const playerReward = player.rewardEntitlements[0];
    const rivalReward = rival.rewardEntitlements[0];
    const stored = await storedRoom(pair.roomCode);
    pair.player.send('reward-ack', { receiptId: playerReward.receiptId, cr: 999, finalTotalPower: 99_999, packCount: 8 });
    expect((await rejection(pair.player)).code).toBe('invalid_message');
    pair.player.send('reward-ack', { receiptId: rivalReward.receiptId });
    expect((await rejection(pair.player)).code).toBe('reward_not_found');
    pair.player.send('reward-ack', { receiptId: crypto.randomUUID() });
    expect((await rejection(pair.player)).code).toBe('reward_not_found');
    pair.player.send('reward-claim', { ...rivalReward, outcome: 'victory', cr: 999 });
    expect((await rejection(pair.player)).code).toBe('invalid_message');
    const anonymous = await openSocket(pair.roomCode);
    anonymous.send('reward-ack', { receiptId: playerReward.receiptId });
    expect((await rejection(anonymous)).code).toBe('authentication_required');
    hidden(anonymous.messages, [playerReward.receiptId, rivalReward.receiptId, ...profileBindings]);
    expect(await storedRoom(pair.roomCode)).toEqual(stored);
  });

  it('recovers a lost result and acknowledgement through forced Durable Object reconstruction', async () => {
    const { pair, before } = await roundLimitRoom();
    const lostResult = pair.player.dropNext('snapshot', message => message.room.lifecycle === 'complete');
    const rival = await commit(pair, before, { type: 'end-turn' });
    const completed = await storedRoom(pair.roomCode);
    const original = (await lostResult).room.rewardEntitlements[0];
    expect(original.acknowledged).toBe(false);
    let recovered = await reconnect(pair, { both: true });
    expect(recovered.rewardEntitlements).toEqual(rival.rewardEntitlements);
    expect(pair.player.room.rewardEntitlements).toEqual([original]);
    const lostAck = pair.player.dropNext('reward-acknowledged');
    pair.player.send('reward-ack', { receiptId: original.receiptId });
    expect(await lostAck).toMatchObject({ receiptId: original.receiptId });
    recovered = await reconnect(pair);
    expect(recovered.rewardEntitlements).toEqual([{ ...original, acknowledged: true }]);
    const credited = await storedRoom(pair.roomCode);
    await acknowledgeReward(pair.player, original);
    expect(await storedRoom(pair.roomCode)).toEqual(credited);
    expect(credited.revision).toBe(rival.revision);
    expect(credited.match).toEqual(completed.match);
  });

  it('completes a normal result with rewards scoped to the seat that bound a profile', async () => {
    const pair = await pairRoom();
    await prepareDecks(pair);
    pair.player.send('ready', { ready: true, profileBinding: null });
    await snapshot(pair.rival, room => room.seats[0].ready);
    pair.rival.send('ready', { ready: true });
    await completeSetup(pair, await snapshot(pair.player, active));
    const before = await fixture(pair, state => prepareRoundLimit(state, { player: 5250, rival: 3000 }));
    const { player, rival } = await completeRoundLimit(pair, before);
    expect(player.match.state.matchResult).toMatchObject({ winner: 'player', reason: 'round-limit' });
    expect(player.rewardEntitlements).toEqual([]);
    expect(rival.rewardEntitlements).toEqual([expect.objectContaining({ seat: 2, outcome: 'defeat', cr: 30, packCount: 0 })]);
  });

  it('resumes a previous pending reward across rematch and a changed profile binding', async () => {
    const { pair, before } = await roundLimitRoom();
    const { player, rival } = await completeRoundLimit(pair, before);
    await acknowledgeReward(pair.rival, rival.rewardEntitlements[0]);
    pair.player.send('rematch', { ready: true, profileBinding: 'replacement-profile' });
    await snapshot(pair.rival, current => current.seats[0].ready);
    pair.rival.send('rematch', { ready: true });
    const rematch = await snapshot(pair.player, active);
    expect(rematch.match.state.matchId).not.toBe(player.match.state.matchId);
    expect(rematch.rewardEntitlements).toEqual(player.rewardEntitlements);
    const recovered = await reconnect(pair, { actor: 'player' });
    expect(recovered.rewardEntitlements).toEqual(player.rewardEntitlements);
    expect(recovered.rewardEntitlements[0].profileBinding).toBe(profileBindings[0]);
    await acknowledgeReward(pair.player, player.rewardEntitlements[0]);
    const afterCredit = await reconnect(pair, { actor: 'player' });
    expect(afterCredit.rewardEntitlements).toEqual([]);
  });

  it('lets a disconnected participant recover an unsaved reward after the other seat closes', async () => {
    const { pair, before } = await roundLimitRoom();
    const { player, rival } = await completeRoundLimit(pair, before);
    await acknowledgeReward(pair.player, player.rewardEntitlements[0]);
    pair.rival.disconnect();
    await snapshot(pair.player, current => !current.seats[1].connected);
    await pair.rival.closed;
    pair.player.send('leave');
    expect(await pair.player.next('closed')).toMatchObject({ code: 'room_closed' });
    await pair.player.closed;
    expect((await joinRoom(pair.roomCode)).status).toBe(410);
    expect(await storedRoom(pair.roomCode)).toBeUndefined();

    pair.rival = await connect(pair.rival.claim, gameOrigin);
    expect(pair.rival.room).toMatchObject({ lifecycle: 'closed', rewardEntitlements: rival.rewardEntitlements });
    await acknowledgeReward(pair.rival, rival.rewardEntitlements[0]);
    expect(await pair.rival.next('closed')).toMatchObject({ code: 'room_closed' });
    await pair.rival.closed;
    const afterCredit = await openSocket(pair.roomCode);
    expect(await afterCredit.next('closed')).toMatchObject({ code: 'room_closed' });
  });

  it('expires undelivered receipts at the original inactivity deadline after ordinary closure', async () => {
    const { pair, before } = await roundLimitRoom();
    await completeRoundLimit(pair, before);
    pair.player.send('leave');
    await snapshot(pair.player, current => current.lifecycle === 'closed');
    const stub = roomStub(pair.roomCode);
    await runInDurableObject(stub, async (_, context) => {
      const closure = await context.storage.get('closure');
      expect(closure.rewardDeleteAt).toBe(closure.room.lastActivityAt + 24 * 60 * 60 * 1000);
      await context.storage.put('closure', { ...closure, rewardDeleteAt: Date.now() - 1 });
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const reconnecting = await openSocket(pair.roomCode);
    expect(await reconnecting.next('closed')).toMatchObject({ code: 'room_closed' });
    const closure = await runInDurableObject(stub, (_, context) => context.storage.get('closure'));
    expect(closure).not.toHaveProperty('room');
  });

  it.each(['active', 'complete'])('does not award Phase 39 rewards to a resumed %s Phase 38 match', async lifecycle => {
    const { pair, before } = await roundLimitRoom();
    const stub = roomStub(pair.roomCode);
    await runInDurableObject(stub, async (_, context) => {
      const { roomCode, createdAt, lastActivityAt, revision, match, seats, recentActions } = await context.storage.get('room');
      const saved = lifecycle === 'active' ? match : applyAction(match, 'rival', { type: 'end-turn' }, {
        decisionId: before.match.decision.id,
      }).checkpoint;
      await context.storage.put('room', { schemaVersion: 1, roomCode, createdAt, lastActivityAt, revision, match: saved,
        lifecycle, seats: seats.map(({ seat, tokenHash, connectionId, ready, recipe }) => ({ seat, tokenHash, connectionId,
          ready: lifecycle === 'active' && ready, recipe })), recentActions });
    });
    const recovered = await reconnect(pair, { both: true });
    expect(recovered.lifecycle).toBe(lifecycle);
    const views = lifecycle === 'active' ? await completeRoundLimit(pair, recovered) : {
      player: pair.player.room, rival: recovered,
    };
    for (const view of Object.values(views)) {
      expect(view.match.state.matchResult).toMatchObject({ winner: 'rival', reason: 'round-limit' });
      expect(view.rewardEntitlements).toEqual([]);
    }
  });
});
