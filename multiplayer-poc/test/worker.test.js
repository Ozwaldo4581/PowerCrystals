import { env, exports } from 'cloudflare:workers';
import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { afterEach, describe, expect, it } from 'vitest';

const workerOrigin = 'https://power-crystals-poc.powercrystals.workers.dev';
const externalOrigin = 'https://allowed.example';
const requestOrigin = 'https://unlisted.example';
const roomsPath = '/api/rooms';
const clients = new Set();

function request(path, { origin = workerOrigin, headers, ...options } = {}) {
  const requestHeaders = new Headers(headers);
  if (origin !== null) requestHeaders.set('Origin', origin);
  return exports.default.fetch(`${workerOrigin}${path}`, { ...options, headers: requestHeaders });
}

function joinRoom(roomCode, origin) {
  return request(`${roomsPath}/${roomCode}/join`, { method: 'POST', origin });
}

function upgrade(roomCode, origin) {
  return request(`${roomsPath}/${roomCode}/socket`, { headers: { Upgrade: 'websocket' }, origin });
}

async function credential(response) {
  expect(response.status).toBe(201);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  return response.json();
}

function createRoom(origin) {
  return request(roomsPath, { method: 'POST', origin }).then(credential);
}

// Queue unmatched events because a broadcast and acknowledgement may arrive together.
function observe(socket) {
  const received = [];
  const waiting = [];
  const dropped = new Set();
  const closed = new Promise(resolve => socket.addEventListener('close', resolve, { once: true }));

  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    expect(message.v).toBe(1);
    if (message.type === 'ack' && dropped.delete(message.actionId)) return;
    const index = waiting.findIndex(({ matches }) => matches(message));
    if (index === -1) {
      received.push(message);
      return;
    }
    const [waiter] = waiting.splice(index, 1);
    waiter.resolve(message);
  });
  socket.accept();
  clients.add(socket);

  return {
    socket,
    closed,
    ignoreAcknowledgement(actionId) { dropped.add(actionId); },
    send(type, fields = {}) { socket.send(JSON.stringify({ v: 1, type, ...fields })); },
    next(type, predicate = () => true) {
      const matches = message => message.type === type && predicate(message);
      const index = received.findIndex(matches);
      if (index !== -1) return Promise.resolve(received.splice(index, 1)[0]);
      return new Promise(resolve => waiting.push({ matches, resolve }));
    },
    disconnect() {
      socket.close(1000, 'Test browser disconnected');
    },
  };
}

async function openSocket(roomCode, origin) {
  const response = await upgrade(roomCode, origin);
  expect(response.status).toBe(101);
  expect(response.webSocket).toBeTruthy();
  return observe(response.webSocket);
}

async function connect({ roomCode, seat, token }, origin) {
  const peer = await openSocket(roomCode, origin);
  peer.send('auth', { token });
  expect(await peer.next('authenticated')).toMatchObject({ seat });
  const room = await snapshot(peer, state => state.seats[seat - 1].connected);
  expect(room.roomCode).toBe(roomCode);
  return { ...peer, room };
}

async function snapshot(peer, predicate = () => true) {
  const message = await peer.next('snapshot', ({ room }) => predicate(room));
  return message.room;
}

function error(peer, code) {
  return peer.next('error', message => message.code === code);
}

async function createPair({ firstOrigin, secondOrigin } = {}) {
  const firstCredential = await createRoom(firstOrigin);
  const secondCredential = await credential(await joinRoom(firstCredential.roomCode, secondOrigin));
  const first = await connect(firstCredential, firstOrigin);
  const second = await connect(secondCredential, secondOrigin);
  const room = await snapshot(first, state => state.seats.every(seat => seat.connected));
  return { first, second, firstCredential, secondCredential, room };
}

const bothReady = state => state.seats.every(seat => seat.connected && seat.ready);

async function readyPair(origins) {
  const pair = await createPair(origins);
  const { first, second } = pair;
  first.send('ready', { ready: true });
  second.send('ready', { ready: true });
  const [firstView, secondView] = await Promise.all([
    snapshot(first, bothReady), snapshot(second, bothReady),
  ]);
  expect(firstView).toEqual(secondView);
  return { ...pair, room: firstView };
}

function action(peer, expectedRevision, actionId = crypto.randomUUID()) {
  peer.send('turn', { actionId, expectedRevision });
  return actionId;
}

function acknowledgment(peer, actionId) {
  return peer.next('ack', message => message.actionId === actionId);
}

function counter(peer, value) {
  return snapshot(peer, room => room.counter === value);
}

function storedRoom(roomCode) {
  return runInDurableObject(env.ROOMS.getByName(roomCode), (_, state) => state.storage.get('room'));
}

async function simulateInactivity(stub) {
  await runInDurableObject(stub, async (_, state) => {
    const stored = await state.storage.get('room');
    await state.storage.put('room', { ...stored, lastActivityAt: Date.now() - 25 * 60 * 60 * 1000 });
    expect(await state.storage.getAlarm()).toBeGreaterThan(Date.now());
  });
}

async function expectClosedRoom(roomCode, code) {
  const peer = await openSocket(roomCode);
  expect(await peer.next('closed')).toMatchObject({ code });
  await peer.closed;
}

afterEach(() => {
  for (const socket of clients) {
    if (socket.readyState !== WebSocket.OPEN) continue;
    socket.close(1000, 'Test complete');
  }
  clients.clear();
});

describe('Worker routes and invitation credentials', () => {
  it('creates independent random rooms and allows only one additional seat', async () => {
    const [one, two] = await Promise.all([createRoom(), createRoom()]);
    expect(one).toMatchObject({ roomCode: expect.any(String), seat: 1, token: expect.any(String) });
    expect(two).toMatchObject({ seat: 1 });
    expect(two.roomCode).not.toBe(one.roomCode);
    expect(two.token).not.toBe(one.token);

    const attempts = await Promise.all([joinRoom(one.roomCode), joinRoom(one.roomCode)]);
    expect(attempts.map(response => response.status).sort()).toEqual([201, 409]);
    const friend = await credential(attempts.find(response => response.status === 201));
    expect(friend).toMatchObject({ roomCode: one.roomCode, seat: 2, token: expect.any(String) });
    expect(friend.token).not.toBe(one.token);
    expect((await connect(one)).room.seats).toMatchObject([{ seat: 1, claimed: true }, { seat: 2, claimed: true }]);
    expect((await connect(friend)).room.seats.map(seat => seat.seat)).toEqual([1, 2]);
  });

  it('rejects invalid and valid-looking nonexistent invitation codes', async () => {
    const { roomCode } = await createRoom();
    const unknown = roomCode.replace(/.$/, character => character === 'A' ? 'B' : 'A');
    expect((await joinRoom('INVALID!')).status).toBe(400);
    expect((await joinRoom(unknown)).status).toBe(404);
    await expectClosedRoom(unknown, 'room_not_found');
  });

  it('accepts empty streamed POSTs and rejects unexpected bodies before issuing credentials', async () => {
    const emptyBody = () => new ReadableStream({ start(controller) { controller.close(); } });
    const malformed = await request(roomsPath, { method: 'POST', body: 'unexpected' });
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toMatchObject({ code: 'invalid_request' });

    const { roomCode } = await credential(await request(roomsPath, { method: 'POST', body: emptyBody() }));
    const joinPath = `${roomsPath}/${roomCode}/join`;
    const rejected = await request(joinPath, { method: 'POST', body: 'unexpected' });
    expect(rejected.status).toBe(400);
    const guest = await credential(await request(joinPath, { method: 'POST', body: emptyBody() }));
    expect(guest).toMatchObject({ roomCode, seat: 2 });
  });

  it('checks same-origin and explicitly allowed cross-origin HTTP and WebSocket requests', async () => {
    for (const origin of [requestOrigin, 'null', null, 'https://allowed.example.unlisted.example']) {
      expect((await request(roomsPath, { method: 'POST', origin })).status).toBe(403);
    }

    const preflight = await request(roomsPath, {
      method: 'OPTIONS',
      origin: externalOrigin,
      headers: { 'Access-Control-Request-Method': 'POST' },
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe(externalOrigin);
    expect(preflight.headers.get('Access-Control-Allow-Credentials')).toBeNull();
    const rejected = await request(roomsPath, { method: 'POST', origin: requestOrigin });
    expect(rejected.headers.get('Access-Control-Allow-Origin')).toBeNull();

    const created = await request(roomsPath, { method: 'POST', origin: externalOrigin });
    expect(created.headers.get('Access-Control-Allow-Origin')).toBe(externalOrigin);
    const owner = await credential(created);
    expect((await joinRoom(owner.roomCode, requestOrigin)).status).toBe(403);
    expect((await upgrade(owner.roomCode, requestOrigin)).status).toBe(403);
    const friend = await credential(await joinRoom(owner.roomCode));
    await connect(owner, externalOrigin);
    const { room } = await connect(friend);
    expect(room.seats.every(seat => seat.connected)).toBe(true);
  });
});

describe('Authoritative turns', () => {
  it('requires both connected players to be ready and alternates synchronized committed turns', async () => {
    const { first, second, room } = await createPair();
    action(first, room.revision);
    await error(first, 'not_ready');

    first.send('ready', { ready: true });
    await snapshot(second, state => state.seats[0].ready && !state.seats[1].ready);
    second.send('ready', { ready: true });
    const initial = await snapshot(first, bothReady);
    expect(await snapshot(second, bothReady)).toEqual(initial);
    expect(initial).toMatchObject({ activeSeat: 1, counter: 0 });
    action(second, initial.revision);
    await error(second, 'out_of_turn');

    let revision = initial.revision;
    for (let turn = 0; turn < 6; turn++) {
      const actor = turn % 2 ? second : first;
      const id = action(actor, revision);
      const ack = await acknowledgment(actor, id);
      expect(ack).toMatchObject({ revision: revision + 1, duplicate: false });
      expect(await storedRoom(initial.roomCode)).toMatchObject({ counter: turn + 1, revision: ack.revision });
      const firstView = await counter(first, turn + 1);
      expect(firstView).toMatchObject({ revision: ack.revision, activeSeat: turn % 2 ? 1 : 2 });
      expect(await counter(second, turn + 1)).toEqual(firstView);
      revision = ack.revision;
    }
  });

  it('rejects stale revision and accepts only one concurrent action at a revision', async () => {
    const { first, second, room } = await readyPair();
    action(first, room.revision - 1);
    await error(first, 'stale_revision');

    const rejectedId = crypto.randomUUID();
    const firstId = action(first, room.revision);
    action(first, room.revision, rejectedId);
    action(second, room.revision);
    expect(await acknowledgment(first, firstId)).toMatchObject({ revision: room.revision + 1 });
    const redundant = await first.next('error', message => message.actionId === rejectedId);
    expect(['stale_revision', 'out_of_turn']).toContain(redundant.code);
    const competing = await second.next('error');
    expect(['stale_revision', 'out_of_turn']).toContain(competing.code);
    expect(await counter(first, 1)).toEqual(await counter(second, 1));
    expect(await storedRoom(room.roomCode)).toMatchObject({ counter: 1, revision: room.revision + 1 });
  });

  it('deduplicates an action retried after losing the acknowledgement and reconnecting', async () => {
    const { first, second, firstCredential, room } = await readyPair();
    const id = crypto.randomUUID();
    first.ignoreAcknowledgement(id);
    action(first, room.revision, id);
    const committed = await counter(second, 1);
    first.disconnect();
    const paused = await snapshot(second, state => !state.seats[0].connected && state.counter === 1);
    expect(paused).toMatchObject({ revision: committed.revision, activeSeat: 2 });
    action(second, committed.revision);
    await error(second, 'not_ready');

    const recovered = await connect(firstCredential);
    expect(recovered.room).toMatchObject({ revision: committed.revision, counter: 1, activeSeat: 2 });
    action(recovered, room.revision, id);
    expect(await acknowledgment(recovered, id)).toMatchObject({ revision: committed.revision, duplicate: true });
    action(recovered, committed.revision, id);
    await error(recovered, 'action_id_conflict');
    expect(await storedRoom(room.roomCode)).toMatchObject({ counter: 1, revision: committed.revision });

    const next = action(second, committed.revision);
    await acknowledgment(second, next);
    expect(await counter(recovered, 2)).toEqual(await counter(second, 2));
  });

  it('retains a bounded action history and rejects retries older than that history', async () => {
    const { first, second, room } = await readyPair();
    const oldest = crypto.randomUUID();
    let revision = room.revision;
    for (let turn = 0; turn < 34; turn++) {
      const peer = turn % 2 ? second : first;
      const id = action(peer, revision, turn === 0 ? oldest : crypto.randomUUID());
      revision = (await acknowledgment(peer, id)).revision;
    }
    action(first, room.revision, oldest);
    await error(first, 'stale_revision');
    const stored = await storedRoom(room.roomCode);
    expect(stored).toMatchObject({ counter: 34, revision });
    expect(stored.recentActions).toHaveLength(32);
    expect(stored.recentActions.some(({ actionId }) => actionId === oldest)).toBe(false);
  });
});

describe('Authentication, input validation and presence', () => {
  it('rejects unauthenticated actions, invitation codes as credentials and another room’s token', async () => {
    const owner = await createRoom();
    const unrelated = await createRoom();
    const anonymous = await openSocket(owner.roomCode);
    action(anonymous, 0);
    await error(anonymous, 'not_authenticated');
    anonymous.send('auth', { token: owner.roomCode });
    await error(anonymous, 'malformed_message');

    anonymous.send('auth', { token: unrelated.token });
    await error(anonymous, 'invalid_token');
    expect((await anonymous.closed).code).toBe(1008);
    expect((await connect(owner)).room.counter).toBe(0);
  });

  it('replaces a stale socket without disconnecting the recovered seat', async () => {
    const { first, second, firstCredential, room } = await readyPair();
    const replacement = await connect(firstCredential);
    await error(first, 'stale_connection');
    expect((await first.closed).code).toBe(4001);
    expect(replacement.room).toMatchObject({ revision: room.revision, counter: 0, activeSeat: 1 });
    expect(replacement.room.seats.every(seat => seat.connected && seat.ready)).toBe(true);
    const id = action(replacement, room.revision);
    await acknowledgment(replacement, id);
    expect(await counter(second, 1)).toEqual(await counter(replacement, 1));
  });

  it('rejects malformed, unsupported, spoofed and oversized messages without changing state', async () => {
    const owner = await createRoom();
    const peer = await connect(owner);
    peer.socket.send('not JSON');
    await error(peer, 'malformed_message');
    peer.socket.send(new Uint8Array([1, 2]));
    await error(peer, 'malformed_message');
    peer.send('turn', { actionId: 'bad id', expectedRevision: -1 });
    await error(peer, 'malformed_message');
    peer.send('ready', { ready: true, seat: 2 });
    await error(peer, 'malformed_message');
    peer.send('ready', { v: 2, ready: true });
    await error(peer, 'unsupported_version');
    peer.send('new_command');
    await error(peer, 'unsupported_message');
    peer.socket.send('♟'.repeat(400));
    await error(peer, 'message_too_large');
    expect((await peer.closed).code).toBe(1009);
    expect((await connect(owner)).room).toMatchObject({ revision: peer.room.revision, counter: 0 });
  });

  it('publishes complete room snapshots without either participant’s credential', async () => {
    const { firstCredential, secondCredential, room } = await readyPair();
    expect(room).toMatchObject({
      roomCode: firstCredential.roomCode,
      createdAt: expect.any(Number),
      lastActivityAt: expect.any(Number),
      revision: expect.any(Number),
      counter: 0,
      activeSeat: 1,
      lifecycle: expect.any(String),
      seats: [
        { seat: 1, claimed: true, connected: true, ready: true },
        { seat: 2, claimed: true, connected: true, ready: true },
      ],
    });
    const wire = JSON.stringify(room);
    expect(wire).not.toContain(firstCredential.token);
    expect(wire).not.toContain(secondCredential.token);
    expect(wire).not.toMatch(/token|credential|actionId/i);
  });

  it('bounds incoming message rates and lets the original seat reconnect', async () => {
    const owner = await createRoom();
    const peer = await connect(owner);
    for (let index = 0; index < 33; index++) peer.send('ready', { ready: false });
    await error(peer, 'rate_limited');
    expect((await peer.closed).code).toBe(1013);
    expect((await connect(owner)).room).toMatchObject({ revision: peer.room.revision, counter: 0 });
  });

  it('keeps simultaneous rooms independent', async () => {
    const [a, b] = await Promise.all([readyPair(), readyPair()]);
    const actionId = crypto.randomUUID();
    action(a.first, a.room.revision, actionId);
    await acknowledgment(a.first, actionId);
    expect(await counter(a.second, 1)).toMatchObject({ roomCode: a.room.roomCode, activeSeat: 2 });
    expect(await storedRoom(b.room.roomCode)).toMatchObject({ counter: 0, revision: b.room.revision });

    action(b.first, b.room.revision, actionId);
    await acknowledgment(b.first, actionId);
    expect(await counter(b.second, 1)).toMatchObject({ roomCode: b.room.roomCode, activeSeat: 2 });
    expect(a.room.roomCode).not.toBe(b.room.roomCode);
  });
});

describe('Durable recovery and cleanup', () => {
  it('recovers storage and authenticated sockets after forced hibernation and instance reconstruction', async () => {
    const { first, second, room } = await readyPair();
    const id = action(first, room.revision);
    const ack = await acknowledgment(first, id);
    await counter(second, 1);
    const stub = env.ROOMS.getByName(room.roomCode);
    const testMarker = Symbol('in-memory instance marker');
    await runInDurableObject(stub, instance => { instance[testMarker] = true; });
    expect(await runInDurableObject(stub, instance => instance[testMarker])).toBe(true);
    await evictDurableObject(stub);

    const resumed = action(second, ack.revision);
    expect(await acknowledgment(second, resumed)).toMatchObject({ revision: ack.revision + 1 });
    const observed = await counter(first, 2);
    expect(observed).toMatchObject({ activeSeat: 1, revision: ack.revision + 1 });
    expect(observed).toEqual(await counter(second, 2));
    expect(await runInDurableObject(stub, instance => instance[testMarker] === true)).toBe(false);
    expect(await storedRoom(room.roomCode)).toMatchObject({ counter: 2, revision: observed.revision });
  });

  it('restores both seats and resumes progress after both clients disconnect and the room is evicted', async () => {
    const { first, second, firstCredential, secondCredential, room } = await readyPair();
    const id = action(first, room.revision);
    const committed = await acknowledgment(first, id);
    await counter(second, 1);
    first.disconnect();
    await snapshot(second, state => !state.seats[0].connected && state.counter === 1);
    second.disconnect();
    const stub = env.ROOMS.getByName(room.roomCode);
    await evictDurableObject(stub, { webSockets: 'close' });

    const restoredSecond = await connect(secondCredential);
    expect(restoredSecond.room).toMatchObject({ counter: 1, revision: committed.revision, activeSeat: 2 });
    expect(restoredSecond.room.seats[0]).toMatchObject({ ready: true, connected: false });
    const restoredFirst = await connect(firstCredential);
    const current = await snapshot(restoredSecond, bothReady);
    expect(current).toEqual(restoredFirst.room);
    const resumed = action(restoredSecond, current.revision);
    await acknowledgment(restoredSecond, resumed);
    expect(await counter(restoredFirst, 2)).toEqual(await counter(restoredSecond, 2));
  });

  it('expires inactive rooms, invalidates credentials and removes durable room records', async () => {
    const { first, second, room } = await readyPair();
    const stub = env.ROOMS.getByName(room.roomCode);
    await simulateInactivity(stub);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    for (const peer of [first, second]) {
      expect(await peer.next('closed')).toMatchObject({ code: 'room_expired' });
      await peer.closed;
    }
    expect((await joinRoom(room.roomCode)).status).toBe(410);
    await expectClosedRoom(room.roomCode, 'room_expired');
    expect(await storedRoom(room.roomCode)).toBeUndefined();

    await runInDurableObject(stub, async (_, state) => {
      const tombstone = await state.storage.get('closure');
      expect(tombstone).toMatchObject({ deleteAt: expect.any(Number) });
      await state.storage.put('closure', { ...tombstone, deleteAt: Date.now() - 1000 });
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await runInDurableObject(stub, async (_, state) => (await state.storage.list()).size)).toBe(0);
    await expectClosedRoom(room.roomCode, 'room_not_found');
  });

  it('rejects an otherwise legal turn after the inactivity deadline before the alarm runs', async () => {
    const { first, second, room } = await readyPair();
    await simulateInactivity(env.ROOMS.getByName(room.roomCode));
    action(first, room.revision);
    expect(await first.next('closed')).toMatchObject({ code: 'room_expired' });
    expect(await second.next('closed')).toMatchObject({ code: 'room_expired' });
    expect(await storedRoom(room.roomCode)).toBeUndefined();
  });

  it('closes both sessions after an intentional departure', async () => {
    const { first, second, room } = await readyPair();
    first.send('leave');
    for (const peer of [first, second]) {
      expect(await peer.next('closed')).toMatchObject({ code: 'room_closed' });
      await peer.closed;
    }
    await expectClosedRoom(room.roomCode, 'room_closed');
    expect(await storedRoom(room.roomCode)).toBeUndefined();
  });
});
